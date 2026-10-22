# Blocks engine

Everything the Arduino blocks editor needs besides Blockly itself lives in this library, so the generator and the blocks it generates for are always versioned together. App Lab bundles Blockly and loads the rest from the installed library: this package's JavaScript, and the `blocks.yaml` declarations found next to the Python they describe.

## What App Lab loads

| What | Where | Role |
|---|---|---|
| `index.js` and the modules next to it | this package | The engine: registers the blocks, generates `main.py` from a workspace, builds the palette. Plain ES modules, no bundler, no dependency besides Blockly. |
| `blocks.yaml` | anywhere in the library, next to the Python it describes (`app_bricks/<brick>/`, `app_utils/`), and in third-party brick packages | A declaration of blocks: shape, label, arguments and the Python template of each. See "Declaring blocks". |

Discovery is a file scan, no Python runs: every `blocks.yaml` under the installed `arduino` package (and under any third-party package that ships one) is parsed and tagged with the Python module of its folder, `arduino/app_bricks/motor/blocks.yaml` gives `arduino.app_bricks.motor`. The module is where the declared names are imported from in the generated program. Nothing is pre-generated: a newly installed brick is in the palette on the next scan.

## The engine's contract

```js
import {install, generateProgram} from '<library>/arduino/app_blocks/index.js';

const {toolbox, blockTypes} = install(Blockly, python, declarations);  // once per page
const workspace = Blockly.inject(div, {toolbox, renderer: 'zelos', ...});
const code = generateProgram(Blockly, python, workspace);               // on every change
```

`Blockly` is the UMD global of `blockly.min.js` (core, built-in blocks, English messages) and `python` the global of `python_compressed.js`; both come from the Blockly npm package and are the host's to bundle. `declarations` is the array of parsed `blocks.yaml` files, each with its `module`. `generateProgram` returns the complete `main.py` as a string.

The blocks that need logic beyond a template (the program shell, events, control flow, the timer, one operator) are code in `blocks/` and `generators/`; every other block is data.

## Declaring blocks

A `blocks.yaml` declares the instance the generated program creates, or the names it imports, the palette category, and one entry per block:

```yaml
instance: robot = Robot()        # Robot is imported from the module the file sits in
category: Movement
colour: "#FF4FA7"
requires_start: false            # true when the brick must be started by App.run() before any block runs
blocks:
  robot_move:
    kind: statement              # statement | reporter | boolean
    message: "move %DIRECTION for %VALUE %UNIT"
    tooltip: Move straight for an amount, then continue.
    args:
      DIRECTION: {dropdown: [["forward ↑", forward], ["back ↓", back]]}
      VALUE: {number: 10}
      UNIT: {dropdown: [[rotations, rotations], [degrees, degrees], [seconds, seconds], [cm, cm], [in, inches]]}
    python: "{{instance}}.move({{DIRECTION}}, {{VALUE}}, {{UNIT}})"
```

- `instance` is the line that creates the brick, with no constructor arguments; configuration is done by blocks. `names: [Leds]` imports names from the module instead, for blocks that call static helpers.
- `kind`: a `statement` connects above and below, a `reporter` returns a number, a `boolean` a condition.
- `message` is the label; `%NAME` marks an argument, `%%` a literal percent sign.
- Arguments: `dropdown` is a list of `[label, value]`, or `[label, value, code]` when the Python to emit is not the quoted value (the LED colours emit `1, 0, 0`); `number` and `boolean` are sockets, the number is the default shown in the palette and used when the socket is empty; `text` is a text field.
- `python` is the template: `{{instance}}` is the instance name, `{{ARG}}` the quoted dropdown value, the code plugged into the socket, or the field text. Keep it to one line by giving the brick a method with the block's shape, `WaveGenerator.play_note(note, seconds)` exists for that reason.
- A block may set its own `category` and `imports` (`[time]`, or a full import line). `requires_start` makes the engine avoid running the brick's blocks before `App.run()` has started it.
- `anchors` is reserved for YAML anchors that keep repeated option lists short; a reader must ignore it.

The declaration format is checked by the tests in `blockly/` of the repository: every declared block must load, have a generator and be in the palette, and the generated programs must call methods the bricks really have.
