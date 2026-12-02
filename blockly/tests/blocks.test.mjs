// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The library must declare its blocks and how an app runs, every one of our blocks must have a Python
// generator and a palette entry, and the palette must load.

import assert from 'node:assert/strict';
import {test} from 'node:test';

import * as Blockly from 'blockly';
import * as En from 'blockly/msg/en';
import * as python from 'blockly/python';

import {argument, optionalProblem, withoutArguments} from '../src/declared.js';
import {normalise, selectAll, selectionText, toggle} from '../src/fields/multiple_dropdown.js';
import {generateProgram, install} from '../src/index.js';
import {loadDeclarations} from '../tools/declarations.mjs';

Blockly.setLocale(En);
const declarations = loadDeclarations();
// A block that no brick declares, to test the optional arguments
const optional = {
  module: 'test.optional',
  instances: {say: {class: 'say', static: true}},
  category: 'Test',
  blocks: {
    test_say: {
      kind: 'statement',
      message: 'say %TEXT to %PORTS %TIMES times loud %LOUD note %NOTE pause %PAUSE',
      args: {
        TEXT: {kind: 'text', value: 'hi'},
        PORTS: {kind: 'dropdown', options: [['a', 'A'], ['b', 'B']], multiple: true, optional: true},
        TIMES: {kind: 'number', optional: true},
        LOUD: {kind: 'boolean', optional: true},
        NOTE: {kind: 'text', optional: true},
        PAUSE: {kind: 'number', optional: true, value: 2},
      },
      python: '{{say}}({{TEXT}}, ports={{PORTS}}, times={{TIMES}}, loud={{LOUD}}, note={{NOTE}}, pause={{PAUSE}})',
    },
  },
};
const {toolbox, blockTypes} = install(Blockly, python, [...declarations, optional]);

test('the library declares blocks next to the Python they describe', () => {
  const modules = declarations.map((d) => d.module);
  assert.deepEqual(modules, ['arduino.app_utils', 'arduino.app_bricks.distance_sensor', 'arduino.app_bricks.keyword_spotting', 'arduino.app_bricks.modulino', 'arduino.app_bricks.motor', 'arduino.app_bricks.robot', 'arduino.app_bricks.wave_generator', 'arduino.app_utils']);
});

test('the framework file of the library declares how an app runs, and comes first', () => {
  const frameworks = declarations.filter((d) => d.app);
  assert.deepEqual(frameworks.map((d) => d.module), ['arduino.app_utils']);
  assert.equal(declarations[0], frameworks[0]);
  assert.equal(frameworks[0].app.run, '{{app}}.run(user_loop={{loop}})');
  assert.equal(frameworks[0].blocks.when_app_starts.python, '@{{app}}.on_start');
});

test('an argument has a kind, a default value and, for a dropdown, options', () => {
  assert.deepEqual(argument('b', 'N', {kind: 'number'}), {kind: 'number', optional: false, value: 0, fallback: '0'});
  assert.deepEqual(argument('b', 'N', {kind: 'number', value: 17.5}), {kind: 'number', optional: false, value: 17.5, fallback: '17.5'});
  assert.equal(argument('b', 'B', {kind: 'boolean'}).fallback, 'False');
  assert.equal(argument('b', 'B', {kind: 'boolean', value: true}).fallback, 'True');
  assert.equal(argument('b', 'T', {kind: 'text'}).value, '');
  const options = [['red', 9, '1, 0, 0'], ['blue', 3]];
  assert.equal(argument('b', 'D', {kind: 'dropdown', options}).value, '9');
  assert.equal(argument('b', 'D', {kind: 'dropdown', options, value: 3}).value, '3');
  assert.deepEqual(argument('b', 'D', {kind: 'dropdown', options}).options, [['red', '9', '1, 0, 0'], ['blue', '3']]);
});

test('a multiple dropdown has a list of options as its value', () => {
  const options = [['red', 9], ['green', 6], ['blue', 3]];
  assert.deepEqual(argument('b', 'D', {kind: 'dropdown', options, multiple: true}).value, ['9']);
  // The value follows the order of the options, not the order it was written in
  assert.deepEqual(argument('b', 'D', {kind: 'dropdown', options, multiple: true, value: [3, 9]}).value, ['9', '3']);
  assert.equal(argument('b', 'D', {kind: 'dropdown', options, multiple: false}).value, '9');
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options, multiple: true, value: 3}), /b: argument D selects several options, so its value must be a list/);
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options, multiple: true, value: []}), /b: argument D is not optional, so its value must select at least one option/);
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options, multiple: true, value: [9, 7]}), /b: argument D has the value 7, which is not one of its options/);
  assert.throws(() => argument('b', 'N', {kind: 'number', multiple: true}), /b: argument N can set multiple, true or false, only on a dropdown/);
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options, multiple: 'yes'}), /b: argument D can set multiple/);
});

