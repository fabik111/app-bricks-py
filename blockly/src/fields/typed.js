// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// A value that the user types on the block: a number, or a text that can be empty. It is the field of a
// number argument of an instance, which is a plain value and not a socket, and of an optional text argument.
// An optional field can be empty, and it then shows the word of the editor for an empty field.

import {EMPTY_TEXT} from '../texts.js';

export const FIELD_TYPE = 'field_typed';

/** A typed number as the text of a Python number, '' when it is empty and can be, or null when it is not a number. */
export function numberText(value, optional = false) {
  const text = String(value ?? '').trim();
  if (!text) return optional ? '' : null;
  const number = Number(text);
  return Number.isFinite(number) ? String(number) : null;
}

/** Registers the field with Blockly. Call once, before the blocks that use it are defined. */
export function registerTyped(Blockly) {
  class FieldTyped extends Blockly.FieldTextInput {
    constructor(text, number = false, optional = false, validator) {
      super(Blockly.Field.SKIP_SETUP);
      this.number = number;
      this.optional = optional;
      this.setValue(text ?? '');
      if (validator) this.setValidator(validator);
    }

    static fromJson(config) {
      return new this(config.text, config.number === true, config.optional === true);
    }

    doClassValidation_(newValue) {
      if (newValue === null || newValue === undefined) return null;
      return this.number ? numberText(newValue, this.optional) : String(newValue);
    }

    // The text on the block; the editor of the field still starts from the value, which is empty
    getText_() {
      return this.value_ === '' && this.optional ? EMPTY_TEXT : null;
    }
  }

  Blockly.fieldRegistry.register(FIELD_TYPE, FieldTyped);
  return FieldTyped;
}
