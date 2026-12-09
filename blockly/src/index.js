// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Entry point of the editor's engine, shared by the editor page and the Node tests. Blockly and its Python
// generator are passed in, so the same modules work with the UMD bundles loaded by script tags and with the
// npm package. The blocks that need logic (control, operators) are code here; every other block comes from
// the declarations discovered in the bricks library: the blocks.framework.yaml of the framework and the
// blocks.yaml of the bricks, see declared.js.

import * as controlBlocks from './blocks/control.js';
import * as operatorsBlocks from './blocks/operators.js';
import {installDeclared, parseInstances} from './declared.js';
import {registerComposite} from './fields/composite.js';
import {registerMultipleDropdown} from './fields/multiple_dropdown.js';
import {registerTyped} from './fields/typed.js';
import * as control from './generators/control.js';
import * as operators from './generators/operators.js';
import {generateProgram, installProgram, setShell} from './program.js';
import {localiseDeclarations} from './texts.js';
import {buildToolbox} from './toolbox.js';

export const blockDefinitions = [...controlBlocks.blocks, ...operatorsBlocks.blocks];

const generators = [control, operators];

/**
 * Registers the editor-owned blocks, the declared ones and their Python generators. Call once per page or
 * process. Returns the palette and the types of every custom block. The texts of the declared blocks are
 * in the given language, a tag such as it or pt-BR, or in English when a text has no translation for it.
 */
export function install(Blockly, python, declarations = [], language = 'en') {
  registerMultipleDropdown(Blockly);
  registerTyped(Blockly);
  registerComposite(Blockly);
  Blockly.common.defineBlocksWithJsonArray(blockDefinitions);
  installProgram(Blockly, python);
  for (const module of generators) module.install(python.pythonGenerator, python.Order, Blockly);
  // The framework declaration has the `app` section, which says how an app runs: the first one wins, and
  // any other one is ignored with its blocks
  const framework = declarations.find((d) => d.app);
  // Every language of every text is checked here, then the blocks are built from plain strings
  const used = localiseDeclarations(
    declarations.filter((d) => !d.app || d === framework),
    language,
  );
  setShell(python, framework, framework && parseInstances(framework));
  const categories = installDeclared(Blockly, python, used);
  const declaredTypes = used.flatMap((d) => Object.keys(d.blocks || {}));
  return {toolbox: buildToolbox(categories), blockTypes: [...blockDefinitions.map((b) => b.type), ...declaredTypes]};
}

export {generateProgram};
export {languagesOf} from './texts.js';
export {fillValueSlots} from './values.js';
