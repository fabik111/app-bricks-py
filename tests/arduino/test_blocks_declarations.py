# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Every blocks.yaml of the library must follow the schema shipped with it, and be consistent with itself.

The schema (src/arduino/app_utils/blocks.schema.json) checks the shape of a file. The other tests check what a
schema cannot: the label and the template of a block name its own arguments or the instances of its file, an
argument that is not required is passed by keyword, and the library as a whole declares each block type and each
instance name once, and at most one program.
"""

import json
import re
from pathlib import Path

import jsonschema
import pytest
import yaml

SOURCE = Path(__file__).resolve().parents[2] / "src"
SCHEMA = json.loads((SOURCE / "arduino" / "app_utils" / "blocks.schema.json").read_text())
FILES = sorted(SOURCE.rglob("blocks.yaml"))
DECLARATIONS = {file: yaml.safe_load(file.read_text()) for file in FILES}

LABEL_ARGUMENT = re.compile(r"%(%|[A-Z][A-Z0-9_]*)")
PLACEHOLDER = re.compile(r"\{\{\s*(\w+)\s*\}\}")
KEYWORD_ARGUMENT = re.compile(r"\s*\w+\s*=(?!=)")


def name_of(file: Path) -> str:
    return str(file.relative_to(SOURCE))


def instances(declaration: dict) -> set[str]:
    """The names of the instances of a file: the one of `instance`, or the keys of `instances`."""
    if "instance" in declaration:
        return {declaration["instance"]["name"]}
    return set(declaration["instances"])


def template(block: dict) -> str:
    """The template of a block: the decorator of an event that has one, else its python."""
    return block.get("decorator", block.get("python", ""))


def arguments_after(text: str, start: int) -> list[str]:
    """The arguments of a call from a position between two of them up to the end of the call."""
    found: list[str] = []
    depth = 0
    quote = None
    begin = start + 1
    for i in range(start, len(text)):
        c = text[i]
        if quote:
            if c == quote:
                quote = None
        elif c in "\"'":
            quote = c
        elif c in "([{":
            depth += 1
        elif depth == 0 and c in ",)":
            if i > start:
                found.append(text[begin:i])
            if c == ")":
                break
            begin = i + 1
        elif c in ")]}":
            depth -= 1
    return found


def optional_problem(text: str, name: str) -> str | None:
    """Why an argument that is not required cannot be left out of the calls of a template, or None when it can.

    The same rule as optionalProblem in blockly/src/declared.js: the editor leaves the argument out by removing
    the text `keyword={{NAME}}`, so it must be a keyword argument, after the positional ones of its call.
    """
    placeholder = r"\{\{\s*" + name + r"\s*\}\}"
    uses = re.findall(placeholder, text)
    keywords = list(re.finditer(r"[(,]\s*\w+\s*=\s*" + placeholder + r"\s*(?=[,)])", text))
    if len(keywords) != len(uses):
        return "must be a keyword argument of a call"
    for keyword in keywords:
        if any(not KEYWORD_ARGUMENT.match(argument) for argument in arguments_after(text, keyword.end())):
            return "must come after the positional arguments of the call"
    return None


def test_the_library_declares_blocks():
    assert FILES, "no blocks.yaml found under src/"


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_declaration_follows_the_schema(file):
    errors = sorted(jsonschema.Draft202012Validator(SCHEMA).iter_errors(DECLARATIONS[file]), key=lambda e: list(e.absolute_path))
    assert not errors, "\n".join(f"{'/'.join(map(str, e.absolute_path))}: {e.message}" for e in errors)


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_labels_and_templates_name_their_arguments(file):
    declaration = DECLARATIONS[file]
    for block_type, block in declaration["blocks"].items():
        arguments = set(block.get("args", {}))
        in_label = {name for name in LABEL_ARGUMENT.findall(block["message"]) if name != "%"}
        assert in_label == arguments, f"{block_type}: the message names {sorted(in_label)}, args declares {sorted(arguments)}"
        unknown = set(PLACEHOLDER.findall(template(block))) - arguments - instances(declaration)
        assert not unknown, f"{block_type}: the template uses {sorted(unknown)}, which is neither an argument nor an instance of the file"


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_arguments_that_are_not_required_are_passed_by_keyword(file):
    for block_type, block in DECLARATIONS[file]["blocks"].items():
        for name, argument in block.get("args", {}).items():
            if argument.get("required") is False:
                problem = optional_problem(template(block), name)
                assert problem is None, f"{block_type}: argument {name} is not required, so in the template it {problem}"


# The same cases the editor is tested with, so that the two implementations of the rule agree
@pytest.mark.parametrize(
    ("text", "problem"),
    [
        ("x.run({{P}}, times={{A}})", None),
        ("x.run(times={{A}}, speed={{S}})", None),
        ("x.run(times={{A}})", None),
        ("x.run(a = {{ A }} , b={{B}})", None),
        ("x.f(g(a={{A}}), {{P}})", None),
        ("x.run({{A}})", "must be a keyword argument of a call"),
        ("x.volume = {{A}}", "must be a keyword argument of a call"),
        ("x.d[{{A}}]", "must be a keyword argument of a call"),
        ("x.run(a={{A}}) + x.go({{A}})", "must be a keyword argument of a call"),
        ("x.run(a={{A}}, {{P}})", "must come after the positional arguments of the call"),
        ('x.run(a={{A}}, "k=1, z")', "must come after the positional arguments of the call"),
    ],
)
def test_the_keyword_rule(text, problem):
    assert optional_problem(text, "A") == problem


def test_block_types_are_unique_in_the_library():
    owners: dict[str, str] = {}
    for file, declaration in DECLARATIONS.items():
        for block_type in declaration["blocks"]:
            assert block_type not in owners, f"{block_type} is declared by {owners[block_type]} and by {name_of(file)}"
            owners[block_type] = name_of(file)


def test_instance_names_are_unique_in_the_library():
    """An instance name is a variable of the generated program, so two files cannot use the same one."""
    owners: dict[str, str] = {}
    for file, declaration in DECLARATIONS.items():
        for name in instances(declaration):
            assert name not in owners, f"the instance {name} is declared by {owners[name]} and by {name_of(file)}"
            owners[name] = name_of(file)


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_every_instance_is_used_by_a_block(file):
    declaration = DECLARATIONS[file]
    templates = " ".join(template(block) for block in declaration["blocks"].values())
    templates += " " + json.dumps(declaration.get("program", {}))
    unused = instances(declaration) - set(PLACEHOLDER.findall(templates))
    assert not unused, f"no block uses the instances {sorted(unused)}"


def test_at_most_one_declaration_says_how_a_program_runs():
    programs = [name_of(file) for file, declaration in DECLARATIONS.items() if "program" in declaration]
    assert len(programs) <= 1, f"several declarations have a program section: {programs}"
