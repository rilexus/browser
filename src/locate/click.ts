import { sleep } from "../flow/flow.js";
import { ElementNotFoundError } from "../page/errors.js";
import type Page from "../page/index.js";
import { type Locator, locate } from "./locate.js";
import { collectMisses, type LocatorMiss } from "./misses.js";

// How often to check whether the click did what it should, in milliseconds.
const VERIFY_INTERVAL = 250;

/**
 * A click that didn't do what its locator's `verify` says: what should
 * appear didn't, or what should disappear is still there. It usually means
 * the locator found the wrong element. It's an `ElementNotFoundError`, so the
 * step takes a snapshot and the failure report shows it.
 */
export class VerifyError extends ElementNotFoundError {
  /**
   * @param clicked The locator of the element that was clicked, with its `verify`.
   * @param misses The locators that found nothing on the last check, when
   *   something should have appeared.
   */
  constructor(
    clicked: Locator & Required<Pick<Locator, "verify">>,
    timeout: number,
    misses: LocatorMiss[] = [],
  ) {
    const verify = clicked.verify;
    const appears = "appears" in verify;
    const expected = appears ? verify.appears : verify.disappears;
    super(
      {
        by: "verify",
        clicked,
        expected: appears ? "appears" : "disappears",
        locator: expected,
        ...(misses.length > 0 ? { misses } : {}),
      },
      appears ? 0 : 1,
    );
    this.name = "VerifyError";
    this.message = appears
      ? `Clicked ${clicked.intent}, but ${expected.intent} didn't appear within ${timeout / 1000} s.`
      : `Clicked ${clicked.intent}, but ${expected.intent} was still there after ${timeout / 1000} s.`;
  }
}

/**
 * Clicks `element`, which `locator` found, with `page.click()`, then waits
 * until what its `verify` says happens: until its `appears` locator finds an
 * element, or its `disappears` locator finds none. Without `verify`, only
 * clicks.
 *
 * Use it only for a click that can be undone, or that does nothing twice,
 * such as opening a dialog: a click that can't be undone, such as
 * publishing, must never fail after it.
 *
 * @param options.timeout Milliseconds to wait for the result.
 * @throws {VerifyError} When it doesn't happen within `timeout`, with the
 *   locators that found nothing on the last check as `misses`. Also what
 *   `page.click()` throws, and when the flow is stopped.
 */
export async function clickAndVerify(
  page: Page,
  element: string,
  locator: Locator,
  { timeout }: { timeout: number },
): Promise<void> {
  await page.click(element);
  const { verify } = locator;
  if (!verify) return;
  const deadline = Date.now() + timeout;
  while (true) {
    const { value: found, misses } = await collectMisses(() =>
      locate(page, "appears" in verify ? verify.appears : verify.disappears).catch(() => null),
    );
    if ("appears" in verify ? found !== null : found === null) return;
    if (Date.now() >= deadline)
      throw new VerifyError({ ...locator, verify }, timeout, "appears" in verify ? misses : []);
    await sleep(VERIFY_INTERVAL);
  }
}
