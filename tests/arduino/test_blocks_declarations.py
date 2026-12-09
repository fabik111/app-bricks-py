# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Every blocks.yaml of the library, and its blocks.framework.yaml, must follow the schema of the format.

The schema, blocks.schema.json next to this file, checks the shape of a file. docs/BLOCKS.md describes the format.
The other tests check what a schema cannot: the label and the template of a block name its own arguments or the
instances of its file, in every language of the label, an optional argument is passed by keyword, and
the library as a whole declares each block type and each instance name once, and one framework file.
"""

import json
import re
from pathlib import Path

import jsonschema
import pytest
import yaml

SOURCE = Path(__file__).resolve().parents[2] / "src"
SCHEMA = json.loads((Path(__file__).parent / "blocks.schema.json").read_text())
FRAMEWORK_NAME = "blocks.framework.yaml"
# The framework file has the keys of a blocks.yaml, and the app section
FRAMEWORK_SCHEMA = {"$ref": "#/$defs/framework", "$defs": SCHEMA["$defs"]}
FILES = sorted([*SOURCE.rglob("blocks.yaml"), *SOURCE.rglob(FRAMEWORK_NAME)])
DECLARATIONS = {file: yaml.safe_load(file.read_text()) for file in FILES}
FRAMEWORKS = [file for file in FILES if file.name == FRAMEWORK_NAME]

LABEL_ARGUMENT = re.compile(r"%(%|[A-Z][A-Z0-9_]*)")
PLACEHOLDER = re.compile(r"\{\{\s*(\w+)\s*\}\}")
KEYWORD_ARGUMENT = re.compile(r"\s*\w+\s*=(?!=)")


def name_of(file: Path) -> str:
    return str(file.relative_to(SOURCE))


def instances(declaration: dict) -> set[str]:
    """The names of the instances of a file."""
    return set(declaration["instances"])


def translations(text: object) -> dict[object, str]:
    """The translations of a text by language. A plain string is the English text."""
    return text if isinstance(text, dict) else {"en": str(text)}


def texts(declaration: dict) -> list[tuple[str, object]]:
    """Every text of a declaration that the user reads, with where it is."""
    found: list[tuple[str, object]] = []
    for block_type, block in declaration["blocks"].items():
        found.append((f"{block_type}: message", block["message"]))
        if "tooltip" in block:
            found.append((f"{block_type}: tooltip", block["tooltip"]))
        for name, argument in block.get("args", {}).items():
            found.extend((f"{block_type}: an option of {name}", option[0]) for option in argument.get("options", []))
        found.extend((f"{block_type}: the label of value {value['name']}", value["label"]) for value in block.get("values", []) if "label" in value)
    return found


def tag_problem(declaration: dict) -> str | None:
    """Why a language tag of a declaration is not a text, or None. The schema cannot see it: it checks only the keys that are texts."""
    for where, text in texts(declaration):
        wrong = [tag for tag in translations(text) if not isinstance(tag, str)]
        if wrong:
            return f"{where} has the language {wrong[0]!r}: YAML reads some tags, such as no, as true or false, so put the tag in quotes"
    return None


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
    """Why an optional argument cannot be left out of the calls of a template, or None when it can.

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
    schema = FRAMEWORK_SCHEMA if file.name == FRAMEWORK_NAME else SCHEMA
    errors = sorted(jsonschema.Draft202012Validator(schema).iter_errors(DECLARATIONS[file]), key=lambda e: list(e.absolute_path))
    assert not errors, "\n".join(f"{'/'.join(map(str, e.absolute_path))}: {e.message}" for e in errors)


def naming_problem(declaration: dict, block_type: str, block: dict) -> str | None:
    """Why the label or the template of a block names something wrong, or None."""
    arguments = set(block.get("args", {}))
    values = [value["name"] for value in block.get("values", [])]
    shared = sorted(arguments.intersection(values))
    if shared or len(set(values)) != len(values):
        return f"{block_type}: a value must have a name of its own, not the name of an argument or of another value"
    # A translation can change the order of the arguments, not the arguments
    for language, message in translations(block["message"]).items():
        in_label = {name for name in LABEL_ARGUMENT.findall(message) if name != "%"}
        if in_label != arguments.union(values):
            where = "the message" if isinstance(block["message"], str) else f"the message for {language!r}"
            return f"{block_type}: {where} names {sorted(in_label)}, args and values declare {sorted(arguments.union(values))}"
    # A value is not in the template: the brick gives it to the function of the stack
    unknown = set(PLACEHOLDER.findall(block["python"])) - arguments - instances(declaration)
    if unknown:
        return f"{block_type}: the template uses {sorted(unknown)}, which is neither an argument nor an instance of the file"
    return None


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_labels_and_templates_name_their_arguments(file):
    declaration = DECLARATIONS[file]
    for block_type, block in declaration["blocks"].items():
        assert naming_problem(declaration, block_type, block) is None


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_language_tags_are_texts(file):
    assert tag_problem(DECLARATIONS[file]) is None


