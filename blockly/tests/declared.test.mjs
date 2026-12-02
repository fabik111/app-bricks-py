// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// What a blocks.yaml can declare that the library does not use yet. The declaration is the parsed YAML of a
// brick that does not exist, tagged with its module as tools/declarations.mjs does.

import assert from 'node:assert/strict';
import {test} from 'node:test';

import * as Blockly from 'blockly';
import * as En from 'blockly/msg/en';
import * as python from 'blockly/python';

import {argument, installDeclared, parseInstances} from '../src/declared.js';
import {generateProgram, install} from '../src/index.js';
import {loadDeclarations} from '../tools/declarations.mjs';
import {buildToolbox, categoryProblem, colourOf, DEFAULT_COLOUR} from '../src/toolbox.js';

const DECLARATION = {
  module: 'acme.rover',
  version: 1,
  instances: {rover: {class: 'Rover'}, lamp: {class: 'Lamp', static: true}},
  category: 'Rover',
  blocks: {
    rover_motor_set: {
      kind: 'statement',
      message: 'set motor %PORT to %SPEED %%',
      args: {PORT: {kind: 'dropdown', options: [['1', '1', '1'], ['2', '2', '2'], ['3', '3', '3']], multiple: true}, SPEED: {kind: 'number', value: 80}},
      python: '{{rover}}.motor({{PORT}}).set({{SPEED}})',
    },
    rover_when_button: {
      kind: 'event',
      message: 'when button %BUTTON is %EVENT',
      args: {BUTTON: {kind: 'dropdown', options: [['1', '1', '1'], ['2', '2', '2']]}, EVENT: {kind: 'dropdown', options: [['pressed', 'pressed'], ['released', 'released']]}},
      python: '@{{rover}}.button({{BUTTON}}).when({{EVENT}})',
    },
    rover_when_closer: {
      kind: 'event',
      message: 'when distance sensor %PORT is %COMPARATOR %VALUE cm, wait %DEBOUNCE s',
      args: {
        PORT: {kind: 'dropdown', options: [['3', '3', '3'], ['4', '4', '4']]},
        COMPARATOR: {kind: 'dropdown', options: [['closer than', 'closer', 'when_closer_than'], ['farther than', 'farther', 'when_farther_than']]},
        VALUE: {kind: 'number', value: 20},
        DEBOUNCE: {kind: 'number', required: false},
      },
      python: '@{{rover}}.distance_sensor({{PORT}}).{{COMPARATOR}}({{VALUE}}, debounce={{DEBOUNCE}})',
    },
    rover_weather: {
      kind: 'expression',
      output: 'text',
      message: 'weather in %CITY',
      args: {CITY: {kind: 'string', value: 'Turin'}},
      python: '{{rover}}.weather({{CITY}})',
    },
    rover_lamp: {
      kind: 'statement',
      message: 'set lamp to %COLOR',
      args: {COLOR: {kind: 'dropdown', options: [['red', 'red', '1, 0, 0'], ['off', 'off', '0, 0, 0']]}},
      python: '{{lamp}}.set_color({{COLOR}})',
    },
  },
};

Blockly.setLocale(En);
// The framework of the library says how an app runs. A second framework file, of another package, is ignored
const [framework] = loadDeclarations();
const OTHER_FRAMEWORK = {
  module: 'acme.framework',
  version: 1,
  instances: {other: {class: 'Other', static: true}},
  category: 'Other',
  app: {run: '{{other}}.go({{loop}})', run_idle: '{{other}}.go()', stop: 'raise SystemExit', stop_from_event: '{{other}}.end()', start_event: 'other_when_starts'},
  blocks: {other_when_starts: {kind: 'event', message: 'when other starts', python: '@{{other}}.on_start'}},
};
const {toolbox, blockTypes} = install(Blockly, python, [framework, DECLARATION, OTHER_FRAMEWORK]);

function generate(blocks) {
  const workspace = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load({blocks: {languageVersion: 0, blocks}}, workspace);
    return generateProgram(Blockly, python, workspace);
  } finally {
    workspace.dispose();
  }
}

test('an instance is declared by its name, which is the variable of the program', () => {
  const instances = parseInstances({module: 'acme.rover', instances: {rover: {class: 'Rover'}, lamp: {class: 'Lamp', static: true}}});
  assert.deepEqual([...instances.keys()], ['rover', 'lamp']);
  assert.equal(instances.get('rover').line, 'rover = Rover()');
  assert.equal(instances.get('lamp').static, true);
  assert.throws(() => parseInstances({module: 'acme.rover', instances: {rover: {}}}), /the instance rover must have a class/);
});

