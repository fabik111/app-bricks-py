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
//     sensor: {class: Sensor, args: {PORT: {kind: number, value: 1}}}
//                                      `sensor_1 = Sensor(port=1)`: an argument of the constructor is a plain
//                                      value that the user sets on every block of the instance, see docs/BLOCKS.md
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
//                                      optional: true leaves an empty argument out of the call, see docs/BLOCKS.md
//         PORT: {kind: dropdown, options: [[label, value], [label, value, code]], value: B}
//                                      a menu; code is emitted verbatim instead of "value", the first option is the default
//         PORTS: {kind: dropdown, options: [...], multiple: true, value: [A, B]}
//                                      a menu that selects several options; the value is a list, and the Python
//                                      emitted is the value alone for one option and a list for several
//         VALUE: {kind: number, value: 1}      a number socket; the value is the shadow block and the fallback, 0 by default
//         WHEN: {kind: boolean, value: true}   a boolean socket; the value is the fallback, false by default
//         CITY: {kind: string, value: Turin}   a text socket; the value is the shadow block and the fallback
//         TEXT: {kind: text, value: hello}     a text field
//         COLOR: {kind: composite, parts: {R: {kind: number}, G: {kind: number}}, python: "Color({{R}}, {{G}})"}
//                                      one value made of parts, which its own python joins
//         any argument can have additional_imports, used only when the argument is in the call
//       python: "{{motor}}.run({{PORT}}, {{DIRECTION}}, {{VALUE}}, {{UNIT}})"
//       values: [{name: CODE, output: text}]   for an event only: the values it gives to its stack, see values.js
//       additional_imports: [time]     optional, for this block only

import {FIELD_TYPE as COMPOSITE} from './fields/composite.js';
import {FIELD_TYPE as MULTIPLE_DROPDOWN, normalise} from './fields/multiple_dropdown.js';
import {FIELD_TYPE as TYPED, numberText} from './fields/typed.js';
import {loopStack} from './generators/events.js';
import {EVENT_TYPES} from './program.js';
import {EMPTY_TEXT} from './texts.js';
import {categoryProblem, colourOf} from './toolbox.js';
import {eventValues, installValues, stackParameters} from './values.js';

const ATOMIC_EXPRESSION = /^[\w.]+(\(.*\))?$/;
const ARGUMENT_KINDS = ['dropdown', 'number', 'boolean', 'string', 'text', 'composite'];
// An argument of an instance and a part of a composite are plain values, never a socket
const INSTANCE_KINDS = ['dropdown', 'number', 'text', 'composite'];
const PART_KINDS = ['dropdown', 'number', 'text'];
const PART_KEYS = ['kind', 'value', 'options', 'label'];
const ARGUMENT_NAME = /^[A-Z][A-Z0-9_]*$/;
// The Blockly type check of the output of an expression
const OUTPUT_CHECKS = {number: 'Number', text: 'String', any: null};
const placeholder = (name) => `\\{\\{\\s*${name}\\s*\\}\\}`;

/** Registers every declared block and returns the palette categories they fill, category -> {colour, entries}. */
export function installDeclared(Blockly, python, declarations) {
  const gen = python.pythonGenerator;
  const {Order} = python;
  const categories = new Map();

  for (const declaration of declarations) for (const name of Object.keys(declaration.instances || {})) gen.arduino.declaredInstances.add(name);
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
        const problem = arg.optional && optionalProblem(template, name);
        if (problem) throw new Error(`${type}: argument ${name} is optional, so in the template it ${problem}`);
      }
      // The colour comes from the palette of the editor, by category
      const name = spec.category || declaration.category;
      if (categoryProblem(name)) throw new Error(`${type}: ${categoryProblem(name)}`);
      // The arguments of the instances that the template names are fields of the block too
      const fields = {...args, ...instanceArguments(type, spec, instancesOf(spec, instances), args, values)};
      const {definition, order} = blockDefinition(type, spec, fields, values, colourOf(name));
      Blockly.common.defineBlocksWithJsonArray([definition]);
      installValues(Blockly, python, type, spec.message.replace(/%[A-Z_][A-Z0-9_]*/g, '').replace(/\s+/g, ' ').trim(), values, colourOf(name));
      const render = blockGenerator(spec, args, instances, declaration, Order);
      gen.forBlock[type] = spec.kind === 'event' ? eventGenerator(type, render) : render;
      if (spec.kind === 'event') EVENT_TYPES.add(type);
      if (instancesOf(spec, instances).some((instance) => !instance.static)) gen.arduino.usesInstance.add(type);

      if (!categories.has(name)) categories.set(name, {colour: colourOf(name), entries: []});
      categories.get(name).entries.push(toolboxEntry(type, fields, values, order));
    }
  }
  return categories;
}

