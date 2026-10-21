// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Sensor blocks with a counterpart in this proof of concept: the program timer. The SPIKE sensor blocks
// (colour, distance, force, hub IMU and buttons) wait for the bricks that will read those devices.

export const COLOUR = '#5CB1D6';

export const blocks = [
  {type: 'sensor_timer', message0: 'timer', args0: [], output: 'Number', colour: COLOUR, tooltip: 'Seconds since the program started or the timer was reset.'},
  {type: 'sensor_reset_timer', message0: 'reset timer', args0: [], previousStatement: null, nextStatement: null, colour: COLOUR},
];
