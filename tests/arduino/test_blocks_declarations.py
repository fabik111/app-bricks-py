# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Every blocks.yaml of the library, and its blocks.framework.yaml, must follow the schema of the format.

The schema, blocks.schema.json next to this file, checks the shape of a file. docs/BLOCKS.md describes the format.
The other tests check what a schema cannot: the label and the template of a block name its own arguments or the
instances of its file, in every language of the label, an optional argument is passed by keyword, the arguments
of an instance fit its constructor, and the library as a whole declares each block type and each instance name
once, and one framework file.
"""

import importlib
import inspect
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


def instance_arguments(declaration: dict, block: dict) -> list[tuple[str, str]]:
    """The arguments of the instances that the template of a block names, each with its instance."""
    named = dict.fromkeys(name for name in PLACEHOLDER.findall(block["python"]) if name in declaration["instances"])
    return [(argument, name) for name in named for argument in declaration["instances"][name].get("args", {})]


def arguments_of(declaration: dict) -> list[tuple[str, dict]]:
    """Every argument of a declaration with where it is: the ones of the instances, then the ones of the blocks."""
    found = [
        (f"instance {name}: argument {key}", argument)
        for name, instance in declaration["instances"].items()
        for key, argument in instance.get("args", {}).items()
    ]
    found.extend(
        (f"{block_type}: argument {key}", argument)
        for block_type, block in declaration["blocks"].items()
        for key, argument in block.get("args", {}).items()
    )
    return found


def argument_texts(where: str, argument: dict) -> list[tuple[str, object]]:
    """The labels of the options of an argument, and the labels of the parts of a composite and of their options."""
    name = where.rsplit(" ", 1)[-1]
    found = [(f"{where.rsplit(': ', 1)[0]}: an option of {name}", option[0]) for option in argument.get("options", [])]
    for part, definition in argument.get("parts", {}).items():
        found.extend((f"{where}: an option of {part}", option[0]) for option in definition.get("options", []))
        if "label" in definition:
            found.append((f"{where}: the label of part {part}", definition["label"]))
    return found


def translations(text: object) -> dict[object, str]:
    """The translations of a text by language. A plain string is the English text."""
    return text if isinstance(text, dict) else {"en": str(text)}


def texts(declaration: dict) -> list[tuple[str, object]]:
    """Every text of a declaration that the user reads, with where it is."""
    found: list[tuple[str, object]] = []
    for where, argument in arguments_of(declaration):
        found.extend(argument_texts(where, argument))
    for block_type, block in declaration["blocks"].items():
        found.append((f"{block_type}: message", block["message"]))
        if "tooltip" in block:
            found.append((f"{block_type}: tooltip", block["tooltip"]))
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
    # The arguments of the instances that the template names are on the block too
    of_instances = instance_arguments(declaration, block)
    for name, instance in of_instances:
        if name in arguments or name in values or [argument for argument, _ in of_instances].count(name) > 1:
            return f"{block_type}: {name} is an argument of the instance {instance}, so no other argument or value of the block can have this name"
    declared = arguments.union(values, (name for name, _ in of_instances))
    # A translation can change the order of the arguments, not the arguments
    for language, message in translations(block["message"]).items():
        in_label = {name for name in LABEL_ARGUMENT.findall(message) if name != "%"}
        if in_label != declared:
            where = "the message" if isinstance(block["message"], str) else f"the message for {language!r}"
            return f"{block_type}: {where} names {sorted(in_label)}, args, values and the instances declare {sorted(declared)}"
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


def name_token(value: object) -> str:
    """A value as a part of the name of an instance: a character that does not fit in a Python name becomes _."""
    return re.sub(r"[^A-Za-z0-9_]", "_", str(value))


def argument_problem(where: str, argument: dict, of_instance: bool) -> str | None:
    """Why an argument is wrong in a way that the schema cannot see, or None."""
    if argument["kind"] == "dropdown" and argument.get("optional") is True and any(str(option[1]) == "" for option in argument["options"]):
        return f"{where} is optional, so an option cannot have an empty value"
    if argument["kind"] == "composite":
        used = set(PLACEHOLDER.findall(argument["python"]))
        parts = set(argument["parts"])
        if used - parts:
            return f"{where}: python uses {sorted(used - parts)}, which are not its parts"
        if parts - used:
            return f"{where}: python does not use the parts {sorted(parts - used)}"
    if of_instance:
        # The value is in the name of the instance, so two options must not give the same name
        for name, definition in {"": argument, **argument.get("parts", {})}.items():
            tokens = [name_token(option[1]) for option in definition.get("options", [])]
            if len(set(tokens)) != len(tokens):
                return f"{where}{': part ' + name if name else ''} has two options that give the same instance name"
    return None


def constructor_problem(cls: type, arguments: dict) -> str | None:
    """Why the arguments of an instance do not fit the constructor of its class, or None. The keyword is the name in lowercase."""
    parameters = inspect.signature(cls).parameters
    keywords = {name.lower(): argument for name, argument in arguments.items()}
    if not any(parameter.kind is inspect.Parameter.VAR_KEYWORD for parameter in parameters.values()):
        unknown = sorted(set(keywords) - set(parameters))
        if unknown:
            return f"the constructor of {cls.__name__} has no parameter {unknown}"
    # An empty optional argument is left out, so the constructor must have a default for it
    for keyword, argument in keywords.items():
        if argument.get("optional") is True and keyword in parameters and parameters[keyword].default is inspect.Parameter.empty:
            return f"the argument {keyword.upper()} is optional, but the parameter {keyword} of {cls.__name__} has no default"
    # The app gives only these arguments, so any other parameter must have a default
    named = (inspect.Parameter.POSITIONAL_OR_KEYWORD, inspect.Parameter.KEYWORD_ONLY)
    needed = sorted(
        name
        for name, parameter in parameters.items()
        if parameter.kind in named and parameter.default is inspect.Parameter.empty and name not in keywords
    )
    if needed:
        return f"the constructor of {cls.__name__} needs {needed}, which no argument of the instance gives"
    return None


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_arguments_follow_the_rules_that_the_schema_cannot_see(file):
    for where, argument in arguments_of(DECLARATIONS[file]):
        assert argument_problem(where, argument, of_instance=where.startswith("instance ")) is None


@pytest.mark.parametrize("file", FILES, ids=name_of)
def test_instance_arguments_fit_the_constructor(file):
    """The class is imported only for an instance with arguments: no file of the library has one yet."""
    for name, instance in DECLARATIONS[file]["instances"].items():
        if "args" in instance:
            module = importlib.import_module(".".join(file.parent.relative_to(SOURCE).parts))
            problem = constructor_problem(getattr(module, instance["class"]), instance["args"])
            assert problem is None, f"instance {name}: {problem}"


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
        {"kind": "dropdown", "options": options, "optional": True},
        {"kind": "dropdown", "options": options, "optional": True, "value": "B"},
    ):
        assert not refused(argument), argument
    assert refused({"kind": "number", "optional": "yes"}), "optional is true or false"
    assert refused({"kind": "number", "required": False}), "the key is optional, not required"
    assert refused({"kind": "boolean", "optional": True, "value": True}), "an optional boolean has no value"
    assert refused({"kind": "dropdown", "options": options, "multiple": True, "value": []}), "only an optional selection can start empty"
    # An optional dropdown that selects one option starts empty, so no option can have the empty value
    empty = {"kind": "dropdown", "options": [["none", ""], *options], "optional": True}
    assert "an option cannot have an empty value" in argument_problem("robot_move: argument VALUE", empty, of_instance=False)
    assert argument_problem("robot_move: argument VALUE", {**empty, "optional": False}, of_instance=False) is None


INSTANCE_ARGUMENTS = """
version: 1
instances:
  sensor:
    class: Sensor
    args:
      HUB_PORT:
        kind: composite
        optional: true
        parts:
          HUB:
            kind: dropdown
            options:
              - [{en: first hub, it: primo hub}, "0x70", "0x70"]
              - [second hub, "0x71", "0x71"]
          PORT: {kind: number, value: 0, label: {en: port, it: porta}}
        python: "Hub({{HUB}}).port({{PORT}})"
        additional_imports: ["from acme.sensor import Hub"]
      PIN: {kind: number, value: 2}
