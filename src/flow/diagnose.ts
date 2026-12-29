/**
 * Sorting failed lookups: a lookup can fail because the site changed its
 * page, which a repair fixes, or because the page wasn't one the flow could
 * work on, such as a login page, which no repair fixes.
 */
import type { FailureSnapshot } from "./snapshot.js";

/** What a platform's pages look like when a flow can't work on them, as data. */
export interface PageRules {
  /** The platform, such as `Example`, for the diagnosis's reason. */
  platform: string;
  /** The origin every page of the platform has, such as `https://www.example.com`. */
  origin: string;
  /** The paths of the pages it shows when you're signed out, such as `/login`. A path's subpaths count too. */
  loginPaths: readonly string[];
  /** The paths of the pages it shows to check you or slow you down, such as `/challenge`. */
  checkpointPaths: readonly string[];
  /**
   * The interface languages the flows work in, as the start of the page's
   * `lang` attribute, such as `de`. Leave it out when the flows don't
   * depend on the language.
   */
  languages?: readonly string[];
}

/**
 * Why a lookup failed. Only `broken-lookup` means the site changed its page
 * and the lookup needs a repair. The others need the person to act, such as
 * to sign in, and no change to a lookup helps.
 */
export interface Diagnosis {
  kind:
    | "broken-lookup"
    | "off-site"
    | "checkpoint"
    | "signed-out"
    | "not-loaded"
    | "unsupported-language";
  /** Why, in a sentence, such as `Example showed its login page: the account is signed out.` */
  reason: string;
}

/** Whether `path`, such as `/login/next`, is one of `paths` or below one. */
function isUnder(path: string, paths: readonly string[]): boolean {
  const trimmed = path.replace(/\/+$/, "") || "/";
  return paths.some((candidate) => trimmed === candidate || trimmed.startsWith(`${candidate}/`));
}

/**
 * Sorts a failed lookup by the page it failed on, from its snapshot. Checks,
 * in order, that the tab was on one of the platforms in `rules`, not on a
 * checkpoint or login page, finished loading, and in a language the flows
 * work in. A lookup that failed on such a page is a `broken-lookup`.
 */
export function diagnoseFailure(
  snapshot: Pick<FailureSnapshot, "url" | "language" | "readyState">,
  rules: readonly PageRules[],
): Diagnosis {
  let url: URL | undefined;
  try {
    url = new URL(snapshot.url);
  } catch {
    // Not an address at all.
  }
  if (!url || (url.protocol !== "https:" && url.protocol !== "http:")) {
    const shown = snapshot.url.length > 60 ? `${snapshot.url.slice(0, 60)}…` : snapshot.url;
    return {
      kind: "off-site",
      reason: `The tab wasn't on a web page, but on ${JSON.stringify(shown)}.`,
    };
  }
  const site = rules.find((rule) => rule.origin === url.origin);
  if (!site) {
    return {
      kind: "off-site",
      reason: `The tab was on ${url.origin}, not on a platform the flows work on.`,
    };
  }
  if (isUnder(url.pathname, site.checkpointPaths)) {
    return {
      kind: "checkpoint",
      reason: `${site.platform} showed a checkpoint at ${url.pathname}: it wants the person to confirm their account or wait.`,
    };
  }
  if (isUnder(url.pathname, site.loginPaths)) {
    return {
      kind: "signed-out",
      reason: `${site.platform} showed its login page: the account is signed out.`,
    };
  }
  if (snapshot.readyState !== "complete") {
    return {
      kind: "not-loaded",
      reason: `The page hadn't finished loading: its state was ${JSON.stringify(snapshot.readyState)}.`,
    };
  }
  const primary = snapshot.language.toLowerCase().split(/[-_]/)[0] ?? "";
  if (site.languages && primary !== "" && !site.languages.includes(primary)) {
    return {
      kind: "unsupported-language",
      reason: `${site.platform} showed its interface in ${JSON.stringify(snapshot.language)}, which the flows don't work in.`,
    };
  }
  return {
    kind: "broken-lookup",
    reason: `The page was a loaded ${site.platform} page, so the lookup no longer matches it.`,
  };
}
