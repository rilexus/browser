/** Running JavaScript in a tab. */

/**
 * Runs `expression` in the page and returns its JSON-serializable result.
 *
 * @template T
 * @param {import("./Page.js").default} page
 * @param {string} expression
 * @returns {Promise<T>}
 * @throws If the expression throws.
 */
export async function evaluate(page, expression) {
  return resultValue(await page.send("Runtime.evaluate", { expression, returnByValue: true }));
}

/**
 * Runs `expression` in the page and returns the element it evaluates to, or
 * null when it evaluates to anything else.
 *
 * @param {import("./Page.js").default} page
 * @param {string} expression
 * @returns {Promise<string | null>} The element's `objectId`.
 * @throws If the expression throws.
 */
export async function evaluateElement(page, expression) {
  // Not by value: an element comes back as an object ID.
  const response = await page.send("Runtime.evaluate", { expression });
  throwIfFailed(response);
  const { type, subtype, objectId } = response.result;
  return type === "object" && subtype === "node" && objectId ? objectId : null;
}

/**
 * Calls `fn` in the page with all of `elements` as its arguments, and returns
 * its JSON-serializable result. It's one call for any number of elements.
 * Releases the elements afterward, so that reading a feed again and again
 * doesn't keep posts the page removed in memory.
 *
 * @template T
 * @param {import("./Page.js").default} page
 * @param {string[]} elements The elements' `objectId`s, at least one.
 * @param {string} fn A function declaration.
 * @returns {Promise<T>}
 * @throws If `fn` throws.
 */
export async function evaluateOnAll(page, elements, fn) {
  try {
    return resultValue(
      await page.send("Runtime.callFunctionOn", {
        objectId: elements[0],
        functionDeclaration: fn,
        arguments: elements.map((objectId) => ({ objectId })),
        returnByValue: true,
      }),
    );
  } finally {
    await Promise.all(
      elements.map((objectId) => page.send("Runtime.releaseObject", { objectId }).catch(() => {})),
    );
  }
}

/** The value a command returned. Throws if the page's code threw. */
function resultValue(response) {
  throwIfFailed(response);
  return response.result.value;
}

function throwIfFailed({ exceptionDetails }) {
  if (exceptionDetails) {
    throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  }
}
