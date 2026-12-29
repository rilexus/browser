import { connectToRunningBrowser } from "./cdp.js";
import Page from "./page/index.js";

class Browser {
  #browser;
  #userDataDir;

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
   * tabs you opened with `page.close()`.
   */
  async close() {
    this.connection?.close();
    this.connection = undefined;
  }

  /**
   * Quits the browser with all its windows and tabs, including those that were
   * open before you connected, and disconnects from it.
   */
  async quit() {
    try {
      await this.connection?.send("Browser.close");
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
      await this.connection.send(
        "Emulation.setFocusEmulationEnabled",
        { enabled: true },
        sessionId,
      );
      return new Page(this.connection, targetId, sessionId);
    } catch (error) {
      await this.connection?.send("Target.closeTarget", { targetId }).catch(() => {});
      throw error;
    }
  }
}

export default Browser;
