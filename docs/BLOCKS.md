# Blocks

A brick can be used from the blocks editor of Arduino App Lab. To make this possible, the brick declares its blocks in a `blocks.yaml` file next to its Python code. The file is plain data: each block has a shape, a label and the one line of Python that it stands for. The editor finds the file in the installed library and generates the app. The brick adds no other code.

Control flow, operators and variables belong to the editor and are not declared. The events and the timer that every app has belong to the framework, see [The framework file](#the-framework-file).

## Add blocks to a brick

1. Create `blocks.yaml` in the folder of the brick, next to its `__init__.py`.
2. Declare the instance that the blocks act on, under `instances`.
3. Declare one block for each method that you want to offer.
4. Run the checks, see [Check a declaration](#check-a-declaration).

This is a complete file with one block of the Wave Generator brick:

```yaml
version: 1
instances:
  wave_generator:
    class: WaveGenerator
category: Sound
blocks:
  sound_beep_for:
    kind: statement
    message: "play beep %NOTE for %DURATION seconds"
    tooltip: Play a note, given as a MIDI number, for a time.
    args:
      NOTE: {kind: number, value: 60}
      DURATION: {kind: number, value: 0.2}
    python: "{{wave_generator}}.play_note({{NOTE}}, {{DURATION}})"
```

With its default values, this block generates `wave_generator.play_note(60, 0.2)`. The generated app imports `WaveGenerator` from the module of the folder, `arduino.app_bricks.wave_generator`, and creates the instance once with `wave_generator = WaveGenerator()`.

## The file

| Key | Required | Meaning |
|---|---|---|
| `version` | yes | The version of the format. It is `1`. |
| `instances` | yes | The instances that the blocks act on, by name. |
| `category` | yes | The palette category of the blocks, or a category and its sub-category, see [Categories](#categories). |
| `blocks` | yes | The blocks, by block type. |
| `additional_imports` | no | Module names or import lines that every block needs. The classes of the instances are imported without it. |

## Instances

The key of an entry of `instances` is the name of the instance. It is the variable in the generated app, and a template refers to it as `{{name}}`. Derive it from the name of the brick: `wave_generator` for `WaveGenerator`, or a short form such as `vod` for `VideoObjectDetection`. It is in lowercase and must be unique in the library.

| Key | Required | Meaning |
|---|---|---|
| `class` | yes | The class, imported from the module of the folder. |
| `static` | no | `true` means that nothing is created and the class is used as it is. Use it for a class with static methods. |

The app creates an instance with no constructor arguments, and `App.run()` starts it. Configuration is done by blocks.

A file with several classes declares one entry for each. The classes of this example are not in the library:

```yaml
instances:
  distance:
    class: ModulinoDistance
  buttons:
    class: ModulinoButtons
```

## Categories

The `category` of a file is the palette category of its blocks. A name that the editor has, such as `Events` or `Sensors`, adds the blocks to that category. Any other name makes a new category. The editor chooses the colour and the order.

A `/` puts the blocks in a sub-category. This is the Camera sub-category of Sensors:

```yaml
category: Sensors/Camera
```

The rules:

- **Two levels.** A category can have sub-categories. A sub-category cannot.
- **Names.** A name is not empty and has no `/`. There is no space next to the `/`.
- **Shared.** Bricks that name the same category, or the same sub-category, share it.
- **Blocks and sub-categories.** A category can have both. The editor shows the blocks first, then the sub-categories.
- **Colour.** A sub-category has the colour of its category.

A block can have its own `category`, in place of the category of the file. It is complete, not relative to the file. The Motor brick has `category: Motors` for the file, and puts its less common blocks in a sub-category:

```yaml
motor_set_acceleration:
  kind: statement
  category: Motors/More
```

## Blocks

The key of a block is its type, in lowercase with underscores, such as `sound_beep_for`. A type must be unique in the library.

| Key | Required | Meaning |
|---|---|---|
| `kind` | yes | The shape of the block: `statement`, `expression`, `boolean` or `event`. |
| `message` | yes | The label. `%NAME` marks the place of an argument and `%%` is a percent sign. It can have translations, see [Translations](#translations). |
| `python` | yes | The template: one line of Python. |
| `args` | no | The arguments, by name. The label and `args` must have the same names. |
| `tooltip` | no | The help text of the block. It can have translations. |
| `category` | no | A category for this block, in place of the category of the file, see [Categories](#categories). |
| `inline` | no | `true` keeps the sockets on one line. |
| `additional_imports` | no | Module names or import lines that this block needs. |
| `output` | no | For an expression only: what it returns, `number`, `text` or `any`. The default is `number`. |
| `values` | no | For an event only: the values that the event gives to its stack, see [Values of an event](#values-of-an-event). |

| Kind | Shape | Template |
|---|---|---|
| `statement` | Connects to the blocks above and below. | A statement. |
| `expression` | Returns a value. | An expression. |
| `boolean` | Returns true or false. | A condition. |
| `event` | Starts a stack of blocks. | A decorator, see [Events](#events). |

In a template, a name in lowercase such as `{{wave_generator}}` is an instance of the file, and a name in uppercase such as `{{NOTE}}` is an argument.

Keep the template to one call. If a block needs more than one line, add a method with the shape of the block to the brick. `WaveGenerator.play_note(note, seconds)` exists for this reason. The logic stays in tested Python and the generated app stays easy to read.

## Arguments

The name of an argument is in uppercase. Each argument has a `kind`:

| Kind | On the block | Python generated |
|---|---|---|
| `dropdown` | A menu of `options`. | The value of the selected option, in quotes. |
| `number` | A socket for a number. | The code in the socket. |
| `string` | A socket for a text. | The code in the socket. |
| `boolean` | A socket for a condition. | The code in the socket. |
| `text` | A text field on the block. | The text, in quotes. |

An argument can also have these keys:

| Key | Meaning |
|---|---|
| `value` | The default of the argument. |
| `options` | The choices of a dropdown, see [Dropdowns](#dropdowns). A dropdown must have it. |
| `multiple` | `true` lets a dropdown select several options, see [Several options](#several-options). |
| `required` | `false` leaves an empty argument out of the call, see [Arguments that are not required](#arguments-that-are-not-required). The default is `true`. |

The meaning of `value` follows the kind:

- **Socket.** The value generated when the socket is empty. A number or a text socket also shows it at first. Without `value`, an empty socket generates `0`, `""` or `False`.
- **Dropdown.** The value of the option selected at first, not its label. Without `value`, it is the first option.
- **Text field.** The text that the field starts with.

### Dropdowns

`options` is a list of `[label, value]`. The block shows the label, and the value is generated in quotes: `[cm, cm]` generates `"cm"`.

Add a third element when the Python must not be the quoted value: `[exactly at, "=", "=="]` generates `==`.

Quote a label or a value that YAML can read as something else, such as `"on"` or `"%"`.

A label can have translations: `[{en: forward, it: avanti}, forward]`. The value has one form.

### Several options

With `multiple: true`, the user can select several options, and `value` is a list such as `[A, B]`.

The Python generated is the value alone when one option is selected, `"A"`, and a list when several are, `["A", "B"]`. The method of the brick must accept both.

The list follows the order of the options, not the order in which the user selected them. For an ordered choice, such as a left port and a right port, use one dropdown for each position.

### Arguments that are not required

An argument is required by default: it is always in the generated call.

With `required: false`, an argument that is empty is left out of the call, so the default of the Python method applies. Empty means no option selected, nothing in the socket, or no text. Two rules apply:

- The template must pass the argument by keyword, after the positional arguments.
- A dropdown must also have `multiple: true`, because a dropdown that selects one option always has a value.

This block is an example, it is not in the library:

```yaml
blocks:
  sound_play:
    kind: statement
    message: "play note %NOTE for %DURATION seconds"
    args:
      NOTE: {kind: number, value: 60}
      DURATION: {kind: number, required: false}
    python: "{{wave_generator}}.play_note({{NOTE}}, seconds={{DURATION}})"
```

This block generates `wave_generator.play_note(60)` when the duration is empty, and `wave_generator.play_note(60, seconds=2)` when it holds `2`.

Without `value`, an argument that is not required starts empty. With `value`, it starts with that default, and the user can remove it. A `boolean` that is not required cannot have a `value`, because its socket always starts empty.

## Events

An `event` block starts a stack of blocks. The stack becomes a function, and the `python` of the block is the decorator of that function, written with its `@`. The decorator registers the function, and the brick runs it. The function has the name of the block type.

This is the event of the Keyword Spotting brick:

```yaml
instances:
  keyword_spotting:
    class: KeywordSpotting
blocks:
  keyword_spotting_when_detected:
    kind: event
    message: "when I hear %KEYWORD"
    args:
      KEYWORD: {kind: text, value: hey_arduino}
    python: "@{{keyword_spotting}}.on_detect({{KEYWORD}}, wait=False)"
```

With a stack below it, the block generates:

```python
@keyword_spotting.on_detect("hey_arduino", wait=False)
def keyword_spotting_when_detected():
    ...
```

The method of the brick must work as a decorator, and it must accept several functions, because the user can add several stacks with the same event. An event made with `brick.event()` does both, and the framework runs each function in its own thread. See `KeywordSpotting.on_detect` for an example.

A stack can run for long, or never end. If the method of the brick can wait for its functions, the block must ask it not to wait, as `wait=False` does here. Otherwise a stack with an endless loop pauses the brick for good.

A brick declares only the events of its own device. The framework declares the events that every app has: "when app starts", "when timer", "when condition" and "when I receive". To run a stack on a reading of a brick, the user puts a `boolean` block of the brick in "when condition".

### Values of an event

An event can give values to its stack, such as the text of a code that the camera saw. Declare them in `values`, a list, in the order in which the brick gives them. This block is an example, it is not in the library:

```yaml
blocks:
  code_scanner_when_detected:
    kind: event
    message: "when I see a code %CODE"
    values:
      - {name: CODE, output: text}
    python: "@{{code_scanner}}.on_detect"
```

| Key | Required | Meaning |
|---|---|---|
| `name` | yes | The name of the value, in uppercase. The label places it with `%NAME`, as it places an argument. |
| `output` | no | What the value is: `number`, `text` or `any`. The default is `number`. |
| `label` | no | The text on the block of the value. The default is the name in lowercase. It can have translations. |

The editor shows each value as a small block inside the event block. The user drags it into the stack, and the function of the stack takes every value as a parameter, with its name in lowercase:

```python
@code_scanner.on_detect
def code_scanner_when_detected(code):
    if code == "open":
        ...
```

A stack that uses no value becomes a function without parameters. So the method of the brick must accept a function that takes every value, and a function that takes none. An event made with `brick.event(values=[...])` accepts both.

A value is what the event found. What decides when the stack runs, such as a label or a threshold, is an argument of the block, and goes in the decorator.

## Translations

A text that the user reads is a plain string, or its translations by language:

```yaml
message:
  en: "move %DIRECTION for %VALUE %UNIT"
  it: "muovi %DIRECTION per %VALUE %UNIT"
  de: "fahre %VALUE %UNIT %DIRECTION"
```

These texts can have translations:

- The `message` and the `tooltip` of a block.
- The label of a dropdown option.
- The `label` of a value of an event.

The rest of a file has one form. The editor translates each name of a `category` that it has, and shows any other name as it is written. A default `value` is data, not a label. The `python` and the values of the options are the same in every language, so the generated app is the same too.

The rules:

- **Language tags.** A key is a language in two lowercase letters, such as `it`, with an optional region in uppercase, such as `pt-BR`. Use the language alone, unless two regions need different texts.
- **English is required.** `en` is the text shown when a language is missing. A plain string is the English text.
- **The text that is shown.** The editor takes the first that exists: the tag of the user, then its language alone, then `en`. For a user with `pt-BR`, the order is `pt-BR`, `pt`, `en`.
- **Same arguments.** Each translation of a `message` names the same arguments. Their order can change, as in the German text above.
- **Quotes.** Put the tag `no` in quotes, because YAML reads it as false.

## The framework file

The framework has its own declaration, [src/arduino/app_utils/blocks.framework.yaml](../src/arduino/app_utils/blocks.framework.yaml). It has the format of a `blocks.yaml`, plus an `app` section that tells the editor how to turn the blocks into an app: the entry point, the statements that stop the app, and the event that runs when the app starts. It also declares the blocks that every app has.

A brick cannot declare the `app` section. The editor uses the first `blocks.framework.yaml` that it finds and ignores any other one, so the editor must scan this library before any other brick.

## Check a declaration

The format is defined by a JSON Schema, [tests/arduino/blocks.schema.json](../tests/arduino/blocks.schema.json). This command checks every `blocks.yaml` of the library:

```sh
task test:bricks -- tests/arduino/test_blocks_declarations.py
```

The test validates each file, and the framework file, against the schema. It also checks the rules that a schema cannot express:

- The label of a block names its `args` and its `values`, and nothing else, in each of its translations.
- A language tag is a text, not a word that YAML reads as true or false.
- A template uses only the arguments of its block and the instances of its file. It does not use a value.
- An argument that is not required is passed by keyword, after the positional arguments.
- A block type and an instance name are declared once in the library.
- Every instance is used by a block.
