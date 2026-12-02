// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The values of an event: an event block can give values to its stack, such as the text of a code.
// Each value is a small block inside the event block. The user drags it into the stack, and the editor
// puts a new one in its place. In the generated app the function of the stack takes the values as parameters.
//
// Declared on an event block, see docs/BLOCKS.md:
//   message: "when I see a code %CODE"     %NAME places a value as it places an argument
//   values:                                a list, in the order in which the brick gives the values
//     - {name: CODE, output: text}         output is number (the default), text or any; label is optional

// The values of each event block type: type -> [{name, type, parameter}]
export const EVENT_VALUES = new Map();

const OUTSIDE_ITS_EVENT = 'OUTSIDE_ITS_EVENT';

/** The declared values of an event block, checked: name -> {name, label, parameter, type, slot, check}, in the declared order. */
export function eventValues(type, spec, outputChecks) {
  const values = {};
  if (spec.values === undefined) return values;
  if (spec.kind !== 'event') throw new Error(`${type}: only an event can have values`);
  if (!Array.isArray(spec.values)) throw new Error(`${type}: values is a list, in the order in which the brick gives them`);
  for (const value of spec.values) {
    const name = value && value.name;
    const where = `${type}: value ${name}`;
    if (typeof name !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(name)) throw new Error(`${where} must have a name in uppercase`);
    if (name in (spec.args || {}) || name in values) throw new Error(`${where} must have a name of its own, not the name of an argument or of another value`);
    const output = value.output || 'number';
    if (!(output in outputChecks)) throw new Error(`${where} has an output that is not number, text or any`);
    const parameter = name.toLowerCase();
    values[name] = {
      name,
      label: value.label || parameter.replaceAll('_', ' '),
      // The parameter of the function of the stack
      parameter,
      // The block type of the value, and the check that lets only this block into its place on the event block
      type: `${type}__${parameter}`,
      slot: `value ${name} of ${type}`,
      check: outputChecks[output],
    };
  }
  return values;
}

/** Defines the block of each value of an event block and its generator. */
export function installValues(Blockly, python, eventType, eventLabel, values, colour) {
  const gen = python.pythonGenerator;
  const list = Object.values(values);
  if (!list.length) return;
  EVENT_VALUES.set(eventType, list);
  for (const value of list) {
    Blockly.common.defineBlocksWithJsonArray([
      {
        type: value.type,
        message0: value.label,
        // It fits where its kind of value fits, and in its own place on the event block
        output: value.check === null ? null : [value.check, value.slot],
        colour,
        tooltip: `A value of "${eventLabel}". Drag it into a stack of that event.`,
      },
    ]);
    Blockly.Blocks[value.type].onchange = function (event) {
      if (this.isInFlyout || this.workspace.isDragging?.()) return;
      // The value exists only in the function of its event, as the break block exists only in a loop
      const valid = this.getRootBlock().type === eventType;
      if (valid === !this.hasDisabledReason(OUTSIDE_ITS_EVENT)) return;
      const group = Blockly.Events.getGroup();
      Blockly.Events.setGroup(event.group);
      try {
        this.setWarningText(valid ? null : `Use it in a stack of "${eventLabel}".`);
        this.setDisabledReason(!valid, OUTSIDE_ITS_EVENT);
      } finally {
        Blockly.Events.setGroup(group);
      }
    };
    gen.forBlock[value.type] = () => [value.parameter, python.Order.ATOMIC];
    // A variable of the user must not take the name of a parameter
    gen.addReservedWords(value.parameter);
  }
}

/** The parameters of the function of an event stack: every value when the stack uses one, none otherwise. */
export function stackParameters(event) {
  const values = EVENT_VALUES.get(event.type) || [];
  const types = new Set(values.map((value) => value.type));
  const below = event.getNextBlock();
  const used = below && below.getDescendants(false).some((block) => types.has(block.type) && block.isEnabled());
  return used ? values.map((value) => value.parameter) : [];
}

/** Puts a value block in each empty place of the event blocks, so a value that was dragged out is there again. */
export function fillValueSlots(Blockly, workspace) {
  for (const [eventType, values] of EVENT_VALUES) {
    for (const event of workspace.getBlocksByType(eventType, false)) {
      if (event.isDeadOrDying?.()) continue;
      for (const value of values) {
        const connection = event.getInput(value.name)?.connection;
        if (!connection) continue;
        const current = connection.targetBlock();
        if (current && current.type === value.type) continue;
        // Any other block that was dropped there goes back to the workspace
        if (current) {
          current.unplug();
          current.moveBy?.(40, 40);
        }
        const block = workspace.newBlock(value.type);
        block.initSvg?.();
        block.render?.();
        connection.connect(block.outputConnection);
      }
    }
  }
}
