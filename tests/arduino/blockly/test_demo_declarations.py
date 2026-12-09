# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""The demo bricks of the test editor (blockly/demo/*/blocks.yaml) must follow the format, as the bricks of the library do.

They are not in the library, so the declaration test does not read them. Their classes do not exist, so the
arguments of their instances are not checked against a constructor.

Temporary: this test reads the blockly/ folder and must be removed with it before merging.
"""

import importlib.util
from pathlib import Path

import jsonschema
import pytest
import yaml

ROOT = Path(__file__).resolve().parents[3]
DEMOS = sorted((ROOT / "blockly" / "demo").rglob("blocks.yaml"))

# The rules of the declaration test, loaded from its file because the tests are not a package
_spec = importlib.util.spec_from_file_location("blocks_declarations", Path(__file__).resolve().parents[1] / "test_blocks_declarations.py")
rules = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rules)


def test_the_test_editor_has_demo_bricks():
    assert DEMOS, "no blocks.yaml found under blockly/demo/"


@pytest.mark.parametrize("file", DEMOS, ids=lambda file: file.parent.name)
def test_demo_declaration_follows_the_format(file):
    declaration = yaml.safe_load(file.read_text())
    errors = sorted(jsonschema.Draft202012Validator(rules.SCHEMA).iter_errors(declaration), key=lambda e: list(e.absolute_path))
    assert not errors, "\n".join(f"{'/'.join(map(str, e.absolute_path))}: {e.message}" for e in errors)
    assert rules.tag_problem(declaration) is None
    for block_type, block in declaration["blocks"].items():
        assert rules.naming_problem(declaration, block_type, block) is None
        for name, argument in block.get("args", {}).items():
            if argument.get("optional") is True:
                assert rules.optional_problem(block["python"], name) is None, f"{block_type}: argument {name}"
    for where, argument in rules.arguments_of(declaration):
        assert rules.argument_problem(where, argument, of_instance=where.startswith("instance ")) is None