test('the palette gives a block its colour: the one of a known category, the default for any other', () => {
  const workspace = new Blockly.Workspace();
  try {
    assert.equal(colourOf('Motors'), '#0090F5');
    assert.equal(colourOf('Rover'), DEFAULT_COLOUR);
    assert.equal(workspace.newBlock('rover_weather').getColour().toLowerCase(), DEFAULT_COLOUR.toLowerCase());
    assert.equal(toolbox.contents.find((category) => category.name === 'Rover').colour, DEFAULT_COLOUR);
  } finally {
    workspace.dispose();
  }
});

test('a block creates only the instance its template names', () => {
  const code = generate([{type: 'when_app_starts', next: {block: {type: 'rover_motor_set', fields: {PORT: ['1', '3']}}}}]);
  assert.match(code, /^from acme\.rover import Rover$/m);
  assert.match(code, /^rover = Rover\(\)$/m);
  assert.match(code, /^ {4}rover\.motor\(\[1, 3\]\)\.set\(80\)$/m);
  assert.doesNotMatch(code, /Lamp/);
});

test('a static instance is the class itself: imported, never created', () => {
  const code = generate([{type: 'when_app_starts', next: {block: {type: 'rover_lamp', fields: {COLOR: 'red'}}}}]);
  assert.match(code, /^from acme\.rover import Lamp$/m);
  assert.match(code, /^ {4}Lamp\.set_color\(1, 0, 0\)$/m);
  assert.doesNotMatch(code, /lamp = |Rover/);
});

test('an expression of text has a String output and a text socket takes a String', () => {
  const workspace = new Blockly.Workspace();
  try {
    const block = workspace.newBlock('rover_weather');
    assert.deepEqual(block.outputConnection.getCheck(), ['String']);
    assert.deepEqual(block.getInput('CITY').connection.getCheck(), ['String']);
  } finally {
    workspace.dispose();
  }
});

test('a text socket has a default as a number socket does', () => {
  const rover = toolbox.contents.find((category) => category.name === 'Rover');
  const entry = rover.contents.find((item) => item.type === 'rover_weather');
  assert.deepEqual(entry.inputs, {CITY: {shadow: {type: 'text', fields: {TEXT: 'Turin'}}}});
  assert.deepEqual(argument('b', 'T', {kind: 'string', value: 'hi'}), {kind: 'string', required: true, value: 'hi', fallback: '"hi"'});
  assert.deepEqual(argument('b', 'T', {kind: 'string', required: false}), {kind: 'string', required: false, value: null, fallback: null});
  assert.throws(() => argument('b', 'T', {kind: 'string', value: 3}), /b: argument T has the value 3, which is not a text/);
  assert.throws(() => argument('b', 'T', {kind: 'boolean', required: false, value: true}), /b: argument T is a boolean that is not required, so it cannot have a value/);
});

test('the stack of an event is a function under the decorator of the block, named after the block type', () => {
  const code = generate([{type: 'rover_when_button', fields: {BUTTON: '2', EVENT: 'released'}, next: {block: {type: 'rover_motor_set', fields: {PORT: ['1']}}}}]);
  assert.match(code, /^@rover\.button\(2\)\.when\("released"\)\ndef rover_when_button\(\):\n {4}rover\.motor\(1\)\.set\(80\)$/m);
  // The brick runs the stack: no thread starts it and nothing calls it
  assert.doesNotMatch(code, /threading/);
  assert.doesNotMatch(code, /^\s+rover_when_button\(\)$/m);
  assert.match(code, /^App\.run\(\)$/m);
});

test('a menu picks the method of the decorator, and an argument that is not required is left out of it', () => {
  const code = generate([
    {
      type: 'rover_when_closer',
      fields: {PORT: '4', COMPARATOR: 'farther'},
      next: {block: {type: 'text_print', inputs: {TEXT: {block: {type: 'rover_weather'}}}}},
    },
  ]);
  assert.match(code, /^@rover\.distance_sensor\(4\)\.when_farther_than\(20\)\ndef rover_when_closer\(\):\n {4}print\(rover\.weather\("Turin"\)\)$/m);
});

test('the events of a brick live next to the events of the framework', () => {
  const code = generate([
    {type: 'when_app_starts', next: {block: {type: 'rover_motor_set', fields: {PORT: ['1']}}}},
    {type: 'rover_when_button', fields: {BUTTON: '1', EVENT: 'pressed'}, x: 300, y: 0, next: {block: {type: 'rover_motor_set', fields: {PORT: ['2']}}}},
  ]);
  assert.match(code, /^@App\.on_start\ndef when_app_starts\(\):\n {4}rover\.motor\(1\)\.set\(80\)$/m);
  assert.match(code, /^@rover\.button\(1\)\.when\("pressed"\)\ndef rover_when_button\(\):\n {4}rover\.motor\(2\)\.set\(80\)$/m);
});

