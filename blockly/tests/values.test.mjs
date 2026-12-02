// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The values of an event: the block of each value, the parameters of the generated function,
// and the value that comes back on the event block after it was dragged out.

import assert from 'node:assert/strict';
import {test} from 'node:test';

import * as Blockly from 'blockly';
import * as En from 'blockly/msg/en';
import * as python from 'blockly/python';

import {fillValueSlots, generateProgram, install} from '../src/index.js';
import {eventValues} from '../src/values.js';
import {loadDeclarations, loadDemoDeclarations} from '../tools/declarations.mjs';

Blockly.setLocale(En);
install(Blockly, python, [...loadDeclarations(), ...loadDemoDeclarations()]);

const CODE = 'code_scanner_when_detected__code';

function workspaceOf(blocks, variables = []) {
  const workspace = new Blockly.Workspace();
  Blockly.serialization.workspaces.load({variables, blocks: {languageVersion: 0, blocks}}, workspace);
  fillValueSlots(Blockly, workspace);
  return workspace;
}

const compare = (value, text) => ({type: 'logic_compare', fields: {OP: 'EQ'}, inputs: {A: {block: {type: value}}, B: {block: {type: 'text', fields: {TEXT: text}}}}});
const ifBlock = (condition) => ({type: 'controls_if', inputs: {IF0: {block: condition}, DO0: {block: {type: 'sound_stop'}}}});

test('a stack that uses a value becomes a function with the values as parameters', () => {
  const workspace = workspaceOf([{type: 'code_scanner_when_detected', next: {block: ifBlock(compare(CODE, 'open'))}}]);
  const program = generateProgram(Blockly, python, workspace);
  assert.match(program, /@code_scanner\.on_detect\ndef code_scanner_when_detected\(code\):\n    if code == 'open':/);
  workspace.dispose();
});

test('a stack that uses no value becomes a function without parameters', () => {
  const workspace = workspaceOf([{type: 'code_scanner_when_detected', next: {block: {type: 'sound_stop'}}}]);
  assert.match(generateProgram(Blockly, python, workspace), /def code_scanner_when_detected\(\):/);
  workspace.dispose();
});

test('a function takes every value of the event when its stack uses one', () => {
  const stack = {type: 'controls_if', inputs: {IF0: {block: {type: 'logic_compare', fields: {OP: 'GT'}, inputs: {A: {block: {type: 'vision_when_detected__x'}}, B: {block: {type: 'math_number', fields: {NUM: 100}}}}}}}};
  const workspace = workspaceOf([{type: 'vision_when_detected', fields: {LABEL: 'cat'}, next: {block: stack}}]);
  const program = generateProgram(Blockly, python, workspace);
  assert.match(program, /@vision\.on_detect\("cat"\)\ndef vision_when_detected\(confidence, x, y\):\n    if x > 100:/);
  workspace.dispose();
});

test('an event block gets a block for each of its values, and a new one when it is dragged out', () => {
  const workspace = workspaceOf([{type: 'code_scanner_when_detected'}]);
  const [event] = workspace.getBlocksByType('code_scanner_when_detected');
  const first = event.getInputTargetBlock('CODE');
  assert.equal(first.type, CODE);
  first.unplug();
  fillValueSlots(Blockly, workspace);
  const second = event.getInputTargetBlock('CODE');
  assert.equal(second.type, CODE);
  assert.notEqual(second.id, first.id);
  assert.equal(workspace.getBlocksByType(CODE).length, 2);
  workspace.dispose();
});

test('only the block of a value fits in its place on the event block', () => {
  const workspace = workspaceOf([{type: 'vision_when_detected'}]);
  const [event] = workspace.getBlocksByType('vision_when_detected');
  const checker = workspace.connectionChecker;
  const fits = (type) => {
    const block = workspace.newBlock(type);
    const result = checker.doTypeChecks(event.getInput('X').connection, block.outputConnection);
    block.dispose();
    return result;
  };
  assert.equal(fits('vision_when_detected__x'), true);
  assert.equal(fits('vision_when_detected__y'), false);
  assert.equal(fits('math_number'), false);
  workspace.dispose();
});

test('a value outside a stack of its event is disabled, and generates nothing', async () => {
  const workspace = workspaceOf([{type: 'code_scanner_when_detected'}, {type: 'when_app_starts', next: {block: ifBlock(compare(CODE, 'open'))}}]);
  // The blocks check themselves when the events of the workspace fire, on the next tick
  const loose = workspace.getBlocksByType(CODE).find((block) => block.getRootBlock().type === 'when_app_starts');
  loose.onchange({group: ''});
  assert.equal(loose.isEnabled(), false);
  const inPlace = workspace.getBlocksByType(CODE).find((block) => block.getRootBlock().type === 'code_scanner_when_detected');
  inPlace.onchange({group: ''});
  assert.equal(inPlace.isEnabled(), true);
  workspace.dispose();
});

test('a variable of the user does not take the name of a parameter', () => {
  const stack = {type: 'variables_set', fields: {VAR: {id: 'v1'}}, inputs: {VALUE: {block: {type: CODE}}}};
  const workspace = workspaceOf([{type: 'code_scanner_when_detected', next: {block: stack}}], [{name: 'code', id: 'v1'}]);
  const program = generateProgram(Blockly, python, workspace);
  assert.match(program, /def code_scanner_when_detected\(code\):\n    global code2\n    code2 = code/);
  workspace.dispose();
});

test('a declaration with wrong values is refused', () => {
  const checks = {number: 'Number', text: 'String', any: null};
  const event = (values, extra = {}) => ({kind: 'event', message: 'when %CODE', python: '@x.on', values, ...extra});
  assert.deepEqual(Object.keys(eventValues('e', event([{name: 'CODE', output: 'text'}, {name: 'SIZE'}]), checks)), ['CODE', 'SIZE']);
  assert.throws(() => eventValues('e', {...event([{name: 'CODE'}]), kind: 'statement'}, checks), /only an event can have values/);
  assert.throws(() => eventValues('e', event({CODE: {output: 'text'}}), checks), /values is a list/);
  assert.throws(() => eventValues('e', event([{name: 'code'}]), checks), /name in uppercase/);
  assert.throws(() => eventValues('e', event([{name: 'CODE'}, {name: 'CODE'}]), checks), /name of its own/);
  assert.throws(() => eventValues('e', event([{name: 'CODE'}], {args: {CODE: {kind: 'text'}}}), checks), /name of its own/);
  assert.throws(() => eventValues('e', event([{name: 'CODE', output: 'list'}]), checks), /not number, text or any/);
});