test('a selection of several options keeps their order and never becomes empty, unless the argument is optional', () => {
  const options = [['a', 'A'], ['b', 'B'], ['c', 'C']];
  assert.deepEqual(normalise(options, ['C', 'A', 'C']), ['A', 'C']);
  assert.deepEqual(normalise(options, 'B'), ['B']);
  assert.deepEqual(normalise(options, ['Z']), []);
  assert.deepEqual(toggle(options, ['B'], 'A'), ['A', 'B']);
  assert.deepEqual(toggle(options, ['A', 'B'], 'A'), ['B']);
  assert.deepEqual(toggle(options, ['B'], 'B'), ['B']);
  assert.deepEqual(toggle(options, ['B'], 'B', true), []);
  assert.deepEqual(selectAll(options), ['A', 'B', 'C']);
  assert.equal(selectionText(options, ['A', 'C']), 'a, c');
  assert.equal(selectionText(options, []), 'default');
});

test('an optional argument starts empty and can stay empty', () => {
  const options = [['red', 9], ['blue', 3]];
  assert.deepEqual(argument('b', 'D', {kind: 'dropdown', options, multiple: true, optional: true}).value, []);
  assert.deepEqual(argument('b', 'D', {kind: 'dropdown', options, multiple: true, optional: true, value: [3]}).value, ['3']);
  assert.deepEqual(argument('b', 'N', {kind: 'number', optional: true}), {kind: 'number', optional: true, value: null, fallback: null});
  assert.equal(argument('b', 'N', {kind: 'number', optional: true, value: 0}).value, 0);
  assert.equal(argument('b', 'B', {kind: 'boolean', optional: true}).fallback, null);
  assert.throws(() => argument('b', 'N', {kind: 'number', optional: 'no'}), /b: argument N can set optional to true or false only/);
  // A dropdown that selects one option starts empty too, with a value that no option has
  assert.equal(argument('b', 'D', {kind: 'dropdown', options, optional: true}).value, '');
  assert.equal(argument('b', 'D', {kind: 'dropdown', options, optional: true, value: 3}).value, '3');
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options: [['none', '']], optional: true}), /b: argument D is optional, so an option cannot have an empty value/);
  assert.equal(argument('b', 'D', {kind: 'dropdown', options, optional: false}).optional, false);
});

test('an empty optional argument is removed from the call with its comma', () => {
  const template = 'f({{X}}, a={{A}}, b={{B}}, c={{C}})';
  assert.equal(withoutArguments(template, []), template);
  assert.equal(withoutArguments(template, ['A']), 'f({{X}}, b={{B}}, c={{C}})');
  assert.equal(withoutArguments(template, ['C']), 'f({{X}}, a={{A}}, b={{B}})');
  assert.equal(withoutArguments(template, ['A', 'B']), 'f({{X}}, c={{C}})');
  assert.equal(withoutArguments(template, ['A', 'B', 'C']), 'f({{X}})');
  assert.equal(withoutArguments('f(a={{A}}, b={{B}})', ['A']), 'f(b={{B}})');
  assert.equal(withoutArguments('f(a={{A}}, b={{B}})', ['A', 'B']), 'f()');
  assert.equal(withoutArguments('f(a = {{ A }})', ['A']), 'f()');
});

test('an optional argument must be a keyword argument after the positional ones', () => {
  assert.equal(optionalProblem('f({{X}}, a={{A}}, b={{B}})', 'A'), null);
  assert.equal(optionalProblem('f(g({{X}}, [1, 2]), a={{A}}, b="x, y")', 'A'), null);
  assert.match(optionalProblem('f({{A}}, b={{B}})', 'A'), /must be a keyword argument of a call, as name=\{\{A\}\}/);
  assert.match(optionalProblem('{{I}}.read() < {{A}}', 'A'), /must be a keyword argument/);
  assert.match(optionalProblem('f(a={{A}}, {{X}})', 'A'), /must come after the positional arguments/);
  assert.match(optionalProblem('f(a={{A}}, x == 1)', 'A'), /must come after the positional arguments/);
});

test('an optional number starts with a value that can be removed', () => {
  const find = (items) => (items || []).reduce((found, item) => found || (item.type === 'test_say' ? item : find(item.contents)), null);
  const {kind, ...state} = find(toolbox.contents);
  // The default is a block, not a shadow, and the number without a value has nothing in its socket
  assert.deepEqual(state.inputs, {PAUSE: {block: {type: 'math_number', fields: {NUM: 2}}}});
  const workspace = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load({blocks: {languageVersion: 0, blocks: [{type: 'when_app_starts', next: {block: state}}]}}, workspace);
    const line = () => generateProgram(Blockly, python, workspace).split('\n').find((text) => text.includes('say(')).trim();
    assert.equal(line(), 'say("hi", pause=2)');
    const pause = workspace.getBlocksByType('test_say')[0].getInputTargetBlock('PAUSE');
    assert.equal(pause.isShadow(), false);
    pause.dispose();
    assert.equal(line(), 'say("hi")');
  } finally {
    workspace.dispose();
  }
});

