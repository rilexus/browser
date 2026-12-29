// How long `waitFor` and the `findBy` methods wait, in milliseconds.
export const DEFAULT_TIMEOUT = 10_000;

/**
 * Calls `callback` until it returns without throwing, and returns its
 * result. Use it to wait for an element that the page adds or shows
 * later, such as one in a dialog that's still opening.
 *
 * @template T
 * @param {() => Promise<T>} callback Throws while the condition isn't met,
 *   as the `findBy` methods do when nothing matches.
 * @param {object} [options]
 * @param {number} [options.timeout=10000] Milliseconds to keep trying.
 * @param {number} [options.interval=100] Milliseconds between attempts.
 * @returns {Promise<T>}
 * @throws If `callback` still throws after `timeout`. The message includes
 *   the last error, which is also set as `cause`.
 */
export async function waitFor(callback, { timeout = DEFAULT_TIMEOUT, interval = 100 } = {}) {
  const deadline = Date.now() + timeout;
  let lastError;

  while (true) {
    // Bound each attempt too, so a callback that hangs can't outlast the
    // timeout.
    const cutOff = new Error("The attempt didn't finish in time.");
    let timer;
    const timedOut = new Promise((_, reject) => {
      timer = setTimeout(() => reject(cutOff), Math.max(deadline - Date.now(), 0));
    });
    try {
      return await Promise.race([callback(), timedOut]);
    } catch (error) {
      // An attempt cut off at the deadline says less than the error before
      // it, such as "No element with role…".
      if (error !== cutOff || !lastError) lastError = error;
    } finally {
      clearTimeout(timer);
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new Error(
        `Timed out after ${timeout} ms. Last error: ${lastError?.message ?? lastError}`,
        { cause: lastError },
      );
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(interval, remaining)));
  }
}

/**
 * Retries a single-attempt lookup until it succeeds or `timeout` passes.
 *
 * @template T
 * @param {() => Promise<T>} lookup
 * @param {number} [timeout=10000] Set to `0` to try once.
 * @returns {Promise<T>}
 */
export async function retry(lookup, timeout = DEFAULT_TIMEOUT) {
  return timeout > 0 ? waitFor(lookup, { timeout }) : lookup();
}
