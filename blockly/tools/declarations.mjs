// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Finds the block declarations by scanning the bricks for a blocks.yaml, the way App Lab will do without a
// Python interpreter: every src/arduino/app_bricks/<brick>/blocks.yaml, plus the editor's own declarations
// under blockly/src/definitions/. Nothing is pre-generated, a new brick appears on the next scan.

import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

import {parse} from 'yaml';

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BRICKS_DIR = join(REPO_ROOT, 'src', 'arduino', 'app_bricks');
const EDITOR_DIR = join(REPO_ROOT, 'blockly', 'src', 'definitions');

/** Every declaration, tagged with its brick folder name (null for editor-owned ones) and source file. */
export function loadDeclarations() {
  const declarations = [];
  for (const brick of readdirSync(BRICKS_DIR).sort()) {
    const file = join(BRICKS_DIR, brick, 'blocks.yaml');
    if (existsSync(file)) declarations.push({brick, source: file, ...read(file)});
  }
  for (const name of readdirSync(EDITOR_DIR).filter((f) => f.endsWith('.yaml')).sort()) {
    const file = join(EDITOR_DIR, name);
    declarations.push({brick: null, source: file, ...read(file)});
  }
  return declarations;
}

function read(file) {
  try {
    return parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
  }
}
