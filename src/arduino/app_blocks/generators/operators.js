// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

export function install(gen, Order) {
  // Variables start at 0, so "change by" is a plain += instead of Blockly's isinstance(Number) guard
  gen.forBlock['math_change'] = function (block, generator) {
    const name = generator.getVariableName(block.getFieldValue('VAR'));
    const delta = generator.valueToCode(block, 'DELTA', Order.NONE) || '0';
    return `${name} += ${delta}\n`;
  };

  gen.forBlock['operator_is_between'] = function (block, generator) {
    const value = generator.valueToCode(block, 'VALUE', Order.RELATIONAL) || '0';
    const low = generator.valueToCode(block, 'LOW', Order.RELATIONAL) || '0';
    const high = generator.valueToCode(block, 'HIGH', Order.RELATIONAL) || '0';
    return [`${low} <= ${value} <= ${high}`, Order.RELATIONAL];
  };
}
