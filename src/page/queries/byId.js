import { findAllById } from "../inPage.js";
import { only, onlyOrNull, queryAll, some } from "../lookups.js";
import { retry } from "../waitFor.js";
import QueryBase from "./base.js";

/** The `ById` queries, by an element's `id`. See `index.js` for the forms. */
class ById extends QueryBase {
  /**
   * Returns every element whose `id` is exactly `id`, including inside
   * shadow DOM. Checks once.
   *
   * @param {string} id The element ID, without a leading `#`.
   * @returns {Promise<string[]>}
   */
  queryAllById(id) {
    return queryAll(this._page, findAllById, [id], this._root, {
      by: "id",
      id,
    });
  }

  /**
   * Returns the one element whose `id` is exactly `id`. Checks once.
   *
   * @param {string} id The element ID, without a leading `#`.
   * @returns {Promise<string>}
   * @throws When no element, or more than one element, has this ID.
   */
  async getById(id) {
    return only(await this.queryAllById(id), { by: "id", id }, this._scope);
  }

  /**
   * Returns every element whose `id` is exactly `id`. Checks once.
   *
   * @param {string} id The element ID, without a leading `#`.
   * @returns {Promise<string[]>}
   * @throws When no element has this ID.
   */
  async getAllById(id) {
    return some(await this.queryAllById(id), { by: "id", id }, this._scope);
  }

  /**
   * Returns the one element whose `id` is exactly `id`, or null. Checks once.
   *
   * @param {string} id The element ID, without a leading `#`.
   * @returns {Promise<string | null>}
   * @throws When more than one element has this ID.
   */
  async queryById(id) {
    return onlyOrNull(await this.queryAllById(id), { by: "id", id }, this._scope);
  }

  /**
   * Finds the one element whose `id` is exactly `id`. Waits for it to appear.
   *
   * @param {string} id The element ID, without a leading `#`.
   * @param {object} [options]
   * @param {number} [options.timeout=10000] Milliseconds to wait for exactly
   *   one match to appear. Set to `0` to check once without waiting.
   * @returns {Promise<string>} The element's CDP `objectId`. Pass it to
   *   `click`, `type`, `evaluateOn`, or `within`.
   * @throws If, after `timeout`, no element or more than one element has
   *   this ID.
   */
  findById(id, { timeout } = {}) {
    return retry(
      async () => only(await this.queryAllById(id), { by: "id", id }, this._scope),
      timeout,
    );
  }

  /**
   * Finds every element whose `id` is exactly `id`, such as an icon that
   * each item of a list repeats. Waits for at least one.
   *
   * @param {string} id The element ID, without a leading `#`.
   * @param {{ timeout?: number }} [options]
   * @returns {Promise<string[]>}
   */
  findAllById(id, { timeout } = {}) {
    return retry(
      async () => some(await this.queryAllById(id), { by: "id", id }, this._scope),
      timeout,
    );
  }
}

export default ById;
