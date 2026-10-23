// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Every block type data/mapping.yaml points to must exist, as one of our blocks or a Blockly built-in,
// every one of our blocks must have a Python generator and a palette entry, and the palette must load.

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

import * as Blockly from 'blockly';
import * as En from 'blockly/msg/en';
import * as python from 'blockly/python';

import {install} from '../src/index.js';
import {loadDeclarations} from '../tools/declarations.mjs';

Blockly.setLocale(En);
const declarations = loadDeclarations();
const {toolbox, blockTypes} = install(Blockly, python, declarations);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mapping = readFileSync(join(root, 'data', 'mapping.yaml'), 'utf8');
const mappedTypes = [...mapping.matchAll(/^\s+block:\s*"?([A-Za-z_][\w]*)"?\s*$/gm)].map((m) => m[1]).filter((t) => t !== 'null');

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

test('mapping.yaml names block types', () => {
  assert.ok(mappedTypes.length > 50, `found only ${mappedTypes.length} block references`);
});

test('every mapped block type exists', () => {
  const missing = [...new Set(mappedTypes)].filter((type) => !(type in Blockly.Blocks));
  assert.deepEqual(missing, []);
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
