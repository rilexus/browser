import { findAllByTestId } from "../inPage.js";
import { only, onlyOrNull, queryAll, some } from "../lookups.js";
import { retry } from "../waitFor.js";
import ById from "./byId.js";

/** The `ByTestId` queries, by an element's `data-testid`. See `index.js` for the forms. */
class ByTestId extends ById {
  /**
   * Returns every element whose `data-testid` attribute is exactly
   * `testId`, including inside shadow DOM. Checks once.
   *
   * @param {string} testId The `data-testid` value.
   * @returns {Promise<string[]>}
   */
  queryAllByTestId(testId) {
    return queryAll(this._page, findAllByTestId, [testId], this._root, {
      by: "testId",
      testId,
    });
  }

  /**
   * Returns the one element whose `data-testid` is exactly `testId`. Checks
   * once.
   *
   * @param {string} testId The `data-testid` value.
   * @returns {Promise<string>}
   * @throws When no element, or more than one element, has this test ID.
   */
  async getByTestId(testId) {
    return only(await this.queryAllByTestId(testId), { by: "testId", testId }, this._scope);
  }

  /**
   * Returns every element whose `data-testid` is exactly `testId`. Checks
   * once.
   *
   * @param {string} testId The `data-testid` value.
   * @returns {Promise<string[]>}
   * @throws When no element has this test ID.
   */
  async getAllByTestId(testId) {
    return some(await this.queryAllByTestId(testId), { by: "testId", testId }, this._scope);
  }

  /**
   * Returns the one element whose `data-testid` is exactly `testId`, or
   * null. Checks once.
   *
   * @param {string} testId The `data-testid` value.
   * @returns {Promise<string | null>}
   * @throws When more than one element has this test ID.
   */
  async queryByTestId(testId) {
    return onlyOrNull(await this.queryAllByTestId(testId), { by: "testId", testId }, this._scope);
  }

  /**
   * Finds the one element whose `data-testid` attribute is exactly `testId`,
   * such as `<button data-testid="tweetButton">`. Waits for it to appear.
   *
   * @param {string} testId The `data-testid` value.
   * @param {object} [options]
   * @param {number} [options.timeout=10000] Milliseconds to wait for exactly
   *   one match to appear. Set to `0` to check once without waiting.
   * @returns {Promise<string>} The element's CDP `objectId`.
   * @throws If, after `timeout`, no element or more than one element has
   *   this test ID.
   */
  findByTestId(testId, { timeout } = {}) {
    return retry(
      async () => only(await this.queryAllByTestId(testId), { by: "testId", testId }, this._scope),
      timeout,
    );
  }

  /**
   * Finds every element whose `data-testid` is exactly `testId`. Waits for
   * at least one.
   *
   * @param {string} testId The `data-testid` value.
   * @param {{ timeout?: number }} [options]
   * @returns {Promise<string[]>}
   */
  findAllByTestId(testId, { timeout } = {}) {
    return retry(
      async () => some(await this.queryAllByTestId(testId), { by: "testId", testId }, this._scope),
      timeout,
    );
  }
}

export default ByTestId;
