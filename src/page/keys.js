/** The keys of a US keyboard, as Chrome's `Input.dispatchKeyEvent` takes them. */

/**
 * @typedef {object} Key
 * @property {string} key What the key means, such as `a` or `Escape`.
 * @property {string} code The key's place on the keyboard, such as `KeyA`.
 * @property {number} windowsVirtualKeyCode
 * @property {string} [text] What the key enters. Without it, the page gets no
 *   `keypress` event and nothing is entered.
 * @property {number} [modifiers] 8 when Shift is held.
 */

const SHIFT = 8;

// The keys with symbols: what they enter, what they enter with Shift, their
// code, and their virtual key code.
const SYMBOL_KEYS = [
  [" ", " ", "Space", 32],
  ["`", "~", "Backquote", 192],
  ["-", "_", "Minus", 189],
  ["=", "+", "Equal", 187],
  ["[", "{", "BracketLeft", 219],
  ["]", "}", "BracketRight", 221],
  ["\\", "|", "Backslash", 220],
  [";", ":", "Semicolon", 186],
  ["'", '"', "Quote", 222],
  [",", "<", "Comma", 188],
  [".", ">", "Period", 190],
  ["/", "?", "Slash", 191],
  // The digits, from 0.
  ...[...")!@#$%^&*("].map((shifted, digit) => [`${digit}`, shifted, `Digit${digit}`, 48 + digit]),
  ...[..."abcdefghijklmnopqrstuvwxyz"].map((letter, index) => [
    letter,
    letter.toUpperCase(),
    `Key${letter.toUpperCase()}`,
    65 + index,
  ]),
];

/** @type {Map<string, Key>} */
const characterKeys = new Map();
for (const [plain, shifted, code, windowsVirtualKeyCode] of SYMBOL_KEYS) {
  characterKeys.set(shifted, {
    key: shifted,
    code,
    windowsVirtualKeyCode,
    text: shifted,
    modifiers: SHIFT,
  });
  // After the shifted one, so Space, which is the same with Shift, goes without.
  characterKeys.set(plain, {
    key: plain,
    code,
    windowsVirtualKeyCode,
    text: plain,
  });
}

/** The keys that don't enter a character, by name. */
export const NAMED_KEYS = {
  // Enter needs its text, or a text field gets no line break.
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 },
};

/**
 * The key that enters `character`, or undefined when a US keyboard has none,
 * such as for `ü`, an emoji, or a line break.
 *
 * @param {string} character
 * @returns {Key | undefined}
 */
export function keyFor(character) {
  return characterKeys.get(character);
}
