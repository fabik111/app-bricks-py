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
