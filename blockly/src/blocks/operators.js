// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The one operator the palette needs that Blockly lacks. The others are Blockly's logic_*, math_* and text_* blocks.

export const COLOUR = '#59C059';

export const blocks = [
  {
    type: 'operator_is_between',
    message0: 'is %1 in between %2 and %3 ?',
    args0: [
      {type: 'input_value', name: 'VALUE', check: 'Number'},
      {type: 'input_value', name: 'LOW', check: 'Number'},
      {type: 'input_value', name: 'HIGH', check: 'Number'},
    ],
    inputsInline: true,
    output: 'Boolean',
    colour: COLOUR,
  },
];
