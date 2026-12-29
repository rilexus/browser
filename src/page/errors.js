/**
 * The errors the query methods throw, with what they looked for as data, so
 * a person or an agent can tell which lookup broke without parsing the
 * message.
 */

/**
 * A query, as data: what a lookup looked for.
 *
 * @typedef {(
 *   | { by: "id", id: string }
 *   | { by: "testId", testId: string }
 *   | { by: "role", role: string, name?: string | readonly string[], exact: boolean }
 *   | { by: "text", text: string, exact: boolean }
 *   | { by: "placeholderText", text: string, exact: boolean }
 *   | { by: "labelText", text: string, exact: boolean }
 *   | { by: "selector", selector: string }
 *   | { by: "helper", what: string, misses?: import("../locate/misses.js").LocatorMiss[] }
 *   | {
 *       by: "verify",
 *       clicked: import("../locate/locate.js").Locator,
 *       expected: "appears" | "disappears",
 *       locator: import("../locate/locate.js").Locator,
 *       misses?: import("../locate/misses.js").LocatorMiss[],
 *     }
 * )} Query
 *
 * `selector` is a CSS selector, which only a `Locator` candidate uses.
 * `helper` stands for a lookup that isn't one query. `what` names the element,
 * and `misses` holds the locators that found nothing on the last attempt.
 * `verify` stands for a click that didn't do what its locator's `verify` says:
 * `locator` should have appeared or disappeared after clicking `clicked`.
 */

/**
 * Where a lookup searched: the tab, and the element it searched inside, or
 * undefined for the whole page.
 *
 * @typedef {{ page?: import("./Page.js").default, root?: string }} Scope
 */

/**
 * Quotes a role query's name for `describeQuery`, or each of its names, such
 * as `"Post" or "Posten"`.
 *
 * @param {string | readonly string[]} name
 * @returns {string}
 */
function describeNames(name) {
  const names = typeof name === "string" ? [name] : name;
  return names.map((text) => JSON.stringify(text)).join(" or ");
}

/**
 * Describes a query for error messages, such as
 * `with role "button" and name "Post"`.
 *
 * @param {Query} query
 * @returns {string}
 */
export function describeQuery(query) {
  switch (query.by) {
    case "id":
      return `with id "${query.id}"`;
    case "testId":
      return `with data-testid "${query.testId}"`;
    case "role":
      return query.name === undefined
        ? `with role "${query.role}"`
        : `with role "${query.role}" and ${query.exact ? "name" : "name containing"} ${describeNames(query.name)}`;
    case "text":
      return `${query.exact ? "with text" : "containing text"} ${JSON.stringify(query.text)}`;
    case "placeholderText":
      return `${query.exact ? "with placeholder" : "with placeholder containing"} ${JSON.stringify(query.text)}`;
    case "labelText":
      return `${query.exact ? "labeled" : "with a label containing"} ${JSON.stringify(query.text)}`;
    case "selector":
      return `matching ${JSON.stringify(query.selector)}`;
    case "helper":
      return `for ${query.what}`;
    case "verify":
      return `${query.locator.intent}, after clicking ${query.clicked.intent}`;
  }
}

/**
 * A lookup found no element, or more than one, where it expected exactly
 * one, or found none where it expected at least one. `findBy` and
 * `findAllBy` throw it after their timeout, inside the timeout error's
 * `cause`.
 */
export class ElementNotFoundError extends Error {
  /**
   * What the lookup looked for.
   *
   * @type {Query}
   */
  query;

  /**
   * How many elements matched: 0, or more than 1.
   *
   * @type {number}
   */
  count;

  /**
   * The tab the lookup searched. Not enumerable, so the error logs and
   * serializes without it.
   *
   * @type {import("./Page.js").default | undefined}
   */
  page;

  /**
   * The `objectId` of the element the lookup searched inside, or undefined
   * for the whole page. Not enumerable, like `page`. It stops working once
   * the page navigates.
   *
   * @type {string | undefined}
   */
  root;

  /**
   * @param {Query} query What the lookup looked for.
   * @param {number} count How many elements matched: 0, or more than 1.
   * @param {Scope} [scope] Where the lookup searched.
   */
  constructor(query, count, { page, root } = {}) {
    const description = describeQuery(query);
    super(
      count === 0
        ? `No element ${description}.`
        : `Found ${count} elements ${description}. Expected exactly one.`,
    );
    this.name = "ElementNotFoundError";
    this.query = query;
    this.count = count;
    Object.defineProperties(this, {
      page: { value: page, enumerable: false },
      root: { value: root, enumerable: false },
    });
  }
}
