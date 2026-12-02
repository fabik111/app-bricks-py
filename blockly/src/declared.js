// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Blocks declared in data, a blocks.yaml next to the Python it describes (see docs/BLOCKS.md).
// Each declaration becomes Blockly block definitions, template-driven Python generators and palette
// entries, with no code per brick.
//
// A declaration, already parsed from YAML and tagged with the Python module its file sits in:
//   module: arduino.app_bricks.motor   the package the file was found in, where the imports come from
//   instances:                         the instances the blocks act on, by name
//     motor: {class: Motor}            `motor = Motor()`; a template names it as {{motor}}, and Motor is
//                                      imported from the module
//     leds: {class: Leds, static: true}   a class used as it is, nothing is created
//   additional_imports: [time, "from x import y"]   optional, module names or import lines every block needs
//   category: Motors                   default palette category of the blocks, Motors/More for a sub-category
//   blocks:
//     motor_run:                       the Blockly block type
//       kind: statement                statement | expression | boolean | event
//                                      for an event, python is the decorator of the function the stack becomes,
//                                      with its @: "@{{motor}}.when_stalled({{PORT}})"
//       output: text                   for an expression: number (the default), text or any
//       category: Motors/More          optional override
//       message: "%PORT run %DIRECTION for %VALUE %UNIT"   %NAME marks an argument, %% a literal percent
//       tooltip: ...
//       args:                          each argument has a kind and an optional value, its default
//                                      required: false leaves an empty argument out of the call, see docs/BLOCKS.md
//         PORT: {kind: dropdown, options: [[label, value], [label, value, code]], value: B}
//                                      a menu; code is emitted verbatim instead of "value", the first option is the default
//         PORTS: {kind: dropdown, options: [...], multiple: true, value: [A, B]}
//                                      a menu that selects several options; the value is a list, and the Python
//                                      emitted is the value alone for one option and a list for several
//         VALUE: {kind: number, value: 1}      a number socket; the value is the shadow block and the fallback, 0 by default
//         WHEN: {kind: boolean, value: true}   a boolean socket; the value is the fallback, false by default
//         CITY: {kind: string, value: Turin}   a text socket; the value is the shadow block and the fallback
//         TEXT: {kind: text, value: hello}     a text field
//       python: "{{motor}}.run({{PORT}}, {{DIRECTION}}, {{VALUE}}, {{UNIT}})"
//       values: [{name: CODE, output: text}]   for an event only: the values it gives to its stack, see values.js
//       additional_imports: [time]     optional, for this block only

import {FIELD_TYPE as MULTIPLE_DROPDOWN, normalise} from './fields/multiple_dropdown.js';
import {loopStack} from './generators/events.js';
import {EVENT_TYPES} from './program.js';
import {categoryProblem, colourOf} from './toolbox.js';
import {eventValues, installValues, stackParameters} from './values.js';

const ATOMIC_EXPRESSION = /^[\w.]+(\(.*\))?$/;
const ARGUMENT_KINDS = ['dropdown', 'number', 'boolean', 'string', 'text'];
// The Blockly type check of the output of an expression
const OUTPUT_CHECKS = {number: 'Number', text: 'String', any: null};
const placeholder = (name) => `\\{\\{\\s*${name}\\s*\\}\\}`;

