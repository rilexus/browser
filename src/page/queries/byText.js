import { findAllByPlaceholderText, findAllByText } from "../inPage.js";
import { only, queryAll } from "../lookups.js";
import { retry } from "../waitFor.js";
import ByRole from "./byRole.js";

/** The `ByText` and `ByPlaceholderText` queries, by the text or placeholder shown on screen. See `index.js` for the forms. */
class ByText extends ByRole {
  /**
   * Finds the one visible element whose text, as shown on screen, is `text`.
   * Runs of whitespace count as a single space, and leading and trailing
   * whitespace is ignored. Matching is case-sensitive and follows CSS
   * `text-transform`, so a button styled in capitals matches `"SAVE"`, not
   * `"Save"`.
   *
   * When an element and the elements around it all match, you get the
   * innermost one. For `<button><span>Save</span></button>`, that's the
   * `<span>`.
   *
   * Waits for the element to appear.
   *
   * @param {string} text The text to look for.
   * @param {object} [options]
   * @param {boolean} [options.exact=true] Whether the element's whole text
   *   must equal `text`. Set to `false` to match elements whose text contains
   *   `text`.
   * @param {number} [options.timeout=10000] Milliseconds to wait for exactly
   *   one match to appear. Set to `0` to check once without waiting.
   * @returns {Promise<string>} The element's CDP `objectId`.
   * @throws If, after `timeout`, no element or more than one element has
   *   this text.
   */
  findByText(text, { exact = true, timeout } = {}) {
    const query = /** @type {const} */ ({ by: "text", text, exact });
    return retry(
      async () =>
        only(
          await queryAll(this._page, findAllByText, [text, exact], this._root, query),
          query,
          this._scope,
        ),
      timeout,
    );
  }

  /**
   * Finds the one visible element whose `placeholder` attribute is `text`,
   * such as `<input placeholder="Search">` or a `<textarea>`. Whitespace is
   * normalized and matching is case-sensitive, as in `findByText`. Waits for
   * the element to appear.
   *
   * @param {string} text The placeholder to look for.
   * @param {object} [options]
   * @param {boolean} [options.exact=true] Whether the whole placeholder must
   *   equal `text`. Set to `false` to match placeholders that contain `text`.
   * @param {number} [options.timeout=10000] Milliseconds to wait for exactly
   *   one match to appear. Set to `0` to check once without waiting.
   * @returns {Promise<string>} The element's CDP `objectId`.
   * @throws If, after `timeout`, no element or more than one element has
   *   this placeholder.
   */
  findByPlaceholderText(text, { exact = true, timeout } = {}) {
    const query = /** @type {const} */ ({ by: "placeholderText", text, exact });
    return retry(
      async () =>
        only(
          await queryAll(this._page, findAllByPlaceholderText, [text, exact], this._root, query),
          query,
          this._scope,
        ),
      timeout,
    );
  }
}

export default ByText;
