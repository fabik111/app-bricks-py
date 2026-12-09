# Blocks for Arduino App Lab

> **Temporary folder, remove before merging.** It is here only to test the blocks that the bricks declare. See "Remove before merging" at the end.

Block programming for App Lab apps: a Blockly editor whose blocks are declared by the bricks, and a Python generator that turns a workspace into the `python/main.py` of an app written with Arduino Bricks.

This folder stands for what the App Lab team will add to App Lab's own codebase: the editor and its engine. It is not part of the wheel and does not belong to the bricks library; it is here only for testing, so the `blocks.yaml` declarations can be tried against a real editor. The bricks library contributes only data: a `blocks.yaml` next to the Python it describes (a brick, or `app_utils` for the board LED), which the editor discovers by scanning the library, sources today and the wheel file later, with no Python interpreter involved.

## What is here

| Path | Content |
|---|---|
| `src/blocks/`, `src/generators/` | The blocks that need logic beyond a template and their Python generators: control and operators, and the setup and `loop()` shape of the app start event. |
| `src/declared.js` | Turns the `blocks.yaml` declarations found in the library into block definitions, generators and palette entries. |
| `src/fields/multiple_dropdown.js` | A Blockly field plugin for the dropdowns declared with `multiple: true`: its value is a list, and its picker lays the options out in two columns with a MULTIPLE and an ALL button. |
| `src/fields/composite.js` | A Blockly field plugin for the arguments of kind `composite`: its value is an object with the value of each part, and its picker has a row for each part. |
| `src/fields/typed.js` | A Blockly field plugin for a value that the user types: the number argument of an instance, and an optional text. |
| `src/texts.js` | Checks the translations of the declared texts in every language, and gives the declarations with plain strings in the language of the user. |
| `src/program.js` | Assembles the generated code into a complete `main.py`. |
| `src/toolbox.js` | The palette: the editor categories, with the declared ones merged. A declared category such as `Motors/More` becomes a sub-category, after the blocks of its category. The categories, and the sub-categories of a category, are in alphabetical order. |
| `editor/index.html` | The editor page: workspace, live Python preview, save and load of the workspace JSON, download of `main.py`. |
| `tests/` | Node tests: each `fixtures/<name>.workspace.json` must generate `fixtures/<name>.expected.py`, and the declarations, the generators and the palette must be consistent. |
| `tools/` | `declarations.mjs` scans the library for `blocks.yaml` files, `serve.mjs` serves the editor and `/api/blocks`. |

## Values of an event

An event block can give values to its stack, such as the text of a code, see "Values of an event" in `docs/BLOCKS.md`. Each value is a small block inside the event block. Drag it into the stack: the editor puts a new one in its place. The function of the stack then takes the values as parameters. A value outside a stack of its event is disabled, with a warning. The code is in `src/values.js`.

No brick of the library has an event with values yet. To try them, the editor also loads `demo/code_scanner/blocks.yaml`, a brick that does not exist. Its two events, "when I see a code" and "when I see ... with confidence at x y", and its "look" block are in the Camera sub-category of Sensors.

## Arguments of an instance, composites and empty fields

An instance can have constructor arguments, an argument can be a composite made of parts, and an optional field can be empty, see "Arguments of an instance", "Composite" and "Optional arguments" in `docs/BLOCKS.md`.

- **Instances.** The generator keeps a map from the Python of an instance line to its variable, so blocks with the same values share one instance. An instance does not take the name of a variable or a function of the user: it gets a number, as in `robot_2 = Robot()`, and the name of the user stays as it is. The code is in `src/program.js`.
- **Empty fields.** An empty optional dropdown, text field or composite shows the word "default". The word belongs to the editor, it is in `src/texts.js`. An optional dropdown gets one more entry for it, with an empty value.
- **Composite picker.** An optional composite has a "default" button that empties it. While it is empty, the rows show the defaults of the parts, dimmed, and a change in a row sets the field.

No brick of the library has these yet. To try them, the editor loads `demo/sensor_hub/blocks.yaml`, a brick that does not exist. Its blocks are in the Hub sub-category of Sensors: a distance sensor with an optional hub port, which is a composite of a hub and a port, a light with a typed pin, and a colour made of three numbers.

## Translations

A text of a declaration can have translations, see "Translations" in `docs/BLOCKS.md`. The editor shows the brick blocks in the language of the browser, or in the one of the menu next to the buttons, which reloads the page with `?lang=`. The blocks of the editor and of Blockly stay in English here. The code is in `src/texts.js`.

No brick of the library has translations yet. The demo bricks have them in Italian, and the code scanner partly in German, so German shows the fallback to English.

## Run it

