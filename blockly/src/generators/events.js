// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The app start event has a second shape. When it is the only event block and its stack ends with forever,
// the blocks before forever become setup code at the top and the forever body becomes loop(), which the
// entry point calls repeatedly. That is the idiomatic App Lab app.

/** Records the stack of the app start event as setup and loop(), and returns true, when it has that shape. */
export function loopStack(block, generator) {
  const {ctx} = generator.arduino;
  const last = lastBlock(block);
  if (ctx.eventCount !== 1 || !last || last.type !== 'control_forever' || setupUsesInstances(block, last, generator)) return false;
  ctx.loopMode = true;
  const setup = [];
  for (let b = block.getNextBlock(); b !== last; b = b.getNextBlock()) setup.push(generator.blockToCode(b, true));
  const globals = generator.arduino.globals(last);
  const body = (globals ? generator.arduino.indent(globals) : '') + (generator.statementToCode(last, 'DO') || generator.PASS);
  ctx.stacks.push({kind: 'loop', name: 'loop', setup, body});
  return true;
}

function lastBlock(block) {
  let last = null;
  for (let b = block.getNextBlock(); b; b = b.getNextBlock()) last = b;
  return last;
}

// Top-level setup runs before the entry point starts the instances, so a block that uses an instance
// cannot go there. Such an app runs as events instead.
function setupUsesInstances(event, forever, generator) {
  const {usesInstance} = generator.arduino;
  for (let b = event.getNextBlock(); b && b !== forever; b = b.getNextBlock()) {
    // getDescendants follows the next chain too, so the blocks below b are left out
    const below = new Set(b.getNextBlock() ? b.getNextBlock().getDescendants(false) : []);
    if (b.getDescendants(false).some((d) => !below.has(d) && usesInstance.has(d.type))) return true;
  }
  return false;
}
