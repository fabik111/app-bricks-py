// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Control blocks that Blockly does not have. Repeat, if, if/else and repeat until are Blockly's own
// controls_repeat_ext, controls_if and controls_whileUntil.

export const COLOUR = '#FFAB19';

const statement = (def) => ({previousStatement: null, nextStatement: null, colour: COLOUR, ...def});

export const blocks = [
  {
    type: 'control_forever',
    message0: 'forever %1 %2',
    args0: [{type: 'input_dummy'}, {type: 'input_statement', name: 'DO'}],
    previousStatement: null,
    colour: COLOUR,
    tooltip: 'Repeat the blocks inside until the program stops.',
  },
  statement({
    type: 'control_wait',
    message0: 'wait %1 seconds',
    args0: [{type: 'input_value', name: 'DURATION', check: 'Number'}],
  }),
  statement({
    type: 'control_wait_until',
    message0: 'wait until %1',
    args0: [{type: 'input_value', name: 'CONDITION', check: 'Boolean'}],
  }),
  {
    type: 'control_stop',
    message0: 'stop %1',
    args0: [{type: 'field_dropdown', name: 'STOP_OPTION', options: [['all', 'all'], ['this stack', 'this stack'], ['and exit program', 'program']]}],
    previousStatement: null,
    colour: COLOUR,
    tooltip: 'Stop this stack, or the whole program.',
  },
];
