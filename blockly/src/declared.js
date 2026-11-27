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
//       args:                          each argument has a kind and an optional value, its default
//         PORT: {kind: dropdown, options: [[label, value], [label, value, code]], value: B}
//                                      a menu; code is emitted verbatim instead of "value", the first option is the default
//         PORTS: {kind: dropdown, options: [...], multiple: true, value: [A, B]}
//                                      a menu that selects several options; the value is a list, and the Python
//                                      emitted is the value alone for one option and a list for several
//         VALUE: {kind: number, value: 1}      a number socket; the value is the shadow block and the fallback, 0 by default
//         WHEN: {kind: boolean, value: true}   a boolean socket; the value is the fallback, false by default
//         TEXT: {kind: text, value: hello}     a text field
//       python: "{{instance}}.run({{PORT}}, {{DIRECTION}}, {{VALUE}}, {{UNIT}})"
//       imports: [time]                optional, for this block only

import {FIELD_TYPE as MULTIPLE_DROPDOWN, normalise} from './fields/multiple_dropdown.js';
import {EVENT_TYPES} from './program.js';

const ATOMIC_EXPRESSION = /^[\w.]+(\(.*\))?$/;
const ARGUMENT_KINDS = ['dropdown', 'number', 'boolean', 'text'];

/** Registers every declared block and returns the palette categories they fill, name -> {colour, entries}. */
export function installDeclared(Blockly, python, declarations) {
  const gen = python.pythonGenerator;
  const {Order} = python;
  const categories = new Map();

  for (const declaration of declarations) {
    const instance = parseInstance(declaration);
    for (const [type, spec] of Object.entries(declaration.blocks || {})) {
      const args = Object.fromEntries(Object.entries(spec.args || {}).map(([name, arg]) => [name, argument(type, name, arg)]));
      const {definition, order} = blockDefinition(type, spec, args, declaration.colour);
      Blockly.common.defineBlocksWithJsonArray([definition]);
      const render = blockGenerator(spec, args, instance, declaration, Order);
      gen.forBlock[type] = spec.kind === 'event' ? eventGenerator(type, spec, render, instance) : render;
      if (spec.kind === 'event') EVENT_TYPES.add(type);
      if (declaration.requires_start) gen.arduino.requiresStart.add(type);

      const name = spec.category || declaration.category;
      if (!categories.has(name)) categories.set(name, {colour: declaration.colour, entries: []});
      categories.get(name).entries.push(toolboxEntry(type, args, order));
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

/** One declared argument, checked: its kind, its default value, and for a dropdown its options as [label, value, code?] strings. */
export function argument(type, name, arg) {
  const where = `${type}: argument ${name}`;
  if (!arg || !ARGUMENT_KINDS.includes(arg.kind)) throw new Error(`${where} needs a kind, one of ${ARGUMENT_KINDS.join(', ')}`);
  if (arg.multiple !== undefined && (arg.kind !== 'dropdown' || typeof arg.multiple !== 'boolean')) throw new Error(`${where} can set multiple, true or false, only on a dropdown`);
  if (arg.kind === 'dropdown') {
    if (!Array.isArray(arg.options) || !arg.options.length) throw new Error(`${where} needs options, a list of [label, value] or [label, value, code]`);
    const options = arg.options.map((option) => option.map(String));
    const unknown = (value) => new Error(`${where} has the value ${value}, which is not one of its options`);
    if (arg.multiple) {
      // The value is the list of the options selected at first, kept in the order of the options
      const wanted = arg.value === undefined ? [options[0][1]] : arg.value;
      if (!Array.isArray(wanted)) throw new Error(`${where} selects several options, so its value must be a list of them`);
      if (!wanted.length) throw new Error(`${where} must select at least one option`);
      for (const value of wanted) if (!options.some((option) => option[1] === String(value))) throw unknown(value);
      return {kind: 'dropdown', multiple: true, options, value: normalise(options, wanted)};
    }
    const value = arg.value === undefined ? options[0][1] : String(arg.value);
    if (!options.some((option) => option[1] === value)) throw unknown(value);
    return {kind: 'dropdown', multiple: false, options, value};
  }
  if (arg.kind === 'number') {
    const value = arg.value ?? 0;
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${where} has the value ${value}, which is not a number`);
    // The fallback is the Python emitted when nothing is plugged into the socket
    return {kind: 'number', value, fallback: String(value)};
  }
  if (arg.kind === 'boolean') return {kind: 'boolean', value: Boolean(arg.value), fallback: arg.value ? 'True' : 'False'};
  return {kind: 'text', value: String(arg.value ?? '')};
}

/** The Blockly JSON definition and the argument names in message order. */
function blockDefinition(type, spec, args, colour) {
  const order = [];
  const message0 = spec.message.replace(/%(%|[A-Z_][A-Z0-9_]*)/g, (match, name) => {
    if (name === '%') return '%%';
    if (!(name in args)) throw new Error(`${type}: message uses %${name} but args has no ${name}`);
    order.push(name);
    return `%${order.length}`;
  });
  const definition = {type, message0, args0: order.map((name) => argDefinition(name, args[name])), colour};
  if (spec.tooltip) definition.tooltip = spec.tooltip;
  if (spec.inline) definition.inputsInline = true;
  if (spec.kind === 'expression') definition.output = 'Number';
  else if (spec.kind === 'boolean') definition.output = 'Boolean';
  else if (spec.kind === 'event') Object.assign(definition, {nextStatement: null, hat: 'cap'});
  else Object.assign(definition, {previousStatement: null, nextStatement: null});
  return {definition, order};
}

function argDefinition(name, arg) {
  const options = arg.kind === 'dropdown' && arg.options.map(([label, value]) => [label, value]);
  if (arg.kind === 'dropdown' && arg.multiple) return {type: MULTIPLE_DROPDOWN, name, options, value: arg.value};
  if (arg.kind === 'dropdown') return {type: 'field_dropdown', name, options};
  if (arg.kind === 'number') return {type: 'input_value', name, check: 'Number'};
  if (arg.kind === 'boolean') return {type: 'input_value', name, check: 'Boolean'};
  return {type: 'field_input', name, text: arg.value};
}

function blockGenerator(spec, args, instance, declaration, Order) {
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
      if (arg.kind === 'dropdown') {
        const code = (value) => {
          const option = arg.options.find(([, v]) => v === value);
          return option && option[2] !== undefined ? option[2] : JSON.stringify(value);
        };
        const value = block.getFieldValue(name);
        if (!arg.multiple) return code(value);
        // One option is its value alone; several are a Python list, in the order of the options
        return value.length === 1 ? code(value[0]) : `[${value.map(code).join(', ')}]`;
      }
      if (arg.kind === 'text') return JSON.stringify(block.getFieldValue(name));
      return generator.valueToCode(block, name, Order.NONE) || arg.fallback;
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

/** The palette entry: the block with a math_number shadow on each number socket and each dropdown on its default. */
function toolboxEntry(type, args, order) {
  const inputs = {};
  const fields = {};
  for (const name of order) {
    const arg = args[name];
    if (arg.kind === 'number') inputs[name] = {shadow: {type: 'math_number', fields: {NUM: arg.value}}};
    // The first option is already Blockly's default, so only another one is set; a multiple dropdown gets its default from its field
    if (arg.kind === 'dropdown' && !arg.multiple && arg.value !== arg.options[0][1]) fields[name] = arg.value;
  }
  return {kind: 'block', type, inputs, ...(Object.keys(fields).length ? {fields} : {})};
}
