// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The arguments of an instance, the composite argument and the empty state of an optional field. No brick
// of the library has them yet, so they are tested on a brick that does not exist and on the demo brick.

import assert from 'node:assert/strict';
import {test} from 'node:test';

import * as Blockly from 'blockly';
import * as En from 'blockly/msg/en';
import * as python from 'blockly/python';
// jsdom is installed with Blockly, which depends on it
import {JSDOM} from 'jsdom';

import {argument, installDeclared, parseInstances, plainValue} from '../src/declared.js';
import {compositeText, defaultsOf, normaliseComposite} from '../src/fields/composite.js';
import {numberText} from '../src/fields/typed.js';
import {generateProgram, install} from '../src/index.js';
import {localiseDeclarations} from '../src/texts.js';
import {loadDeclarations, loadDemoDeclarations} from '../tools/declarations.mjs';

const HUBS = [
  ['hub 0x70', '0x70', '0x70'],
  ['hub 0x71', '0x71', '0x71'],
];
const LINK = {kind: 'composite', optional: true, parts: {HUB: {kind: 'dropdown', options: HUBS}, PORT: {kind: 'number'}}, python: 'Hub({{HUB}}).port({{PORT}})', additional_imports: ['from acme.lab import Hub']};
const COLOR = {
  kind: 'composite',
  parts: {NAME: {kind: 'text', value: 'sky'}, RED: {kind: 'number', value: 0}, MODE: {kind: 'dropdown', options: [['solid', 'solid', 'Mode.SOLID'], ['blink', 'blink']]}},
  python: 'Color({{NAME}}, {{RED}}, mode={{MODE}})',
  additional_imports: ['from acme.lab import Color, Mode'],
};
const LAB = {
  module: 'acme.lab',
  version: 1,
  category: 'Lab',
  instances: {
    sensor: {
      class: 'Sensor',
      args: {
        PORT: {kind: 'dropdown', optional: true, options: [['port 1', '1', '1'], ['port 2', '2', '2']]},
        NAME: {kind: 'text', optional: true},
      },
    },
    servo: {class: 'Servo', args: {PIN: {kind: 'number', value: 9}}},
    // A declared instance with the name that the servo on pin 3 would get
    servo_3: {class: 'Tool'},
    probe: {class: 'Probe', args: {LINK}},
  },
  blocks: {
    lab_read: {
      kind: 'expression',
      message: 'sensor %PORT %NAME in %UNIT',
      args: {UNIT: {kind: 'dropdown', optional: true, options: [['cm', 'cm'], ['inches', 'inches']]}},
      python: '{{sensor}}.read(unit={{UNIT}})',
    },
    lab_reset: {kind: 'statement', message: 'reset sensor %PORT %NAME', python: '{{sensor}}.reset()'},
    lab_turn: {kind: 'statement', message: 'turn servo %PIN to %ANGLE', args: {ANGLE: {kind: 'number', value: 90}}, python: '{{servo}}.turn({{ANGLE}})'},
    lab_probe: {kind: 'statement', message: 'read probe %LINK', python: '{{probe}}.read()'},
    lab_paint: {kind: 'statement', message: 'paint %COLOR', args: {COLOR}, python: '{{servo_3}}.paint({{COLOR}})'},
    lab_show: {kind: 'statement', message: 'show %STYLE', args: {STYLE: {...COLOR, optional: true}}, python: '{{servo_3}}.show(style={{STYLE}})'},
  },
};

Blockly.setLocale(En);
const demo = loadDemoDeclarations();
const {toolbox} = install(Blockly, python, [...loadDeclarations(), ...demo, LAB]);

/** The program of a stack of blocks under the app start event. */
function generate(...blocks) {
  const workspace = new Blockly.Workspace();
  try {
    const stack = blocks.reduceRight((next, block) => ({...block, ...(next ? {next: {block: next}} : {})}), null);
    Blockly.serialization.workspaces.load({blocks: {languageVersion: 0, blocks: [{type: 'when_app_starts', next: {block: stack}}]}}, workspace);
    return generateProgram(Blockly, python, workspace);
  } finally {
    workspace.dispose();
  }
}

