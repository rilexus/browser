import { only, onlyOrNull, queryAllByRole, some } from "../lookups.js";
import { retry } from "../waitFor.js";
import ByTestId from "./byTestId.js";

/** The `ByRole` queries, by an element's ARIA role and label, from the accessibility tree. See `index.js` for the forms. */
class ByRole extends ByTestId {
  /**
   * Returns every visible element with an ARIA role, as the browser's
   * accessibility tree computes it, labeled `name`, if given. Checks once.
   * See `findByRole`.
   *
   * @param {string} role An ARIA role, such as `button` or `dialog`.
   * @param {{ name?: string | readonly string[] | undefined, exact?: boolean }} [options]
   * @returns {Promise<string[]>}
   */
  queryAllByRole(role, { name, exact = true } = {}) {
    return queryAllByRole(this._page, role, name, exact, this._root);
  }

  /**
   * Returns the one visible element with an ARIA role, labeled `name`, if
   * given. Checks once. See `findByRole`.
   *
   * @param {string} role An ARIA role, such as `button` or `dialog`.
   * @param {{ name?: string | readonly string[] | undefined, exact?: boolean }} [options]
   * @returns {Promise<string>}
   * @throws When no element, or more than one element, matches.
   */
  async getByRole(role, { name, exact = true } = {}) {
    return only(
      await this.queryAllByRole(role, { name, exact }),
      { by: "role", role, name, exact },
      this._scope,
    );
  }

  /**
   * Returns every visible element with an ARIA role, labeled `name`, if
   * given. Checks once. See `findByRole`.
   *
   * @param {string} role An ARIA role, such as `button` or `dialog`.
   * @param {{ name?: string | readonly string[] | undefined, exact?: boolean }} [options]
   * @returns {Promise<string[]>}
   * @throws When no element matches.
   */
  async getAllByRole(role, { name, exact = true } = {}) {
    return some(
      await this.queryAllByRole(role, { name, exact }),
      { by: "role", role, name, exact },
      this._scope,
    );
  }

  /**
   * Returns the one visible element with an ARIA role, labeled `name`, if
   * given, or null. Checks once. See `findByRole`.
   *
   * @param {string} role An ARIA role, such as `button` or `dialog`.
   * @param {{ name?: string | readonly string[] | undefined, exact?: boolean }} [options]
   * @returns {Promise<string | null>}
   * @throws When more than one element matches.
   */
  async queryByRole(role, { name, exact = true } = {}) {
    return onlyOrNull(
      await this.queryAllByRole(role, { name, exact }),
      { by: "role", role, name, exact },
      this._scope,
    );
  }

  /**
   * Finds the one visible element with an ARIA role, as the browser's
   * accessibility tree computes it. Implicit roles count, so a `<button>`
   * has role `button` and an `<input>` has role `textbox`, without a `role`
   * attribute. Searches inside shadow DOM too. Waits for the element to
   * appear.
   *
   * @param {string} role An ARIA role, such as `button`, `link`, `textbox`,
   *   `checkbox`, or `heading`.
   * @param {object} [options]
   * @param {string | readonly string[]} [options.name] Text the element must be
   *   labeled with, or a list of texts, any of which it can be labeled
   *   with, such as its name in each language:
   *   its accessible name (from its content, `<label>`, `aria-label`, or
   *   `aria-labelledby`), or its `placeholder` or `aria-placeholder`.
   *   Whitespace is normalized and matching is case-sensitive.
   * @param {boolean} [options.exact=true] Whether `name` must equal the
   *   whole label. Set to `false` to match labels that contain `name`.
   * @param {number} [options.timeout=10000] Milliseconds to wait for exactly
   *   one match to appear. Set to `0` to check once without waiting.
   * @returns {Promise<string>} The element's CDP `objectId`.
   * @throws If, after `timeout`, no element or more than one element
   *   matches.
   */
  findByRole(role, { name, exact = true, timeout } = {}) {
    return retry(
      async () =>
        only(
          await this.queryAllByRole(role, { name, exact }),
          { by: "role", role, name, exact },
          this._scope,
        ),
      timeout,
    );
  }

  /**
   * Finds every visible element with an ARIA role, labeled `name`, if
   * given. Waits for at least one. See `findByRole`.
   *
   * @param {string} role An ARIA role, such as `button` or `dialog`.
   * @param {{ name?: string | readonly string[] | undefined, exact?: boolean, timeout?: number }} [options]
   * @returns {Promise<string[]>}
   */
  findAllByRole(role, { name, exact = true, timeout } = {}) {
    return retry(
      async () =>
        some(
          await this.queryAllByRole(role, { name, exact }),
          { by: "role", role, name, exact },
          this._scope,
        ),
      timeout,
    );
  }
}

export default ByRole;
