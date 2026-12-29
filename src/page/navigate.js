/** Opening an address in a tab that's already open, and checking which one it shows. */

// How long to keep trying when the page asks whether to leave. A page can
// ask while it holds unsaved changes.
const LEAVE_TIMEOUT = 20_000;
// The pause between tries.
const LEAVE_RETRY_DELAY = 1_000;

/**
 * Starts loading `url` in the tab. It doesn't wait for the page: wait for
 * what you need on it instead.
 *
 * When the page asks whether to leave, such as while it still sends a post,
 * stays and tries again until LEAVE_TIMEOUT. It never discards the page's
 * changes.
 *
 * @param {import("./Page.js").default} page
 * @param {string} url
 * @returns {Promise<void>}
 * @throws If the page can't be opened, or the current page still asks to
 *   stay after LEAVE_TIMEOUT.
 */
export async function navigate(page, url) {
  const deadline = Date.now() + LEAVE_TIMEOUT;
  for (;;) {
    const { asked, errorText } = await tryNavigate(page, url);
    if (!asked) {
      if (errorText) throw new Error(`Couldn't open ${url}: ${errorText}`);
      return;
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `${await siteName(page)} didn't let the tab leave the page. Nothing was discarded. Check the tab.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, LEAVE_RETRY_DELAY));
  }
}

/**
 * Whether the tab shows one of `urls` and the page has finished loading its
 * document. It compares the origin and the path, so a query, a trailing
 * slash, or an encoded character, such as `%C3%BC` for `ü`, makes no
 * difference. A check that fails while the page navigates counts as false.
 *
 * @param {import("./Page.js").default} page
 * @param {string[]} urls
 * @returns {Promise<boolean>}
 * @throws If the tab is closed.
 */
export async function isAt(page, urls) {
  let shown;
  try {
    shown = await page.evaluate(
      "({ url: location.href, loaded: document.readyState === 'complete' })",
    );
  } catch (error) {
    if (!(await page.isOpen())) throw error;
    return false;
  }
  return shown.loaded && urls.some((url) => place(url) === place(shown.url));
}

/** The origin and decoded path of an address, without a trailing slash. */
function place(url) {
  const { origin, pathname } = new URL(url);
  const path = pathname.replace(/\/+$/, "");
  try {
    return origin + decodeURIComponent(path);
  } catch {
    // Not valid encoding, such as `/100%`.
    return origin + path;
  }
}

/**
 * Starts loading `url` in the tab, once. When the page shows Chrome's "Leave
 * site?" dialog, answers it with Stay, so nothing that's still sending is
 * lost.
 *
 * @param {import("./Page.js").default} page
 * @param {string} url
 * @returns {Promise<{ asked: boolean, errorText?: string }>} Whether the page
 *   asked to stay, and the error Chrome gave, if any.
 */
async function tryNavigate(page, url) {
  let asked = false;
  // Page.navigate waits until the dialog is answered, so answer it here.
  const onDialog = ({ type }, sessionId) => {
    if (sessionId !== page.sessionId || type !== "beforeunload") return;
    asked = true;
    page.send("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
  };
  page.connection.on("Page.javascriptDialogOpening", onDialog);
  try {
    const { errorText } = await page.send("Page.navigate", { url });
    return { asked, errorText };
  } finally {
    page.connection.off("Page.javascriptDialogOpening", onDialog);
  }
}

/** The host of the page the tab shows, such as `www.example.com`, for error messages. */
async function siteName(page) {
  const address = await page.url().catch(() => "");
  return (URL.canParse(address) && new URL(address).host) || "The page";
}