const lines = (code, text) => code.split('\n').filter((line) => line.includes(text)).map((line) => line.trim());
const print = (block) => ({type: 'text_print', inputs: {TEXT: {block}}});

test('an optional dropdown starts empty, shows the word of the editor and is left out of the call', () => {
  const workspace = new Blockly.Workspace();
  try {
    const block = workspace.newBlock('lab_read');
    assert.equal(block.getFieldValue('UNIT'), '');
    assert.equal(block.getField('UNIT').getText(), 'default');
    assert.deepEqual(block.getField('UNIT').getOptions(false).map((option) => option[0]), ['default', 'cm', 'inches']);
  } finally {
    workspace.dispose();
  }
  assert.deepEqual(lines(generate(print({type: 'lab_read'})), '.read('), ['print(sensor.read())']);
  assert.deepEqual(lines(generate(print({type: 'lab_read', fields: {UNIT: 'inches'}})), '.read('), ['print(sensor.read(unit="inches"))']);
});

test('with every argument empty, an instance is created as before, and so is a block saved without the fields', () => {
  // The saved block has no field of the instance, as one saved before the instance had arguments
  const code = generate({type: 'lab_reset'}, {type: 'lab_probe'});
  assert.deepEqual(lines(code, ' = '), ['sensor = Sensor()', 'probe = Probe()']);
  assert.deepEqual(lines(code, 'import'), ['from acme.lab import Probe, Sensor', 'from arduino.app_utils import App']);
  assert.match(code, /^ {4}sensor\.reset\(\)\n {4}probe\.read\(\)$/m);
});

test('each different value of an argument is one instance, named after the value', () => {
  const code = generate({type: 'lab_reset', fields: {PORT: '1'}}, {type: 'lab_reset', fields: {PORT: '2'}}, {type: 'lab_reset'}, print({type: 'lab_read', fields: {PORT: '1'}}));
  assert.deepEqual(lines(code, ' = '), ['sensor_1 = Sensor(port=1)', 'sensor_2 = Sensor(port=2)', 'sensor = Sensor()']);
  assert.match(code, /^ {4}sensor_1\.reset\(\)\n {4}sensor_2\.reset\(\)\n {4}sensor\.reset\(\)\n {4}print\(sensor_1\.read\(\)\)$/m);
});

test('a typed value is in the name of the instance, with _ for a character that does not fit', () => {
  const code = generate({type: 'lab_turn'}, {type: 'lab_turn', fields: {PIN: '3.0'}}, {type: 'lab_turn', fields: {PIN: '3'}}, {type: 'lab_turn', fields: {PIN: '-1.5'}});
  // 3 and 3.0 are one instance, and it does not take the name of the declared instance servo_3
  assert.deepEqual(lines(code, ' = '), ['servo_9 = Servo(pin=9)', 'servo_3_2 = Servo(pin=3)', 'servo__1_5 = Servo(pin=-1.5)']);
  assert.match(code, /^ {4}servo_9\.turn\(90\)\n {4}servo_3_2\.turn\(90\)\n {4}servo_3_2\.turn\(90\)\n {4}servo__1_5\.turn\(90\)$/m);

  const named = generate({type: 'lab_reset', fields: {NAME: 'left arm'}}, {type: 'lab_reset', fields: {NAME: 'left_arm'}}, {type: 'lab_reset', fields: {PORT: '2', NAME: 'left arm'}});
  // Two values that give the same name: the second instance gets a number
  assert.deepEqual(lines(named, ' = '), ['sensor_left_arm = Sensor(name="left arm")', 'sensor_left_arm_2 = Sensor(name="left_arm")', 'sensor_2_left_arm = Sensor(port=2, name="left arm")']);
});

