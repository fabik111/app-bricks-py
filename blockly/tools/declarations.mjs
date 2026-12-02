// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Finds the block declarations by scanning the library, the way App Lab will do without a Python
// interpreter: the blocks.framework.yaml of the framework, then every blocks.yaml under src/arduino/,
// whatever package it belongs to (a brick, app_utils, ...). The Python module a file belongs to is its folder, relative to src/, so the
// loader can derive the imports. Nothing is pre-generated, a new brick appears on the next scan.

import {readdirSync, readFileSync} from 'node:fs';
import {dirname, join, relative, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

import {parse} from 'yaml';

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE_ROOT = join(REPO_ROOT, 'src');
const SKIP = new Set(['__pycache__', 'node_modules']);

/** Every declaration, tagged with its Python module and source file: the framework first, then the bricks in path order. */
export function loadDeclarations(sourceRoot = SOURCE_ROOT) {
  const root = join(sourceRoot, 'arduino');
  // The first framework file found wins, any other one is ignored
  const frameworks = findFiles(root, 'blocks.framework.yaml').slice(0, 1);
  return [...frameworks, ...findFiles(root, 'blocks.yaml')].map((file) => ({
    module: relative(sourceRoot, dirname(file)).split(sep).join('.'),
    source: file,
    ...read(file),
  }));
}

/** The declarations of the demo bricks, which only the test editor loads. They are not in the library. */
export function loadDemoDeclarations(demoRoot = join(REPO_ROOT, 'blockly', 'demo')) {
  return findFiles(demoRoot, 'blocks.yaml').map((file) => ({
    module: `demo.${relative(demoRoot, dirname(file)).split(sep).join('.')}`,
    source: file,
    ...read(file),
  }));
}

function findFiles(dir, name) {
  const found = [];
  for (const entry of readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory() && !SKIP.has(entry.name)) found.push(...findFiles(join(dir, entry.name), name));
    else if (entry.isFile() && entry.name === name) found.push(join(dir, entry.name));
  }
  return found;
}

function read(file) {
  try {
    return parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`${file}: ${error.message}`);
  }
}