/** The instances a declaration names, a Map name -> what the program needs to use it. */
export function parseInstances(declaration) {
  const instances = new Map();
  for (const [name, entry] of Object.entries(declaration.instances || {})) {
    if (!entry || !entry.class) throw new Error(`${declaration.module}: the instance ${name} must have a class`);
    if (entry.static && entry.args) throw new Error(`${declaration.module}: the instance ${name} is static, so nothing is created and it cannot have args`);
    // The arguments of the constructor, by name: the keyword is the name in lowercase
    const args = Object.fromEntries(Object.entries(entry.args || {}).map(([arg, spec]) => [arg, argument(`instance ${name}`, arg, spec, true)]));
    instances.set(name, {
      name,
      className: entry.class,
      static: Boolean(entry.static),
      args,
      // The line of an instance that is created with no arguments
      line: `${name} = ${entry.class}()`,
      importLine: `from ${declaration.module} import ${entry.class}`,
    });
  }
  return instances;
}

/** The arguments of the instances that a block names, by name. The label of the block must place each one. */
function instanceArguments(type, spec, used, args, values) {
  const found = {};
  const inLabel = new Set([...spec.message.matchAll(/%([A-Z_][A-Z0-9_]*)/g)].map((match) => match[1]));
  for (const instance of used) {
    for (const [name, arg] of Object.entries(instance.args)) {
      if (name in args || name in values || name in found) throw new Error(`${type}: ${name} is an argument of the instance ${instance.name}, so no other argument or value of the block can have this name`);
      if (!inLabel.has(name)) throw new Error(`${type}: the message must have %${name}, the argument of the instance ${instance.name}`);
      found[name] = arg;
    }
  }
  return found;
}

/** The instances the template of a block names, in order of appearance. */
function instancesOf(spec, instances) {
  const names = [...spec.python.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]);
  return [...new Set(names)].filter((name) => instances.has(name)).map((name) => instances.get(name));
}

/**
 * One declared argument, checked: its kind, its default value, and for a dropdown its options as [label, value, code?] strings.
 * An argument of an instance is plain: a value that the user selects or types, so its number is a field and not a socket.
 */
export function argument(type, name, arg, plain = false) {
  const where = `${type}: argument ${name}`;
  const kinds = plain ? INSTANCE_KINDS : ARGUMENT_KINDS;
  if (!arg || !kinds.includes(arg.kind)) throw new Error(`${where} needs a kind, one of ${kinds.join(', ')}`);
  if (arg.multiple !== undefined && (arg.kind !== 'dropdown' || typeof arg.multiple !== 'boolean')) throw new Error(`${where} can set multiple, true or false, only on a dropdown`);
  if (plain && arg.multiple) throw new Error(`${where} is of an instance, so it selects one option`);
  if (arg.optional !== undefined && typeof arg.optional !== 'boolean') throw new Error(`${where} can set optional to true or false only`);
  const imports = arg.additional_imports;
  if (imports !== undefined && (!Array.isArray(imports) || imports.some((spec) => typeof spec !== 'string'))) throw new Error(`${where} needs a list of module names or import lines in additional_imports`);
  const parsed = parseArgument(where, arg, plain);
  // The imports are needed only when the argument is in the call
  return imports?.length ? {...parsed, imports} : parsed;
}

/** The options of a dropdown as [label, value, code?] strings. */
function parseOptions(where, list) {
  if (!Array.isArray(list) || !list.length) throw new Error(`${where} needs options, a list of [label, value] or [label, value, code]`);
  return list.map((option) => option.map(String));
}