category: Sensors
blocks:
  sensor_read:
    kind: expression
    message: {en: "sensor %HUB_PORT on pin %PIN in %UNIT", it: "sensore %HUB_PORT sul pin %PIN in %UNIT"}
    args:
      UNIT:
        kind: dropdown
        optional: true
        options: [[cm, cm], [inches, inches]]
    python: "{{sensor}}.read(unit={{UNIT}})"
  sensor_paint:
    kind: statement
    message: "paint %HUB_PORT %PIN in %COLOR"
    args:
      COLOR:
        kind: composite
        parts:
          NAME: {kind: text, value: sky}
          MODE: {kind: dropdown, options: [[solid, solid, Mode.SOLID], [blink, blink]]}
        python: "Color({{NAME}}, mode={{MODE}})"
    python: "{{sensor}}.paint({{COLOR}})"
"""


def test_an_instance_can_have_arguments():
    """No brick of the library has an instance with arguments or a composite yet, so the rules are checked on an example."""
    validator = jsonschema.Draft202012Validator(SCHEMA)

    def problems(change=None) -> tuple[bool, list[str]]:
        """If the schema refuses the changed example, and the problems that the other rules find in it."""
        declaration = yaml.safe_load(INSTANCE_ARGUMENTS)
        if change:
            change(declaration)
        if list(validator.iter_errors(declaration)):
            return True, []
        found = [naming_problem(declaration, block_type, block) for block_type, block in declaration["blocks"].items()]
        found.extend(argument_problem(where, argument, of_instance=where.startswith("instance ")) for where, argument in arguments_of(declaration))
        found.append(tag_problem(declaration))
        return False, [problem for problem in found if problem]

    def refused(change) -> bool:
        return problems(change)[0]

    def problem(change) -> str:
        return " ".join(problems(change)[1])

    def sensor(declaration: dict) -> dict:
        return declaration["instances"]["sensor"]

    def hub(declaration: dict) -> dict:
        return sensor(declaration)["args"]["HUB_PORT"]["parts"]["HUB"]

    def port(declaration: dict) -> dict:
        return sensor(declaration)["args"]["HUB_PORT"]["parts"]["PORT"]

    def read(declaration: dict) -> dict:
        return declaration["blocks"]["sensor_read"]

    def color(declaration: dict) -> dict:
        return declaration["blocks"]["sensor_paint"]["args"]["COLOR"]

    def pin(argument: dict):
        return lambda declaration: sensor(declaration)["args"].update({"PIN": argument})

    assert problems() == (False, [])

    # An argument of an instance is a plain value: a dropdown that selects one option, a typed number or text, or a composite
    options = [["a", "A"]]
    assert not refused(pin({"kind": "text", "optional": True}))
    assert not refused(pin({"kind": "dropdown", "options": options, "optional": True}))
    assert refused(pin({"kind": "string"})), "a socket is not a plain value"
    assert refused(pin({"kind": "boolean"})), "a socket is not a plain value"
    assert refused(pin({"kind": "dropdown", "options": options, "multiple": True})), "it selects one option"
    assert refused(pin({"kind": "number", "additional_imports": "time"})), "the imports are a list"
    assert refused(lambda declaration: sensor(declaration)["args"].update({"pin": {"kind": "number"}})), "the name of an argument is in uppercase"
    assert refused(lambda declaration: sensor(declaration).update({"args": {}})), "args is not empty"
    assert refused(lambda declaration: sensor(declaration).update({"static": True})), "a static instance is not created"

    # A composite has parts and the Python that joins them, and a part is a plain value without keys of its own
    assert refused(lambda declaration: color(declaration).pop("python")), "a composite needs its python"
    assert refused(lambda declaration: color(declaration).pop("parts")), "a composite needs its parts"
    assert refused(lambda declaration: color(declaration).update({"parts": {}})), "a composite has one part at least"
    assert refused(lambda declaration: color(declaration).update({"value": {"NAME": "sea"}})), "each part has its own value"
    assert refused(lambda declaration: color(declaration).update({"options": options})), "only a dropdown has options"
    assert refused(lambda declaration: color(declaration)["parts"]["NAME"].update({"optional": True})), "a part cannot be optional"
    assert refused(lambda declaration: color(declaration)["parts"]["NAME"].update({"kind": "boolean"})), "a part is a dropdown, a number or a text"
    assert refused(lambda declaration: color(declaration)["parts"].update({"NAME": dict(color(declaration))})), "a composite has no composite"
    assert refused(lambda declaration: color(declaration)["parts"]["NAME"].update({"value": 3})), "the value of a text part is a text"
    assert refused(lambda declaration: color(declaration)["parts"]["MODE"].pop("options")), "a dropdown part needs options"
    assert refused(lambda declaration: read(declaration)["args"]["UNIT"].update({"python": "x", "parts": {"A": {"kind": "number"}}})), (
        "only a composite has parts"
    )
    assert "python uses ['SIZE'], which are not its parts" in problem(
        lambda declaration: color(declaration).update({"python": "Color({{NAME}}, {{MODE}}, {{SIZE}})"})
    )
    assert "python does not use the parts ['MODE']" in problem(lambda declaration: color(declaration).update({"python": "Color({{NAME}})"}))

    # A part can have a label, its caption, with translations; an argument cannot
    assert not refused(lambda declaration: color(declaration)["parts"]["NAME"].update({"label": "name of the colour"}))
    assert refused(lambda declaration: color(declaration)["parts"]["NAME"].update({"label": {"it": "nome"}})), "a text has en"
    assert refused(lambda declaration: color(declaration)["parts"]["NAME"].update({"label": 3})), "a label is a text"
    assert refused(lambda declaration: read(declaration)["args"]["UNIT"].update({"label": "unit"})), "only a part has a label"
    assert refused(pin({"kind": "number", "label": "pin"})), "only a part has a label"

    # Every block of the instance has its arguments in the label, in each translation, and no other argument has their names
    assert "the message for 'it' names ['HUB_PORT', 'UNIT']" in problem(
        lambda declaration: read(declaration)["message"].update({"it": "sensore %HUB_PORT in %UNIT"})
    )
    assert "PIN is an argument of the instance sensor" in problem(lambda declaration: read(declaration)["args"].update({"PIN": {"kind": "number"}}))

    # The value of an option is in the name of the instance
    same_name = [["left hub", "left hub", "0x72"], ["left hub", "left_hub", "0x73"]]
    assert "part HUB has two options that give the same instance name" in problem(lambda declaration: hub(declaration)["options"].extend(same_name))
    assert name_token("left arm") == "left_arm"

    # YAML reads the tag of Norwegian as false, also in the label of a part and of its options
    assert "an option of HUB has the language False" in problem(lambda declaration: hub(declaration)["options"][0][0].update({False: "første hub"}))
    assert "the label of part PORT has the language False" in problem(lambda declaration: port(declaration)["label"].update({False: "port"}))


def test_the_arguments_of_an_instance_fit_its_constructor():
    """The keyword of an argument is its name in lowercase, and the app gives no other argument."""

    class Sensor:
        def __init__(self, pin: int, hub_port: object = None, *, name: str = "sensor"):
            pass

    class Open:
        def __init__(self, **options):
            pass

    assert constructor_problem(Sensor, {"PIN": {"kind": "number"}, "HUB_PORT": {"kind": "composite", "optional": True}}) is None
    assert constructor_problem(Sensor, {"PIN": {"kind": "number"}, "NAME": {"kind": "text", "optional": True}}) is None
    assert "has no parameter ['port']" in constructor_problem(Sensor, {"PIN": {"kind": "number"}, "PORT": {"kind": "number"}})
    assert "the parameter pin of Sensor has no default" in constructor_problem(Sensor, {"PIN": {"kind": "number", "optional": True}})
    assert "needs ['pin'], which no argument of the instance gives" in constructor_problem(Sensor, {"NAME": {"kind": "text"}})
    assert constructor_problem(Open, {"PIN": {"kind": "number"}}) is None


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
