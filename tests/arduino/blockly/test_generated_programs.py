# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""The programs the Blockly generator produces (blockly/tests/fixtures/*.expected.py) must fit the real bricks.

Each program is parsed, its imports are resolved, and every `instance.method(...)` call is checked against the
brick class: the method exists and the arguments bind to its signature. Nothing of the program itself runs, as
stacks loop forever by design.

Temporary: this test reads the blockly/ folder and must be removed with it before merging.
"""

import ast
import importlib
import inspect
from pathlib import Path

import pytest

FIXTURES = Path(__file__).resolve().parents[3] / "blockly" / "tests" / "fixtures"
PROGRAMS = sorted(FIXTURES.glob("*.expected.py"))


def imported_names(tree):
    """Map every name an import binds to the object it refers to, importing the modules for real."""
    names = {}
    for node in tree.body:
        if isinstance(node, ast.ImportFrom):
            module = importlib.import_module(node.module)
            for alias in node.names:
                names[alias.asname or alias.name] = getattr(module, alias.name)
        elif isinstance(node, ast.Import):
            for alias in node.names:
                names[alias.asname or alias.name] = importlib.import_module(alias.name)
    return names


def brick_instances(tree, names):
    """Map the instance names assigned at the top level, `motor = Motor()`, to their classes."""
    instances = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name):
            cls = names.get(node.value.func.id)
            if inspect.isclass(cls):
                instances[node.targets[0].id] = cls
    return instances


def method_calls(tree, owners):
    """Every `owner.method(args)` call on a brick instance or an imported class, with its argument counts."""
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name):
            if node.func.value.id in owners:
                yield node.func.value.id, node.func.attr, len(node.args), [k.arg for k in node.keywords]


def attribute_accesses(tree, owners):
    """Every `owner.attribute` on a brick instance or an imported class, calls included."""
    for node in ast.walk(tree):
        if isinstance(node, ast.Attribute) and isinstance(node.value, ast.Name) and node.value.id in owners:
            yield node.value.id, node.attr


@pytest.mark.parametrize("program", PROGRAMS, ids=lambda p: p.name.removesuffix(".expected.py"))
def test_program_fits_the_bricks(program, monkeypatch):
    source = program.read_text()
    tree = ast.parse(source, str(program))
    names = imported_names(tree)
    assert "App" in names, "the program must import App"

    classes = {name: obj for name, obj in names.items() if inspect.isclass(obj)}
    instances = brick_instances(tree, names)
    owners = {**classes, **instances}

    for owner, attribute in attribute_accesses(tree, owners):
        assert hasattr(owners[owner], attribute), f"{owners[owner].__name__} has no attribute '{attribute}'"

    for owner, method, positional, keywords in method_calls(tree, owners):
        cls = owners[owner]
        if owner in classes and method == "run":
            continue  # App.run is the framework entry point, not a brick method
        attribute = getattr(cls, method)
        if isinstance(attribute, property):
            assert positional == 0, f"{cls.__name__}.{method} is a property, not a method"
            continue
        signature = inspect.signature(attribute)
        bound_args = [object()] * (positional + (1 if owner in instances and "self" in signature.parameters else 0))
        signature.bind(*bound_args, **dict.fromkeys(keywords, object()))

    for cls in instances.values():
        # The generated instance line is `name = Class()`, so the constructor must accept no arguments.
        # Bricks are not built, some need real hardware (a speaker for WaveGenerator).
        inspect.signature(cls.__init__).bind(object())
