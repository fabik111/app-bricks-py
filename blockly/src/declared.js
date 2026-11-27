// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Blocks declared in data, a blocks.yaml next to the Python it describes (see README "Declaring blocks").
// Each declaration becomes Blockly block definitions, template-driven Python generators and palette
// entries, with no code per brick.
//
// A declaration, already parsed from YAML and tagged with the Python module its file sits in:
//   module: arduino.app_bricks.motor   the package the file was found in, where the imports come from
//   instance: motor = Motor()          optional, the instance line; Motor is imported from the module
//   names: [Leds]                      optional, names imported from the module without an instance
//   imports: [time, "from x import y"] optional, module names or import lines every block needs
//   requires_start: false              true when the brick must be started by App.run() before any block runs
//   category: Motors                   default palette category of the blocks
//   colour: "#0090F5"
//   blocks:
//     motor_run:                       the Blockly block type
//       kind: statement                statement | expression | boolean | event, whose python is the condition that runs the stack
//       trigger: changed               for an event: run the stack when the python value changes instead
//       category: More Motors          optional override
//       message: "%PORT run %DIRECTION for %VALUE %UNIT"   %NAME marks an argument, %% a literal percent
//       tooltip: ...
//       args:
//         PORT: {dropdown: [[label, value], [label, value, code]]}   code is emitted verbatim instead of "value"
//         VALUE: {number: 1}           a number socket with that default (shadow block and fallback)
//         WHEN: {boolean: true}        a boolean socket
//         TEXT: {text: hello}          a text field
//       python: "{{instance}}.run({{PORT}}, {{DIRECTION}}, {{VALUE}}, {{UNIT}})"
//       imports: [time]                optional, for this block only

import {EVENT_TYPES} from './program.js';

const ATOMIC_EXPRESSION = /^[\w.]+(\(.*\))?$/;

/** Registers every declared block and returns the palette categories they fill, name -> {colour, entries}. */
export function installDeclared(Blockly, python, declarations) {
  const gen = python.pythonGenerator;
  const {Order} = python;
  const categories = new Map();

  for (const declaration of declarations) {
    const instance = parseInstance(declaration);
    for (const [type, spec] of Object.entries(declaration.blocks || {})) {
      const {definition, order} = blockDefinition(type, spec, declaration.colour);
      Blockly.common.defineBlocksWithJsonArray([definition]);
      const render = blockGenerator(spec, order, instance, declaration, Order);
      gen.forBlock[type] = spec.kind === 'event' ? eventGenerator(type, spec, render, instance) : render;
      if (spec.kind === 'event') EVENT_TYPES.add(type);
      if (declaration.requires_start) gen.arduino.requiresStart.add(type);

      const name = spec.category || declaration.category;
      if (!categories.has(name)) categories.set(name, {colour: declaration.colour, entries: []});
      categories.get(name).entries.push(toolboxEntry(type, spec, order));
    }
  }
  return categories;
}

