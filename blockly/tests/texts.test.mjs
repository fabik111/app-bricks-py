// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The translations of the texts of a declaration: the language that is shown, the declarations that are
// refused, and blocks in another language that generate the same Python.

import assert from 'node:assert/strict';
import {test} from 'node:test';

import * as Blockly from 'blockly';
import * as En from 'blockly/msg/en';
import * as python from 'blockly/python';

import {generateProgram, install, languagesOf} from '../src/index.js';
import {candidates, localise, localiseDeclarations, textProblem} from '../src/texts.js';
import {loadDeclarations, loadDemoDeclarations} from '../tools/declarations.mjs';

Blockly.setLocale(En);
const declarations = [...loadDeclarations(), ...loadDemoDeclarations()];
// The tag of a browser, with a region that no text has
install(Blockly, python, declarations, 'de-DE');

const declarationOf = (block) => [{module: 'demo', version: 1, instances: {robot: {class: 'Robot'}}, category: 'Movement', blocks: {robot_move: block}}];
const MOVE = {
  kind: 'statement',
  message: {en: 'move %DIRECTION for %VALUE', it: 'muovi %DIRECTION per %VALUE', de: 'fahre %VALUE %DIRECTION', 'pt-BR': 'mova %DIRECTION por %VALUE'},
  tooltip: {en: 'Move straight.', it: 'Muovi in linea retta.'},
  args: {DIRECTION: {kind: 'dropdown', options: [[{en: 'forward', it: 'avanti'}, 'forward'], ['back', 'back'], [1, 'one']]}, VALUE: {kind: 'number', value: 10}},
  python: '{{robot}}.move({{DIRECTION}}, {{VALUE}})',
};

test('a text is shown in the tag of the user, then in its language alone, then in English', () => {
  const text = {en: 'colour', 'en-US': 'color', it: 'colore', 'pt-BR': 'cor'};
  assert.deepEqual(candidates('pt-BR'), ['pt-BR', 'pt', 'en']);
  assert.deepEqual(candidates('it_it'), ['it-IT', 'it', 'en']);
  assert.equal(localise(text, 'it'), 'colore');
  assert.equal(localise(text, 'it-IT'), 'colore');
  assert.equal(localise(text, 'en-US'), 'color');
  assert.equal(localise(text, 'pt-BR'), 'cor');
  // No text for Portuguese alone, and none for French
  assert.equal(localise(text, 'pt-PT'), 'colour');
  assert.equal(localise(text, 'fr'), 'colour');
  assert.equal(localise(text, undefined), 'colour');
  assert.equal(localise('plain', 'it'), 'plain');
});

test('a declaration comes back with plain strings in one language, and the rest as it was', () => {
  const [{blocks}] = localiseDeclarations(declarationOf(MOVE), 'it');
  assert.equal(blocks.robot_move.message, 'muovi %DIRECTION per %VALUE');
  assert.equal(blocks.robot_move.tooltip, 'Muovi in linea retta.');
  assert.deepEqual(blocks.robot_move.args.DIRECTION.options, [['avanti', 'forward'], ['back', 'back'], [1, 'one']]);
  assert.equal(blocks.robot_move.python, MOVE.python);
  // German has no tooltip and no option label, so those are in English
  const german = localiseDeclarations(declarationOf(MOVE), 'de')[0].blocks.robot_move;
  assert.equal(german.message, 'fahre %VALUE %DIRECTION');
  assert.equal(german.tooltip, 'Move straight.');
  assert.deepEqual(german.args.DIRECTION.options[0], ['forward', 'forward']);
});

test('the label of a value of an event has translations too', () => {
  const event = {kind: 'event', message: {en: 'when code %CODE', it: 'quando codice %CODE'}, values: [{name: 'CODE', label: {en: 'code', it: 'codice'}}, {name: 'X'}], python: '@{{robot}}.on_code'};
  const [{blocks}] = localiseDeclarations(declarationOf(event), 'it');
  assert.deepEqual(blocks.robot_move.values, [{name: 'CODE', label: 'codice'}, {name: 'X'}]);
});

test('a text is a string or its translations, with English and with language tags', () => {
  assert.equal(textProblem('plain'), null);
  assert.equal(textProblem({en: 'a', it: 'b', 'pt-BR': 'c'}), null);
  assert.match(textProblem({it: 'b'}), /must have a text for "en"/);
  assert.match(textProblem({en: 'a', italian: 'b'}), /not a tag/);
  assert.match(textProblem({en: 'a', 'pt-br': 'b'}), /not a tag/);
  assert.match(textProblem({en: 'a', it: 1}), /must have a text for the language "it"/);
  assert.match(textProblem(['a']), /must be a text/);
  // Only the label of an option can be a number
  assert.match(textProblem(1), /must be a text/);
  assert.equal(textProblem(1, true), null);
});

test('a wrong text is refused in every language, not only in the one that is shown', () => {
  const refused = (change, pattern) => {
    const block = structuredClone(MOVE);
    change(block);
    assert.throws(() => localiseDeclarations(declarationOf(block), 'en'), pattern);
  };
  refused((block) => delete block.message.en, /robot_move: message must have a text for "en"/);
  refused((block) => (block.tooltip.italiano = 'x'), /robot_move: tooltip has the language "italiano"/);
  refused((block) => (block.args.DIRECTION.options[0][0] = {it: 'avanti'}), /robot_move: an option of DIRECTION must have a text for "en"/);
  refused((block) => (block.message.it = 'muovi %DIRECTION per 10'), /robot_move: the message for "it" must name the arguments of the "en" one: DIRECTION, VALUE/);
  refused((block) => (block.message.de = 'fahre %VALUE %DIRECTION %UNIT'), /the message for "de"/);
});

test('the languages of the declarations are listed with English first', () => {
  assert.deepEqual(languagesOf(declarationOf(MOVE)), ['en', 'de', 'it', 'pt-BR']);
  assert.deepEqual(languagesOf(declarationOf({...MOVE, message: 'move', tooltip: 'x', args: {}})), ['en']);
  assert.ok(languagesOf(declarations).includes('it'));
});

test('blocks in another language have its texts, with English where a text has no translation', () => {
  const workspace = new Blockly.Workspace();
  const look = workspace.newBlock('vision_look');
  // The German label puts the arguments in another order
  assert.deepEqual(look.inputList.flatMap((input) => [...input.fieldRow.map((field) => field.getText()), input.name]).filter(Boolean), ['schaue', 'SECONDS', 'Sekunden nach', 'links']);
  assert.equal(look.getTooltip(), 'Turn the camera to one side for a time.');
  const scanner = workspace.newBlock('code_scanner_when_detected');
  assert.match(scanner.toString(), /^wenn ich einen Code/);
  // The label of the value has no German text
  assert.equal(workspace.newBlock('code_scanner_when_detected__code').toString(), 'code');
  // A block without translations is the same in every language
  assert.equal(workspace.newBlock('app_reset_timer').toString(), 'reset timer');
  workspace.dispose();
});

test('the generated Python is the same in every language', () => {
  const workspace = new Blockly.Workspace();
  const look = {type: 'vision_look', fields: {DIRECTION: 'right'}, inputs: {SECONDS: {block: {type: 'math_number', fields: {NUM: 3}}}}};
  Blockly.serialization.workspaces.load({blocks: {languageVersion: 0, blocks: [{type: 'when_app_starts', next: {block: look}}]}}, workspace);
  assert.match(generateProgram(Blockly, python, workspace), /def when_app_starts\(\):\n    vision\.look\("right", 3\)\n/);
  workspace.dispose();
});
