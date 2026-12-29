import { download } from "./download.js";
import { evaluate, evaluateElement, evaluateOnAll } from "./evaluate.js";
import {
  click,
  moveMouseLikeAPerson,
  press,
  scrollIntoView,
  setInputFiles,
  type,
} from "./input.js";
import { callOn } from "./lookups.js";
import { isAt, navigate } from "./navigate.js";
import Queries from "./queries/index.js";
import { content, html, url } from "./read.js";
import { scrollLikeAPerson } from "./scroll.js";
import { waitFor } from "./waitFor.js";

/**
 * A browser tab. `Browser.newTab` creates one; every command sent through it
 * runs in that tab. It finds elements with the query methods of `Queries`,
 * such as `findByRole` and `within`. Its other methods call the functions in
 * this folder, one file for each concern: `read.js`, `evaluate.js`,
 * `navigate.js`, `lookups.js`, `waitFor.js`, `input.js`, `mouse.js`,
 * `scroll.js`, and `download.js`.
 */
class Page extends Queries {
  /**
   * @param {import("../cdp.js").CDPConnection} connection The browser-level
   *   CDP connection the tab belongs to.
   * @param {string} targetId The tab's target ID.
   * @param {string} sessionId The session attached to the tab.
   */
  constructor(connection, targetId, sessionId) {
    super();
    this.connection = connection;
    this.targetId = targetId;
    this.sessionId = sessionId;
  }

  /**
   * Sends a CDP command to this tab.
   *
   * @param {string} method The CDP method, for example `Runtime.evaluate`.
   * @param {object} [params] The command parameters.
   * @returns {Promise<any>}
   */
  send(method, params) {
    return this.connection.send(method, params, this.sessionId);
  }

  /**
   * Starts loading `url` in the tab. It doesn't wait
   * for the page. When the page asks whether to leave, it stays and tries
   * again for up to 20 seconds, so it never discards the page's changes. See
   * `navigate.js`.
   *
   * @param {string} url The address to open.
   * @returns {Promise<void>}
   */
  navigate(url) {
    return navigate(this, url);
  }

  /**
   * Whether the tab shows one of `urls` and the page has loaded. It compares
   * the origin and the path, not the query. False while the page navigates.
   * See `navigate.js`.
   *
   * @param {...string} urls The addresses, such as a page's own and the one
   *   the site redirects it to.
   * @returns {Promise<boolean>}
   * @throws If the tab is closed.
   */
  isAt(...urls) {
    return isAt(this, urls);
  }

  /** Returns the page's rendered HTML, including the doctype. See `read.js`. */
  content() {
    return content(this);
  }

  /** Returns the page's current HTML, with open shadow roots. See `read.js`. */
  html() {
    return html(this);
  }

  /** Returns the address of the document the tab shows. See `read.js`. */
  url() {
    return url(this);
  }

  /**
   * Runs `expression` in the page and returns its result. See `evaluate.js`.
   *
   * @template T
   * @param {string} expression JavaScript. It runs in the page, so it can't
   *   use variables from Node.
   * @returns {Promise<T>} The JSON-serializable result.
   */
  evaluate(expression) {
    return evaluate(this, expression);
  }

  /**
   * Runs `expression` in the page and returns the element it evaluates to, to
   * pass to `within`, `click`, or `evaluateOn`. Checks once, unlike the
   * `findBy` queries. See `evaluate.js`.
   *
   * @param {string} expression JavaScript that evaluates to an element or null.
   * @returns {Promise<string | null>} The element's `objectId`, or null when
   *   the expression evaluates to anything else.
   */
  evaluateElement(expression) {
    return evaluateElement(this, expression);
  }

  /**
   * Calls `fn` in the page once, with all of `elements` as its arguments,
   * returns its result, and releases the elements. See `evaluate.js`.
   *
   * @template T
   * @param {string[]} elements The elements' `objectId`s, at least one, such
   *   as from `locateAll()`. You can't use them afterward.
   * @param {string} fn A function declaration. It runs in the page.
   * @returns {Promise<T>} The JSON-serializable result.
   */
  evaluateOnAll(elements, fn) {
    return evaluateOnAll(this, elements, fn);
  }

  /**
   * Calls `fn` in the page with `element` as `this`, and returns its result,
   * such as an attribute or the element's text.
   *
   * @param {string} element The element's `objectId`, from a query.
   * @param {string | Function} fn A function declaration, such as
   *   `function () { return this.innerText; }`. It runs in the page, so it
   *   can't use variables from Node.
   * @param {...any} args JSON-serializable arguments for `fn`.
   * @returns {Promise<any>} The JSON-serializable result.
   */
  async evaluateOn(element, fn, ...args) {
    return (await callOn(this, element, fn, args, true)).value;
  }