export function parseInstance(declaration) {
  if (!declaration.instance) return null;
  const match = /^(\w+)\s*=\s*(\w+)\(/.exec(declaration.instance.trim());
  if (!match) throw new Error(`${declaration.module}: instance must look like "name = Class()", got "${declaration.instance}"`);
  const [, name, className] = match;
  return {name, line: declaration.instance.trim(), importLine: `from ${declaration.module} import ${className}`};
}

/** The Blockly JSON definition and the argument names in message order. */
function blockDefinition(type, spec, colour) {
  const args = spec.args || {};
  const order = [];
  const message0 = spec.message.replace(/%(%|[A-Z_][A-Z0-9_]*)/g, (match, name) => {
    if (name === '%') return '%%';
    if (!(name in args)) throw new Error(`${type}: message uses %${name} but args has no ${name}`);
    order.push(name);
    return `%${order.length}`;
  });
  const definition = {type, message0, args0: order.map((name) => argDefinition(type, name, args[name])), colour};
  if (spec.tooltip) definition.tooltip = spec.tooltip;
  if (spec.inline) definition.inputsInline = true;
  if (spec.kind === 'expression') definition.output = 'Number';
  else if (spec.kind === 'boolean') definition.output = 'Boolean';
  else if (spec.kind === 'event') Object.assign(definition, {nextStatement: null, hat: 'cap'});
  else Object.assign(definition, {previousStatement: null, nextStatement: null});
  return {definition, order};
}

function argDefinition(type, name, arg) {
  if ('dropdown' in arg) return {type: 'field_dropdown', name, options: dropdownOptions(arg.dropdown).map(([label, value]) => [label, value])};
  if ('number' in arg) return {type: 'input_value', name, check: 'Number'};
  if ('boolean' in arg) return {type: 'input_value', name, check: 'Boolean'};
  if ('text' in arg) return {type: 'field_input', name, text: String(arg.text)};
  throw new Error(`${type}: argument ${name} must be a dropdown, number, boolean or text`);
}

/** Dropdown options as [label, value, code?] triples, from the list form or the {value: label} mapping form. */
function dropdownOptions(dropdown) {
  if (Array.isArray(dropdown)) return dropdown.map((option) => option.map(String));
  return Object.entries(dropdown).map(([value, label]) => [String(label), String(value)]);
}

function blockGenerator(spec, order, instance, declaration, Order) {
  const args = spec.args || {};
  const names = (declaration.names || []).map((name) => `from ${declaration.module} import ${name}`);
  const imports = [...names, ...(declaration.imports || []), ...(spec.imports || [])];
  return function (block, generator) {
    if (instance) generator.arduino.useInstance(instance.name, instance.importLine, instance.line);
    for (const spec of imports) generator.arduino.useImport(spec);

    const code = spec.python.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => {
      if (name === 'instance') {
        if (!instance) throw new Error(`${block.type}: template uses {{instance}} but the declaration has no instance`);
        return instance.name;
      }
      const arg = args[name];
      if (!arg) throw new Error(`${block.type}: template uses {{${name}}} but args has no ${name}`);
      if ('dropdown' in arg) {
        const value = block.getFieldValue(name);
        const option = dropdownOptions(arg.dropdown).find(([, v]) => v === value);
        return option && option[2] !== undefined ? option[2] : JSON.stringify(value);
      }
      if ('number' in arg) return generator.valueToCode(block, name, Order.NONE) || String(arg.number);
      if ('boolean' in arg) return generator.valueToCode(block, name, Order.NONE) || 'False';
      return JSON.stringify(block.getFieldValue(name));
    });

    if (spec.kind === 'expression' || spec.kind === 'boolean' || spec.kind === 'event') return [code, ATOMIC_EXPRESSION.test(code) ? Order.ATOMIC : Order.NONE];
    return `${code}\n`;
  };
}

/** A declared event: its rendered template is the condition of a stack, see program.js conditionStack. */
function eventGenerator(type, spec, renderTemplate, instance) {
  // The function is named after the brick: when_distance_sensor
  const base = `when_${instance ? instance.name : type}`;
  // The template is a condition the stack runs on when it turns true, or, with `trigger: changed`, a reading
  // the stack runs on when it changes value
  const changed = spec.trigger === 'changed';
  return function (block, generator) {
    const [expression] = renderTemplate(block, generator);
    const vars = changed ? {VALUE: expression} : {CONDITION: expression};
    generator.arduino.conditionStack(block, base, changed ? 'changed' : 'condition', vars, `when ${expression}${changed ? ' changes' : ''}`);
    return '';
  };
}

/** The palette entry: the block with a math_number shadow on each number socket. */
function toolboxEntry(type, spec, order) {
  const inputs = {};
  for (const name of order) {
    const arg = spec.args[name];
    if ('number' in arg) inputs[name] = {shadow: {type: 'math_number', fields: {NUM: arg.number}}};
  }
  return {kind: 'block', type, inputs};
}