TRANSLATED = """
version: 1
instances:
  robot:
    class: Robot
category: Movement
blocks:
  robot_move:
    kind: statement
    message:
      en: "move %DIRECTION for %VALUE rotations"
      it: "muovi %DIRECTION per %VALUE rotazioni"
      de: "fahre %VALUE Umdrehungen %DIRECTION"
      pt-BR: "mova %DIRECTION por %VALUE rotações"
    tooltip:
      en: Move straight for an amount.
      it: Muovi in linea retta per una quantità.
    args:
      DIRECTION:
        kind: dropdown
        options:
          - [{en: forward, it: avanti}, forward]
          - [back, back]
      VALUE: {kind: number, value: 10}
    python: "{{robot}}.move({{DIRECTION}}, {{VALUE}})"
  robot_when_code:
    kind: event
    message: {en: "when I see a code %CODE", it: "quando vedo un codice %CODE"}
    values:
      - {name: CODE, output: text, label: {en: code, it: codice}}
    python: "@{{robot}}.on_code"
"""


def test_a_text_can_have_translations():
    """No brick of the library has translations yet, so the rules are checked on an example."""
    validator = jsonschema.Draft202012Validator(SCHEMA)

    def refused(change) -> bool:
        declaration = yaml.safe_load(TRANSLATED)
        change(declaration, declaration["blocks"]["robot_move"])
        return bool(list(validator.iter_errors(declaration)))

    declaration = yaml.safe_load(TRANSLATED)
    assert not list(validator.iter_errors(declaration))
    assert tag_problem(declaration) is None
    for block_type, block in declaration["blocks"].items():
        assert naming_problem(declaration, block_type, block) is None

    assert refused(lambda declaration, block: block["message"].pop("en")), "en is required: it is the fallback"
    assert refused(lambda declaration, block: block["tooltip"].update({"italian": "x"})), "a key is a language tag"
    assert refused(lambda declaration, block: block["tooltip"].update({"pt-br": "x"})), "the region of a tag is in uppercase"
    assert refused(lambda declaration, block: block["tooltip"].update({"it": 1})), "a translation is a text"
    assert refused(lambda declaration, block: declaration.update({"category": {"en": "Movement"}})), "a category has no translations"
    assert refused(lambda declaration, block: block["args"]["DIRECTION"]["options"][0].insert(1, {"en": "forward"})), "only the label of an option"
    assert refused(lambda declaration, block: block.update({"python": {"en": "{{robot}}.stop()"}})), "the Python is the same in every language"

    block = declaration["blocks"]["robot_move"]
    block["message"]["it"] = "muovi %DIRECTION per 10 rotazioni"
    assert "the message for 'it' names ['DIRECTION']" in naming_problem(declaration, "robot_move", block)

    # YAML reads the tag of Norwegian as false, unless it is in quotes
    norwegian = yaml.safe_load(TRANSLATED.replace("it: Muovi in linea retta per una quantità.", "no: Kjør rett frem."))
    assert not list(validator.iter_errors(norwegian)), "the schema cannot see a key that is not a text"
    assert "put the tag in quotes" in tag_problem(norwegian)
    assert tag_problem(yaml.safe_load(TRANSLATED.replace("it: Muovi in linea retta per una quantità.", '"no": Kjør rett frem.'))) is None


def test_a_category_can_have_a_sub_category():
    """A category is a name, or a category and its sub-category with a / between them."""
    validator = jsonschema.Draft202012Validator(SCHEMA)

    def refused(category: object, of_block: bool = False) -> bool:
        declaration = yaml.safe_load(TRANSLATED)
        (declaration["blocks"]["robot_move"] if of_block else declaration)["category"] = category
        return bool(list(validator.iter_errors(declaration)))

    for category in ("Movement", "More Movement", "Movement/More", "Movement/More settings"):
        assert not refused(category), category
        assert not refused(category, of_block=True), category
    for category in ("", "/", "Movement/", "/More", "Movement//More", "Movement/More/Speed", "Movement / More", " Movement", "Movement "):
        assert refused(category), f"{category!r} is not a category"
        assert refused(category, of_block=True), f"{category!r} is not a category"
    assert refused(["Movement", "More"]), "a category is one text"


