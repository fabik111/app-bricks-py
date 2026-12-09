// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// One value made of parts, the field of a `composite` argument. Blockly has no such field, so this is a
// plugin: a field whose value is an object with the value of each part, edited with a picker that has one
// row for each part. An optional field can be empty: its value is then an object without parts.
//
// The logic is in pure functions, tested without a page. A part is {name, kind, label, value}, with the
// options as [label, value] pairs for a dropdown. Every value is a text, a number too.

import {EMPTY_TEXT} from '../texts.js';
import {numberText} from './typed.js';

export const FIELD_TYPE = 'field_composite';

/** The value that a field starts with: each part on its default. */
export function defaultsOf(parts) {
  return Object.fromEntries(parts.map((part) => [part.name, part.value]));
}

/** The value of one part as its text, or null when the part cannot have it. */
function partValue(part, value) {
  if (value === undefined) return part.value;
  if (part.kind === 'number') return numberText(value);
  const text = String(value);
  return part.kind !== 'dropdown' || part.options.some((option) => option[1] === text) ? text : null;
}

/** The valid value of a field: every part, or no part for an empty field. Null when the value is wrong. */
export function normaliseComposite(parts, value, optional = false) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!Object.keys(value).length) return optional ? {} : null;
  const result = {};
  for (const part of parts) {
    // A part that the value does not have is on its default, so a part can be added to a declaration later
    const text = partValue(part, value[part.name]);
    if (text === null) return null;
    result[part.name] = text;
  }
  return result;
}

/** The text shown on the block: the label of each selected option, and the label and the value of each typed part. */
export function compositeText(parts, value) {
  if (!Object.keys(value).length) return EMPTY_TEXT;
  const text = (part) => (part.kind === 'dropdown' ? part.options.find((option) => option[1] === value[part.name])[0] : `${part.label} ${value[part.name]}`);
  return parts.map(text).join(', ');
}

const same = (a, b) => Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((name) => a[name] === b[name]);

const CSS = `
.arduinoComposite { padding: 12px; font: 13px sans-serif; color: #1c1c1c; user-select: none; display: grid; grid-template-columns: auto auto; gap: 8px 10px; align-items: center; }
.arduinoComposite button { grid-column: 1 / span 2; height: 30px; padding: 0 12px; border: 2px solid #1c1c1c; border-radius: 15px; background: transparent; color: #1c1c1c; font: 700 13px sans-serif; cursor: pointer; }
.arduinoComposite button[aria-pressed="true"] { background: #fff; border-color: #fff; }
.arduinoComposite label { font-weight: 700; }
.arduinoComposite select, .arduinoComposite input { height: 28px; min-width: 90px; box-sizing: border-box; border: 0; border-radius: 6px; padding: 0 6px; font: 13px sans-serif; }
.arduinoComposite.empty label, .arduinoComposite.empty select, .arduinoComposite.empty input { opacity: 0.55; }
`;

/** Registers the field with Blockly. Call once, before the blocks that use it are defined. */
export function registerComposite(Blockly) {
  class FieldComposite extends Blockly.Field {
    SERIALIZABLE = true;
    CURSOR = 'pointer';

    constructor(parts, optional = false, validator) {
      super(Blockly.Field.SKIP_SETUP);
      this.parts = parts;
      this.optional = optional;
      this.updatePicker = null;
      // An optional field starts empty, any other one starts with each part on its default
      this.setValue(optional ? {} : defaultsOf(parts));
      if (validator) this.setValidator(validator);
    }

    static fromJson(config) {
      return new this(config.parts, config.optional === true);
    }

    // The same object is returned when nothing changes, because Blockly compares the values by identity
    doClassValidation_(newValue) {
      const value = normaliseComposite(this.parts, newValue, this.optional);
      if (!value) return null;
      return this.value_ && same(this.value_, value) ? this.value_ : value;
    }

    isEmpty() {
      return !Object.keys(this.value_ || {}).length;
    }

    getText_() {
      return compositeText(this.parts, this.value_ || {});
    }

    getDisplayText_() {
      return `${super.getDisplayText_()} ▾`;
    }

    // The look of Blockly's own dropdown: its classes give a rectangle in the block colour and white text
    initView() {
      super.initView();
      if (this.borderRect_) Blockly.utils.dom.addClass(this.borderRect_, 'blocklyDropdownRect');
      if (this.textElement_) Blockly.utils.dom.addClass(this.textElement_, 'blocklyDropdownText');
    }

    applyColour() {
      if (!this.borderRect_) return;
      this.borderRect_.setAttribute('stroke', this.getSourceBlock().getColourTertiary());
      this.borderRect_.setAttribute('fill', 'transparent');
    }

    showEditor_() {
      const block = this.getSourceBlock();
      Blockly.DropDownDiv.getContentDiv().appendChild(this.createPicker());
      Blockly.DropDownDiv.setColour(block.getColour(), block.getColourTertiary());
      // Blockly empties the dropdown when it hides, so only the reference to the controls is dropped
      Blockly.DropDownDiv.showPositionedByField(this, () => {
        this.updatePicker = null;
      });
    }

    // The controls are created once and updated in place, so the one that the user types in keeps the focus
    createPicker() {
      const picker = document.createElement('div');
      picker.className = 'arduinoComposite';
      let empty = null;
      if (this.optional) {
        empty = document.createElement('button');
        empty.type = 'button';
        empty.textContent = EMPTY_TEXT;
        empty.addEventListener('click', () => this.setValue({}));
        picker.appendChild(empty);
      }
      const controls = this.parts.map((part) => {
        const label = document.createElement('label');
        label.textContent = part.label;
        const control = document.createElement(part.kind === 'dropdown' ? 'select' : 'input');
        if (part.kind === 'dropdown') for (const [text, value] of part.options) control.add(new Option(text, value));
        else control.type = part.kind === 'number' ? 'number' : 'text';
        if (part.kind === 'number') control.step = 'any';
        control.dataset.part = part.name;
        control.addEventListener(part.kind === 'dropdown' ? 'change' : 'input', () => this.setPart(part.name, control.value));
        picker.append(label, control);
        return [part, control];
      });

      this.updatePicker = () => {
        const value = this.isEmpty() ? defaultsOf(this.parts) : this.value_;
        picker.classList.toggle('empty', this.isEmpty());
        if (empty) empty.setAttribute('aria-pressed', String(this.isEmpty()));
        // The control that the user types in already has its text, which can differ in form from the value
        for (const [part, control] of controls) if (control !== document.activeElement) control.value = value[part.name];
      };
      this.updatePicker();
      return picker;
    }

    // A part of an empty field is set on top of the defaults of the other parts; a wrong value is refused
    setPart(name, text) {
      this.setValue({...(this.isEmpty() ? defaultsOf(this.parts) : this.value_), [name]: text});
    }

    // Every change of the value, an undo too, shows in the open picker
    doValueUpdate_(newValue) {
      super.doValueUpdate_(newValue);
      if (this.updatePicker) this.updatePicker();
    }
  }

  Blockly.Css.register(CSS);
  Blockly.fieldRegistry.register(FIELD_TYPE, FieldComposite);
  return FieldComposite;
}
