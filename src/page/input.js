/** Acting on a tab the way a person would: clicking, typing, and choosing files. */

import { keyFor, NAMED_KEYS } from "./keys.js";
import { movePointerLikeAPerson, moveTo } from "./mouse.js";
import { random } from "./random.js";

/**
 * Returns the area of a quad given as `[x1, y1, x2, y2, x3, y3, x4, y4]`.
 *
 * @param {number[]} quad
 * @returns {number}
 */
function quadArea(quad) {
  let area = 0;
  for (let i = 0; i < 8; i += 2) {
    const j = (i + 2) % 8;
    area += quad[i] * quad[j + 1] - quad[j] * quad[i + 1];
  }
  return Math.abs(area / 2);
}

/**
 * Returns the corners of the element's first visible part, or undefined.
 *
 * @param {import("./Page.js").default} page
 * @param {string} element The element's `objectId`.
 * @returns {Promise<number[] | undefined>}
 */
async function visibleQuad(page, element) {
  // Quads follow CSS transforms. An inline element that wraps has one per
  // line; take the first.
  const { quads } = await page.send("DOM.getContentQuads", {
    objectId: element,
  });
  return quads.find((/** @type {number[]} */ points) => quadArea(points) > 1);
}

/**
 * Moves the pointer to an element or a point the way a person would. It
 * scrolls an element into view first, and stops at a random point near its
 * center.
 *
 * @param {import("./Page.js").default} page
 * @param {string | import("./mouse.js").Point} target The element's
 *   `objectId`, or a point in the viewport.
 * @throws If the element isn't displayed or has no visible area.
 */
export async function moveMouseLikeAPerson(page, target) {
  if (typeof target !== "string") return movePointerLikeAPerson(page, target);

  try {
    await scrollIntoView(page, target);
  } catch (error) {
    throw new Error("Can't move the mouse to an element that isn't displayed.", {
      cause: error,
    });
  }
  const quad = await visibleQuad(page, target);
  if (!quad) throw new Error("Can't move the mouse to an element with no visible area.");
  const [x1, y1, x2, y2, x3, y3, x4, y4] = quad;
  // How far to go along the element's width and height.
  const u = random(0.3, 0.7);
  const v = random(0.3, 0.7);
  /** @type {(a: number, b: number, c: number, d: number) => number} */
  const inside = (a, b, c, d) => (1 - v) * ((1 - u) * a + u * b) + v * ((1 - u) * d + u * c);
  await movePointerLikeAPerson(page, {
    x: inside(x1, x2, x3, x4),
    y: inside(y1, y2, y3, y4),
  });
}

/**
 * Clicks an element with the mouse, the way a person would: scrolls it
 * into view, moves the pointer to its center, and presses and releases the
 * left button there.
 *
 * @param {import("./Page.js").default} page
 * @param {string} element The element's `objectId`, from `findById`.
 * @throws If the element isn't displayed, has no visible area, or another
 *   element covers its center.
 */
export async function click(page, element) {
  try {
    await scrollIntoView(page, element);
  } catch (error) {
    throw new Error("Can't click an element that isn't displayed.", {
      cause: error,
    });
  }

  const quad = await visibleQuad(page, element);
  if (!quad) throw new Error("Can't click an element with no visible area.");

  const x = (quad[0] + quad[2] + quad[4] + quad[6]) / 4;
  const y = (quad[1] + quad[3] + quad[5] + quad[7]) / 4;

  // The mouse hits whatever is on top, so make sure that's the element or
  // something inside it, not an overlay such as a cookie banner.
  const { result } = await page.send("Runtime.callFunctionOn", {
    objectId: element,
    functionDeclaration: `function (x, y) {
      // The document reports a shadow host in place of anything inside it,
      // so descend into shadow roots to find the element actually hit.
      let hit = document.elementFromPoint(x, y);
      while (hit?.shadowRoot) {
        const inner = hit.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === hit) break;
        hit = inner;
      }
      // Walk up the rendered tree, crossing slots and shadow roots.
      for (let node = hit; node; node = node.assignedSlot ?? node.parentNode ?? node.host) {
        if (node === this) return null;
      }
      return hit ? hit.outerHTML.slice(0, 100) : null;
    }`,
    arguments: [{ value: x }, { value: y }],
    returnByValue: true,
  });
  if (result.value) {
    throw new Error(`Can't click the element because another element covers it: ${result.value}`);
  }

  await moveTo(page, { x, y });
  // `buttons` says which buttons are down after the event, as a real mouse
  // reports it. Without it, the press reports no button held, and controls
  // that open on pointer events, such as some menus, ignore it.
  const press = { x, y, button: "left", clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    ...press,
    buttons: 1,
  });
  await holdLikeAPerson();
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    ...press,
    buttons: 0,
  });
}

/** Waits as long as a person holds a button or a key: 60 to 120 ms. */
function holdLikeAPerson() {
  return pause(60, 120);
}

/** Waits a random time between `min` and `max` milliseconds. */
function pause(min, max) {
  return new Promise((resolve) => setTimeout(resolve, random(min, max)));
}