/** Registers every declared block and returns the palette categories they fill, category -> {colour, entries}. */
export function installDeclared(Blockly, python, declarations) {
  const gen = python.pythonGenerator;
  const {Order} = python;
  const categories = new Map();

  for (const declaration of declarations) {
    const instances = parseInstances(declaration);
    for (const [type, spec] of Object.entries(declaration.blocks || {})) {
      const args = Object.fromEntries(Object.entries(spec.args || {}).map(([name, arg]) => [name, argument(type, name, arg)]));
      // The values that an event gives to its stack, see values.js
      const values = eventValues(type, spec, OUTPUT_CHECKS);
      if (spec.output !== undefined && (spec.kind !== 'expression' || !(spec.output in OUTPUT_CHECKS))) throw new Error(`${type}: output is number, text or any, on an expression only`);
      // The python of an event is the decorator line of its function, any other python is not a decorator
      const template = spec.python;
      if (typeof template !== 'string' || template.startsWith('@') !== (spec.kind === 'event')) throw new Error(`${type}: python is one line of Python, a decorator with its @ for an event only`);
      for (const [name, arg] of Object.entries(args)) {
        const problem = !arg.required && optionalProblem(template, name);
        if (problem) throw new Error(`${type}: argument ${name} is not required, so in the template it ${problem}`);
      }
      // The colour comes from the palette of the editor, by category
      const name = spec.category || declaration.category;
      if (categoryProblem(name)) throw new Error(`${type}: ${categoryProblem(name)}`);
      const {definition, order} = blockDefinition(type, spec, args, values, colourOf(name));
      Blockly.common.defineBlocksWithJsonArray([definition]);
      installValues(Blockly, python, type, spec.message.replace(/%[A-Z_][A-Z0-9_]*/g, '').replace(/\s+/g, ' ').trim(), values, colourOf(name));
      const render = blockGenerator(spec, args, instances, declaration, Order);
      gen.forBlock[type] = spec.kind === 'event' ? eventGenerator(type, render) : render;
      if (spec.kind === 'event') EVENT_TYPES.add(type);
      if (instancesOf(spec, instances).some((instance) => !instance.static)) gen.arduino.usesInstance.add(type);

      if (!categories.has(name)) categories.set(name, {colour: colourOf(name), entries: []});
      categories.get(name).entries.push(toolboxEntry(type, args, values, order));
    }
  }
  return categories;
}

/** The instances a declaration names, a Map name -> what the program needs to use it. */
export function parseInstances(declaration) {
  const instances = new Map();
  for (const [name, entry] of Object.entries(declaration.instances || {})) {
    if (!entry || !entry.class) throw new Error(`${declaration.module}: the instance ${name} must have a class`);
    instances.set(name, {
      name,
      className: entry.class,
      static: Boolean(entry.static),
      // An instance is created with no arguments: configuration is done by blocks
      line: `${name} = ${entry.class}()`,
      importLine: `from ${declaration.module} import ${entry.class}`,
    });
  }
  return instances;
}

/** The instances the template of a block names, in order of appearance. */
function instancesOf(spec, instances) {
  const names = [...spec.python.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]);
  return [...new Set(names)].filter((name) => instances.has(name)).map((name) => instances.get(name));
}

/** One declared argument, checked: its kind, its default value, and for a dropdown its options as [label, value, code?] strings. */
export function argument(type, name, arg) {
  const where = `${type}: argument ${name}`;
  if (!arg || !ARGUMENT_KINDS.includes(arg.kind)) throw new Error(`${where} needs a kind, one of ${ARGUMENT_KINDS.join(', ')}`);
  if (arg.multiple !== undefined && (arg.kind !== 'dropdown' || typeof arg.multiple !== 'boolean')) throw new Error(`${where} can set multiple, true or false, only on a dropdown`);
  if (arg.required !== undefined && typeof arg.required !== 'boolean') throw new Error(`${where} can set required to true or false only`);
  // A required argument is always in the call; an optional one is left out of it when it is empty
  const required = arg.required !== false;
  // A dropdown that selects one option always has a value, so it could never be left out
  if (!required && arg.kind === 'dropdown' && !arg.multiple) throw new Error(`${where} always has a value, so it cannot set required to false; only a multiple dropdown can`);
  if (arg.kind === 'dropdown') {
    if (!Array.isArray(arg.options) || !arg.options.length) throw new Error(`${where} needs options, a list of [label, value] or [label, value, code]`);
    const options = arg.options.map((option) => option.map(String));
    const unknown = (value) => new Error(`${where} has the value ${value}, which is not one of its options`);
    if (arg.multiple) {
      // The value is the list of the options selected at first, kept in the order of the options
      const wanted = arg.value === undefined ? (required ? [options[0][1]] : []) : arg.value;
      if (!Array.isArray(wanted)) throw new Error(`${where} selects several options, so its value must be a list of them`);
      if (!wanted.length && required) throw new Error(`${where} is required, so its value must select at least one option`);
      for (const value of wanted) if (!options.some((option) => option[1] === String(value))) throw unknown(value);
      return {kind: 'dropdown', multiple: true, required, options, value: normalise(options, wanted)};
    }
    const value = arg.value === undefined ? options[0][1] : String(arg.value);
    if (!options.some((option) => option[1] === value)) throw unknown(value);
    return {kind: 'dropdown', multiple: false, required, options, value};
  }
  if (arg.kind === 'number') {
    // A number that is not required starts with an empty socket, or with its value in a block that can be removed
    const value = arg.value ?? (required ? 0 : null);
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) throw new Error(`${where} has the value ${value}, which is not a number`);
    // The fallback is the Python emitted when nothing is plugged into the socket of a required argument
    return {kind: 'number', required, value, fallback: required ? String(value) : null};
  }
  if (arg.kind === 'string') {
    // As a number: an optional text without a value starts with an empty socket
    const value = arg.value ?? (required ? '' : null);
    if (value !== null && typeof value !== 'string') throw new Error(`${where} has the value ${value}, which is not a text`);
    return {kind: 'string', required, value, fallback: required ? JSON.stringify(value) : null};
  }
  if (arg.kind === 'boolean') {
    if (!required && arg.value !== undefined) throw new Error(`${where} is a boolean that is not required, so it cannot have a value`);
    return {kind: 'boolean', required, value: Boolean(arg.value), fallback: required ? (arg.value ? 'True' : 'False') : null};
  }
  return {kind: 'text', required, value: String(arg.value ?? '')};
}