test('the python of an event is a decorator, and only an event has one', () => {
  const declare = (block) => installDeclared(Blockly, python, [{module: 'acme.bad', instances: {bad: {class: 'Bad'}}, category: 'Bad', blocks: {bad_block: {message: 'bad', ...block}}}]);
  assert.throws(() => declare({kind: 'event', python: '{{bad}}.value() > 1'}), /bad_block: python is one line of Python, a decorator with its @ for an event only/);
  assert.throws(() => declare({kind: 'statement', python: '@{{bad}}.when_ready'}), /a decorator with its @ for an event only/);
});

test('the first framework declaration wins, any other one is ignored with its blocks', () => {
  assert.ok(blockTypes.includes('when_app_starts'));
  assert.ok(!blockTypes.includes('other_when_starts'));
  assert.ok(!toolbox.contents.some((category) => category.name === 'Other'));
  const code = generate([{type: 'when_app_starts', next: {block: {type: 'rover_motor_set', fields: {PORT: ['1']}}}}]);
  assert.match(code, /^App\.run\(\)$/m);
  assert.doesNotMatch(code, /Other/);
});

test('a category with a / names a sub-category: after the blocks of its category, in alphabetical order', () => {
  const entry = (type) => ({kind: 'block', type});
  const declared = (category, ...types) => [category, {colour: colourOf(category), entries: types.map(entry)}];
  // The sub-category is declared before the blocks of its category, and under a category that the editor has
  const palette = buildToolbox(new Map([declared('Sensors/Camera', 'camera_look'), declared('Sensors', 'timer'), declared('Rover/More', 'rover_tune'), declared('Rover/Lights', 'rover_lamp')]));
  const named = (items, name) => items.find((item) => item.name === name);
  const sensors = named(palette.contents, 'Sensors');
  assert.deepEqual(
    sensors.contents.map((item) => item.name ?? item.type),
    ['timer', 'Camera'],
  );
  assert.deepEqual(named(sensors.contents, 'Camera'), {kind: 'category', name: 'Camera', colour: sensors.colour, contents: [entry('camera_look')]});
  // A category that only its sub-categories name is made for them
  const rover = named(palette.contents, 'Rover');
  assert.deepEqual(
    rover.contents.map((item) => item.name),
    ['Lights', 'More'],
  );
  assert.ok(!palette.contents.some((item) => item.name.includes('/')));
  // The categories are in alphabetical order too, the ones of the editor and the declared ones alike
  const names = palette.contents.map((item) => item.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
  assert.ok(names.indexOf('Rover') < names.indexOf('Sensors'));
});

test('a sub-category has the colour of its category', () => {
  assert.equal(colourOf('Motors/More'), colourOf('Motors'));
  assert.equal(colourOf('Rover/More'), DEFAULT_COLOUR);
});

test('two declarations that name the same sub-category share it', () => {
  const declare = (name) => ({module: `acme.${name}`, instances: {[name]: {class: 'Tool'}}, category: 'Lab/Tools', blocks: {[`${name}_use`]: {kind: 'statement', message: `use ${name}`, python: `{{${name}}}.use()`}}});
  const categories = installDeclared(Blockly, python, [declare('ruler'), declare('scale')]);
  assert.deepEqual([...categories.keys()], ['Lab/Tools']);
  assert.deepEqual(
    categories.get('Lab/Tools').entries.map((item) => item.type),
    ['ruler_use', 'scale_use'],
  );
});

test('a category has one sub-category at most, and no empty name', () => {
  for (const category of ['Movement', 'More Movement', 'Movement/More', 'Movement/More settings']) assert.equal(categoryProblem(category), null, category);
  for (const category of ['', '/', 'Movement/', '/More', 'Movement//More', 'Movement/More/Speed', 'Movement / More', ' Movement', undefined, ['Movement', 'More']]) {
    assert.match(categoryProblem(category) ?? '', /must be a name, or a category and its sub-category/, String(category));
  }
  const declare = (category) => installDeclared(Blockly, python, [{module: 'acme.deep', instances: {deep: {class: 'Deep'}}, category, blocks: {deep_block: {kind: 'statement', message: 'deep', python: '{{deep}}.go()'}}}]);
  assert.throws(() => declare('Movement/More/Speed'), /deep_block: the category "Movement\/More\/Speed" must be a name/);
});
