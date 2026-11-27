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

import {argument, parseInstances} from '../src/declared.js';
import {generateProgram, install} from '../src/index.js';

const DECLARATION = {
  module: 'acme.rover',
  version: 1,
  instances: {rover: {class: 'Rover'}, lamp: {class: 'Lamp', static: true}},
  category: 'Rover',
  colour: '#3D8FD6',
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
      decorator: '{{rover}}.button({{BUTTON}}).when({{EVENT}})',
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
      decorator: '{{rover}}.distance_sensor({{PORT}}).{{COMPARATOR}}({{VALUE}}, debounce={{DEBOUNCE}})',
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
const {toolbox} = install(Blockly, python, [DECLARATION]);

function generate(blocks) {
  const workspace = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load({blocks: {languageVersion: 0, blocks}}, workspace);
    return generateProgram(Blockly, python, workspace);
  } finally {
    workspace.dispose();
  }
}

test('instance declares one instance by its name, instances several by name', () => {
  const one = parseInstances({module: 'acme.rover', instance: {name: 'rover', class: 'Rover'}});
  const several = parseInstances({module: 'acme.rover', instances: {rover: {class: 'Rover'}, lamp: {class: 'Lamp', static: true}}});
  assert.deepEqual(one.get('rover'), several.get('rover'));
  assert.equal(one.get('rover').line, 'rover = Rover()');
  assert.deepEqual([...several.keys()], ['rover', 'lamp']);
  assert.throws(() => parseInstances({module: 'acme.rover', instance: {name: 'rover', class: 'Rover'}, instances: {lamp: {class: 'Lamp'}}}), /instance or instances, not both/);
  assert.throws(() => parseInstances({module: 'acme.rover', instance: {class: 'Rover'}}), /must have a name and a class/);
});

test('a block creates only the instance its template names', () => {
  const code = generate([{type: 'event_when_program_starts', next: {block: {type: 'rover_motor_set', fields: {PORT: ['1', '3']}}}}]);
  assert.match(code, /^from acme\.rover import Rover$/m);
  assert.match(code, /^rover = Rover\(\)$/m);
  assert.match(code, /^ {4}rover\.motor\(\[1, 3\]\)\.set\(80\)$/m);
  assert.doesNotMatch(code, /Lamp/);
});

test('a static instance is the class itself: imported, never created', () => {
  const code = generate([{type: 'event_when_program_starts', next: {block: {type: 'rover_lamp', fields: {COLOR: 'red'}}}}]);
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
});

test('an event with a decorator is a function the brick registers', () => {
  const code = generate([{type: 'rover_when_button', fields: {BUTTON: '2', EVENT: 'released'}, next: {block: {type: 'rover_motor_set', fields: {PORT: ['1']}}}}]);
  assert.match(code, /^@rover\.button\(2\)\.when\("released"\)\ndef when_rover\(\):\n {4}rover\.motor\(1\)\.set\(80\)$/m);
  // The brick runs the stack: no thread starts it and nothing calls it
  assert.doesNotMatch(code, /threading/);
  assert.doesNotMatch(code, /^\s+when_rover\(\)$/m);
});

test('a menu picks the method of the decorator, and an argument that is not required is left out of it', () => {
  const code = generate([
    {
      type: 'rover_when_closer',
      fields: {PORT: '4', COMPARATOR: 'farther'},
      next: {block: {type: 'text_print', inputs: {TEXT: {block: {type: 'rover_weather'}}}}},
    },
  ]);
  assert.match(code, /^@rover\.distance_sensor\(4\)\.when_farther_than\(20\)\ndef when_rover\(\):\n {4}print\(rover\.weather\("Turin"\)\)$/m);
});

test('decorated stacks live next to the other events of a program', () => {
  const code = generate([
    {type: 'event_when_program_starts', next: {block: {type: 'rover_motor_set', fields: {PORT: ['1']}}}},
    {type: 'rover_when_button', fields: {BUTTON: '1', EVENT: 'pressed'}, x: 300, y: 0, next: {block: {type: 'rover_motor_set', fields: {PORT: ['2']}}}},
  ]);
  assert.match(code, /^def when_program_starts\(\):\n {4}rover\.motor\(1\)\.set\(80\)$/m);
  assert.match(code, /^@rover\.button\(1\)\.when\("pressed"\)\ndef when_rover\(\):\n {4}rover\.motor\(2\)\.set\(80\)$/m);
  assert.doesNotMatch(code, /^\s+when_rover\(\)$/m);
});
