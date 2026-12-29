/** Saving a file that a tab downloads. */
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

const DOWNLOAD_TIMEOUT = 60_000;
const CHECK_INTERVAL = 500;

/**
 * @typedef {object} DownloadOptions
 * @property {number} [timeout=60000] Milliseconds until the file must be
 *   complete.
 * @property {() => Promise<void>} [check] Runs repeatedly until the file is
 *   complete. Throw an error to give up early, such as when the site shows an
 *   error page.
 */

/**
 * Runs `start`, such as a click on a download button, and waits until the file
 * that it downloads is complete. The file keeps the name that the site gives
 * it, and replaces a file with the same name.
 *
 * Chrome has one download folder for all tabs of a profile, so don't download
 * anything else at the same time.
 *
 * @param {import("./Page.js").default} page
 * @param {string} directory The folder to save the file in, created if needed.
 * @param {() => Promise<void>} start
 * @param {DownloadOptions} [options]
 * @returns {Promise<string>} The file's absolute path.
 * @throws If no download starts or finishes in time, Chrome cancels it, or
 *   `start` or `check` throws.
 */
export async function download(page, directory, start, { timeout = DOWNLOAD_TIMEOUT, check } = {}) {
  const folder = resolve(directory);
  await mkdir(folder, { recursive: true });
  // Chrome can save its own background downloads here too, so keep them out of
  // `folder`.
  const temporary = await mkdtemp(join(folder, ".download-"));

  const { connection } = page;
  /** @type {PromiseWithResolvers<{ guid: string, name: string }>} */
  const finished = Promise.withResolvers();
  /** @type {{ guid: string, name: string } | undefined} */
  let current;
  /** @param {{ frameId: string, guid: string, suggestedFilename: string }} event */
  const onBegin = ({ frameId, guid, suggestedFilename }) => {
    // The ID of a tab's main frame is the tab's target ID.
    if (current || frameId !== page.targetId) return;
    current = { guid, name: basename(suggestedFilename) };
  };
  /** @param {{ guid: string, state: string }} event */
  const onProgress = ({ guid, state }) => {
    if (!current || guid !== current.guid) return;
    if (state === "completed") finished.resolve(current);
    if (state === "canceled") finished.reject(new Error("Chrome canceled the download."));
  };
  const timer = setTimeout(() => {
    const problem = current ? "didn't finish" : "didn't start";
    finished.reject(new Error(`The download ${problem} within ${timeout / 1000} s.`));
  }, timeout);
  let checking = false;
  const checks = setInterval(async () => {
    if (checking || !check) return;
    checking = true;
    await check().catch(finished.reject);
    checking = false;
  }, CHECK_INTERVAL);
  connection.on("Browser.downloadWillBegin", onBegin);
  connection.on("Browser.downloadProgress", onProgress);
  try {
    // Chrome names the file after the download's ID.
    await connection.send("Browser.setDownloadBehavior", {
      behavior: "allowAndName",
      downloadPath: temporary,
      eventsEnabled: true,
    });
    const [{ guid, name }] = await Promise.all([finished.promise, start()]);
    const path = join(folder, name);
    await rename(join(temporary, guid), path);
    return path;
  } finally {
    clearTimeout(timer);
    clearInterval(checks);
    connection.off("Browser.downloadWillBegin", onBegin);
    connection.off("Browser.downloadProgress", onProgress);
    await connection.send("Browser.setDownloadBehavior", { behavior: "default" }).catch(() => {});
    await rm(temporary, { recursive: true, force: true, maxRetries: 3 });
  }
}