def test_an_argument_can_be_optional():
    """No brick of the library has an optional argument yet, so the rules of the schema are checked on an example."""
    validator = jsonschema.Draft202012Validator(SCHEMA)

    def refused(argument: dict) -> bool:
        declaration = yaml.safe_load(TRANSLATED)
        declaration["blocks"]["robot_move"]["args"]["VALUE"] = argument
        return bool(list(validator.iter_errors(declaration)))

    options = [["a", "A"], ["b", "B"]]
    for argument in (
        {"kind": "number", "optional": True},
        {"kind": "number", "optional": True, "value": 2},
        {"kind": "number", "optional": False},
        {"kind": "string", "optional": True},
        {"kind": "text", "optional": True},
        {"kind": "boolean", "optional": True},
        {"kind": "dropdown", "options": options, "multiple": True, "optional": True, "value": []},
    ):
        assert not refused(argument), argument
    assert refused({"kind": "number", "optional": "yes"}), "optional is true or false"
    assert refused({"kind": "number", "required": False}), "the key is optional, not required"
    assert refused({"kind": "boolean", "optional": True, "value": True}), "an optional boolean has no value"
    assert refused({"kind": "dropdown", "options": options, "optional": True}), "a dropdown with one choice always has a value"
    assert refused({"kind": "dropdown", "options": options, "multiple": True, "value": []}), "only an optional selection can start empty"


EVENT_WITH_VALUES = """
version: 1
instances:
  code_scanner:
    class: CodeScanner
category: Sensors
blocks:
  code_scanner_when_detected:
    kind: event
    message: "when I see a code %CODE"
    values:
      - {name: CODE, output: text}
    python: "@{{code_scanner}}.on_detect"
"""


def test_an_event_can_declare_the_values_that_it_gives_to_its_stack():
    """No brick of the library has an event with values yet, so the rules are checked on an example."""
    declaration = yaml.safe_load(EVENT_WITH_VALUES)
    block = declaration["blocks"]["code_scanner_when_detected"]
    validator = jsonschema.Draft202012Validator(SCHEMA)
    assert not list(validator.iter_errors(declaration))
    assert naming_problem(declaration, "code_scanner_when_detected", block) is None

    block["kind"], block["python"] = "statement", "{{code_scanner}}.scan()"
    assert list(validator.iter_errors(declaration)), "only an event can have values"
    block["kind"], block["python"] = "event", "@{{code_scanner}}.on_detect"

    block["message"] = "when I see a code"
    assert "the message names" in naming_problem(declaration, "code_scanner_when_detected", block)
    block["message"] = "when I see a code %CODE"

    block["python"] = "@{{code_scanner}}.on_detect({{CODE}})"
    assert "the template uses" in naming_problem(declaration, "code_scanner_when_detected", block)
    block["python"] = "@{{code_scanner}}.on_detect"

    block["args"] = {"CODE": {"kind": "text"}}
    assert "a name of its own" in naming_problem(declaration, "code_scanner_when_detected", block)


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_optional_arguments_are_passed_by_keyword(file):
    for block_type, block in DECLARATIONS[file]["blocks"].items():
        for name, argument in block.get("args", {}).items():
            if argument.get("optional") is True:
                problem = optional_problem(block["python"], name)
                assert problem is None, f"{block_type}: argument {name} is optional, so in the template it {problem}"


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
    templates = " ".join(block["python"] for block in declaration["blocks"].values())
    templates += " " + json.dumps(declaration.get("app", {}))
    unused = instances(declaration) - set(PLACEHOLDER.findall(templates))
    assert not unused, f"no block uses the instances {sorted(unused)}"


def test_the_library_has_one_framework_file():
    """The editor uses the first framework file that it finds, so the library must have exactly one."""
    assert [name_of(file) for file in FRAMEWORKS] == ["arduino/app_utils/blocks.framework.yaml"]


def test_the_start_event_of_the_framework_is_one_of_its_events():
    declaration = DECLARATIONS[FRAMEWORKS[0]]
    start = declaration["blocks"].get(declaration["app"]["start_event"], {})
    assert start.get("kind") == "event", "start_event must name an event block of the framework file"


def test_a_brick_cannot_declare_how_an_app_runs():
    """The app section belongs to the framework file: the schema refuses it in a blocks.yaml."""
    declaration = {**DECLARATIONS[FRAMEWORKS[0]]}
    assert not list(jsonschema.Draft202012Validator(FRAMEWORK_SCHEMA).iter_errors(declaration))
    assert list(jsonschema.Draft202012Validator(SCHEMA).iter_errors(declaration))
