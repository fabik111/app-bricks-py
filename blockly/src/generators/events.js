// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Hats become functions recorded on generator.arduino.ctx.stacks; program.js decides how they run.

import {POLL} from '../program.js';

const q = JSON.stringify;

export function install(gen, Order) {
  // Unindented, the callers indent the whole function body
  const body = (codes) => (codes.length ? codes.join('') : 'pass\n');

  gen.forBlock['event_when_program_starts'] = function (block, generator) {
    const {ctx} = generator.arduino;
    const last = lastBlock(block);
    if (ctx.hatCount === 1 && last && last.type === 'control_forever' && !setupNeedsRunningBricks(block, last, generator)) {
      // The idiomatic App Lab program: setup at the top, the forever body as loop()
      ctx.loopMode = true;
      const setup = [];
      for (let b = block.getNextBlock(); b !== last; b = b.getNextBlock()) setup.push(generator.blockToCode(b, true));
      const globals = generator.arduino.globals(last);
      const loopBody = (globals ? generator.arduino.indent(globals) : '') + (generator.statementToCode(last, 'DO') || generator.PASS);
      ctx.stacks.push({kind: 'loop', name: 'loop', setup, body: loopBody});
      return '';
    }
    const name = generator.arduino.stackName('when_program_starts');
    const codes = generator.arduino.chain(block);
    const fnBody = generator.arduino.globals(block) + body(codes);
    ctx.stacks.push({kind: 'start', name, code: `def ${name}():\n${generator.arduino.indent(fnBody)}`});
    return '';
  };

  const eventHat = (base, comment, condition) =>
    function (block, generator) {
      const {ctx} = generator.arduino;
      generator.arduino.useStdlib('time');
      const name = generator.arduino.stackName(base);
      const cond = condition(block, generator);
      const codes = generator.arduino.chain(block);
      const I = generator.INDENT;
      const code = [
        `def ${name}():`,
        `${I}# ${comment(block, generator)}`,
        generator.arduino.indent(generator.arduino.globals(block)).trimEnd(),
        `${I}was_true = False`,
        `${I}while True:`,
        `${I}${I}is_true = ${cond}`,
        `${I}${I}if is_true and not was_true:`,
        generator.prefixLines(body(codes), `${I}${I}${I}`).trimEnd(),
        `${I}${I}was_true = is_true`,
        `${I}${I}${POLL}`,
      ]
        .filter(Boolean)
        .join('\n');
      ctx.stacks.push({kind: 'event', name, code});
      return '';
    };

  gen.forBlock['event_when_timer'] = eventHat(
    'when_timer',
    (block, generator) => `when timer > ${generator.valueToCode(block, 'VALUE', Order.NONE) || '0'}`,
    (block, generator) => `${generator.arduino.timer()}() > ${generator.valueToCode(block, 'VALUE', Order.RELATIONAL) || '0'}`,
  );

  gen.forBlock['event_when_condition'] = eventHat(
    'when_condition',
    (block, generator) => `when ${generator.valueToCode(block, 'CONDITION', Order.NONE) || 'False'}`,
    (block, generator) => generator.valueToCode(block, 'CONDITION', Order.NONE) || 'False',
  );

  gen.forBlock['event_when_received'] = function (block, generator) {
    const {ctx} = generator.arduino;
    const message = block.getFieldValue('MESSAGE');
    const name = generator.arduino.stackName(`when_i_receive_${message.replace(/\W+/g, '_').toLowerCase()}`);
    const codes = generator.arduino.chain(block);
    const fnBody = generator.arduino.globals(block) + body(codes);
    ctx.stacks.push({kind: 'receiver', name, message, code: `def ${name}():\n${generator.arduino.indent(fnBody)}`});
    if (!ctx.receivers.has(message)) ctx.receivers.set(message, []);
    ctx.receivers.get(message).push(name);
    return '';
  };

  gen.forBlock['event_broadcast'] = function (block, generator) {
    generator.arduino.ctx.usesBroadcast = true;
    return `broadcast(${q(block.getFieldValue('MESSAGE'))})\n`;
  };

  gen.forBlock['event_broadcast_and_wait'] = function (block, generator) {
    generator.arduino.ctx.usesBroadcast = true;
    return `broadcast(${q(block.getFieldValue('MESSAGE'))}, wait=True)\n`;
  };
}

function lastBlock(block) {
  let last = null;
  for (let b = block.getNextBlock(); b; b = b.getNextBlock()) last = b;
  return last;
}

// Top-level setup runs before App.run() starts the bricks, so a block of a brick that must be running first
// (declared with requires_start) cannot go there. Such a program runs as a thread instead.
function setupNeedsRunningBricks(hat, forever, generator) {
  const {requiresStart, shell} = generator.arduino;
  if (!shell.starts_instances) return false;
  for (let b = hat.getNextBlock(); b && b !== forever; b = b.getNextBlock()) {
    // getDescendants follows the next chain too, so the blocks below b are left out
    const below = new Set(b.getNextBlock() ? b.getNextBlock().getDescendants(false) : []);
    if (b.getDescendants(false).some((d) => !below.has(d) && requiresStart.has(d.type))) return true;
  }
  return false;
}
