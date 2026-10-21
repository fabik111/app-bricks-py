// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Event blocks, modelled on SPIKE "Events". Hats have no previous connection; each one starts a stack.

export const COLOUR = '#FFBF00';

const hat = (def) => ({nextStatement: null, colour: COLOUR, ...def});
const statement = (def) => ({previousStatement: null, nextStatement: null, colour: COLOUR, ...def});

export const blocks = [
  hat({type: 'event_when_program_starts', message0: 'when program starts', args0: []}),
  hat({
    type: 'event_when_timer',
    message0: 'when timer > %1',
    args0: [{type: 'input_value', name: 'VALUE', check: 'Number'}],
    tooltip: 'Runs once each time the timer passes the value.',
  }),
  hat({
    type: 'event_when_condition',
    message0: 'when %1',
    args0: [{type: 'input_value', name: 'CONDITION', check: 'Boolean'}],
    tooltip: 'Runs each time the condition turns true.',
  }),
  hat({
    type: 'event_when_received',
    message0: 'when I receive %1',
    args0: [{type: 'field_input', name: 'MESSAGE', text: 'message1'}],
  }),
  statement({
    type: 'event_broadcast',
    message0: 'broadcast %1',
    args0: [{type: 'field_input', name: 'MESSAGE', text: 'message1'}],
    tooltip: 'Start every "when I receive" stack with this message.',
  }),
  statement({
    type: 'event_broadcast_and_wait',
    message0: 'broadcast %1 and wait',
    args0: [{type: 'field_input', name: 'MESSAGE', text: 'message1'}],
    tooltip: 'Start every "when I receive" stack with this message and wait until they are done.',
  }),
];
