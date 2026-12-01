// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

import {POLL} from '../program.js';

export function install(gen, Order) {
  gen.forBlock['control_forever'] = function (block, generator) {
    const body = generator.statementToCode(block, 'DO') || generator.PASS;
    return `while True:\n${body}`;
  };

  gen.forBlock['control_wait'] = function (block, generator) {
    generator.arduino.useStdlib('time');
    const seconds = generator.valueToCode(block, 'DURATION', Order.NONE) || '0';
    return `time.sleep(${seconds})\n`;
  };

  gen.forBlock['control_wait_until'] = function (block, generator) {
    generator.arduino.useStdlib('time');
    const condition = generator.valueToCode(block, 'CONDITION', Order.LOGICAL_NOT) || 'False';
    return `while not ${condition}:\n${generator.INDENT}${POLL}\n`;
  };

  gen.forBlock['control_stop'] = function (block, generator) {
    const {ctx} = generator.arduino;
    const option = block.getFieldValue('STOP_OPTION');
    // In loop mode the only stack is the app, so stopping it stops the app; the stop statement itself is
    // the framework's, declared in the app section of its file
    if (option === 'this stack' && !ctx.loopMode) return 'return\n';
    return `${generator.arduino.stop(!ctx.loopMode, 'stop the app')}\n`;
  };
}
