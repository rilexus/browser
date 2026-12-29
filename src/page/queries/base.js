/**
 * The state every query class shares: the tab, and the element to search
 * inside. The query classes extend each other, one file per query, and
 * `index.js` adds `within`.
 */
class QueryBase {
  /**
   * The tab.
   *
   * @protected
   * @type {import("../Page.js").default}
   */
  _page;

  /**
   * The `objectId` of the element to search inside, or undefined for the
   * whole page.
   *
   * @protected
   * @type {string | undefined}
   */
  _root;

  /**
   * @param {import("../Page.js").default} [page] The tab. `Page` leaves it
   *   out: it's the tab itself.
   * @param {string} [root] The `objectId` of the element to search inside,
   *   or undefined for the whole page.
   */
  constructor(page, root) {
    // @ts-expect-error: only Page leaves `page` out, and it is one.
    this._page = page ?? this;
    this._root = root;
  }

  /**
   * Where these queries search, for the errors they throw.
   *
   * @protected
   * @returns {import("../errors.js").Scope}
   */
  get _scope() {
    return { page: this._page, root: this._root };
  }
}

export default QueryBase;
