// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Entry point of the Blockly engine, used by App Lab's editor, by the PoC editor page and by the Node tests.
// Blockly and its Python generator are passed in, so the same modules work with the UMD bundles loaded by
// script tags and with the npm package. The blocks that need logic (events, control, timer, operators) are
// code here; every other block comes from the blocks.yaml declarations the host discovered, see declared.js.

import * as controlBlocks from './blocks/control.js';
import * as eventsBlocks from './blocks/events.js';
import * as operatorsBlocks from './blocks/operators.js';
import * as sensorsBlocks from './blocks/sensors.js';
import {installDeclared} from './declared.js';
import * as events from './generators/events.js';
import * as control from './generators/control.js';
import * as operators from './generators/operators.js';
import * as sensors from './generators/sensors.js';
import {generateProgram, installProgram} from './program.js';
import {buildToolbox} from './toolbox.js';

export const blockDefinitions = [...eventsBlocks.blocks, ...controlBlocks.blocks, ...sensorsBlocks.blocks, ...operatorsBlocks.blocks];

const generators = [events, control, sensors, operators];

/**
 * Registers the editor-owned blocks, the declared ones and their Python generators. Call once per page or
 * process. Returns the palette and the types of every custom block.
 */
export function install(Blockly, python, declarations = []) {
  Blockly.common.defineBlocksWithJsonArray(blockDefinitions);
  installProgram(Blockly, python);
  for (const module of generators) module.install(python.pythonGenerator, python.Order, Blockly);
  const categories = installDeclared(Blockly, python, declarations);
  const declaredTypes = declarations.flatMap((d) => Object.keys(d.blocks || {}));
  return {toolbox: buildToolbox(categories), blockTypes: [...blockDefinitions.map((b) => b.type), ...declaredTypes]};
}

export {generateProgram};