/**
 * Enters text into a text field: an `<input>`, a `<textarea>`, or a
 * `contenteditable` element such as a rich-text editor. Focuses the field
 * and inserts the text the way typing or pasting would, so the page gets
 * `beforeinput` and `input` events.
 *
 * @param {import("./Page.js").default} page
 * @param {string} element The field's `objectId`, from a `findBy` method.
 *   An element inside a `contenteditable` region works too.
 * @param {string} text The text to enter.
 * @param {object} [options]
 * @param {boolean} [options.replace=false] Whether to replace the field's
 *   current text. By default, the text goes at the end.
 * @param {boolean} [options.keyByKey=false] Whether to press a key for each
 *   character, the way a person types, so the page gets key events too. It
 *   takes about 0.1 seconds a character. By default, the text goes in at
 *   once, like a paste.
 * @param {AbortSignal} [options.signal] Stops typing key by key when it
 *   aborts. What's typed by then stays in the field.
 * @throws If the element isn't a text field, or is disabled or read-only.
 */
export async function type(
  page,
  element,
  text,
  { replace = false, keyByKey = false, signal } = {},
) {
  const { result } = await page.send("Runtime.callFunctionOn", {
    objectId: element,
    functionDeclaration: `function (replace) {
      const isField = this instanceof HTMLInputElement || this instanceof HTMLTextAreaElement;
      if (!isField && !this.isContentEditable) {
        return { error: "The element isn't a text field: " + this.outerHTML.slice(0, 100) };
      }
      if (this.disabled || this.readOnly) return { error: "The text field is disabled or read-only." };

      if (isField) {
        this.focus();
        if (replace) {
          this.select();
        } else {
          // Some input types, such as email, can't move the cursor. Focus
          // leaves it at the end anyway.
          try {
            this.setSelectionRange(this.value.length, this.value.length);
          } catch {}
        }
      } else {
        // Focus the editing host, the outermost editable ancestor.
        let host = this;
        while (host.parentElement?.isContentEditable) host = host.parentElement;
        host.focus();
        const range = document.createRange();
        range.selectNodeContents(this);
        if (!replace) range.collapse(false);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      return { oneLine: this instanceof HTMLInputElement };
    }`,
    arguments: [{ value: replace }],
    returnByValue: true,
  });
  const { error, oneLine } = result.value;
  if (error) throw new Error(error);

  if (text && keyByKey) {
    // A line break on its own submits an input's form. A paste makes it a space.
    await typeKeys(page, oneLine ? text.replace(/\r\n|\r|\n/g, " ") : text, signal);
  } else if (text) {
    await page.send("Input.insertText", { text });
  } else if (replace) {
    // Inserting nothing doesn't clear a selection, so press Backspace.
    for (const type of ["rawKeyDown", "keyUp"]) {
      await page.send("Input.dispatchKeyEvent", {
        type,
        key: "Backspace",
        code: "Backspace",
        windowsVirtualKeyCode: 8,
      });
    }
  }
}

/**
 * Presses a key in the focused element, holds it for a moment, the way a
 * person does, and releases it.
 *
 * @param {import("./Page.js").default} page
 * @param {"Enter" | "Escape"} name
 */
export async function press(page, name) {
  await stroke(page, NAMED_KEYS[name], holdLikeAPerson);
}

/**
 * Types `text` in the focused field, one key after the other, with uneven
 * pauses. Inserts what has no key on a US keyboard, such as `ü` or an emoji.
 *
 * It inserts line breaks too, and never presses Enter: that can send the
 * text, or pick a suggestion the page shows for a mention or a hashtag.
 */
async function typeKeys(page, text, signal) {
  // By grapheme, so an emoji made of several code points stays whole.
  for (const { segment } of new Intl.Segmenter().segment(text)) {
    signal?.throwIfAborted();
    const key = keyFor(segment);
    if (key) await stroke(page, key, () => pause(25, 60));
    else await page.send("Input.insertText", { text: segment });
    await pause(30, 90);
  }
}

/** Presses a key, waits for `hold`, and releases it. */
async function stroke(page, { text, ...key }, hold) {
  await page.send("Input.dispatchKeyEvent", {
    type: "keyDown",
    ...(text && { text }),
    ...key,
  });
  await hold();
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
}

/**
 * Scrolls an element into view, unless it's there already.
 *
 * @param {import("./Page.js").default} page
 * @param {string} element The element's `objectId`.
 * @throws If the element isn't displayed.
 */
export async function scrollIntoView(page, element) {
  await page.send("DOM.scrollIntoViewIfNeeded", { objectId: element });
}

/**
 * Gives a file input all of `paths` at once, which fires its `input` and
 * `change` events, like picking the files does.
 *
 * @param {import("./Page.js").default} page
 * @param {string} element The `objectId` of an `<input type="file">`.
 * @param {string[]} paths The files' absolute paths, in order.
 * @throws If the element isn't a file input.
 */
export async function setInputFiles(page, element, paths) {
  await page.send("DOM.setFileInputFiles", { files: paths, objectId: element });
}