test('a typed number refuses a text that is not a number, and only an optional one can be empty', () => {
  assert.equal(numberText('3.0'), '3');
  assert.equal(numberText(' -1.50 '), '-1.5');
  assert.equal(numberText('ten'), null);
  assert.equal(numberText(''), null);
  assert.equal(numberText('', true), '');
  const workspace = new Blockly.Workspace();
  try {
    const field = workspace.newBlock('lab_turn').getField('PIN');
    assert.equal(field.getValue(), '9');
    field.setValue('ten');
    field.setValue('');
    assert.equal(field.getValue(), '9');
    field.setValue('12.0');
    assert.equal(field.getValue(), '12');
    // An optional text is empty at first and shows the word of the editor
    const name = workspace.newBlock('lab_reset').getField('NAME');
    assert.equal(name.getValue(), '');
    assert.equal(name.getText(), 'default');
    name.setValue('left arm');
    assert.equal(name.getText(), 'left arm');
  } finally {
    workspace.dispose();
  }
});

test('a composite argument of an instance joins its parts into one keyword, with its imports', () => {
  const code = generate({type: 'lab_probe', fields: {LINK: {HUB: '0x71', PORT: '3'}}}, {type: 'lab_probe'});
  assert.deepEqual(lines(code, ' = '), ['probe_0x71_3 = Probe(link=Hub(0x71).port(3))', 'probe = Probe()']);
  assert.deepEqual(lines(code, 'acme.lab'), ['from acme.lab import Hub, Probe']);
  // The import of the argument is not in an app that leaves the argument out
  assert.deepEqual(lines(generate({type: 'lab_probe'}), 'acme.lab'), ['from acme.lab import Probe']);
});

test('a composite argument of a block gives one expression, and an optional one is left out when it is empty', () => {
  const code = generate({type: 'lab_paint'}, {type: 'lab_paint', fields: {COLOR: {NAME: 'sea', RED: '12.50', MODE: 'blink'}}}, {type: 'lab_show'}, {type: 'lab_show', fields: {STYLE: {RED: '7'}}});
  assert.deepEqual(lines(code, 'servo_3.'), [
    'servo_3.paint(Color("sky", 0, mode=Mode.SOLID))',
    'servo_3.paint(Color("sea", 12.5, mode="blink"))',
    'servo_3.show()',
    // A part that the saved value does not have is on its default
    'servo_3.show(style=Color("sky", 7, mode=Mode.SOLID))',
  ]);
  assert.deepEqual(lines(code, 'acme.lab'), ['from acme.lab import Color, Mode, Tool']);
  assert.deepEqual(lines(generate({type: 'lab_show'}), 'acme.lab'), ['from acme.lab import Tool']);
});

