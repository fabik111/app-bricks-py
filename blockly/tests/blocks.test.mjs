// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The library must declare its blocks and how a program runs, every one of our blocks must have a Python
// generator and a palette entry, and the palette must load.

import assert from 'node:assert/strict';
import {test} from 'node:test';

import * as Blockly from 'blockly';
import * as En from 'blockly/msg/en';
import * as python from 'blockly/python';

import {argument} from '../src/declared.js';
import {normalise, selectAll, selectionText, toggle} from '../src/fields/multiple_dropdown.js';
import {install} from '../src/index.js';
import {loadDeclarations} from '../tools/declarations.mjs';

Blockly.setLocale(En);
const declarations = loadDeclarations();
const {toolbox, blockTypes} = install(Blockly, python, declarations);

test('the library declares blocks next to the Python they describe', () => {
  const modules = declarations.map((d) => d.module);
  assert.deepEqual(modules, ['arduino.app_bricks.distance_sensor', 'arduino.app_bricks.motor', 'arduino.app_bricks.robot', 'arduino.app_bricks.wave_generator', 'arduino.app_utils']);
});

test('the library declares how a program runs', () => {
  const programs = declarations.filter((d) => d.program);
  assert.deepEqual(programs.map((d) => d.module), ['arduino.app_bricks.robot']);
  assert.equal(programs[0].program.run, 'App.run(user_loop={{loop}})');
  assert.equal(programs[0].program.events.program_starts, '@{{instance}}.when_program_starts');
});

test('an argument has a kind, a default value and, for a dropdown, options', () => {
  assert.deepEqual(argument('b', 'N', {kind: 'number'}), {kind: 'number', value: 0, fallback: '0'});
  assert.deepEqual(argument('b', 'N', {kind: 'number', value: 17.5}), {kind: 'number', value: 17.5, fallback: '17.5'});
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
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options, multiple: true, value: []}), /b: argument D must select at least one option/);
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options, multiple: true, value: [9, 7]}), /b: argument D has the value 7, which is not one of its options/);
  assert.throws(() => argument('b', 'N', {kind: 'number', multiple: true}), /b: argument N can set multiple, true or false, only on a dropdown/);
  assert.throws(() => argument('b', 'D', {kind: 'dropdown', options, multiple: 'yes'}), /b: argument D can set multiple/);
});

test('a selection of several options keeps their order and never becomes empty', () => {
  const options = [['a', 'A'], ['b', 'B'], ['c', 'C']];
  assert.deepEqual(normalise(options, ['C', 'A', 'C']), ['A', 'C']);
  assert.deepEqual(normalise(options, 'B'), ['B']);
  assert.deepEqual(normalise(options, ['Z']), []);
  assert.deepEqual(toggle(options, ['B'], 'A'), ['A', 'B']);
  assert.deepEqual(toggle(options, ['A', 'B'], 'A'), ['B']);
  assert.deepEqual(toggle(options, ['B'], 'B'), ['B']);
  assert.deepEqual(selectAll(options), ['A', 'B', 'C']);
  assert.equal(selectionText(options, ['A', 'C']), 'a, c');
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
    // A value with no valid option is refused and the selection stays
    field.setValue([]);
    field.setValue(['Z']);
    assert.deepEqual(field.getValue(), ['A', 'C']);
    // The same selection keeps the same list, so Blockly sees no change
    const before = field.getValue();
    field.setValue(['A', 'C']);
    assert.equal(field.getValue(), before);
    assert.deepEqual(Blockly.serialization.blocks.save(block).fields.PORT, ['A', 'C']);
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
