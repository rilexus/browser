import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdir, rm, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import Browser from "./browser.js";

const LAUNCH_TIMEOUT = 20_000;
const LAUNCH_POLL_INTERVAL = 100;

export interface LaunchOptions {
  /** The browser's executable. Defaults to `CHROME_PATH`, then to where Chrome installs. */
  executablePath?: string;
  /**
   * The folder of the Chrome profile, created if needed. Chrome allows remote debugging only for a
   * profile other than your default one, so give each project its own.
   */
  profileDir: string;
  /** More command-line arguments for Chrome, such as `--headless=new`. Only for a new start. */
  args?: readonly string[];
}

/** Connects to the Chrome that runs with `profileDir`, and starts it first if needed. */
export async function openBrowser({
  profileDir,
  executablePath,
  args = [],
}: LaunchOptions): Promise<Browser> {
  try {
    return await new Browser({ userDataDir: profileDir }).connect();
  } catch (error) {
    if (!isConnectError(error)) throw error;
  }
  await launchChrome(executablePath ?? (await findChrome()), profileDir, args);
  return new Browser({ userDataDir: profileDir }).connect();
}

/**
 * Like `openBrowser()`, but starts Chrome without a window. If a Chrome already runs with
 * `profileDir`, this connects to it even if it has a window, so use a separate profile.
 */
export function openHeadlessBrowser({ args = [], ...options }: LaunchOptions): Promise<Browser> {
  return openBrowser({ ...options, args: ["--headless=new", ...args] });
}

/** Starts Chrome and waits until it writes its DevTools address. Chrome outlives this process. */
async function launchChrome(
  executablePath: string,
  profileDir: string,
  args: readonly string[],
): Promise<void> {
  await mkdir(profileDir, { recursive: true });
  const activePortFile = join(profileDir, "DevToolsActivePort");
  // Chrome leaves the file behind when it quits, so remove it to wait for the new one.
  await rm(activePortFile, { force: true });

  const child = spawn(
    executablePath,
    [
      `--user-data-dir=${profileDir}`,
      // 0 lets Chrome pick a free port.
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      ...args,
    ],
    { detached: true, stdio: "ignore" },
  );
  let spawnError: Error | undefined;
  child.once("error", (error) => {
    spawnError = error;
  });
  child.unref();

  const deadline = Date.now() + LAUNCH_TIMEOUT;
  while (Date.now() < deadline && !spawnError) {
    // Chrome creates the file before it writes to it.
    if (
      await stat(activePortFile).then(
        (file) => file.size > 0,
        () => false,
      )
    )
      return;
    await new Promise((resolve) => setTimeout(resolve, LAUNCH_POLL_INTERVAL));
  }
  throw new Error(`Couldn't start Chrome from ${executablePath}.`, { cause: spawnError });
}

async function findChrome(): Promise<string> {
  const macPath = "Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const windowsPath = join("Google", "Chrome", "Application", "chrome.exe");
  const { CHROME_PATH, PROGRAMFILES, LOCALAPPDATA } = process.env;
  const candidates = [
    CHROME_PATH,
    ...(process.platform === "win32"
      ? [PROGRAMFILES, process.env["PROGRAMFILES(X86)"], LOCALAPPDATA].map(
          (dir) => dir && join(dir, windowsPath),
        )
      : [`/${macPath}`, join(homedir(), macPath), "/usr/bin/google-chrome", "/usr/bin/chromium"]),
  ];
  for (const path of candidates) {
    if (path && (await isAccessible(path, constants.X_OK))) return path;
  }
  throw new Error("Couldn't find Chrome. Set CHROME_PATH to its executable.");
}

async function isAccessible(path: string, mode: number): Promise<boolean> {
  return access(path, mode).then(
    () => true,
    () => false,
  );
}

function isConnectError(error: unknown): boolean {
  const { code } = error as { code?: string };
  return code === "BROWSER_NOT_DEBUGGABLE" || code === "BROWSER_CONNECT_FAILED";
}
