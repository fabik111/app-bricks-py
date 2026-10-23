// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

import {I2} from '../program.js';

export function install(gen, Order) {
  gen.forBlock['sensor_timer'] = (block, generator) => [generator.arduino.timer(), Order.FUNCTION_CALL];

  gen.forBlock['sensor_reset_timer'] = function (block, generator) {
    const declared = generator.arduino.event('reset_timer');
    if (declared) return `${declared}\n`;
    generator.arduino.timer();
    const name = generator.provideFunction_('reset_timer', [
      `def ${generator.FUNCTION_NAME_PLACEHOLDER_}():`,
      `${I2}"""Restart the timer from zero."""`,
      `${I2}global timer_start`,
      `${I2}timer_start = time.monotonic()`,
    ]);
    return `${name}()\n`;
  };
}