function parseArgument(where, arg, plain) {
  // An optional argument is left out of the call when it is empty; any other one is always in the call
  const optional = arg.optional === true;
  if (arg.kind === 'composite') return composite(where, arg, optional);
  if (arg.kind === 'dropdown') {
    const options = parseOptions(where, arg.options);
    const unknown = (value) => new Error(`${where} has the value ${value}, which is not one of its options`);
    if (arg.multiple) {
      // The value is the list of the options selected at first, kept in the order of the options
      const wanted = arg.value === undefined ? (optional ? [] : [options[0][1]]) : arg.value;
      if (!Array.isArray(wanted)) throw new Error(`${where} selects several options, so its value must be a list of them`);
      if (!wanted.length && !optional) throw new Error(`${where} is not optional, so its value must select at least one option`);
      for (const value of wanted) if (!options.some((option) => option[1] === String(value))) throw unknown(value);
      return {kind: 'dropdown', multiple: true, optional, options, value: normalise(options, wanted)};
    }
    // An optional dropdown starts empty: the empty value is '', which no option can have
    if (optional && options.some((option) => option[1] === '')) throw new Error(`${where} is optional, so an option cannot have an empty value`);
    const value = arg.value === undefined ? (optional ? '' : options[0][1]) : String(arg.value);
    if (!options.some((option) => option[1] === value) && (!optional || arg.value !== undefined)) throw unknown(value);
    return {kind: 'dropdown', multiple: false, optional, options, value};
  }
  if (arg.kind === 'number' && plain) {
    // A typed number: the text of a Python number, empty when it is optional and has no value
    if (arg.value !== undefined && typeof arg.value !== 'number') throw new Error(`${where} has the value ${arg.value}, which is not a number`);
    return {kind: 'number', plain: true, optional, value: numberText(arg.value ?? (optional ? '' : 0), optional)};
  }
  if (arg.kind === 'number') {
    // An optional number starts with an empty socket, or with its value in a block that can be removed
    const value = arg.value ?? (optional ? null : 0);
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) throw new Error(`${where} has the value ${value}, which is not a number`);
    // The fallback is the Python emitted when nothing is plugged into the socket of an argument that is not optional
    return {kind: 'number', optional, value, fallback: optional ? null : String(value)};
  }
  if (arg.kind === 'string') {
    // As a number: an optional text without a value starts with an empty socket
    const value = arg.value ?? (optional ? null : '');
    if (value !== null && typeof value !== 'string') throw new Error(`${where} has the value ${value}, which is not a text`);
    return {kind: 'string', optional, value, fallback: optional ? null : JSON.stringify(value)};
  }
  if (arg.kind === 'boolean') {
    if (optional && arg.value !== undefined) throw new Error(`${where} is an optional boolean, so it cannot have a value`);
    return {kind: 'boolean', optional, value: Boolean(arg.value), fallback: optional ? null : arg.value ? 'True' : 'False'};
  }
  return {kind: 'text', optional, value: String(arg.value ?? '')};
}

/** A composite argument: its parts, each a plain value, and the Python that joins them. */
function composite(where, arg, optional) {
  for (const key of ['value', 'options', 'multiple']) if (arg[key] !== undefined) throw new Error(`${where} is a composite, so it cannot have ${key}; each part has its own value`);
  const entries = Object.entries(arg.parts && typeof arg.parts === 'object' ? arg.parts : {});
  if (!entries.length) throw new Error(`${where} needs parts, the values that it is made of`);
  if (typeof arg.python !== 'string') throw new Error(`${where} needs python, the expression that joins its parts`);
  const parts = entries.map(([name, part]) => {
    const at = `${where}: part ${name}`;
    if (!ARGUMENT_NAME.test(name)) throw new Error(`${at} needs a name in uppercase`);
    if (!part || !PART_KINDS.includes(part.kind)) throw new Error(`${at} needs a kind, one of ${PART_KINDS.join(', ')}`);
    const extra = Object.keys(part).find((key) => !PART_KEYS.includes(key));
    if (extra) throw new Error(`${at} cannot have ${extra}; a part has ${PART_KEYS.join(', ')}`);
    if (part.label !== undefined && (typeof part.label !== 'string' || !part.label)) throw new Error(`${at} needs a text in label`);
    // Without a label, the caption of a part is its name in lowercase
    const base = {name, kind: part.kind, label: part.label ?? name.toLowerCase().replaceAll('_', ' ')};
    if (part.kind === 'dropdown') {
      const options = parseOptions(at, part.options);
      const value = part.value === undefined ? options[0][1] : String(part.value);
      if (!options.some((option) => option[1] === value)) throw new Error(`${at} has the value ${value}, which is not one of its options`);
      return {...base, options, value};
    }
    if (part.kind === 'number') {
      if (part.value !== undefined && typeof part.value !== 'number') throw new Error(`${at} has the value ${part.value}, which is not a number`);
      return {...base, value: numberText(part.value ?? 0)};
    }
    return {...base, value: String(part.value ?? '')};
  });
  const names = parts.map((part) => part.name);
  const used = [...arg.python.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]);
  const unknown = used.find((name) => !names.includes(name));
  if (unknown) throw new Error(`${where}: python uses {{${unknown}}}, which is not one of its parts`);
  const unused = names.find((name) => !used.includes(name));
  if (unused) throw new Error(`${where}: python does not use the part ${unused}`);
  return {kind: 'composite', optional, parts, python: arg.python};
}

/** The Python of an option of a dropdown: its code, or its value in quotes. */
function optionCode(options, value) {
  const option = options.find(([, v]) => v === value);
  return option && option[2] !== undefined ? option[2] : JSON.stringify(value);
}

/**
 * What a plain value generates, from the value of its field: the Python, null when the argument is optional
 * and empty, and the token that names the instance which is created with it.
 */
