// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The editor palette, in a fixed category order. The editor-owned categories are defined here, the other
// categories come from the declarations; a declared category not in the order goes at the end.

import {COLOUR as CONTROL} from './blocks/control.js';
import {COLOUR as OPERATORS} from './blocks/operators.js';

const EVENTS = '#FFBF00';
const SENSORS = '#5CB1D6';

// The colours of the palette belong to the editor: a known category has its colour, any other gets the default
const CATEGORY_COLOURS = {
  Motors: '#0090F5',
  'More Motors': '#0090F5',
  Movement: '#FF4FA7',
  'More Movement': '#FF4FA7',
  Light: '#A050F0',
  Sound: '#CF63CF',
  Events: EVENTS,
  Control: CONTROL,
  Sensors: SENSORS,
  Operators: OPERATORS,
};
export const DEFAULT_COLOUR = '#7C8A99';

/** The colour of a palette category and of its blocks. */
export const colourOf = (category) => CATEGORY_COLOURS[category] ?? DEFAULT_COLOUR;

const ORDER = ['Motors', 'Movement', 'Light', 'Sound', 'Events', 'Control', 'Sensors', 'Operators', 'Variables', 'More Motors', 'More Movement', 'Lists', 'My Blocks'];

const number = (value) => ({shadow: {type: 'math_number', fields: {NUM: value}}});
const text = (value) => ({shadow: {type: 'text', fields: {TEXT: value}}});
const block = (type, inputs = {}, extra = {}) => ({kind: 'block', type, inputs, ...extra});
const category = (name, colour, contents) => ({kind: 'category', name, colour, contents});

const EDITOR_CATEGORIES = [
  // The blocks of these two come from the declarations: the events and the timer of the framework, the sensors of the bricks
  category('Events', EVENTS, []),
  category('Control', CONTROL, [
    block('control_wait', {DURATION: number(1)}),
    block('controls_repeat_ext', {TIMES: number(10)}),
    block('control_forever'),
    block('controls_if'),
    block('controls_if', {}, {extraState: {hasElse: true}}),
    block('control_wait_until'),
    block('controls_whileUntil', {}, {fields: {MODE: 'UNTIL'}}),
    block('control_stop'),
  ]),
  category('Sensors', SENSORS, []),
  category('Operators', OPERATORS, [
    block('math_random_int', {FROM: number(1), TO: number(10)}),
    block('math_arithmetic', {A: number(0), B: number(0)}),
    block('logic_compare', {A: number(0), B: number(50)}, {fields: {OP: 'GT'}}),
    block('logic_compare', {A: number(0), B: number(50)}, {fields: {OP: 'LT'}}),
    block('logic_compare', {A: number(0), B: number(50)}, {fields: {OP: 'EQ'}}),
    // Blockly refuses a text on one side and a number on the other, so texts have their own comparison
    block('logic_compare', {A: text('apple'), B: text('apple')}, {fields: {OP: 'EQ'}}),
    block('operator_is_between', {VALUE: number(0), LOW: number(-10), HIGH: number(10)}),
    block('logic_operation', {}, {fields: {OP: 'AND'}}),
    block('logic_operation', {}, {fields: {OP: 'OR'}}),
    block('logic_negate'),
    block('text_join'),
    block('text_charAt', {VALUE: text('apple'), AT: number(1)}, {fields: {WHERE: 'FROM_START'}}),
    block('text_length', {VALUE: text('apple')}),
    block('text_indexOf', {VALUE: text('apple'), FIND: text('a')}),
    block('math_modulo', {DIVIDEND: number(0), DIVISOR: number(0)}),
    block('math_round', {NUM: number(0)}),
    block('math_single', {NUM: number(0)}, {fields: {OP: 'ABS'}}),
    block('math_number'),
    block('text'),
  ]),
  {kind: 'category', name: 'Variables', colour: '#FF8C1A', custom: 'VARIABLE'},
  category('Lists', '#FF661A', [
    block('lists_create_with'),
    block('lists_getIndex', {AT: number(1)}, {fields: {MODE: 'GET', WHERE: 'FROM_START'}}),
    block('lists_setIndex', {AT: number(1)}, {fields: {MODE: 'SET', WHERE: 'FROM_START'}}),
    block('lists_length'),
    block('lists_indexOf'),
    block('lists_isEmpty'),
  ]),
  {kind: 'category', name: 'My Blocks', colour: '#FF6680', custom: 'PROCEDURE'},
];

/** The toolbox from the editor categories and the declared ones, a Map name -> {colour, entries}. */
export function buildToolbox(declared) {
  // Copies, so a declared category can add to an editor one without changing the definitions above
  const byName = new Map(EDITOR_CATEGORIES.map((c) => [c.name, c.contents ? {...c, contents: [...c.contents]} : c]));
  // A declared category with the name of an editor one adds its blocks to it, a sensor event goes under its brick's or an editor category
  for (const [name, {colour, entries}] of declared) {
    if (byName.get(name)?.contents) byName.get(name).contents.push(...entries);
    else byName.set(name, category(name, colour, entries));
  }
  const ordered = ORDER.filter((name) => byName.has(name)).map((name) => byName.get(name));
  const rest = [...byName.keys()].filter((name) => !ORDER.includes(name)).map((name) => byName.get(name));
  return {kind: 'categoryToolbox', contents: [...ordered, ...rest]};
}