test('the value of a composite field is an object with the value of each part, or no part when it is empty', () => {
  const {parts} = argument('b', 'C', COLOR);
  assert.deepEqual(defaultsOf(parts), {NAME: 'sky', RED: '0', MODE: 'solid'});
  assert.deepEqual(normaliseComposite(parts, {NAME: 'sea', RED: 2.0, MODE: 'blink'}), {NAME: 'sea', RED: '2', MODE: 'blink'});
  assert.deepEqual(normaliseComposite(parts, {RED: '4'}), {NAME: 'sky', RED: '4', MODE: 'solid'});
  assert.equal(normaliseComposite(parts, {MODE: 'dotted'}), null);
  assert.equal(normaliseComposite(parts, {RED: 'ten'}), null);
  assert.equal(normaliseComposite(parts, {}), null);
  assert.deepEqual(normaliseComposite(parts, {}, true), {});
  assert.equal(normaliseComposite(parts, 'sky'), null);
  assert.equal(compositeText(parts, {NAME: 'sea', RED: '2', MODE: 'blink'}), 'name sea, red 2, blink');
  assert.equal(compositeText(parts, {}), 'default');
  assert.deepEqual(plainValue(argument('b', 'C', COLOR), {NAME: 'a b', RED: '2', MODE: 'solid'}), {code: 'Color("a b", 2, mode=Mode.SOLID)', token: 'a b_2_solid'});
  assert.deepEqual(plainValue(argument('b', 'C', {...COLOR, optional: true}), {}), {code: null, token: ''});

  const workspace = new Blockly.Workspace();
  try {
    const field = workspace.newBlock('lab_paint').getField('COLOR');
    assert.deepEqual(field.getValue(), {NAME: 'sky', RED: '0', MODE: 'solid'});
    assert.equal(field.getText(), 'name sky, red 0, solid');
    // A wrong value is refused and so is an empty one, as the argument is not optional
    field.setValue({MODE: 'dotted'});
    field.setValue({});
    assert.deepEqual(field.getValue(), {NAME: 'sky', RED: '0', MODE: 'solid'});
    // The same value keeps the same object, so Blockly sees no change
    const before = field.getValue();
    field.setValue({NAME: 'sky', RED: 0, MODE: 'solid'});
    assert.equal(field.getValue(), before);
    field.setValue({...before, RED: '9'});
    const block = field.getSourceBlock();
    assert.deepEqual(Blockly.serialization.blocks.save(block).fields.COLOR, {NAME: 'sky', RED: '9', MODE: 'solid'});
    // An optional field starts empty and can be emptied again
    const optional = workspace.newBlock('lab_show').getField('STYLE');
    assert.deepEqual(optional.getValue(), {});
    assert.equal(optional.getText(), 'default');
    optional.setPart('RED', '5');
    assert.deepEqual(optional.getValue(), {NAME: 'sky', RED: '5', MODE: 'solid'});
    optional.setValue({});
    assert.deepEqual(optional.getValue(), {});
    assert.deepEqual(Blockly.serialization.blocks.save(optional.getSourceBlock()).fields.STYLE, {});
  } finally {
    workspace.dispose();
  }
});

test('the picker of a composite field has a control for each part, and a button that empties an optional field', () => {
  const {window} = new JSDOM('<!doctype html><body></body>');
  const saved = {document: globalThis.document, Option: globalThis.Option};
  Object.assign(globalThis, {document: window.document, Option: window.Option});
  const workspace = new Blockly.Workspace();
  try {
    const field = workspace.newBlock('lab_show').getField('STYLE');
    const picker = field.createPicker();
    window.document.body.appendChild(picker);
    const control = (name) => picker.querySelector(`[data-part="${name}"]`);
    const button = picker.querySelector('button');
    assert.deepEqual([...picker.querySelectorAll('label')].map((label) => label.textContent), ['name', 'red', 'mode']);
    assert.deepEqual([control('NAME').type, control('RED').type, control('MODE').tagName], ['text', 'number', 'SELECT']);
    // An empty field shows the defaults of the parts, dimmed
    assert.equal(button.textContent, 'default');
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.ok(picker.classList.contains('empty'));
    assert.equal(control('NAME').value, 'sky');

    control('MODE').value = 'blink';
    control('MODE').dispatchEvent(new window.Event('change'));
    assert.deepEqual(field.getValue(), {NAME: 'sky', RED: '0', MODE: 'blink'});
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.ok(!picker.classList.contains('empty'));

    control('RED').value = '42';
    control('RED').dispatchEvent(new window.Event('input'));
    control('NAME').value = 'sea';
    control('NAME').dispatchEvent(new window.Event('input'));
    assert.deepEqual(field.getValue(), {NAME: 'sea', RED: '42', MODE: 'blink'});
    // A text that is not a number is refused, and the value stays
    control('RED').value = '';
    control('RED').dispatchEvent(new window.Event('input'));
    assert.equal(field.getValue().RED, '42');

    button.click();
    assert.deepEqual(field.getValue(), {});
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    assert.equal(control('MODE').value, 'solid');
    // A field that is not optional has no button
    assert.equal(workspace.newBlock('lab_paint').getField('COLOR').createPicker().querySelector('button'), null);
  } finally {
    workspace.dispose();
    Object.assign(globalThis, saved);
  }
});

