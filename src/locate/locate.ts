import type { Query } from "../page/errors.js";
import type Page from "../page/index.js";
import { findAllBySelector } from "../page/inPage.js";
import { queryAll as queryAllIn } from "../page/lookups.js";
import { recordMiss } from "./misses.js";

/**
 * The queries a candidate can use: those with a `queryAllBy` form, and a CSS
 * selector, for an element that has no role, such as one found by a data
 * attribute.
 */
export type CandidateQuery = Extract<
  Query,
  { by: "id" | "testId" | "role" | "labelText" | "selector" }
>;

/**
 * One way to find an element: a `Page` query, as data, and optionally a check
 * that each match must pass.
 */
export interface Candidate {
  /** Such as `{ by: 'role', role: 'dialog' }`. */
  query: CandidateQuery;
  /**
   * Keeps only the matches for which this function returns true. It runs in
   * the page with the match as `this`, so it can't use variables from Node,
   * such as `function (selector) { return this.querySelector(selector) !== null; }`.
   */
  where?: string;
  /** JSON-serializable arguments for `where`. */
  args?: unknown[];
}

/**
 * How to find an element, as data: what it's for, where to look, and the
 * ways to find it, tried in order. Because it's data, the ways can change
 * without changing the code that uses the element, such as when a site
 * changes its page.
 */
export interface Locator {
  /** What the element is for, in plain words, such as `the search form's submit button`. */
  intent: string;
  /** The element to search inside, found first. Leave it out to search the whole page. */
  within?: Locator;
  /** The ways to find the element, tried in order until one finds something. */
  candidates: Candidate[];
  /**
   * Which of the matches `locate()` returns, counted from 0, such as the
   * second post of a thread. The first by default. `locateAll()` returns all
   * of them.
   */
  index?: number;
  /**
   * What clicking the element does, for `clickAndVerify()`: an element that
   * should appear, such as a dialog after clicking "New", or one
   * that should disappear.
   */
  verify?: { appears: Locator } | { disappears: Locator };
}

export interface LocateOptions {
  /**
   * The `objectId` of the element to search inside, in place of the
   * locator's `within`, such as one a helper found another way.
   */
  root?: string;
}

/** Returns every match of `query`, inside `root` or in the whole page. */
function queryAll(page: Page, root: string | undefined, query: CandidateQuery): Promise<string[]> {
  const scope = root === undefined ? page : page.within(root);
  switch (query.by) {
    case "id":
      return scope.queryAllById(query.id);
    case "testId":
      return scope.queryAllByTestId(query.testId);
    case "role":
      return scope.queryAllByRole(query.role, { name: query.name, exact: query.exact });
    case "labelText":
      return scope.queryAllByLabelText(query.text, { exact: query.exact });
    case "selector":
      return queryAllIn(page, findAllBySelector, [query.selector], root, query);
  }
}

/** Returns the matches of `candidate` inside `root` that pass its `where`, in page order. */
async function matches(
  page: Page,
  root: string | undefined,
  candidate: Candidate,
): Promise<string[]> {
  const found = await queryAll(page, root, candidate.query);
  const { where } = candidate;
  if (!where) return found;
  const passed = await Promise.all(
    found.map(
      (element): Promise<boolean> => page.evaluateOn(element, where, ...(candidate.args ?? [])),
    ),
  );
  return found.filter((_, at) => passed[at] === true);
}

/**
 * Searches for `locator`'s matches, inside `given` or its `within`. With no
 * matches, `missing` is the part that found nothing: the locator, or a
 * `within` it searches inside.
 */
async function search(
  page: Page,
  locator: Locator,
  given: string | undefined,
): Promise<{ matches: string[]; missing: Locator }> {
  let root = given;
  if (root === undefined && locator.within) {
    const outer = await search(page, locator.within, undefined);
    const element = outer.matches[locator.within.index ?? 0];
    if (element === undefined) {
      return { matches: [], missing: outer.matches.length > 0 ? locator.within : outer.missing };
    }
    root = element;
  }
  for (const candidate of locator.candidates) {
    const found = await matches(page, root, candidate);
    if (found.length > 0) return { matches: found, missing: locator };
  }
  return { matches: [], missing: locator };
}

/**
 * Returns every element `locator` finds: all the matches of its first
 * candidate that finds any, in page order. Empty when none does, or its
 * `within` element isn't on the page. Checks once, without waiting. Its
 * `index` doesn't apply. Finding nothing is recorded for `waitForValue`'s
 * error, and through it the failure report.
 */
export async function locateAll(
  page: Page,
  locator: Locator,
  { root }: LocateOptions = {},
): Promise<string[]> {
  const { matches: found, missing } = await search(page, locator, root);
  if (found.length === 0) recordMiss({ locator, notFound: missing.intent });
  return found;
}

/**
 * Returns the element `locator` finds: the match at its `index`, the first by
 * default, of its first candidate that finds any, as an `objectId`. Null when
 * none does, or it has fewer matches. Checks once, without waiting. Finding
 * nothing is recorded, as in `locateAll()`.
 */
export async function locate(
  page: Page,
  locator: Locator,
  { root }: LocateOptions = {},
): Promise<string | null> {
  const { matches: found, missing } = await search(page, locator, root);
  const element = found[locator.index ?? 0];
  if (element === undefined)
    recordMiss({ locator, notFound: (found.length > 0 ? locator : missing).intent });
  return element ?? null;
}
