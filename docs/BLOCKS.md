# Blocks

A brick can be used from the blocks editor of Arduino App Lab. To make this possible, the brick declares its blocks in a `blocks.yaml` file next to its Python code. The file is plain data: each block has a shape, a label and the one line of Python that it stands for. The editor finds the file in the installed library and generates the program. The brick adds no other code.

Blocks that do not belong to a brick, such as control flow, operators and variables, belong to the editor and are not declared here.

## Add blocks to a brick

1. Create `blocks.yaml` in the folder of the brick, next to its `__init__.py`.
2. Declare the instance that the blocks act on.
3. Declare one block for each method that you want to offer.
4. Run the checks, see [Check a declaration](#check-a-declaration).

This is a complete file with one block of the Wave Generator brick:

```yaml
version: 1
instance:
  name: wave_generator
  class: WaveGenerator
  requires_start: true
category: Sound
colour: "#CF63CF"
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

With its default values, this block generates `wave_generator.play_note(60, 0.2)`. The generated program imports `WaveGenerator` from the module of the folder, `arduino.app_bricks.wave_generator`, and creates the instance once with `wave_generator = WaveGenerator()`.

## The file

| Key | Required | Meaning |
|---|---|---|
| `version` | yes | The version of the format. It is `1`. |
| `instance` | one of the two | The instance that the blocks act on, for a file with one class. |
| `instances` | one of the two | The instances by name, for a file with several classes. |
| `category` | yes | The palette category of the blocks. |
| `blocks` | yes | The blocks, by block type. |
| `colour` | no | The colour of the blocks, as `"#RRGGBB"`. It is a hint that the editor can ignore. |
| `imports` | no | Module names or import lines that every block needs. |

## Instances

| Key | Required | Meaning |
|---|---|---|
| `name` | yes | The variable in the generated program. A template refers to it as `{{name}}`. It is in lowercase and must be unique in the library. |
| `class` | yes | The class, imported from the module of the folder. |
| `static` | no | `true` means that nothing is created and the class is used as it is. Use it for a class with static methods. |
| `requires_start` | no | `true` means that `App.run()` must start the instance before a block uses it. |

The program creates an instance with no constructor arguments. Configuration is done by blocks.

A file with several classes uses `instances` in place of `instance`. The key of each entry is the name of the instance, so an entry has no `name` key. The classes of this example are not in the library:

```yaml
instances:
  distance:
    class: ModulinoDistance
  buttons:
    class: ModulinoButtons
```

## Blocks

The key of a block is its type, in lowercase with underscores, such as `sound_beep_for`. A type must be unique in the library.

| Key | Required | Meaning |
|---|---|---|
| `kind` | yes | The shape of the block: `statement`, `expression`, `boolean` or `event`. |
| `message` | yes | The label. `%NAME` marks the place of an argument and `%%` is a percent sign. |
| `python` | yes | The template: one line of Python. An event with a `decorator` does not have it. |
| `args` | no | The arguments, by name. The label and `args` must have the same names. |
| `tooltip` | no | The help text of the block. |
| `category` | no | A category for this block, in place of the category of the file. |
| `inline` | no | `true` keeps the sockets on one line. |
| `imports` | no | Module names or import lines that this block needs. |
| `output` | no | For an expression only: what it returns, `number`, `text` or `any`. The default is `number`. |
| `decorator` | no | For an event only, see [Events](#events). |
| `trigger` | no | For an event only, see [Events](#events). |

| Kind | Shape | Template |
|---|---|---|
| `statement` | Connects to the blocks above and below. | A statement. |
| `expression` | Returns a value. | An expression. |
| `boolean` | Returns true or false. | A condition. |
| `event` | Starts a stack of blocks. | A decorator or a condition, see [Events](#events). |

In a template, `{{name}}` in lowercase is an instance of the file and `{{NAME}}` in uppercase is an argument.

Keep the template to one call. If a block needs more than one line, add a method with the shape of the block to the brick. `WaveGenerator.play_note(note, seconds)` exists for this reason. The logic stays in tested Python and the generated program stays easy to read.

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

Without `value`, an argument that is not required starts empty. With `value`, it starts with that default, and the user can remove it.

## Events

An `event` block starts a stack of blocks. Declare it in one of two ways. The two blocks below are examples, they are not in the library.

**With `decorator`.** The value is the template of a decorator of the brick, without the `@`. The stack becomes a function, and the decorator registers it. Use this way when the brick has event decorators.

```yaml
blocks:
  robot_when_message:
    kind: event
    message: "when I receive %MESSAGE"
    args:
      MESSAGE: {kind: text, value: go}
    decorator: "{{robot}}.when_event({{MESSAGE}})"
```

**With `python`.** The template is a condition, and the stack runs each time the condition becomes true. With `trigger: changed`, the template is a reading, and the stack runs each time its value changes.

```yaml
blocks:
  distance_sensor_when_closer:
    kind: event
    message: "when %PORT is closer than %VALUE cm"
    args:
      PORT: {kind: dropdown, options: [[A, A], [B, B]]}
      VALUE: {kind: number, value: 8}
    python: '{{distance_sensor}}.distance({{PORT}}, "cm") < {{VALUE}}'
```

## Check a declaration

The format is defined by a JSON Schema, [src/arduino/app_utils/blocks.schema.json](../src/arduino/app_utils/blocks.schema.json). This command checks every `blocks.yaml` of the library:

```sh
task test:bricks -- tests/arduino/test_blocks_declarations.py
```

The test validates each file against the schema. It also checks the rules that a schema cannot express:

- The label of a block and its `args` have the same names.
- A template uses only the arguments of its block and the instances of its file.
- An argument that is not required is passed by keyword, after the positional arguments.
- A block type and an instance name are declared once in the library.
- Every instance is used by a block.