test('a variable or a function of the user keeps its name, and the instance takes a number', () => {
  const generateWith = (variables, blocks, top = []) => {
    const workspace = new Blockly.Workspace();
    try {
      const stack = blocks.reduceRight((next, block) => ({...block, ...(next ? {next: {block: next}} : {})}), null);
      Blockly.serialization.workspaces.load({variables, blocks: {languageVersion: 0, blocks: [{type: 'when_app_starts', next: {block: stack}}, ...top]}}, workspace);
      return generateProgram(Blockly, python, workspace);
    } finally {
      workspace.dispose();
    }
  };
  const set = (id) => ({type: 'variables_set', fields: {VAR: {id}}, inputs: {VALUE: {block: {type: 'math_number', fields: {NUM: 10}}}}});
  const variables = [
    {name: 'sensor', id: 'v1'},
    {name: 'sensor_1', id: 'v2'},
  ];
  const reset = [{type: 'lab_reset'}, {type: 'lab_reset', fields: {PORT: '1'}}];
  // The variables are in the app with their names, so each instance has another name
  const code = generateWith(variables, [set('v1'), set('v2'), ...reset]);
  assert.deepEqual(lines(code, ' = Sensor('), ['sensor_2 = Sensor()', 'sensor_1_2 = Sensor(port=1)']);
  assert.match(code, /^sensor = 0\nsensor_1 = 0$/m);
  assert.match(code, /^ {4}sensor = 10\n {4}sensor_1 = 10\n {4}sensor_2\.reset\(\)\n {4}sensor_1_2\.reset\(\)$/m);
  // A variable that no block uses is not in the app, so the instance keeps its name
  assert.deepEqual(lines(generateWith(variables, reset), ' = Sensor('), ['sensor = Sensor()', 'sensor_1 = Sensor(port=1)']);
  // A function of the user
  const withFunction = generateWith([], reset, [{type: 'procedures_defnoreturn', fields: {NAME: 'sensor'}}]);
  assert.deepEqual(lines(withFunction, ' = Sensor('), ['sensor_2 = Sensor()', 'sensor_1 = Sensor(port=1)']);
  assert.match(withFunction, /^def sensor\(\):$/m);
});

test('an argument of an instance is a plain value, and a static instance has none', () => {
  const parse = (args, extra = {}) => parseInstances({module: 'acme.bad', instances: {bad: {class: 'Bad', args, ...extra}}});
  assert.deepEqual(parse({PIN: {kind: 'number', value: 2}}).get('bad').args.PIN, {kind: 'number', plain: true, optional: false, value: '2'});
  assert.equal(parse({PIN: {kind: 'number', optional: true}}).get('bad').args.PIN.value, '');
  assert.equal(parse({PIN: {kind: 'number'}}).get('bad').args.PIN.value, '0');
  assert.equal(parse({}).get('bad').line, 'bad = Bad()');
  assert.throws(() => parse({ON: {kind: 'boolean'}}), /instance bad: argument ON needs a kind, one of dropdown, number, text, composite/);
  assert.throws(() => parse({NAME: {kind: 'string'}}), /instance bad: argument NAME needs a kind/);
  assert.throws(() => parse({PORTS: {kind: 'dropdown', options: [['a', 'A']], multiple: true}}), /instance bad: argument PORTS is of an instance, so it selects one option/);
  assert.throws(() => parse({PIN: {kind: 'number', value: '2'}}), /instance bad: argument PIN has the value 2, which is not a number/);
  assert.throws(() => parse({PIN: {kind: 'number'}}, {static: true}), /acme.bad: the instance bad is static, so nothing is created and it cannot have args/);
  assert.throws(() => parse({PIN: {kind: 'number', additional_imports: 'time'}}), /instance bad: argument PIN needs a list of module names or import lines in additional_imports/);
});

