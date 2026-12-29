import { AsyncLocalStorage } from "node:async_hooks";
import type { Locator } from "./locate.js";

/** A locator that found nothing, for the failure report. */
export interface LocatorMiss {
  /** The locator `locate()` or `locateAll()` got. */
  locator: Locator;
  /**
   * The intent of the part that found nothing: the locator's own, or that of
   * a `within` it searches inside, such as `the search form`.
   */
  notFound: string;
}

// The misses of the code running inside `collectMisses()`.
const misses = new AsyncLocalStorage<LocatorMiss[]>();

/** Records that a locator found nothing, when `collectMisses()` is listening. */
export function recordMiss(miss: LocatorMiss): void {
  misses.getStore()?.push(miss);
}

/**
 * Runs `fn` and returns what it returns, with the locators that found nothing
 * while it ran, in the order they were tried.
 */
export async function collectMisses<T>(
  fn: () => Promise<T>,
): Promise<{ value: T; misses: LocatorMiss[] }> {
  const found: LocatorMiss[] = [];
  const value = await misses.run(found, fn);
  return { value, misses: found };
}
