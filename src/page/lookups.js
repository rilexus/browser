/**
 * Finding elements: the lookups behind the query methods in `queries/`.
 * Each one runs once, without waiting, and returns every match, as CDP
 * `objectId`s, inside `root`, the element of a `within()` scope, or the
 * whole document when `root` is undefined.
 */
import { describeQuery, ElementNotFoundError } from "./errors.js";
import { evaluateElement } from "./evaluate.js";
import { keepInnermost, querySelectorAllDeep } from "./inPage.js";

// How long to wait for Chrome's answer to a role query, in milliseconds. It
// usually takes a few, but Chrome can hold it back while it draws no frames.
const ROLE_QUERY_TIMEOUT = 10_000;

/**
 * Settles with `promise`, or rejects with an error that says `message` after
 * `ms` milliseconds. What `promise` does after that is ignored.
 *
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @param {string} message
 * @returns {Promise<T>}
 */
function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Collapses runs of whitespace into single spaces and trims the ends.
 *
 * @param {string} value
 * @returns {string}
 */
function normalize(value) {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Returns the texts an accessibility node is labeled with: its accessible
 * name, plus its `placeholder` and `aria-placeholder`. Chrome reports
 * placeholders as name sources even when a label takes precedence.
 *
 * @param {object} node A CDP `Accessibility.AXNode`.
 * @returns {string[]}
 */
function accessibleLabels(node) {
  const labels = [node.name?.value];
  for (const source of node.name?.sources ?? []) {
    if (source.type === "placeholder") labels.push(source.attributeValue?.value);
  }
  return labels
    .filter((label) => typeof label === "string")
    .map(normalize)
    .filter(Boolean);
}

/**
 * Returns the `objectId`s of the items of a remote array, and releases the
 * array.
 *
 * @param {import("./Page.js").default} page
 * @param {string} arrayId The array's `objectId`.
 * @returns {Promise<string[]>}
 */
async function arrayItems(page, arrayId) {
  try {
    const { result } = await page.send("Runtime.getProperties", {
      objectId: arrayId,
      ownProperties: true,
    });
    return result
      .filter((property) => /^\d+$/.test(property.name))
      .sort((a, b) => Number(a.name) - Number(b.name))
      .map((property) => property.value.objectId);
  } finally {
    await page.send("Runtime.releaseObject", { objectId: arrayId }).catch(() => {});
  }
}

/**
 * Runs `finder` in the page and returns the `objectId`s of its matches.
 *
 * @param {import("./Page.js").default} page
 * @param {Function} finder A `findAllBy` function from `inPage.js`.
 * @param {any[]} args JSON-serializable arguments for `finder`, after the
 *   root.
 * @param {string | undefined} root The `objectId` to search inside.
 * @param {import("./errors.js").Query} query What `finder` looks for, for
 *   error messages.
 * @returns {Promise<string[]>}
 */
export async function queryAll(page, finder, args, root, query) {
  const body = `
    const querySelectorAllDeep = ${querySelectorAllDeep};
    const keepInnermost = ${keepInnermost};
    return (${finder})(root, ...${JSON.stringify(args)});`;
  const { result, exceptionDetails } =
    root === undefined
      ? await page.send("Runtime.evaluate", {
          expression: `((root) => { ${body} })(document)`,
        })
      : await page.send("Runtime.callFunctionOn", {
          objectId: root,
          functionDeclaration: `function () { const root = this; ${body} }`,
        });
  if (exceptionDetails) {
    throw new Error(
      `Failed to find an element ${describeQuery(query)}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`,
    );
  }
  return arrayItems(page, result.objectId);
}

/**
 * Returns the `objectId`s of the elements with an ARIA role, as the
 * browser's accessibility tree computes it, and labeled `name`, if given.
 * With several names, an element labeled with any of them matches, such as a
 * button's name in each language. They all share one request to Chrome.
 *
 * @param {import("./Page.js").default} page
 * @param {string} role
 * @param {string | readonly string[] | undefined} name
 * @param {boolean} exact
 * @param {string | undefined} root The `objectId` to search inside.
 * @returns {Promise<string[]>}
 * @throws When Chrome doesn't answer within ROLE_QUERY_TIMEOUT.
 */
export async function queryAllByRole(page, role, name, exact, root) {
  let scope = root;
  if (scope === undefined) {
    scope = await evaluateElement(page, "document");
  }
  let nodes;
  try {
    ({ nodes } = await withTimeout(
      page.send("Accessibility.queryAXTree", { objectId: scope, role }),
      ROLE_QUERY_TIMEOUT,
      `Chrome didn't answer within ${ROLE_QUERY_TIMEOUT / 1000} s when looking for elements with role "${role}".`,
    ));
  } finally {
    if (root === undefined) {
      await page.send("Runtime.releaseObject", { objectId: scope }).catch(() => {});
    }
  }

  const wanted =
    name === undefined ? undefined : (typeof name === "string" ? [name] : name).map(normalize);
  const matches = nodes.filter((node) => {
    if (node.ignored || node.backendDOMNodeId === undefined) return false;
    if (wanted === undefined) return true;
    return accessibleLabels(node).some((label) =>
      wanted.some((text) => (exact ? label === text : label.includes(text))),
    );
  });

  return Promise.all(
    matches.map(async (node) => {
      const { object } = await page.send("DOM.resolveNode", {
        backendNodeId: node.backendDOMNodeId,
      });
      return object.objectId;
    }),
  );
}

/**
 * Returns the only match, or null when there's none.
 *
 * @param {string[]} matches
 * @param {import("./errors.js").Query} query What the lookup looked for.
 * @param {import("./errors.js").Scope} [scope] Where it looked.
 * @returns {string | null}
 * @throws {ElementNotFoundError} When there's more than one match.
 */
export function onlyOrNull(matches, query, scope) {
  if (matches.length > 1) {
    throw new ElementNotFoundError(query, matches.length, scope);
  }
  return matches[0] ?? null;
}

/**
 * Returns the only match.
 *
 * @param {string[]} matches
 * @param {import("./errors.js").Query} query What the lookup looked for.
 * @param {import("./errors.js").Scope} [scope] Where it looked.
 * @returns {string}
 * @throws {ElementNotFoundError} When there's no match, or more than one.
 */
export function only(matches, query, scope) {
  const match = onlyOrNull(matches, query, scope);
  if (match === null) throw new ElementNotFoundError(query, 0, scope);
  return match;
}

/**
 * Returns the matches, or throws when there's none, so `waitFor` keeps
 * trying.
 *
 * @param {string[]} matches
 * @param {import("./errors.js").Query} query What the lookup looked for.
 * @param {import("./errors.js").Scope} [scope] Where it looked.
 * @returns {string[]}
 * @throws {ElementNotFoundError} When there's no match.
 */
export function some(matches, query, scope) {
  if (matches.length === 0) throw new ElementNotFoundError(query, 0, scope);
  return matches;
}

/**
 * Calls `fn` in the page with the element as `this`.
 *
 * @param {import("./Page.js").default} page
 * @param {string} element The element's `objectId`.
 * @param {string | Function} fn A function declaration, such as
 *   `function () { return this.href; }`. It runs in the page, so it can't
 *   use variables from Node.
 * @param {any[]} args JSON-serializable arguments for `fn`.
 * @param {boolean} returnByValue Whether to return the result's value, or
 *   the remote object.
 * @returns {Promise<any>} The CDP `Runtime.RemoteObject` result.
 */
export async function callOn(page, element, fn, args, returnByValue) {
  const { result, exceptionDetails } = await page.send("Runtime.callFunctionOn", {
    objectId: element,
    functionDeclaration: String(fn),
    arguments: args.map((value) => ({ value })),
    returnByValue,
  });
  if (exceptionDetails) {
    throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  }
  return result;
}
