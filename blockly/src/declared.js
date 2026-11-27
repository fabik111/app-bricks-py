// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Blocks declared in data, a blocks.yaml next to the Python it describes (see README "Declaring blocks").
// Each declaration becomes Blockly block definitions, template-driven Python generators and palette
// entries, with no code per brick.
//
// A declaration, already parsed from YAML and tagged with the Python module its file sits in:
//   module: arduino.app_bricks.motor   the package the file was found in, where the imports come from
//   instance: {name: motor, class: Motor}   the instance the blocks act on, `motor = Motor()`; a template names it
//                                      as {{motor}}, and Motor is imported from the module
//   instances:                         instead of instance, for a file with several classes: the same by name
//     motor: {class: Motor}
//     leds: {class: Leds, static: true}   a class used as it is, nothing is created
//     player: {class: Player, requires_start: true}   must be started by App.run() before a block uses it
//   imports: [time, "from x import y"] optional, module names or import lines every block needs
//   category: Motors                   default palette category of the blocks
//   colour: "#0090F5"
//   blocks:
//     motor_run:                       the Blockly block type
//       kind: statement                statement | expression | boolean | event
//       output: text                   for an expression: number (the default), text or any
//       decorator: "{{motor}}.button({{BUTTON}}).when({{EVENT}})"   for an event: the brick's decorator of the stack
//       trigger: changed               for an event without a decorator, whose python is the condition that runs
//                                      the stack: run it when the python value changes instead
//       category: More Motors          optional override
//       message: "%PORT run %DIRECTION for %VALUE %UNIT"   %NAME marks an argument, %% a literal percent
//       tooltip: ...
//       args:                          each argument has a kind and an optional value, its default
//                                      required: false leaves an empty argument out of the call, see README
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
//       imports: [time]                optional, for this block only

import {FIELD_TYPE as MULTIPLE_DROPDOWN, normalise} from './fields/multiple_dropdown.js';
import {EVENT_TYPES} from './program.js';

const ATOMIC_EXPRESSION = /^[\w.]+(\(.*\))?$/;
const ARGUMENT_KINDS = ['dropdown', 'number', 'boolean', 'string', 'text'];
// The Blockly type check of the output of an expression
const OUTPUT_CHECKS = {number: 'Number', text: 'String', any: null};
const placeholder = (name) => `\\{\\{\\s*${name}\\s*\\}\\}`;

/** Registers every declared block and returns the palette categories they fill, name -> {colour, entries}. */
export function installDeclared(Blockly, python, declarations) {
  const gen = python.pythonGenerator;
  const {Order} = python;
  const categories = new Map();

  for (const declaration of declarations) {
    const instances = parseInstances(declaration);
    for (const [type, spec] of Object.entries(declaration.blocks || {})) {
      const args = Object.fromEntries(Object.entries(spec.args || {}).map(([name, arg]) => [name, argument(type, name, arg)]));
      if (spec.output !== undefined && (spec.kind !== 'expression' || !(spec.output in OUTPUT_CHECKS))) throw new Error(`${type}: output is number, text or any, on an expression only`);
      if (spec.decorator !== undefined && (spec.kind !== 'event' || spec.python !== undefined)) throw new Error(`${type}: a decorator is the template of an event, in place of its python`);
      // The template of the block: the decorator of an event that has one, else its python
      const template = spec.decorator ?? spec.python;
      for (const [name, arg] of Object.entries(args)) {
        const problem = !arg.required && optionalProblem(template, name);
        if (problem) throw new Error(`${type}: argument ${name} is not required, so in the template it ${problem}`);
      }
      const {definition, order} = blockDefinition(type, spec, args, declaration.colour);
      Blockly.common.defineBlocksWithJsonArray([definition]);
      const render = blockGenerator(spec, args, instances, declaration, Order);
      gen.forBlock[type] = spec.kind === 'event' ? eventGenerator(type, spec, render, instances) : render;
      if (spec.kind === 'event') EVENT_TYPES.add(type);
      if (instancesOf(spec, instances).some((instance) => instance.requiresStart)) gen.arduino.requiresStart.add(type);

      const name = spec.category || declaration.category;
      if (!categories.has(name)) categories.set(name, {colour: declaration.colour, entries: []});
      categories.get(name).entries.push(toolboxEntry(type, args, order));
    }
  }
  return categories;
}

/** The instances a declaration names, a Map name -> what the program needs to use it. */
export function parseInstances(declaration) {
  if (declaration.instance && declaration.instances) throw new Error(`${declaration.module}: declare instance or instances, not both`);
  // One instance with its name, or several by name: the same entries from here on
  const {instance} = declaration;
  const entries = instance ? [[instance.name, instance]] : Object.entries(declaration.instances || {});
  const instances = new Map();
  for (const [name, entry] of entries) {
    if (!name || !entry || !entry.class) throw new Error(`${declaration.module}: an instance must have a name and a class`);
    instances.set(name, {
      name,
      className: entry.class,
      static: Boolean(entry.static),
      requiresStart: Boolean(entry.requires_start),
      // An instance is created with no arguments: configuration is done by blocks
      line: `${name} = ${entry.class}()`,
      importLine: `from ${declaration.module} import ${entry.class}`,
    });
  }
  return instances;
}

/** The instances the template of a block names, in order of appearance. */
function instancesOf(spec, instances) {
  const names = [...(spec.decorator ?? spec.python ?? '').matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]);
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
  if (arg.kind === 'boolean') return {kind: 'boolean', required, value: Boolean(arg.value), fallback: required ? (arg.value ? 'True' : 'False') : null};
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
  const imports = [...(declaration.imports || []), ...(spec.imports || [])];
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

    const code = withoutArguments(spec.decorator ?? spec.python, omitted).replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => {
      // An instance of the file: its import, and its instance line unless the class is used as it is
      if (instances.has(name)) return generator.arduino.useObject(instances.get(name));
      if (!(name in values)) throw new Error(`${block.type}: template uses {{${name}}}, which is neither an instance of the file nor an argument`);
      return values[name];
    });

    if (spec.kind === 'expression' || spec.kind === 'boolean' || spec.kind === 'event') return [code, ATOMIC_EXPRESSION.test(code) ? Order.ATOMIC : Order.NONE];
    return `${code}\n`;
  };
}

/**
 * A declared event. With a decorator, the stack is a function the brick's decorator registers. Without one, its
 * rendered python is the condition of a stack, see program.js conditionStack.
 */
function eventGenerator(type, spec, renderTemplate, instances) {
  // The function is named after the instance the event comes from: when_distance_sensor
  const [source] = instancesOf(spec, instances);
  const base = `when_${source ? source.name : type}`;
  if (spec.decorator) {
    return function (block, generator) {
      const [decorator] = renderTemplate(block, generator);
      generator.arduino.decoratedStack(block, base, `@${decorator}`);
      return '';
    };
  }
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

/** The palette entry: the block with its number sockets filled and each dropdown on its default. */
function toolboxEntry(type, args, order) {
  const inputs = {};
  const fields = {};
  for (const name of order) {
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
