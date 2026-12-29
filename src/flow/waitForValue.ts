import { collectMisses } from "../locate/misses.js";
import { ElementNotFoundError } from "../page/errors.js";

/**
 * Calls `lookup` every 250 ms until it returns something other than null. A
 * lookup that throws, as it can while the page navigates, counts as null.
 *
 * @param what Names what `lookup` finds, such as `the search form`, for the
 *   error message.
 * @throws Once `timeout` passes, or when the flow is stopped. The timeout
 *   error's `cause` holds what the last attempt said: the error it threw, or
 *   an `ElementNotFoundError` for `what` when it returned null, with the
 *   locators that found nothing in that attempt as `misses`.
 */
export async function waitForValue<T>(
  lookup: () => Promise<T | null>,
  timeout: number,
  what: string,
  sleep: (ms: number) => Promise<void>,
): Promise<T> {
  const deadline = Date.now() + timeout;
  while (true) {
    // Only the last attempt counts: an error from while the page was still
    // loading says nothing about why the element never appeared.
    let lastError: unknown;
    const { value, misses } = await collectMisses(() =>
      lookup().catch((error: unknown) => {
        lastError = error;
        return null;
      }),
    );
    if (value !== null) return value;
    if (Date.now() >= deadline) {
      const query =
        misses.length > 0
          ? { by: "helper" as const, what, misses }
          : { by: "helper" as const, what };
      throw new Error(`Timed out after ${timeout / 1000} s waiting for ${what}.`, {
        cause: lastError ?? new ElementNotFoundError(query, 0),
      });
    }
    await sleep(250);
  }
}
