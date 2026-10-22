// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Every fixtures/<name>.workspace.json must generate fixtures/<name>.expected.py.
// Run with UPDATE_FIXTURES=1 to rewrite the expected files after an intended generator change.

import assert from 'node:assert/strict';
import {readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';

import * as Blockly from 'blockly';
import * as En from 'blockly/msg/en';
import * as python from 'blockly/python';

import {generateProgram, install} from '../../src/arduino/app_blocks/index.js';
import {loadDeclarations} from '../tools/declarations.mjs';

Blockly.setLocale(En);
install(Blockly, python, loadDeclarations());

const fixtures = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

export function generate(workspaceJson) {
  const workspace = new Blockly.Workspace();
  try {
    Blockly.serialization.workspaces.load(workspaceJson, workspace);
    return generateProgram(Blockly, python, workspace);
  } finally {
    workspace.dispose();
  }
}

for (const file of readdirSync(fixtures).filter((f) => f.endsWith('.workspace.json')).sort()) {
  const name = file.replace('.workspace.json', '');
  test(name, () => {
    const code = generate(JSON.parse(readFileSync(join(fixtures, file), 'utf8')));
    const expectedFile = join(fixtures, `${name}.expected.py`);
    if (process.env.UPDATE_FIXTURES) writeFileSync(expectedFile, code);
    assert.equal(code, readFileSync(expectedFile, 'utf8'));
  });
}

test('generating twice gives the same program', () => {
  const json = JSON.parse(readFileSync(join(fixtures, 'two_stacks.workspace.json'), 'utf8'));
  assert.equal(generate(json), generate(json));
});
