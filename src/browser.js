import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { connectToRunningBrowser } from "./cdp.js";
import Page from "./page/index.js";

const FIRST_TAB_TIMEOUT = 2_000;
const FIRST_TAB_POLL_INTERVAL = 50;
const QUIT_TIMEOUT = 5_000;
const QUIT_POLL_INTERVAL = 50;
/** The browser holds one of these in its user data directory while it runs. */
const LOCK_FILES = ["SingletonLock", "lockfile"];

class Browser {
  #browser;
  #userDataDir;
  /** The target IDs of the tabs that this object returned. */
  #tabs = new Set();

  /**
   * Stores the connection options. Call `connect()` to attach to the browser
   * you have open.
   *
   * @param {object} options
   * @param {"chrome" | "brave"} [options.browser="chrome"] Which browser to
   *   attach to.
   * @param {string} options.userDataDir The browser's user data directory,
   *   where it writes `DevToolsActivePort`.
   */
  constructor({ browser = "chrome", userDataDir }) {
    this.#browser = browser;
    this.#userDataDir = userDataDir;
    /** @type {import("./cdp.js").CDPConnection | undefined} */
    this.connection = undefined;
  }

  /**
   * Attaches to the browser you have open over CDP, so tabs open in your
   * current window with your logins. Allow remote debugging at
   * `chrome://inspect/#remote-debugging` (or `brave://…` in Brave) first.
   *
   * @returns {Promise<this>}
   */
  async connect() {
    if (this.connection) throw new Error("The browser is already connected.");

    this.connection = await connectToRunningBrowser(this.#browser, this.#userDataDir);
    return this;
  }

  /**
   * Disconnects from the browser. The browser and its tabs stay open; close the
   * tabs you opened with `page.close()`, or call `finish()` instead.
   */
  async close() {
    this.connection?.close();
    this.connection = undefined;
  }

  /**
   * Quits the browser with all its windows and tabs, including those that were
   * open before you connected, and disconnects from it. Waits up to 5 seconds
   * until the browser has quit, so that you can start it again right away.
   */
  async quit() {
    try {
      if (!this.connection) return;
      await this.connection.send("Browser.close");
      await this.#waitForExit();
    } finally {
      await this.close();
    }
  }

  /**
   * Closes the tabs that `newTab()` and `openTab()` returned, and ends the
   * connection. Also quits the browser, unless it shows another page, such as
   * one that a person opened. Empty new tabs don't count as pages.
   *
   * Use it instead of `close()` when your program is done with the browser.
   */
  async finish() {
    const connection = this.connection;
    if (!connection) return;

    try {
      for (const targetId of this.#tabs) {
        // The tab might be closed already.
        await connection.send("Target.closeTarget", { targetId }).catch(() => {});
      }
      // A closed tab can stay in the list for a moment, so leave out our own.
      const others = (await this.#listTabs()).filter(({ targetId }) => !this.#tabs.has(targetId));
      if (others.every(isNewTab)) await this.quit();
    } catch (error) {
      // If the connection is gone, the browser has quit, so nothing is left to do.
      if (connection.socket.readyState === WebSocket.OPEN) throw error;
    } finally {
      await this.close();
    }
  }

  /**
   * Opens a new, empty tab. It doesn't load a page: call `page.navigate()`
   * for that.
   *
   * @returns {Promise<Page>} The open tab.
   */
  async newTab() {
    if (!this.connection) throw new Error("Call connect() before newTab().");

    const { targetId } = await this.connection.send("Target.createTarget", {
      url: "about:blank",
    });
    try {
      return await this.#attach(targetId);
    } catch (error) {
      await this.connection?.send("Target.closeTarget", { targetId }).catch(() => {});
      throw error;
    }
  }

  /**
   * Returns the empty "New Tab" page that the browser shows when it starts, or
   * opens a new tab if there is none. So a browser that you started for one
   * task doesn't keep a second, empty tab.
   *
   * Two programs that use the same profile at the same time could get the same
   * tab. Use `newTab()` for that.
   *
   * @returns {Promise<Page>} The open tab.
   */
  async openTab() {
    if (!this.connection) throw new Error("Call connect() before openTab().");

    // The browser accepts connections before it shows its first tab.
    const deadline = Date.now() + FIRST_TAB_TIMEOUT;
    let tabs = await this.#listTabs();
    while (!tabs.length && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, FIRST_TAB_POLL_INTERVAL));
      tabs = await this.#listTabs();
    }
    const empty = tabs.find((tab) => isNewTab(tab) && !this.#tabs.has(tab.targetId));
    return empty ? this.#attach(empty.targetId) : this.newTab();
  }

  /** The browser answers `Browser.close` before it has quit. */
  async #waitForExit() {
    const isRunning = async () => {
      const locks = LOCK_FILES.map((name) => lstat(join(this.#userDataDir, name)));
      return (await Promise.allSettled(locks)).some(({ status }) => status === "fulfilled");
    };
    const deadline = Date.now() + QUIT_TIMEOUT;
    while (Date.now() < deadline && (await isRunning())) {
      await new Promise((resolve) => setTimeout(resolve, QUIT_POLL_INTERVAL));
    }
  }

  /**
   * @returns {Promise<{ targetId: string, type: string, url: string }[]>} All
   *   tabs of the browser, without its own parts, such as the address bar.
   */
  async #listTabs() {
    const { targetInfos } = await this.connection.send("Target.getTargets");
    return targetInfos.filter(({ type }) => type === "page");
  }

  /**
   * Prepares a tab for commands.
   *
   * @param {string} targetId The tab's target ID.
   * @returns {Promise<Page>}
   */
  async #attach(targetId) {
    const { sessionId } = await this.connection.send("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    // The tab sends its page events, such as "Leave site?" dialogs and file
    // choosers, only once this is on.
    await this.connection.send("Page.enable", {}, sessionId);
    // Chrome draws no frames for a tab in the background, and holds back its
    // answer to role queries, wheel events, and clicks until it does. With
    // this on, the tab counts as in front, so flows keep running while the
    // person uses another tab.
    await this.connection.send("Emulation.setFocusEmulationEnabled", { enabled: true }, sessionId);
    this.#tabs.add(targetId);
    return new Page(this.connection, targetId, sessionId);
  }
}

/** Whether a tab shows the browser's empty "New Tab" page. */
function isNewTab({ url }) {
  return /^chrome:\/\/(newtab|new-tab-page)\b/.test(url);
}

export default Browser;
