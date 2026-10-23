// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// Event blocks become functions recorded on generator.arduino.ctx.stacks; program.js decides how they run.
// When the framework declares event decorators (program.events in its blocks.yaml) each stack is a decorated
// function the framework runs; otherwise the stacks are plain functions run as threads by program.js.

const q = JSON.stringify;

export function install(gen, Order) {
  gen.forBlock['event_when_program_starts'] = function (block, generator) {
    const {ctx} = generator.arduino;
    const last = lastBlock(block);
    if (ctx.eventCount === 1 && last && last.type === 'control_forever' && !setupNeedsRunningBricks(block, last, generator)) {
      // The idiomatic App Lab program: setup at the top, the forever body as loop()
      ctx.loopMode = true;
      const setup = [];
      for (let b = block.getNextBlock(); b !== last; b = b.getNextBlock()) setup.push(generator.blockToCode(b, true));
      const globals = generator.arduino.globals(last);
      const loopBody = (globals ? generator.arduino.indent(globals) : '') + (generator.statementToCode(last, 'DO') || generator.PASS);
      ctx.stacks.push({kind: 'loop', name: 'loop', setup, body: loopBody});
      return '';
    }
    const decorator = generator.arduino.event('program_starts');
    const name = generator.arduino.stackName('when_program_starts');
    ctx.stacks.push({kind: 'start', name, code: generator.arduino.define(decorator, name, generator.arduino.functionBody(block))});
    return '';
  };

  gen.forBlock['event_when_timer'] = function (block, generator) {
    const VALUE = generator.valueToCode(block, 'VALUE', Order.NONE) || '0';
    const CONDITION = `${generator.arduino.timer()} > ${generator.valueToCode(block, 'VALUE', Order.RELATIONAL) || '0'}`;
    generator.arduino.conditionStack(block, 'when_timer', 'timer', {VALUE, CONDITION}, `when timer > ${VALUE}`);
    return '';
  };

  gen.forBlock['event_when_condition'] = function (block, generator) {
    const CONDITION = generator.valueToCode(block, 'CONDITION', Order.NONE) || 'False';
    generator.arduino.conditionStack(block, 'when_condition', 'condition', {CONDITION}, `when ${CONDITION}`);
    return '';
  };

  gen.forBlock['event_when_received'] = function (block, generator) {
    const {ctx} = generator.arduino;
    const message = block.getFieldValue('MESSAGE');
    const slug = message.replace(/\W+/g, '_').toLowerCase();
    const decorator = generator.arduino.event('event', {MESSAGE: q(message)});
    const name = generator.arduino.stackName(decorator ? `on_${slug}` : `when_i_receive_${slug}`);
    ctx.stacks.push({kind: 'receiver', name, message, code: generator.arduino.define(decorator, name, generator.arduino.functionBody(block))});
    if (!ctx.receivers.has(message)) ctx.receivers.set(message, []);
    ctx.receivers.get(message).push(name);
    return '';
  };

  gen.forBlock['event_broadcast'] = function (block, generator) {
    generator.arduino.ctx.usesBroadcast = true;
    const message = q(block.getFieldValue('MESSAGE'));
    return `${generator.arduino.event('broadcast', {MESSAGE: message}) || `broadcast(${message})`}\n`;
  };

  gen.forBlock['event_broadcast_and_wait'] = function (block, generator) {
    generator.arduino.ctx.usesBroadcast = true;
    const message = q(block.getFieldValue('MESSAGE'));
    return `${generator.arduino.event('broadcast_wait', {MESSAGE: message}) || `broadcast(${message}, wait=True)`}\n`;
  };
}

function lastBlock(block) {
  let last = null;
  for (let b = block.getNextBlock(); b; b = b.getNextBlock()) last = b;
  return last;
}

// Top-level setup runs before the entry point starts the instances, so a block of a brick that must be
// running first (declared with requires_start) cannot go there. Such a program runs as events instead.
function setupNeedsRunningBricks(event, forever, generator) {
  const {requiresStart, shell} = generator.arduino;
  if (!shell.starts_instances) return false;
  for (let b = event.getNextBlock(); b && b !== forever; b = b.getNextBlock()) {
    // getDescendants follows the next chain too, so the blocks below b are left out
    const below = new Set(b.getNextBlock() ? b.getNextBlock().getDescendants(false) : []);
    if (b.getDescendants(false).some((d) => !below.has(d) && requiresStart.has(d.type))) return true;
  }
  return false;
}
