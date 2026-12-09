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
| `args` | no | The arguments of the constructor, see [Arguments of an instance](#arguments-of-an-instance). |

Without `args`, the app creates an instance with no constructor arguments. `App.run()` starts it. Configuration is done by blocks.

A file with several classes declares one entry for each. The classes of this example are not in the library:

```yaml
instances:
  distance:
    class: ModulinoDistance
  buttons:
    class: ModulinoButtons
```

### Arguments of an instance

An instance can take arguments in its constructor, such as the port that a sensor is on. Declare them in `args` of the instance, with the syntax of the [arguments](#arguments) of a block. The user sets them on the blocks of the instance. This brick is an example, it is not in the library:

```yaml
instances:
  sensor:
    class: Sensor
    args:
      PORT:
        kind: dropdown
        optional: true
        options:
          - [port 1, "1", "1"]
          - [port 2, "2", "2"]
blocks:
  sensor_read:
    kind: expression
    message: "sensor %PORT in %UNIT"
    args:
      UNIT: {kind: dropdown, options: [[cm, cm], [inches, inches]]}
    python: "{{sensor}}.read({{UNIT}})"
```

A block with no port selected uses the first instance below, and a block with "port 1" uses the second:

```python
sensor = Sensor()
sensor_1 = Sensor(port=1)
```

The rules:

- **Plain values.** An argument is a `dropdown` that selects one option, a `number`, a `text` or a `composite`. The user selects or types the value on the block. A `number` is a field here, not a socket, so an argument never holds a variable.
- **Typed numbers.** A typed number is shown and generated in decimal: `0x6A` becomes `106`, also in the name of the variable. For a value that reads better in another form, such as an I2C address, use a `dropdown` with the Python as third element: `[0x6A, "0x6A", "0x6A"]`.
- **On every block.** The label of each block whose template names the instance has `%NAME` for each argument. The block does not declare the argument in its own `args`, and no argument or value of the block can have its name.
- **One instance for each value.** Blocks with the same values use the same instance. A different value creates another instance. An empty argument counts as a value, so a block with a port and a block without one use two instances. Set the same value on every block of one device.
- **Keyword.** The argument is passed by keyword, which is its name in lowercase: `PORT` gives `port=`. The constructor must have that parameter.
- **Name of the variable.** It is the name of the instance, then the value of each argument, as in `sensor_1`. A character that does not fit in a Python name becomes `_`, so the text `left arm` gives `sensor_left_arm`. If two values give the same name, the editor adds a number. It does the same when a variable or a function of the user has the name, so the name of the user stays as it is.
- **Optional.** With `optional: true`, an empty argument is left out, and the variable keeps the plain name of the instance. The parameter must have a default.
- **Other parameters.** The app gives only these arguments, so every other parameter of the constructor must have a default.
- **Static.** An instance with `static: true` has no `args`.

A [composite](#composite) joins several values into one argument. A sensor on port 3 of a hub can then be `sensor_0x70_3 = Sensor(hub_port=Hub(0x70).port(3))`.

Use an argument for what says which device the instance is, such as a port or an address. For a setting that can change while the app runs, such as a speed, a method of the brick and a block that calls it are the better fit.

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
| `composite` | One field, with a picker that has a row for each part. | The `python` of the composite, see [Composite](#composite). |

An argument can also have these keys:

| Key | Meaning |
|---|---|
| `value` | The default of the argument. |
| `options` | The choices of a dropdown, see [Dropdowns](#dropdowns). A dropdown must have it. |
| `multiple` | `true` lets a dropdown select several options, see [Several options](#several-options). |
| `optional` | `true` leaves an empty argument out of the call, see [Optional arguments](#optional-arguments). |
| `parts`, `python` | For a composite only, see [Composite](#composite). |
| `additional_imports` | Module names or import lines that the Python of this argument needs. They are used only when the argument is in the call. |

The meaning of `value` follows the kind:

- **Socket.** The value generated when the socket is empty. A number or a text socket also shows it at first. Without `value`, an empty socket generates `0`, `""` or `False`.
- **Dropdown.** The value of the option selected at first, not its label. Without `value`, it is the first option, or no option when the dropdown is optional.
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

### Optional arguments

An argument is always in the generated call, unless it is optional.

With `optional: true`, an argument that is empty is left out of the call, so the default of the Python method applies. Empty means no option selected, nothing in the socket, no text, or a composite with no part set. An empty dropdown, text field or composite shows a word of the editor, such as "default". Two rules apply:

- The template must pass the argument by keyword, after the positional arguments.
- An optional dropdown has one more entry in its menu, for the empty state. So no option can have an empty value.

This block is an example, it is not in the library:

```yaml
blocks:
  sound_play:
    kind: statement
    message: "play note %NOTE for %DURATION seconds"
    args:
      NOTE: {kind: number, value: 60}
      DURATION: {kind: number, optional: true}
    python: "{{wave_generator}}.play_note({{NOTE}}, seconds={{DURATION}})"
```

This block generates `wave_generator.play_note(60)` when the duration is empty, and `wave_generator.play_note(60, seconds=2)` when it holds `2`.

Without `value`, an optional argument starts empty. With `value`, it starts with that default, and the user can remove it. An optional `boolean` cannot have a `value`, because its socket always starts empty.

### Composite

A `composite` is one value made of parts, such as a colour made of three numbers. The block shows one field. Its picker has a row for each part, and the `python` of the composite joins the parts into one expression. This block is an example, it is not in the library:

```yaml
blocks:
  light_set:
    kind: statement
    message: "set light to %COLOR"
    args:
      COLOR:
        kind: composite
        parts:
          RED: {kind: number, value: 255}
          GREEN: {kind: number, value: 0}
          BLUE: {kind: number, value: 0}
        python: "Color({{RED}}, {{GREEN}}, {{BLUE}})"
        additional_imports: ["from arduino.app_bricks.light import Color"]
    python: "{{light}}.set({{COLOR}})"
```

With its default values, this block generates `light.set(Color(255, 0, 0))`, and the app imports `Color`.

| Key | Required | Meaning |
|---|---|---|
| `parts` | yes | The parts, by name. The name of a part is in uppercase. |
| `python` | yes | The expression that joins the parts. `{{NAME}}` is the Python of a part. It must use every part. |

A part has a `kind`, and can have a `value`, `options` and a `label`. The first three have the meaning that they have for an argument:

| Kind | In the picker | Python generated |
|---|---|---|
| `dropdown` | A menu of `options`. | The value of the selected option, in quotes, or its third element. |
| `number` | A number that the user types. | The number. |
| `text` | A text that the user types. | The text, in quotes. |

The rules:

- **Plain values.** A part is never a socket, so it cannot hold a variable. When a part must accept a variable, use separate arguments and join them in the template of the block.
- **Caption.** The picker shows a caption next to each part, and the block shows it before the value of a typed part. The caption is the `label` of the part, which can have translations: `PORT: {kind: number, label: {en: port, it: porta}}`. Without a `label`, it is the name of the part in lowercase, with a space for each `_`.
- **One level.** A part is not a composite, and it is not optional.
- **Empty.** With `optional: true`, the whole composite can be empty. It is then left out of the call.
- **Value.** A composite has no `value`. It starts empty when it is optional, and with the default of each part when it is not.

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
- The label of a dropdown option, in an argument of a block or of an instance, and in a part of a composite.
- The `label` of a part of a composite.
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

- The label of a block names its `args`, its `values` and the arguments of the instances that its template names, and nothing else, in each of its translations.
- A language tag is a text, not a word that YAML reads as true or false.
- A template uses only the arguments of its block and the instances of its file. It does not use a value.
- An optional argument is passed by keyword, after the positional arguments.
- The `python` of a composite uses its parts, each one and nothing else.
- The arguments of an instance fit the constructor of its class, and two of their options do not give the same instance name.
- A block type and an instance name are declared once in the library.
- Every instance is used by a block.