test('the label of a block places every argument of the instances that it names', () => {
  const declare = (block) =>
    installDeclared(Blockly, python, [{module: 'acme.bad', instances: {bad: {class: 'Bad', args: {PIN: {kind: 'number'}}}}, category: 'Bad', blocks: {bad_block: {kind: 'statement', python: '{{bad}}.go()', ...block}}}]);
  assert.throws(() => declare({message: 'go'}), /bad_block: the message must have %PIN, the argument of the instance bad/);
  assert.throws(() => declare({message: 'go %PIN', args: {PIN: {kind: 'number'}}}), /bad_block: PIN is an argument of the instance bad, so no other argument or value of the block can have this name/);
  assert.doesNotThrow(() => declare({message: 'go %PIN'}));
});

test('a wrong composite is refused with the argument and the part in the message', () => {
  const part = {kind: 'number'};
  const refuse = (change, message) => assert.throws(() => argument('b', 'C', {kind: 'composite', parts: {A: part}, python: 'f({{A}})', ...change}), message);
  refuse({parts: undefined}, /b: argument C needs parts, the values that it is made of/);
  refuse({parts: {}}, /b: argument C needs parts/);
  refuse({python: undefined}, /b: argument C needs python, the expression that joins its parts/);
  refuse({value: {A: 1}}, /b: argument C is a composite, so it cannot have value; each part has its own value/);
  refuse({python: 'f({{A}}, {{B}})'}, /b: argument C: python uses \{\{B\}\}, which is not one of its parts/);
  refuse({parts: {A: part, B: part}}, /b: argument C: python does not use the part B/);
  refuse({parts: {a: part}}, /b: argument C: part a needs a name in uppercase/);
  refuse({parts: {A: {kind: 'boolean'}}}, /b: argument C: part A needs a kind, one of dropdown, number, text/);
  refuse({parts: {A: {kind: 'composite', parts: {B: part}, python: '{{B}}'}}}, /b: argument C: part A needs a kind/);
  refuse({parts: {A: {kind: 'number', optional: true}}}, /b: argument C: part A cannot have optional; a part has kind, value, options, label/);
  refuse({parts: {A: {kind: 'number', label: ''}}}, /b: argument C: part A needs a text in label/);
  // The caption of a part is its label, or its name in lowercase
  const captions = argument('b', 'C', {kind: 'composite', parts: {LEFT_ARM: part, B: {kind: 'number', label: 'blue'}}, python: 'f({{LEFT_ARM}}, {{B}})'}).parts.map((item) => item.label);
  assert.deepEqual(captions, ['left arm', 'blue']);
  refuse({parts: {A: {kind: 'dropdown', options: [['x', 'X']], value: 'Y'}}}, /b: argument C: part A has the value Y, which is not one of its options/);
  refuse({parts: {A: {kind: 'number', value: 'ten'}}}, /b: argument C: part A has the value ten, which is not a number/);
});

test('the label of an option of an instance argument, and the label of a part and of its options, have translations', () => {
  const declaration = {
    module: 'acme.words',
    instances: {words: {class: 'Words', args: {SIDE: {kind: 'dropdown', options: [[{en: 'left', it: 'sinistra'}, 'left']]}}}},
    category: 'Words',
    blocks: {
      words_say: {
        kind: 'statement',
        message: 'say %SIDE %TONE',
        args: {
          TONE: {
            kind: 'composite',
            parts: {PITCH: {kind: 'dropdown', options: [[{en: 'high', it: 'alto'}, 'high']]}, LENGTH: {kind: 'number', label: {en: 'length', it: 'durata'}}},
            python: 'Tone({{PITCH}}, {{LENGTH}})',
          },
        },
        python: '{{words}}.say({{TONE}})',
      },
    },
  };
  const [italian] = localiseDeclarations([declaration], 'it');
  assert.deepEqual(italian.instances.words.args.SIDE.options, [['sinistra', 'left']]);
  assert.deepEqual(italian.blocks.words_say.args.TONE.parts.PITCH.options, [['alto', 'high']]);
  assert.equal(italian.blocks.words_say.args.TONE.parts.LENGTH.label, 'durata');
  // The block shows the label of a typed part before its value
  const tone = argument('words_say', 'TONE', italian.blocks.words_say.args.TONE);
  assert.equal(compositeText(tone.parts, defaultsOf(tone.parts)), 'alto, durata 0');
  const [english] = localiseDeclarations([declaration], 'fr');
  assert.deepEqual(english.instances.words.args.SIDE.options, [['left', 'left']]);
  assert.equal(english.blocks.words_say.args.TONE.parts.LENGTH.label, 'length');
  // A wrong text is refused, with the place where it is
  declaration.instances.words.args.SIDE.options[0][0] = {it: 'sinistra'};
  assert.throws(() => localiseDeclarations([declaration], 'en'), /instance words: an option of SIDE must have a text for "en"/);
  declaration.instances.words.args.SIDE.options[0][0] = 'left';
  declaration.blocks.words_say.args.TONE.parts.PITCH.options[0][0] = {en: 'high', italian: 'alto'};
  assert.throws(() => localiseDeclarations([declaration], 'en'), /words_say: argument TONE: an option of PITCH has the language "italian"/);
  declaration.blocks.words_say.args.TONE.parts.PITCH.options[0][0] = 'high';
  declaration.blocks.words_say.args.TONE.parts.LENGTH.label = {it: 'durata'};
  assert.throws(() => localiseDeclarations([declaration], 'en'), /words_say: argument TONE: the label of part LENGTH must have a text for "en"/);
});

