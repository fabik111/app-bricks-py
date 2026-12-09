// SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
//
// SPDX-License-Identifier: MPL-2.0

// The texts of a declaration that the user reads: the label and the tooltip of a block, the label of a
// dropdown option, of a block or of an instance, the label of a part of a composite, and the label of a
// value of an event. Each is a plain string, or its translations:
//   message: "move %DIRECTION for %VALUE %UNIT"
//   message: {en: "move %DIRECTION for %VALUE %UNIT", it: "muovi %DIRECTION per %VALUE %UNIT"}
// A key is a language tag, two letters with an optional region, such as it or pt-BR. en is required.
//
// The texts are resolved once, before the blocks are built: every language is checked, and the
// declarations come back with plain strings in the language of the user. See docs/BLOCKS.md.

export const FALLBACK = 'en';

// What an optional field shows when it is empty. It is a text of the editor, so it is not in a declaration
export const EMPTY_TEXT = 'default';

const TAG = /^[a-z]{2}(-[A-Z]{2})?$/;
const ARGUMENT = /%(%|[A-Z_][A-Z0-9_]*)/g;

const isTranslations = (text) => text !== null && typeof text === 'object' && !Array.isArray(text);

/** The tags to look for, in order: the tag of the user, its language alone, then English. */
export function candidates(language) {
  const [code = '', region] = String(language || '').split(/[-_]/);
  const tags = [];
  if (code && region) tags.push(`${code.toLowerCase()}-${region.toUpperCase()}`);
  if (code) tags.push(code.toLowerCase());
  tags.push(FALLBACK);
  return [...new Set(tags)];
}

/** Why a text is not a string or its translations, or null. A label of an option can also be a number. */
export function textProblem(text, numbers = false) {
  if (typeof text === 'string' || (numbers && typeof text === 'number')) return null;
  if (!isTranslations(text)) return 'must be a text, or its translations by language';
  for (const [tag, translation] of Object.entries(text)) {
    if (!TAG.test(tag)) return `has the language "${tag}", which is not a tag such as it or pt-BR`;
    if (typeof translation !== 'string') return `must have a text for the language "${tag}"`;
  }
  if (!(FALLBACK in text)) return `must have a text for "${FALLBACK}", the one shown when a language is missing`;
  return null;
}

/** The text in the language of the user: its own tag, then its language alone, then English. */
export function localise(text, language) {
  if (!isTranslations(text)) return text;
  return text[candidates(language).find((tag) => tag in text)];
}

/** The languages that the declarations have a text for, English first. */
export function languagesOf(declarations) {
  const tags = new Set();
  const collect = (text) => isTranslations(text) && Object.keys(text).forEach((tag) => tags.add(tag));
  for (const declaration of declarations) eachText(declaration, (where, text) => collect(text));
  tags.delete(FALLBACK);
  return [FALLBACK, ...[...tags].sort()];
}

/** The arguments that a label names, sorted. */
function argumentsOf(message) {
  return [...new Set([...message.matchAll(ARGUMENT)].map((match) => match[1]).filter((name) => name !== '%'))].sort();
}

/** Calls visit for the label of each option of the arguments, and for the labels of the parts of a composite. */
function eachOption(where, args, visit, parts = false) {
  for (const [name, arg] of Object.entries(args && typeof args === 'object' ? args : {})) {
    if (!arg || typeof arg !== 'object') continue;
    if (Array.isArray(arg.options)) for (const option of arg.options) if (Array.isArray(option)) visit(`${where}: an option of ${name}`, option[0], true);
    if (parts && arg.label !== undefined) visit(`${where}: the label of part ${name}`, arg.label, false);
    eachOption(`${where}: argument ${name}`, arg.parts, visit, true);
  }
}

/** Calls visit(where, text, numbers) for each text of a declaration that the user reads. */
function eachText(declaration, visit) {
  for (const [name, instance] of Object.entries(declaration.instances || {})) eachOption(`instance ${name}`, instance?.args, visit);
  for (const [type, block] of Object.entries(declaration.blocks || {})) {
    if (!block || typeof block !== 'object') continue;
    visit(`${type}: message`, block.message, false);
    if (block.tooltip !== undefined) visit(`${type}: tooltip`, block.tooltip, false);
    eachOption(type, block.args, visit);
    if (!Array.isArray(block.values)) continue;
    for (const value of block.values) if (value && value.label !== undefined) visit(`${type}: the label of value ${value.name}`, value.label, false);
  }
}

/** Checks every text of the declarations in every language, and returns them with plain strings in one language. */
export function localiseDeclarations(declarations, language) {
  for (const declaration of declarations) {
    eachText(declaration, (where, text, numbers) => {
      const problem = textProblem(text, numbers);
      if (problem) throw new Error(`${where} ${problem}`);
    });
    for (const [type, block] of Object.entries(declaration.blocks || {})) {
      if (!isTranslations(block?.message)) continue;
      // A translation can change the order of the arguments, not the arguments
      const expected = argumentsOf(block.message[FALLBACK]).join(', ');
      for (const [tag, message] of Object.entries(block.message)) {
        if (argumentsOf(message).join(', ') !== expected) throw new Error(`${type}: the message for "${tag}" must name the arguments of the "${FALLBACK}" one: ${expected || 'none'}`);
      }
    }
  }
  const text = (value) => localise(value, language);
  return declarations.map((declaration) => ({
    ...declaration,
    instances: Object.fromEntries(Object.entries(declaration.instances || {}).map(([name, instance]) => [name, instance?.args ? {...instance, args: localiseArgs(instance.args, text)} : instance])),
    blocks: Object.fromEntries(Object.entries(declaration.blocks || {}).map(([type, block]) => [type, localiseBlock(block, text)])),
  }));
}

function localiseBlock(block, text) {
  if (!block || typeof block !== 'object') return block;
  const result = {...block, message: text(block.message)};
  if (block.tooltip !== undefined) result.tooltip = text(block.tooltip);
  if (block.args !== undefined) result.args = localiseArgs(block.args, text);
  if (Array.isArray(block.values)) result.values = block.values.map((value) => (value && value.label !== undefined ? {...value, label: text(value.label)} : value));
  return result;
}

/** The arguments with the labels of their options in one language, and the labels of the parts of a composite. */
function localiseArgs(args, text, parts = false) {
  if (!args || typeof args !== 'object') return args;
  return Object.fromEntries(
    Object.entries(args).map(([name, arg]) => {
      if (!arg || typeof arg !== 'object') return [name, arg];
      const result = {...arg};
      if (Array.isArray(arg.options)) result.options = arg.options.map((option) => (Array.isArray(option) ? [text(option[0]), ...option.slice(1)] : option));
      if (parts && arg.label !== undefined) result.label = text(arg.label);
      if (arg.parts !== undefined) result.parts = localiseArgs(arg.parts, text, true);
      return [name, result];
    }),
  );
}
