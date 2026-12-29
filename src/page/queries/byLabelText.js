import { findAllByLabelText } from "../inPage.js";
import { only, onlyOrNull, queryAll, some } from "../lookups.js";
import { retry } from "../waitFor.js";
import ByText from "./byText.js";

/**
 * The `ByLabelText` queries, by an element's label: a `<label>`, the
 * elements its `aria-labelledby` names, or its `aria-label`. Unlike
 * `ByRole`, they find hidden elements too. See `index.js` for the forms.
 */
class ByLabelText extends ByText {
  /**
   * Returns every element labeled `text`, including hidden elements and
   * elements inside shadow DOM. Checks once. See `findByLabelText`.
   *
   * @param {string} text The label to look for.
   * @param {{ exact?: boolean }} [options]
   * @returns {Promise<string[]>}
   */
  queryAllByLabelText(text, { exact = true } = {}) {
    return queryAll(this._page, findAllByLabelText, [text, exact], this._root, {
      by: "labelText",
      text,
      exact,
    });
  }

  /**
   * Returns the one element labeled `text`. Checks once.
   *
   * @param {string} text The label to look for.
   * @param {{ exact?: boolean }} [options]
   * @returns {Promise<string>}
   * @throws When no element, or more than one element, has this label.
   */
  async getByLabelText(text, { exact = true } = {}) {
    return only(
      await this.queryAllByLabelText(text, { exact }),
      { by: "labelText", text, exact },
      this._scope,
    );
  }

  /**
   * Returns every element labeled `text`. Checks once.
   *
   * @param {string} text The label to look for.
   * @param {{ exact?: boolean }} [options]
   * @returns {Promise<string[]>}
   * @throws When no element has this label.
   */
  async getAllByLabelText(text, { exact = true } = {}) {
    return some(
      await this.queryAllByLabelText(text, { exact }),
      { by: "labelText", text, exact },
      this._scope,
    );
  }

  /**
   * Returns the one element labeled `text`, or null. Checks once.
   *
   * @param {string} text The label to look for.
   * @param {{ exact?: boolean }} [options]
   * @returns {Promise<string | null>}
   * @throws When more than one element has this label.
   */
  async queryByLabelText(text, { exact = true } = {}) {
    return onlyOrNull(
      await this.queryAllByLabelText(text, { exact }),
      { by: "labelText", text, exact },
      this._scope,
    );
  }

  /**
   * Finds the one element labeled `text`: by a `<label>` around it or
   * pointing at it with `for`, such as `<label for="email">Email</label>`, by
   * the elements its `aria-labelledby` names, or by its `aria-label`.
   * Whitespace is normalized and matching is case-sensitive. Hidden elements
   * count, as in Testing Library. Waits for the element to appear.
   *
   * @param {string} text The label to look for.
   * @param {object} [options]
   * @param {boolean} [options.exact=true] Whether the whole label must equal
   *   `text`. Set to `false` to match labels that contain `text`.
   * @param {number} [options.timeout=10000] Milliseconds to wait for exactly
   *   one match to appear. Set to `0` to check once without waiting.
   * @returns {Promise<string>} The element's CDP `objectId`.
   * @throws If, after `timeout`, no element or more than one element has
   *   this label.
   */
  findByLabelText(text, { exact = true, timeout } = {}) {
    return retry(
      async () =>
        only(
          await this.queryAllByLabelText(text, { exact }),
          { by: "labelText", text, exact },
          this._scope,
        ),
      timeout,
    );
  }

  /**
   * Finds every element labeled `text`. Waits for at least one. See
   * `findByLabelText`.
   *
   * @param {string} text The label to look for.
   * @param {{ exact?: boolean, timeout?: number }} [options]
   * @returns {Promise<string[]>}
   */
  findAllByLabelText(text, { exact = true, timeout } = {}) {
    return retry(
      async () =>
        some(
          await this.queryAllByLabelText(text, { exact }),
          { by: "labelText", text, exact },
          this._scope,
        ),
      timeout,
    );
  }
}

export default ByLabelText;