test('the demo brick has an instance with a hub port, a typed pin and a colour made of parts', () => {
  const hub = toolbox.contents.find((category) => category.name === 'Sensors').contents.find((item) => item.name === 'Hub');
  assert.deepEqual(hub.contents.map((item) => item.type), ['hub_distance_read', 'hub_distance_when_closer', 'hub_light_set']);
  const workspace = new Blockly.Workspace();
  try {
    for (const {kind, ...state} of hub.contents) assert.doesNotThrow(() => Blockly.serialization.blocks.append(state, workspace), state.type);
    assert.equal(workspace.getBlocksByType('hub_distance_read')[0].getField('HUB_PORT').getText(), 'default');
    assert.equal(workspace.getBlocksByType('hub_light_set')[0].getField('COLOR').getText(), 'red 255, green 0, blue 0');
  } finally {
    workspace.dispose();
  }
  const onHub = {HUB_PORT: {HUB: '0x71', PORT: '3'}};
  const code = generate(print({type: 'hub_distance_read'}), print({type: 'hub_distance_read', fields: {...onHub, UNIT: 'inches'}}), {type: 'hub_light_set', fields: {PIN: '5'}});
  assert.deepEqual(lines(code, ' = '), ['hub_distance = HubDistance()', 'hub_distance_0x71_3 = HubDistance(hub_port=SensorHub(0x71).port(3))', 'hub_light_5 = HubLight(pin=5)']);
  assert.deepEqual(lines(code, 'demo.sensor_hub'), ['from demo.sensor_hub import Color, HubDistance, HubLight, SensorHub']);
  assert.match(code, /^ {4}print\(hub_distance\.read\(\)\)\n {4}print\(hub_distance_0x71_3\.read\(unit="inches"\)\)\n {4}hub_light_5\.set\(Color\(255, 0, 0\)\)$/m);
});

test('an event of an instance with arguments registers its stack on the instance of its values', () => {
  const workspace = new Blockly.Workspace();
  try {
    const event = {type: 'hub_distance_when_closer', fields: {HUB_PORT: {HUB: '0x70', PORT: '1'}}, next: {block: {type: 'hub_light_set'}}};
    Blockly.serialization.workspaces.load({blocks: {languageVersion: 0, blocks: [event]}}, workspace);
    const code = generateProgram(Blockly, python, workspace);
    assert.match(code, /^hub_distance_0x70_1 = HubDistance\(hub_port=SensorHub\(0x70\)\.port\(1\)\)$/m);
    assert.match(code, /^@hub_distance_0x70_1\.on_closer\(20\)\ndef hub_distance_when_closer\(\):\n {4}hub_light_2\.set\(Color\(255, 0, 0\)\)$/m);
  } finally {
    workspace.dispose();
  }
});
