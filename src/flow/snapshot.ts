/**
 * Snapshots of the page when a lookup fails: what was looked for, where the
 * tab was, and the part of the accessibility tree it searched, taken while
 * the page still shows the problem, and the hook that hears about the flows
 * that failed with one.
 */
import { ElementNotFoundError } from "../page/errors.js";
import type Page from "../page/index.js";

// Lines of the accessibility tree a snapshot keeps.
const MAX_TREE_LINES = 500;
// Characters of an element's name a line keeps.
const MAX_NAME_LENGTH = 80;
// Roles that add a line without saying anything about the page.
const SKIPPED_ROLES = new Set(["InlineTextBox", "LineBreak"]);
const UNNAMED_SKIPPED_ROLES = new Set(["generic", "none", "presentation", "StaticText"]);

/** The page when a lookup failed. */
export interface FailureSnapshot {
  /** The flows and steps that were running, such as ["create_post", "open the editor"]. */
  path: string[];
  /** What the lookup looked for, as `ElementNotFoundError.query` has it. */
  query: ElementNotFoundError["query"];
  /** How many elements matched: 0, or more than 1. */
  count: number;
  /** The tab's address. */
  url: string;
  /** The page's `lang` attribute, such as `de-DE`, or an empty string. */
  language: string;
  /** The page's `document.readyState`: `loading`, `interactive`, or `complete`. */
  readyState: string;
  /**
   * The accessibility tree of the element the lookup searched inside, or of
   * the whole page, one element a line, indented by depth, such as
   * `  button "Post"`. Empty when the tree couldn't be read.
   */
  tree: string;
}

interface AXNode {
  nodeId: string;
  ignored: boolean;
  role?: { value?: string };
  name?: { value?: string };
  childIds?: string[];
  backendDOMNodeId?: number;
}

// The snapshot of each failed lookup, so only the innermost step takes one.
const snapshots = new WeakMap<ElementNotFoundError, FailureSnapshot | null>();

/** Returns the first `ElementNotFoundError` in `error` and its causes. */
function lookupError(error: unknown): ElementNotFoundError | undefined {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (current instanceof ElementNotFoundError) return current;
  }
  return undefined;
}

/** Returns the snapshot taken for the lookup that `error` or one of its causes holds. */
export function snapshotOf(error: unknown): FailureSnapshot | undefined {
  const lookup = lookupError(error);
  return (lookup && snapshots.get(lookup)) ?? undefined;
}

/**
 * Takes a snapshot when `error` or one of its causes is an
 * `ElementNotFoundError` that has none yet. Never throws: a snapshot that
 * can't be taken is left out, so it can't hide the error itself.
 *
 * @param path The flows and steps that were running.
 * @param page The flow's tab, for an error that doesn't name its own, such
 *   as the one `waitForValue` throws.
 */
export async function captureSnapshot(
  error: unknown,
  path: string[],
  page: Page | undefined,
): Promise<void> {
  const lookup = lookupError(error);
  if (!lookup || snapshots.has(lookup)) return;
  // Mark it first, so a step around this one doesn't start another.
  snapshots.set(lookup, null);
  const tab = lookup.page ?? page;
  if (!tab) return;
  try {
    const [where, tree] = await Promise.all([
      location(tab),
      accessibilityTree(tab, lookup.root).catch(() => ""),
    ]);
    snapshots.set(lookup, {
      path,
      query: lookup.query,
      count: lookup.count,
      ...where,
      tree,
    });
  } catch {
    // The tab closed or navigated away: there's nothing left to see.
  }
}

/** Reads the tab's address, language, and whether it has loaded. */
function location(page: Page): Promise<{ url: string; language: string; readyState: string }> {
  // A page that starts to load has no root element yet.
  return page.evaluate(
    "({ url: location.href, language: document.documentElement?.lang ?? '', readyState: document.readyState })",
  );
}

/**
 * Returns the accessibility tree inside `root`, or of the whole page, as
 * indented lines. Leaves out ignored elements, unnamed wrappers, and text
 * that repeats its parent's name, and keeps their children one level up.
 * The repair-lookup skill's probe prints it too.
 */
export async function accessibilityTree(page: Page, root: string | undefined): Promise<string> {
  const { nodes }: { nodes: AXNode[] } = await page.send("Accessibility.getFullAXTree", {});
  if (nodes.length === 0) return "";
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));

  let start = nodes[0];
  if (root !== undefined) {
    // An element that's gone, after the page changed, falls back to the page.
    const backendNodeId = await page
      .send("DOM.describeNode", { objectId: root })
      .then(({ node }: { node: { backendNodeId: number } }) => node.backendNodeId)
      .catch(() => undefined);
    start = nodes.find((node) => node.backendDOMNodeId === backendNodeId) ?? start;
  }

  const lines: string[] = [];
  // `parentName` is the name of the closest element shown above `node`.
  const visit = (node: AXNode, depth: number, parentName: string): void => {
    if (lines.length >= MAX_TREE_LINES) return;
    const role = node.role?.value ?? "";
    const name = (node.name?.value ?? "").replace(/\s+/g, " ").trim();
    const shown =
      !node.ignored &&
      !SKIPPED_ROLES.has(role) &&
      !(name === "" && UNNAMED_SKIPPED_ROLES.has(role)) &&
      // A button's or link's text repeats its name.
      !(role === "StaticText" && name === parentName);
    if (shown) {
      const label = name.length > MAX_NAME_LENGTH ? `${name.slice(0, MAX_NAME_LENGTH)}…` : name;
      lines.push(`${"  ".repeat(depth)}${role}${label ? ` ${JSON.stringify(label)}` : ""}`);
    }
    for (const id of node.childIds ?? []) {
      const child = byId.get(id);
      if (child) visit(child, shown ? depth + 1 : depth, shown ? name : parentName);
    }
  };
  if (start) visit(start, 0, "");
  if (lines.length >= MAX_TREE_LINES) lines.push("…");
  return lines.join("\n");
}

/** A flow that failed because a lookup did, with its snapshot. */
export interface FlowFailure {
  /** The flow's name, such as `create_post`. */
  flow: string;
  /** The error the flow threw, with the chain of flows and steps in its message. */
  message: string;
  snapshot: FailureSnapshot;
}

const failureListeners = new Set<(failure: FlowFailure) => void>();

/**
 * Calls `listener` each time a flow fails because a lookup did, with the
 * snapshot of the page. Only for the outermost flow, so a flow inside another
 * one doesn't count its failure twice, and not when the flow was stopped.
 *
 * @returns A function that stops calling `listener`.
 */
export function onFlowFailure(listener: (failure: FlowFailure) => void): () => void {
  failureListeners.add(listener);
  return () => failureListeners.delete(listener);
}

/**
 * Passes the failure of the outermost flow `flow` to the listeners, when
 * `error` has a snapshot. A listener that throws doesn't change the flow's
 * error.
 */
export function reportFailure(flow: string, error: unknown): void {
  const snapshot = snapshotOf(error);
  if (!snapshot) return;
  const message = error instanceof Error ? error.message : String(error);
  for (const listener of failureListeners) {
    try {
      listener({ flow, message, snapshot });
    } catch (listenerError) {
      console.error("A flow failure listener failed:", listenerError);
    }
  }
}
