# Arduino Apps Brick Library

The library is composed of configurable and reusable 'Bricks', based on optional infrastructure (executed via Docker Compose) and wrapping Python® code (to simplify code usage).

## What is a Brick?

A **Brick** is a modular, reusable building block that provides specific functionality for Arduino applications. Each Brick is self-contained with standardized configuration, consistent APIs, and optional Docker service definitions.

## Directory Structure

Every Brick must follow this standardized directory structure:

```
src/arduino/app_bricks/brick_name/
├── __init__.py                 # Required: Public API exports
├── brick_config.yaml          # Required: Brick metadata
├── brick_compose.yaml         # Optional: Docker services
├── README.md                  # Required: Documentation
├── blocks.yaml                # Optional: blocks for the App Lab blocks editor
├── [implementation_files.py]  # Brick logic
└── [assets]                   # Static resources
```

A brick that wants to be programmable with blocks declares them in `blocks.yaml`, plain data the blocks editor discovers in the installed library: the shape and label of each block and the one line of Python it stands for. The format is described under [Declaring blocks](#declaring-blocks).

Brick usage examples live in the [app-bricks-examples](https://github.com/arduino/app-bricks-examples) repository, under the `bricks/` folder.

## Declaring blocks

A brick opts into block programming by adding one file, `blocks.yaml`, next to its Python. Nothing else: no JavaScript, no registration, no generated manifest. The blocks editor finds the file by scanning the installed library (and any third-party brick package) for `blocks.yaml`, and tags each with the Python module of its folder: `arduino/app_bricks/motor/blocks.yaml` gives `arduino.app_bricks.motor`, `arduino/app_utils/blocks.yaml` gives `arduino.app_utils`. The module is where the declared names are imported from in the generated program. Nothing runs on the library side and nothing is pre-generated: a newly installed brick is in the palette on the next scan.

The file declares the instance its blocks act on, the palette category, and one entry per block: its shape, its label with the argument slots, the arguments, and the one line of Python it emits as a template. A block of the robot brick:

```yaml
version: 1                       # the version of the format
instance:                        # robot = Robot()
  name: robot                    # the name in the templates and in the generated program
  class: Robot                   # imported from the module the file sits in
category: Movement
colour: "#FF4FA7"
blocks:
  robot_move:
    kind: statement              # statement | expression | boolean | event
    message: "move %DIRECTION for %VALUE %UNIT"
    tooltip: Move straight for an amount, then continue.
    args:
      DIRECTION: {kind: dropdown, options: [["forward ↑", forward], ["back ↓", back]]}
      VALUE: {kind: number, value: 10}
      UNIT: {kind: dropdown, options: [[rotations, rotations], [degrees, degrees], [seconds, seconds], [cm, cm], [in, inches]]}
    python: "{{robot}}.move({{DIRECTION}}, {{VALUE}}, {{UNIT}})"
```

- `version` is the version of the format, `1` today. Keys added to the format later are optional and do not change it.
- `instance` is the instance the blocks act on: its `name`, which the templates use as `{{name}}` and the generated program as the variable, and its `class`, imported from the module of the file. It is created with no constructor arguments, `robot = Robot()`; configuration is done by blocks. A name must be unique in the library.
- `instances` replaces `instance` in a file with several classes of its module: the same entries by name, `distance: {class: ModulinoDistance}`. The templates name them the same way, `{{distance}}`, so a file that gains a second class changes only its declaration. A file declares `instance` or `instances`, not both.
- An instance can have `static: true`: nothing is created and the class is used as it is, for blocks that call static helpers, see the `blocks.yaml` of `app_utils`. With `requires_start: true` the editor avoids running its blocks before `App.run()` has started it (sound).
- `kind`: a `statement` connects above and below, an `expression` returns a number, or what `output` says (`text`, `any`), a `boolean` a condition, an `event` starts a stack.
- An `event` is declared in one of two ways. With `decorator`, the template of a decorator of the brick, without the `@`: the stack becomes a function the brick registers and runs, `@robot.button(1).when("pressed")`. This is the way for a brick that has event decorators. Without it, the `python` of the event is a condition, and the stack runs each time it turns true, through the robot's `when` decorator; with `trigger: changed` the `python` is a reading and the stack runs each time it changes value, through `when_changed`, see the distance sensor's `blocks.yaml`.
- `message` is the label; `%NAME` marks an argument, `%%` a literal percent sign.
- Arguments: each one has a `kind` and an optional `value`, its default. A `dropdown` is a menu: `options` lists the choices as `[label, value]`, or `[label, value, code]` when the Python to emit is not the quoted value (the LED colours emit `1, 0, 0`), and `value` is the value, not the label, of the choice selected at first, the first one when omitted. With `multiple: true` the menu selects several choices: `value` is then a list and the block saves a list. The Python emitted is the value alone when one choice is selected, `"A"`, and a list when several are, `["A", "B"]`, so the method of the brick takes both. The list follows the order of the options, not the order of the clicks, so an ordered choice such as a left and a right port needs one dropdown per position. A `number`, a `string` and a `boolean` are sockets: `value` is used when the socket is empty, 0, an empty text and false when omitted, and the palette shows the number or the text. A `text` is a text field on the block itself, which starts with `value`.
- `required`, true by default, says whether an argument is always in the call. A required argument always has a value: a multiple dropdown keeps at least one choice selected, an empty socket uses its `value`, and a blank text is emitted as `""`. With `required: false`, an argument that is empty is left out of the call, so the default of the Python method applies; empty means no choice selected, nothing in the socket, or no text. The template must then pass that argument by keyword, after the positional ones, as in `"{{robot}}.say({{TEXT}}, times={{TIMES}})"`: to leave it out, the editor removes the text `times={{TIMES}}` with one of the commas next to it, and nothing else. An argument that is not required and has no `value` starts empty; with a `value` it starts with that default, which the user can remove, for a number by deleting the block in its socket. A dropdown that selects one choice always has a value, so it cannot set `required: false`.
- `python` is the template: `{{robot}}` is the instance, by its name, `{{ARG}}` the quoted dropdown value, the code plugged into the socket, or the field text. Keep it to one line by giving the brick a method with the block's shape: `WaveGenerator.play_note(note, seconds)` exists so the beep blocks are one call instead of four lines of frequency, amplitude and sleep repeated at every use, and the logic stays in tested Python.
- A block may set its own `category` (a declared category named like an editor one, `Events`, adds its blocks to it) and `imports` (`[time]`, or a full import line).
- `anchors` is reserved for YAML anchors that keep repeated option lists short; a reader must ignore it.

The format is defined by a JSON Schema shipped with the library, `arduino/app_utils/blocks.schema.json`, so the editor and the authors of third-party bricks validate against the version they have installed. `tests/arduino/test_blocks_declarations.py` validates every `blocks.yaml` of the library against it, and checks what a schema cannot: that the label and the template of a block name its own arguments or the instances of its file, that an argument that is not required is passed by keyword, and that a block type and an instance name are declared once.

The YAML is plain data, so the Python tooling of the library never sees templates. The blocks that are not brick-specific, such as control flow, operators and variables, belong to the editor and are not declared here.

### Declaring the program

The editor does not know how a Bricks app runs either. That is declared once, in the library, in a `program` section of a `blocks.yaml`. It sits in the robot's, because the robot owns the event decorators:

```yaml
program:
  imports: ["from arduino.app_utils import App"]
  run: "App.run(user_loop={{loop}})"        # the entry point, {{loop}} is the function it calls repeatedly
  run_idle: "App.run()"                      # the entry point when the events do the work
  stop: raise StopIteration                  # ends the app from inside the loop function
  stop_from_thread: "{{robot}}.stop_program()"   # ends the app from an event
  starts_instances: true                     # the entry point starts the instances, so requires_start blocks cannot run before it
  events:                                    # the decorators and statements of the event stacks
    program_starts: "@{{robot}}.when_program_starts"
    timer: "@{{robot}}.when_timer_after({{VALUE}})"
    condition: "@{{robot}}.when(lambda: {{CONDITION}})"
    changed: "@{{robot}}.when_changed(lambda: {{VALUE}})"
    event: "@{{robot}}.when_event({{MESSAGE}})"
    broadcast: "{{robot}}.broadcast({{MESSAGE}})"
    broadcast_wait: "{{robot}}.broadcast({{MESSAGE}}, wait=True)"
    timer_value: "{{robot}}.timer()"
    reset_timer: "{{robot}}.reset_timer()"
```

`{{robot}}` is the instance of the declaring file, imported and created when a template uses it. Only one `blocks.yaml` in the library may have a `program` section.

## Configuration variables

| Variable  | Description |
| ------------- | ------------- |
| APP_HOME  | Base application directory context  |
| LOCAL_DEV | To switch logic for local library development |
| BRICKS_RELEASE_VERSION | Version stamped in place of the `__BRICKS_RELEASE_VERSION__` placeholder of compose and models files, defaults to the installed library version |

## Building the wheel

```sh
task build:bricks
```

The wheel is pure Python and needs only the project and its `build` dependency group, which `task build:bricks` installs through uv. Its version is read from `src/arduino/version.py`, which stays at `0.0.0` in the repository: the release workflow injects the tag version into it before building. The same version is stamped in place of the `__BRICKS_RELEASE_VERSION__` placeholder in the compose and models files bundled in the wheel, so they reference the containers published by the same release. To point them at other images, dev images for example, override it:

```sh
BRICKS_RELEASE_VERSION=dev-my-branch task build:bricks
```

## Library development steps
Install [uv](https://docs.astral.sh/uv/getting-started/installation/) and the [Taskfile](https://taskfile.dev/installation/) CLI tool, clone the repository and run:

```sh
task init
```

uv provides Python 3.13, creates `.venv` and installs the library with its development dependencies, exactly the versions pinned in `uv.lock`, then does the same for every container (see [Dependencies](#dependencies)). Every task runs inside that environment through `uv run`, there is nothing to activate. `task init:bricks` sets up the library alone.

Tasks are named `<intent>:<component>`: the intent is one of `init`, `deps`, `test`, `build`, `check`, `fix`, `new` and `show`, the component is `bricks` (the library) or `containers`, and a bare intent covers both. `check:*` tasks only verify and fail, `fix:*` tasks apply the same rules. `task --list` shows them all, and every one of them runs on a developer machine: the tasks that only make sense in CI, installing system packages on the workflow image, live in `Taskfile.ci.yml`, which the workflows run with `task -t Taskfile.ci.yml`.

## Linting and formatting

To improve the development experience in VS Code, we recommend adding a `.vscode` folder to the repository root containing the following JSON files:

- `extensions.json`

```json
{
  "recommendations": [
    "charliermarsh.ruff",
    "github.vscode-pull-request-github",
    "ms-python.python",
    "tamasfe.even-better-toml"
  ],
  "unwantedRecommendations": [
    "ms-python.pylint"
  ]
}
```

- `settings.json`

```json
{
    // Set the Python interpreter to the virtual environment
    "python.defaultInterpreterPath": "${workspaceFolder}/.venv",
    "flake8.enabled": false,  // Disable flake8 since we use ruff
    "ruff.enable": true,
    "python.testing.pytestArgs": [
        "tests"
    ],
    "python.testing.unittestEnabled": false,
    "python.testing.pytestEnabled": true,

    // Linting and formatting settings on save
    "[python]": {
        // 1) use ruff as the default formatter
        "editor.defaultFormatter": "charliermarsh.ruff",
        
        // 2) automatically format the code on save
        // comment this setting if you don't want to automatically format your code on save
        "editor.formatOnSave": true,

        // 3) apply secure linter fixes on save
        // comment this setting if you don't want to automatically fix with the linter your code on save
        "editor.codeActionsOnSave": {
            "source.fixAll.ruff": "explicit",
        }
    }
}
```

After adding those files, VS Code will suggest installing the Python and Ruff extensions, which are properly configured for this project.

Alternatively, `task check` runs every check before a pull request, a superset of what CI runs, and `task fix` applies formatting, the fixable lint rules and the license headers. Each rule has its own pair, for example:

```sh
task check:lint
task fix:lint
```

## Testing

All tests must be added in tests/ folder. To execute tests, run command:
```sh
task test
```

or, to execute specific tests, use:
```sh
task test:bricks -- tests/arduino/app_bricks
```

Modules can use LOCAL_DEV=true env variable to set development specific configurations.

For development purposes, it is possible to point to development containers (instead of the released ones) using two variables:
```sh
export DOCKER_REGISTRY_BASE=ghcr.io/<githubuser>/
export DOCKER_PYTHON_BASE_IMAGE=app-bricks/python-apps-base:dev-pose-classification
```
Development containers are published by the dev CI (`dev-release.yml`) tagged as `dev-<branch-name>` (e.g. branch `pose-classification` → tag `dev-pose-classification`).

## Pyright checks

Type checking is driven by `pyright-rules.json` at the repository root, shipped in the wheel as `arduino/app_bricks/static/pyright-rules.json` so that the same rules reach the CI of this repository, the CI of [app-bricks-examples](https://github.com/arduino/app-bricks-examples) and the App Lab editor. The library owns the rules, through two profiles: `app-bricks-py` for its own sources (strict, so the public API carries complete and truthful annotations) and `api-user` for code written against its API (standard, for the published examples and the apps edited in App Lab). The tools own the environment: paths, interpreter, execution root.

Two local checks, both needing the project venv with the current dependencies installed (`pip install -e ".[dev]"`; the checks refuse to run against an outdated environment) and, for the first, a clone of app-bricks-examples next to this repository:

```sh
task check:bricks:api      # the examples analyzed against this checkout (profile api-user), then the bricks without examples
task check:bricks:typing   # the library sources analyzed against themselves (profile app-bricks-py)
```

Extra arguments go to the underlying `run`/`typing` mode of `scripts/check_pyright.py` (custom paths, JSON output); see `python3 scripts/check_pyright.py --help` for the other modes, including the PR base/head `diff` the workflows use.

On pull requests the `check-pyright.yml` workflow runs both checks against the PR base and head, where the base is the commit the PR branch starts from: errors fixed on `main` after that point are neither new nor fixed for the PR. It is a required status check, run on every PR: the job ends red when the report does, i.e. when a check has new errors, and green when there are only warnings. The report (new errors introduced by the PR, errors fixed, pre-existing ones collapsed) goes to the job summary and to a sticky comment on the PR, with a label while new errors exist. On PRs from forks the analysis job runs with a read-only token, so the comment is posted by `comment-pyright.yml`, which runs afterwards with a write token and never executes code from the PR. New API errors mean the change breaks the contract the published examples rely on: either adapt the change, or open the matching PR on app-bricks-examples, merge it first and rerun the check; the examples-side check is run manually against the library branch to verify that PR ahead of the merge.

## Release

A release is started by running the `release.yml` workflow from the branch to release, giving
the version `X.Y.Z`. It publishes **every** container, uploads the Python wheel and the SBOMs to the
GitHub Release and creates the `release/X.Y.Z` tag on the released commit only once all of that succeeded. The library and the containers it runs ship together with the same version: the compose files
bundled in the wheel reference the containers published by the same release.

**Prerelease**: if the version contains `rc`, `alpha` or `beta`, images are tagged with the version only
and no `:latest` tag is pushed.

**Dependencies**: base images in `containers/base/` are not released on their own. They are rebuilt first,
in dependency order, as the base of the images that derive from them, and tagged with the same version.

For development, the dev build pipeline (`dev-release.yml`) is triggered manually (`workflow_dispatch`) on a branch and builds the selected containers (or all of them), tagging the images as `dev-<branch-name>`. The selection is widened with the containers deriving from it and with its bases, and `docker buildx bake` builds them in dependency order.

See [`.github/README.md`](.github/README.md) for full CI documentation.

### Container layers

Library containers are based on a set of pre-defined Python base images, in `containers/base/`.
Base images are never released on their own: they are rebuilt as a dependency of the images that derive
from them, and tagged with the release version.

Base images are required to:
* reduce the amount of updated layers during a single library update
* promote reuse of existing layers in multiple builds
* cache pre-compiled python libraries as much as possible

Non-base images should start from common base images for performance and disk usage needs.

## License
See [LICENSE](./LICENSE.txt) file for details.

## Dependencies
Every Python package is declared in a `pyproject.toml` and pinned with hashes in the `uv.lock` next to it. Locks must resolve for the boards (`required-environments`) but install on Windows, macOS and Linux developer machines too; packages missing on some platforms carry an environment marker, like `pyalsaaudio` outside Linux.

The library is described by the root files. `task init` installs it with its development tools into `.venv`, where every task runs through `uv run`. The `python-apps-base` image installs it from the same lock.

Each container that installs Python packages has its own files (see [containers/README.md](containers/README.md#anatomy-of-a-container-directory)) and its Dockerfile installs from the lock alone. `task init:containers`, run by `task init`, also creates a `.venv` in every container directory to point the IDE at. A container with Python tests declares pytest in a `test` dependency group, kept out of the image, and `task test` runs its suite in that venv. `pyaudio` needs the PortAudio headers on macOS and Linux (`brew install portaudio` or `apt install portaudio19-dev`).

After editing any `pyproject.toml` run `task deps:lock`, with `-- --upgrade` to move to newer versions; `task check:deps` verifies the locks are current and CI runs it on every pull request. Dependabot only opens pull requests for security fixes, grouped into one and checked by the license scan and the container builds, every other upgrade is made by hand.

## Dependency licenses
`task check:licenses` verifies the license records of the Python packages shipped by the library and by every container, and `task fix:licenses` updates them, both using Docker. Records live under `.licenses/`, the allowed licenses and reviewed packages in `.licensed.yml`. See [scripts/licensed/README.md](scripts/licensed/README.md) for how it works and what to do when it fails.

## SBOM (Software Bill of Materials)
Every published image carries the SBOM BuildKit generated while building it, and each release attaches `sboms.zip` to the GitHub Release, with one folder per published image holding three SPDX documents:

- `base.spdx.json` — packages of the base image the container derives `FROM`, read from the final stage of its Dockerfile
- `full.spdx.json` — complete package list of the container image
- `delta.spdx.json` — packages added by the container on top of its base image

See [containers/README.md](containers/README.md#sboms) for how they are generated. To generate delta SBOMs locally, run:
```sh
task build:containers:sbom
```
optionally passing container names and the image tag to scan, e.g.:
```sh
task build:containers:sbom -- python-apps-base --version 1.0.0
```

**Note**: To run this task, you need Docker with buildx, `syft` for the external base images and access to the container registry.
