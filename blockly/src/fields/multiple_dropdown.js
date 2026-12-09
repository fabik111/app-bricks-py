// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// A dropdown that selects several options, the field of a `multiple: true` argument. Blockly has no such
// field, so this is a plugin: a field whose value is the list of the selected values, edited with a picker
// that lays the options out in two columns around a body, with a MULTIPLE and an ALL button. A field
// keeps at least one option selected, unless it is optional: an optional field can be emptied.
//
// The selection logic is in pure functions, tested without a page. Options are [label, value] pairs.

import {EMPTY_TEXT} from '../texts.js';

export const FIELD_TYPE = 'field_multiple_dropdown';

/** The valid values of a selection, without repeats and in the order of the options. */
export function normalise(options, selection) {
  const wanted = new Set((Array.isArray(selection) ? selection : [selection]).map(String));
  return options.map(([, value]) => value).filter((value) => wanted.has(value));
}

/** The selection with one value added or removed. Only an optional selection can lose its last value. */
export function toggle(options, selection, value, optional = false) {
  const next = normalise(options, selection.includes(value) ? selection.filter((v) => v !== value) : [...selection, value]);
  return next.length || optional ? next : selection;
}

/** Every option selected. */
export function selectAll(options) {
  return options.map(([, value]) => value);
}

/** The text shown on the block: the labels of the selection, or the word of the editor for an empty field. */
export function selectionText(options, selection) {
  const labels = options.filter(([, value]) => selection.includes(value)).map(([label]) => label);
  return labels.length ? labels.join(', ') : EMPTY_TEXT;
}

const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

const CSS = `
/* Blockly limits its dropdown to 300px, less than a picker with many options */
.blocklyDropDownContent:has(.arduinoPicker) { max-height: none; }
.arduinoPicker { padding: 12px; font-family: sans-serif; user-select: none; }
.arduinoPickerPorts { display: grid; justify-content: center; grid-template-columns: auto 56px auto; column-gap: 14px; row-gap: 8px; align-items: center; }
.arduinoPickerBody { grid-column: 2; align-self: stretch; display: flex; align-items: center; justify-content: center; background: #fff; border-radius: 10px; opacity: 0.94; }
.arduinoPickerBody::after { content: ""; width: 14px; height: 36px; border-radius: 4px; background: var(--arduino-picker-colour); }
.arduinoPicker button { box-sizing: border-box; height: 30px; min-width: 30px; padding: 0 4px; border: 2px solid #1c1c1c; border-radius: 15px; background: transparent; color: #1c1c1c; font: 700 13px sans-serif; cursor: pointer; }
.arduinoPicker button:hover { background: rgba(255, 255, 255, 0.3); }
.arduinoPicker button[aria-pressed="true"] { background: #fff; border-color: #fff; }
.arduinoPickerOption { position: relative; }
.arduinoPickerOption.left { grid-column: 1; justify-self: end; }
.arduinoPickerOption.right { grid-column: 3; justify-self: start; }
.arduinoPickerOption::after { content: ""; position: absolute; top: 50%; width: 14px; border-top: 2px solid #1c1c1c; }
.arduinoPickerOption.left::after { left: 100%; }
.arduinoPickerOption.right::after { right: 100%; }
.arduinoPickerActions { display: flex; gap: 8px; margin-top: 12px; }
.arduinoPickerActions button { flex: 1 0 auto; letter-spacing: 1px; padding: 0 12px; }
`;