export function plainValue(arg, value) {
  if (arg.kind === 'composite') {
    if (!Object.keys(value).length) return {code: null, token: ''};
    const code = (part) => (part.kind === 'dropdown' ? optionCode(part.options, value[part.name]) : part.kind === 'number' ? value[part.name] : JSON.stringify(value[part.name]));
    const codes = Object.fromEntries(arg.parts.map((part) => [part.name, code(part)]));
    return {code: arg.python.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => codes[name]), token: arg.parts.map((part) => value[part.name]).join('_')};
  }
  if (value === '' && arg.optional) return {code: null, token: ''};
  if (arg.kind === 'dropdown') return {code: optionCode(arg.options, value), token: value};
  return {code: arg.kind === 'number' ? value : JSON.stringify(value), token: value};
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
  if (arg.kind === 'dropdown' && arg.multiple) return {type: MULTIPLE_DROPDOWN, name, options, value: arg.value, optional: arg.optional};
  // An optional dropdown has one more entry, the empty one, with the word of the editor
  if (arg.kind === 'dropdown') return {type: 'field_dropdown', name, options: arg.optional ? [[EMPTY_TEXT, ''], ...options] : options};
  if (arg.kind === 'composite') return {type: COMPOSITE, name, parts: arg.parts, optional: arg.optional};
  if (arg.kind === 'number' && arg.plain) return {type: TYPED, name, text: arg.value, number: true, optional: arg.optional};
  if (arg.kind === 'number') return {type: 'input_value', name, check: 'Number'};
  if (arg.kind === 'string') return {type: 'input_value', name, check: 'String'};
  if (arg.kind === 'boolean') return {type: 'input_value', name, check: 'Boolean'};
  // An optional text shows the word of the editor when it is empty
  if (arg.optional) return {type: TYPED, name, text: arg.value, optional: true};
  return {type: 'field_input', name, text: arg.value};
}

function blockGenerator(spec, args, instances, declaration, Order) {
  const imports = [...(declaration.additional_imports || []), ...(spec.additional_imports || [])];
  return function (block, generator) {
    for (const spec of imports) generator.arduino.useImport(spec);

    // The Python of each argument, or null for an optional argument that is empty
    const python = (name, arg) => {
      if (arg.kind === 'dropdown' && arg.multiple) {
        const value = block.getFieldValue(name);
        // No option is left out of the call when the argument is optional
        if (!value.length && arg.optional) return null;
        // One option is its value alone; several are a Python list, in the order of the options
        const code = (option) => optionCode(arg.options, option);
        return value.length === 1 ? code(value[0]) : `[${value.map(code).join(', ')}]`;
      }
      if (arg.kind === 'dropdown' || arg.kind === 'text' || arg.kind === 'composite') return plainValue(arg, block.getFieldValue(name)).code;
      return generator.valueToCode(block, name, Order.NONE) || arg.fallback;
    };
    // The imports of an argument are needed only when it is in the call
    const needs = (arg, code) => {
      if (code !== null) for (const spec of arg.imports || []) generator.arduino.useImport(spec);
      return code;
    };
    const values = Object.fromEntries(Object.entries(args).map(([name, arg]) => [name, needs(arg, python(name, arg))]));
    const omitted = Object.keys(values).filter((name) => values[name] === null);
    // The arguments of an instance, read from the fields that the block has for them
    const created = (instance) =>
      Object.entries(instance.args).map(([name, arg]) => {
        const {code, token} = plainValue(arg, block.getFieldValue(name));
        return {keyword: name.toLowerCase(), code: needs(arg, code), token};
      });

    const code = withoutArguments(spec.python, omitted).replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => {
      // An instance of the file: its import, and its instance line unless the class is used as it is
      if (instances.has(name)) return generator.arduino.useObject(instances.get(name), created(instances.get(name)));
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
    // An optional number is a block, which can be removed; any other number is a shadow, which cannot
    const number = {type: 'math_number', fields: {NUM: arg.value}};
    if (arg.kind === 'number' && !arg.plain && arg.value !== null) inputs[name] = arg.optional ? {block: number} : {shadow: number};
    // The same for a text socket
    const text = {type: 'text', fields: {TEXT: arg.value}};
    if (arg.kind === 'string' && arg.value !== null) inputs[name] = arg.optional ? {block: text} : {shadow: text};
    // The first entry is already Blockly's default, so only another one is set; the other fields get their default from their definition
    if (arg.kind === 'dropdown' && !arg.multiple && arg.value !== (arg.optional ? '' : arg.options[0][1])) fields[name] = arg.value;
  }
  return {kind: 'block', type, inputs, ...(Object.keys(fields).length ? {fields} : {})};
}