  /**
   * Calls `fn` in the page with `element` as `this`, and returns the element
   * it returns, such as `this.closest('[role="listitem"]')`, to pass to
   * `within`, `click`, or `evaluateOn`.
   *
   * @param {string} element The element's `objectId`, from a query.
   * @param {string | Function} fn A function declaration that returns an
   *   element or null. It runs in the page.
   * @param {...any} args JSON-serializable arguments for `fn`.
   * @returns {Promise<string | null>} The element's `objectId`, or null when
   *   `fn` returns anything else.
   */
  async elementFrom(element, fn, ...args) {
    const result = await callOn(this, element, fn, args, false);
    return result.type === "object" && result.subtype === "node" ? result.objectId : null;
  }

  /**
   * Calls `callback` until it returns without throwing, and returns its
   * result. See `waitFor.js`.
   *
   * @template T
   * @param {() => Promise<T>} callback
   * @param {{ timeout?: number, interval?: number }} [options]
   * @returns {Promise<T>}
   */
  waitFor(callback, options) {
    return waitFor(callback, options);
  }

  /**
   * Clicks an element with the mouse, the way a person would. See `input.js`.
   *
   * @param {string} element The element's `objectId`, from a query.
   * @returns {Promise<void>}
   */
  click(element) {
    return click(this, element);
  }

  /**
   * Moves the mouse pointer the way a person would: along a slight curve, from
   * where it was, starting and stopping slowly. It doesn't click. See
   * `mouse.js`.
   *
   * @param {string | import("./mouse.js").Point} target The `objectId` of an
   *   element, from a query, or a point in the viewport. The pointer stops at
   *   a random point near the element's center.
   * @returns {Promise<void>}
   */
  moveMouseLikeAPerson(target) {
    return moveMouseLikeAPerson(this, target);
  }

  /**
   * Enters text into a text field the way typing or pasting would. See
   * `input.js`.
   *
   * @param {string} element The field's `objectId`, from a `findBy` method.
   * @param {string} text The text to enter.
   * @param {{ replace?: boolean, keyByKey?: boolean, signal?: AbortSignal }} [options]
   *   `replace` replaces the field's current text; by default, the text goes
   *   at the end. `keyByKey` presses a key for each character, at about 0.1
   *   seconds each, until `signal` aborts; by default, the text goes in at
   *   once, like a paste.
   * @returns {Promise<void>}
   */
  type(element, text, options) {
    return type(this, element, text, options);
  }

  /**
   * Presses a key in the focused element the way a person would, such as
   * Escape to close a menu. See `input.js`.
   *
   * @param {"Enter" | "Escape"} name
   * @returns {Promise<void>}
   */
  press(name) {
    return press(this, name);
  }

  /**
   * Scrolls an element into view, unless it's there already. `click` does
   * this too: call it to give the page a moment before the click. See
   * `input.js`.
   *
   * @param {string} element The element's `objectId`, from a query.
   * @returns {Promise<void>}
   */
  scrollIntoView(element) {
    return scrollIntoView(this, element);
  }

  /**
   * Scrolls the page once with the mouse wheel, varied the way a person
   * scrolls: usually down by most of a screen, sometimes back up a little.
   * Wait for `pauseAfterScroll()` milliseconds before the next one. See
   * `scroll.js`.
   *
   * @returns {Promise<void>}
   */
  scrollLikeAPerson() {
    return scrollLikeAPerson(this);
  }

  /**
   * Gives a file input files, as if the person picked them, so no file
   * chooser opens. See `input.js`.
   *
   * @param {string} element The `objectId` of an `<input type="file">`.
   * @param {string[]} paths The files' absolute paths, in order.
   * @returns {Promise<void>}
   */
  setInputFiles(element, paths) {
    return setInputFiles(this, element, paths);
  }

  /**
   * Runs `start`, such as a click on a download button, waits until the file
   * that it downloads is complete, and returns the file's path. Download one
   * file at a time, also across tabs. See `download.js`.
   *
   * @param {string} directory The folder to save the file in, created if
   *   needed. A file with the same name is replaced.
   * @param {() => Promise<void>} start
   * @param {import("./download.js").DownloadOptions} [options] `timeout` is
   *   60 seconds by default. `check` runs repeatedly, and can throw to give up
   *   early.
   * @returns {Promise<string>} The file's absolute path.
   */
  download(directory, start, options) {
    return download(this, directory, start, options);
  }

  /**
   * Whether the tab still exists in the browser.
   *
   * @returns {Promise<boolean>}
   */
  async isOpen() {
    try {
      await this.connection.send("Target.getTargetInfo", {
        targetId: this.targetId,
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Shows the tab: makes it the active one in its window, so the person can
   * use it, such as to sign in.
   *
   * @returns {Promise<void>}
   * @throws If the tab is closed.
   */
  async bringToFront() {
    await this.send("Page.bringToFront");
  }

  /**
   * Closes the tab. Does nothing if it's already closed.
   */
  async close() {
    await this.connection.send("Target.closeTarget", { targetId: this.targetId }).catch(() => {});
  }
}

export default Page;