/** Registers the field with Blockly. Call once, before the blocks that use it are defined. */
export function registerMultipleDropdown(Blockly) {
  class FieldMultipleDropdown extends Blockly.Field {
    SERIALIZABLE = true;
    CURSOR = 'pointer';

    constructor(options, value, optional = false, validator) {
      super(Blockly.Field.SKIP_SETUP);
      this.options = options.map(([label, optionValue]) => [String(label), String(optionValue)]);
      this.optional = optional;
      // The picker opens in multiple mode when several values are selected
      this.multipleMode = false;
      this.updatePicker = null;
      // Without a value an optional field starts empty, any other one starts on the first option
      this.setValue(value === undefined ? (optional ? [] : [this.options[0][1]]) : value);
      if (validator) this.setValidator(validator);
    }

    static fromJson(config) {
      return new this(config.options, config.value, config.optional === true);
    }

    // The same list is returned when nothing changes, because Blockly compares the values by identity
    doClassValidation_(newValue) {
      if (newValue === null || newValue === undefined) return null;
      const wanted = Array.isArray(newValue) ? newValue : [newValue];
      const values = normalise(this.options, wanted);
      // Unknown values are refused, and so is an empty selection when the field is not optional
      if (!values.length && (wanted.length || !this.optional)) return null;
      return this.value_ && same(this.value_, values) ? this.value_ : values;
    }

    getText_() {
      return selectionText(this.options, this.value_ || []);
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
      this.multipleMode = this.multipleMode || this.value_.length > 1;
      const picker = this.createPicker();
      picker.style.setProperty('--arduino-picker-colour', block.getColour());
      Blockly.DropDownDiv.getContentDiv().appendChild(picker);
      Blockly.DropDownDiv.setColour(block.getColour(), block.getColourTertiary());
      // Blockly empties the dropdown when it hides, so only the reference to the buttons is dropped
      Blockly.DropDownDiv.showPositionedByField(this, () => {
        this.updatePicker = null;
      });
    }

    // The buttons are created once and updated in place: removing a focused button would close the picker
    createPicker() {
      const button = (label, onClick) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.textContent = label;
        element.addEventListener('click', onClick);
        return element;
      };
      const ports = document.createElement('div');
      ports.className = 'arduinoPickerPorts';
      const body = document.createElement('div');
      body.className = 'arduinoPickerBody';
      body.style.gridRow = `1 / span ${Math.ceil(this.options.length / 2)}`;
      ports.appendChild(body);
      const options = this.options.map(([label, value], i) => {
        const option = button(label, () => this.pick(value));
        option.className = `arduinoPickerOption ${i % 2 ? 'right' : 'left'}`;
        option.style.gridRow = String(Math.floor(i / 2) + 1);
        ports.appendChild(option);
        return [option, value];
      });
      const multiple = button('MULTIPLE', () => this.setMultipleMode(!this.multipleMode));
      const all = button('ALL', () => this.pickAll());
      const actions = document.createElement('div');
      actions.className = 'arduinoPickerActions';
      actions.append(multiple, all);

      this.updatePicker = () => {
        for (const [option, value] of options) option.setAttribute('aria-pressed', String(this.value_.includes(value)));
        multiple.setAttribute('aria-pressed', String(this.multipleMode));
        all.setAttribute('aria-pressed', String(this.value_.length === this.options.length));
      };
      this.updatePicker();
      const picker = document.createElement('div');
      picker.className = 'arduinoPicker';
      picker.append(ports, actions);
      return picker;
    }

    // One value at a time closes the picker as a dropdown does; in multiple mode a click adds or removes
    pick(value) {
      if (!this.multipleMode) {
        this.setValue([value]);
        Blockly.DropDownDiv.hideIfOwner(this);
        return;
      }
      this.setValue(toggle(this.options, this.value_, value, this.optional));
    }

    pickAll() {
      this.multipleMode = true;
      this.setValue(selectAll(this.options));
    }

    // Leaving multiple mode keeps the first selected value
    setMultipleMode(on) {
      this.multipleMode = on;
      if (!on && this.value_.length > 1) this.setValue([this.value_[0]]);
      if (this.updatePicker) this.updatePicker();
    }

    // Every change of the value, an undo too, shows in the open picker
    doValueUpdate_(newValue) {
      super.doValueUpdate_(newValue);
      if (this.updatePicker) this.updatePicker();
    }
  }

  Blockly.Css.register(CSS);
  Blockly.fieldRegistry.register(FIELD_TYPE, FieldMultipleDropdown);
  return FieldMultipleDropdown;
}