/** Why an optional argument cannot be left out of the calls of a template, or null when it can. */
export function optionalProblem(template, name) {
  const uses = template.match(new RegExp(placeholder(name), 'g')) || [];
  const keywords = [...template.matchAll(new RegExp(`[(,]\\s*\\w+\\s*=\\s*${placeholder(name)}\\s*(?=[,)])`, 'g'))];
  if (keywords.length !== uses.length) return `must be a keyword argument of a call, as name={{${name}}}`;
  // Python refuses a positional argument after a keyword one
  for (const keyword of keywords) {
    const positional = argumentsAfter(template, keyword.index + keyword[0].length).some((text) => !/^\s*\w+\s*=(?!=)/.test(text));
    if (positional) return 'must come after the positional arguments of the call';
  }
  return null;
}

/** The arguments of a call from a position between two of them up to the end of the call. */
function argumentsAfter(template, start) {
  const found = [];
  let depth = 0;
  let quote = null;
  let from = start + 1;
  for (let i = start; i < template.length; i++) {
    const c = template[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (depth === 0 && (c === ',' || c === ')')) {
      if (i > start) found.push(template.slice(from, i));
      if (c === ')') break;
      from = i + 1;
    } else if (')]}'.includes(c)) depth--;
  }
  return found;
}

/** The template without the keyword arguments of the given names, each removed with one of its commas. */
export function withoutArguments(template, names) {
  let result = template;
  for (const name of names) {
    const keyword = `\\w+\\s*=\\s*${placeholder(name)}`;
    result = result
      .replace(new RegExp(`,\\s*${keyword}`, 'g'), '')
      .replace(new RegExp(`${keyword}\\s*,\\s*`, 'g'), '')
      .replace(new RegExp(keyword, 'g'), '');
  }
  return result;
}

/** The Blockly JSON definition and the argument names in message order. */
function blockDefinition(type, spec, args, values, colour) {
  const order = [];
  const message0 = spec.message.replace(/%(%|[A-Z_][A-Z0-9_]*)/g, (match, name) => {
    if (name === '%') return '%%';
    if (!(name in args) && !(name in values)) throw new Error(`${type}: message uses %${name} but neither args nor values has ${name}`);
    order.push(name);
    return `%${order.length}`;
  });
  // The place of a value on an event block takes only the block of that value
  const input = (name) => (name in values ? {type: 'input_value', name, check: values[name].slot} : argDefinition(name, args[name]));
  const definition = {type, message0, args0: order.map(input), colour};
  if (spec.tooltip) definition.tooltip = spec.tooltip;
  if (spec.inline) definition.inputsInline = true;
  if (spec.kind === 'expression') definition.output = OUTPUT_CHECKS[spec.output || 'number'];
  else if (spec.kind === 'boolean') definition.output = 'Boolean';
  else if (spec.kind === 'event') Object.assign(definition, {nextStatement: null, hat: 'cap'});
  else Object.assign(definition, {previousStatement: null, nextStatement: null});
  return {definition, order};
}

function argDefinition(name, arg) {
  const options = arg.kind === 'dropdown' && arg.options.map(([label, value]) => [label, value]);
  if (arg.kind === 'dropdown' && arg.multiple) return {type: MULTIPLE_DROPDOWN, name, options, value: arg.value, required: arg.required};
  if (arg.kind === 'dropdown') return {type: 'field_dropdown', name, options};
  if (arg.kind === 'number') return {type: 'input_value', name, check: 'Number'};
  if (arg.kind === 'string') return {type: 'input_value', name, check: 'String'};
  if (arg.kind === 'boolean') return {type: 'input_value', name, check: 'Boolean'};
  return {type: 'field_input', name, text: arg.value};
}

function blockGenerator(spec, args, instances, declaration, Order) {
  const imports = [...(declaration.additional_imports || []), ...(spec.additional_imports || [])];
  return function (block, generator) {
    for (const spec of imports) generator.arduino.useImport(spec);

    // The Python of each argument, or null for an optional argument that is empty
    const python = (name, arg) => {
      if (arg.kind === 'dropdown') {
        const code = (value) => {
          const option = arg.options.find(([, v]) => v === value);
          return option && option[2] !== undefined ? option[2] : JSON.stringify(value);
        };
        const value = block.getFieldValue(name);
        if (!arg.multiple) return code(value);
        // No option is left out of the call when the argument is not required
        if (!value.length && !arg.required) return null;
        // One option is its value alone; several are a Python list, in the order of the options
        return value.length === 1 ? code(value[0]) : `[${value.map(code).join(', ')}]`;
      }
      if (arg.kind === 'text') {
        const text = block.getFieldValue(name);
        return text || arg.required ? JSON.stringify(text) : null;
      }
      return generator.valueToCode(block, name, Order.NONE) || arg.fallback;
    };
    const values = Object.fromEntries(Object.entries(args).map(([name, arg]) => [name, python(name, arg)]));
    const omitted = Object.keys(values).filter((name) => values[name] === null);

    const code = withoutArguments(spec.python, omitted).replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => {
      // An instance of the file: its import, and its instance line unless the class is used as it is
      if (instances.has(name)) return generator.arduino.useObject(instances.get(name));
      if (!(name in values)) throw new Error(`${block.type}: template uses {{${name}}}, which is neither an instance of the file nor an argument`);
      return values[name];
    });

    if (spec.kind === 'expression' || spec.kind === 'boolean' || spec.kind === 'event') return [code, ATOMIC_EXPRESSION.test(code) ? Order.ATOMIC : Order.NONE];
    return `${code}\n`;
  };
}