```sh
cd blockly
npm install
npm test            # generator tests
npm run serve       # editor at http://localhost:8765/editor/
```

The generated programs are also checked from the Python side: `tests/arduino/blockly/test_generated_programs.py` (run by `task test:bricks`) parses every `expected.py`, resolves its imports and checks each brick call against the brick's real signature, so a generator that calls a method the brick does not have, or with the wrong arguments, fails the test suite.

## Design

### Where the blocks run

An App Lab app is a program that runs on the board. So blocks become the app's `main.py`, generated on every change by the editor. The alternative, running the blocks in the browser and sending one command per block over a socket, is not pursued here.

### The generated program

A workspace generates one readable `main.py` that a user could have written by hand:

```python
# Generated by the Arduino blocks editor, do not edit
from arduino.app_bricks.robot import Robot
from arduino.app_utils import App

robot = Robot()


@App.on_start
def when_app_starts():
    robot.set_speed(50)
    while True:
        robot.move("forward", 3, "rotations")
        robot.steer(100, 1, "rotations")


App.run()
```

The rules:

- Each brick a block needs is imported once and instantiated once at the top, with a fixed instance name (`motor`, `robot`, `wave_generator`) and no constructor arguments: configuration is done by blocks (`set movement motors to`, `set movement speed to`). An instance that declares constructor arguments is created once for each different set of values, with the values in its name (`sensor_1 = Sensor(port=1)`).
- A stack function declares `global` for the variables it assigns, so every stack shares the program's variables.
- A `when app starts` stack is a function. When it is the only event block in the workspace and ends with `forever`, the blocks before `forever` become top-level setup and the `forever` body becomes `loop()`, run by `App.run(user_loop=loop)`. That is the idiomatic App Lab app. The setup runs before `App.run()` starts the bricks, so when it contains a block that uses an instance of a brick, which is not started yet, the app takes the event shape below instead.
- In every other case, each event stack is a function under the decorator that its event block declares: `@App.on_start`, `@App.on_timer(5)`, `@App.on_condition(lambda: count > 10)`, `@App.on_message("stop")`, with `App.broadcast("stop")`, `App.timer()` and `App.stop()` as the matching statements. `App.run()` starts the bricks and then runs the events. `forever` is `while True`.
- Indentation is four spaces. Enum arguments are string literals that match the block's menu text in lower case, so `motor.run("A", "clockwise", 1, "rotations")` reads like the block. Several ports are a list, `motor.run(["A", "B"], ...)`.

### Block naming

Block types are named by Arduino domain: `motor_run`, `robot_move`, `sound_beep_for`, `when_app_starts`, `control_forever`. Control, operators, variables and lists use Blockly's built-in blocks and its Python generator wherever one exists (`controls_if`, `controls_repeat_ext`, `logic_compare`, `math_arithmetic`, `variables_set`...). The blocks with no Blockly equivalent are custom: `control_forever`, `control_wait`, `control_wait_until`, `control_stop`.

### Bricks and blocks

- New bricks: `motor` drives motors by port, one or a group, `robot` drives a two-wheeled robot as a whole with high-level commands. Both wrap the MCU through the Bridge, see their READMEs for the sketch contract. They exist because no brick drives motors today.
- Existing bricks with block support: `WaveGenerator` backs the Sound blocks, through a `play_note` method added for them, `Leds` backs the Power Button light.
- Existing bricks without block support: everything else in the library (AI, cloud, storage, UI bricks). They are not in the palette.

### Declaring blocks

The `blocks.yaml` format is described in [docs/BLOCKS.md](../docs/BLOCKS.md). Here, `tools/declarations.mjs` does the scan over the library sources and `serve.mjs` serves the result at `/api/blocks`.

How an app runs is declared by the framework, in the `app` section of `src/arduino/app_utils/blocks.framework.yaml`, with the events and the timer that every app has. The scan returns the first framework file before the bricks, and the engine ignores any other one. Without a framework file the engine cannot generate an app.

The blocks that need logic beyond a template (control flow, operators, variables) are code in `src/`, not declarations, because they belong to the editor. The setup and `loop()` split, the control flow and the variables are generic Python and stay in the engine.

### Hardware assumptions

The motor and robot bricks talk to the MCU sketch over the Bridge. The sketch contracts (function names and arguments) are in their READMEs. No sketch is shipped here: it is out of scope and will be written by a third party against an interface still to be defined, so the contracts are stand-ins.

## Remove before merging

This folder must not be merged. Before the PR is merged, remove:

- The `blockly/` folder.
- `tests/arduino/blockly/`, the Python test that reads the fixtures of this folder.
- The `blockly/node_modules/` entry in `.gitignore`.
- The `blockly/tests/fixtures/**` entry in `REUSE.toml`.