test('the program leaves out the empty optional arguments', () => {
  const say = (state) => {
    const workspace = new Blockly.Workspace();
    try {
      const block = {type: 'test_say', ...state};
      Blockly.serialization.workspaces.load({blocks: {languageVersion: 0, blocks: [{type: 'when_app_starts', next: {block}}]}}, workspace);
      return generateProgram(Blockly, python, workspace).split('\n').find((line) => line.includes('say(')).trim();
    } finally {
      workspace.dispose();
    }
  };
  const number = (value) => ({block: {type: 'math_number', fields: {NUM: value}}});
  assert.equal(say({}), 'say("hi")');
  assert.equal(say({fields: {PORTS: ['B']}, inputs: {TIMES: number(3)}}), 'say("hi", ports="B", times=3)');
  assert.equal(say({fields: {NOTE: 'x'}, inputs: {LOUD: {block: {type: 'logic_boolean', fields: {BOOL: 'TRUE'}}}}}), 'say("hi", loud=True, note="x")');
  assert.equal(say({fields: {TEXT: '', PORTS: ['A', 'B'], NOTE: 'x'}, inputs: {TIMES: number(2)}}), 'say("", ports=["A", "B"], times=2, note="x")');
});

test('the field of a multiple dropdown holds a list and saves it in the workspace', () => {
  const workspace = new Blockly.Workspace();
  try {
    const block = workspace.newBlock('motor_run');
    const field = block.getField('PORT');
    assert.deepEqual(field.getValue(), ['A']);
    field.setValue(['C', 'A']);
    assert.deepEqual(field.getValue(), ['A', 'C']);
    assert.equal(field.getText(), 'A, C');
    // A value with no valid option is refused and the selection stays; so is an empty one, as the field is not optional
    field.setValue([]);
    field.setValue(['Z']);
    assert.deepEqual(field.getValue(), ['A', 'C']);
    // The same selection keeps the same list, so Blockly sees no change
    const before = field.getValue();
    field.setValue(['A', 'C']);
    assert.equal(field.getValue(), before);
    assert.deepEqual(Blockly.serialization.blocks.save(block).fields.PORT, ['A', 'C']);
    // An optional field starts empty, can be emptied again and still refuses unknown values
    const optionalField = workspace.newBlock('test_say').getField('PORTS');
    assert.deepEqual(optionalField.getValue(), []);
    assert.equal(optionalField.getText(), 'default');
    optionalField.setValue(['B']);
    optionalField.setValue(['Z']);
    assert.deepEqual(optionalField.getValue(), ['B']);
    optionalField.setValue([]);
    assert.deepEqual(optionalField.getValue(), []);
  } finally {
    workspace.dispose();
  }
});

test('a wrong argument is refused with the block and the argument in the message', () => {
  assert.throws(() => argument('b', 'N', {number: 8}), /b: argument N needs a kind/);
  assert.throws(() => argument('b', 'N', {kind: 'slider'}), /b: argument N needs a kind/);
  assert.throws(() => argument('b', 'N', {kind: 'number', value: 'ten'}), /b: argument N has the value ten, which is not a number/);
  assert.throws(() => argument('b', 'D', {kind: 'dropdown'}), /b: argument D needs options/);
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options: [['red', 9]], value: 'red'}), /b: argument D has the value red, which is not one of its options/);
});

test('every custom block has a Python generator', () => {
  const missing = blockTypes.filter((type) => !(type in python.pythonGenerator.forBlock));
  assert.deepEqual(missing, []);
});

test('every toolbox entry loads into a workspace', () => {
  const workspace = new Blockly.Workspace();
  const load = (items) => {
    for (const item of items || []) {
      if (item.kind === 'block') {
        const {kind, ...state} = item;
        assert.doesNotThrow(() => Blockly.serialization.blocks.append(state, workspace), `toolbox entry ${item.type}`);
      }
      load(item.contents);
    }
  };
  try {
    load(toolbox.contents);
  } finally {
    workspace.dispose();
  }
});

test('every custom block is in the toolbox', () => {
  const inToolbox = new Set();
  const walk = (items) => {
    for (const item of items || []) {
      if (item.kind === 'block') inToolbox.add(item.type);
      walk(item.contents);
    }
  };
  walk(toolbox.contents);
  const missing = blockTypes.filter((type) => !inToolbox.has(type));
  assert.deepEqual(missing, []);
});

test('the More blocks of the motors and of the movement are in a sub-category of their category', () => {
  for (const [name, type] of [
    ['Motors', 'motor_set_acceleration'],
    ['Movement', 'robot_set_acceleration'],
  ]) {
    const category = toolbox.contents.find((item) => item.name === name);
    const more = category.contents.at(-1);
    assert.equal(more.kind, 'category', `${name} ends with its sub-category`);
    assert.equal(more.name, 'More');
    assert.equal(more.colour, category.colour);
    assert.ok(more.contents.some((item) => item.type === type));
    assert.ok(category.contents.slice(0, -1).every((item) => item.kind === 'block'));
  }
  assert.ok(!toolbox.contents.some((item) => /More|\//.test(item.name)));
});