/** A declared event: its stack is a function under the decorator that the python of the block gives. */
function eventGenerator(type, renderTemplate) {
  return function (block, generator) {
    // The app start event can become setup code and loop(), see generators/events.js
    if (type === generator.arduino.shell.start_event && loopStack(block, generator)) return '';
    const [decorator] = renderTemplate(block, generator);
    // The function is named after the block type, and takes the values of the event when the stack uses one
    generator.arduino.decoratedStack(block, type, decorator, stackParameters(block));
    return '';
  };
}

/** The palette entry: the block with its number sockets filled and each dropdown on its default. */
function toolboxEntry(type, args, values, order) {
  const inputs = {};
  const fields = {};
  for (const name of order) {
    // A value of an event is already in its place on the event block
    if (name in values) {
      inputs[name] = {block: {type: values[name].type}};
      continue;
    }
    const arg = args[name];
    // A required number is a shadow, which cannot be removed; one that is not required is a block that can
    const number = {type: 'math_number', fields: {NUM: arg.value}};
    if (arg.kind === 'number' && arg.value !== null) inputs[name] = arg.required ? {shadow: number} : {block: number};
    // The same for a text socket
    const text = {type: 'text', fields: {TEXT: arg.value}};
    if (arg.kind === 'string' && arg.value !== null) inputs[name] = arg.required ? {shadow: text} : {block: text};
    // The first option is already Blockly's default, so only another one is set; a multiple dropdown gets its default from its field
    if (arg.kind === 'dropdown' && !arg.multiple && arg.value !== arg.options[0][1]) fields[name] = arg.value;
  }
  return {kind: 'block', type, inputs, ...(Object.keys(fields).length ? {fields} : {})};
}
