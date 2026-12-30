// Runs against a real, headless Chrome with a temporary profile.
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  Browser,
  clickAndVerify,
  defineFlow,
  type FailureReport,
  FlowError,
  locate,
  openBrowser,
  openHeadlessBrowser,
  type Page,
  type PageRules,
  saveFailureReports,
  snapshotOf,
  VerifyError,
  waitForValue,
} from "../src/index.js";
import { missing, openDialog } from "./locators.js";

let server: Server;
let origin: string;
let dir: string;
let browser: Browser;
let page: Page;

/** Runs the skill's probe from the package's root, against the built package. */
async function probe(...args: string[]): Promise<string> {
  const script = ".claude/skills/repair-lookup/scripts/probe.mjs";
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["--experimental-strip-types", "--no-warnings", script, "--wait", "300", ...args],
    { cwd: new URL("..", import.meta.url) },
  );
  return stdout;
}

beforeAll(async () => {
  const html = await readFile(new URL("./fixture.html", import.meta.url));
  server = createServer((_, response) => {
    response.setHeader("Content-Type", "text/html").end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  dir = await mkdtemp(join(tmpdir(), "browser-test-"));
  browser = await openHeadlessBrowser({ profileDir: join(dir, "profile") });
  page = await browser.newTab();
  vi.spyOn(console, "error").mockImplementation(() => {});
}, 30_000);

afterAll(async () => {
  await browser?.quit();
  server?.close();
  // Chrome can still write to its profile for a moment after it closes.
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

beforeEach(async () => {
  await page.navigate(`${origin}/form`);
  await page.waitFor(async () => {
    if (!(await page.isAt(`${origin}/form`))) throw new Error("The page is still loading.");
  });
});

describe("queries and input", () => {
  it("finds elements by role, label, placeholder, text, and test ID", async () => {
    const form = page.within(await page.findByRole("search"));
    const name = await form.findByRole("textbox", { name: "Name" });
    await page.type(name, "Müller & Söhne");
    expect(await page.evaluateOn(name, "function () { return this.value; }")).toBe(
      "Müller & Söhne",
    );
    expect(await page.findByPlaceholderText("Ort")).toBeTruthy();
    expect(await page.findByText("Nur Text")).toBeTruthy();
    expect(await page.queryByTestId("hidden")).toBeTruthy();
    const checkbox = await page.getByLabelText("Gruppe A");
    await page.click(checkbox);
    expect(await page.evaluateOn(checkbox, "function () { return this.checked; }")).toBe(true);
  });

  it("reports how many elements matched", async () => {
    expect(await page.queryByRole("button", { name: "Fehlt" })).toBeNull();
    await expect(page.getByRole("button", { name: "Doppelt" })).rejects.toMatchObject({ count: 2 });
  });
});

describe("moveMouseLikeAPerson", () => {
  interface Move {
    x: number;
    y: number;
    time: number;
  }
  const recordMoves = () =>
    page.evaluate(`void (() => {
      window.moves = [];
      window.presses = 0;
      addEventListener("mousemove", (e) => moves.push({ x: e.clientX, y: e.clientY, time: e.timeStamp }));
      addEventListener("mousedown", () => presses++);
    })()`);
  const takeMoves = () => page.evaluate<Move[]>("moves.splice(0)");

  it("follows a curve that starts and stops slowly", async () => {
    await page.moveMouseLikeAPerson({ x: 20, y: 20 });
    await recordMoves();
    // No overshoot, and a bend of 0.07 to one side.
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    await page.moveMouseLikeAPerson({ x: 420, y: 320 }).finally(() => random.mockRestore());

    const moves = await takeMoves();
    expect(moves.length).toBeGreaterThan(10);
    expect(moves.at(-1)).toMatchObject({ x: 420, y: 320 });
    // The straight line from start to end is 500 pixels long, at a slope of 3/4.
    const offLine = moves.map(({ x, y }) => Math.abs((x - 20) * 0.6 - (y - 20) * 0.8));
    expect(Math.max(...offLine)).toBeGreaterThan(10);
    expect(Math.max(...offLine)).toBeLessThan(60);

    const [first, last] = [moves[0], moves.at(-1)] as [Move, Move];
    const isMiddle = ({ time }: Move) => {
      const progress = (time - first.time) / (last.time - first.time);
      return progress > 0.25 && progress < 0.75;
    };
    const middle = moves.filter(isMiddle);
    const [from, to] = [middle[0], middle.at(-1)] as [Move, Move];
    // Half of the time covers most of the way.
    expect(Math.hypot(to.x - from.x, to.y - from.y)).toBeGreaterThan(300);
  });

  it("stops on the element without clicking, and goes on from there", async () => {
    await recordMoves();
    const button = await page.findByRole("button", { name: "Öffnen" });
    await page.moveMouseLikeAPerson(button);
    const end = (await takeMoves()).at(-1) as Move;
    const isInside = await page.evaluateOn(
      button,
      "function (x, y) { return document.elementFromPoint(x, y) === this; }",
      end.x,
      end.y,
    );
    expect(isInside).toBe(true);
    expect(await page.evaluate("presses")).toBe(0);

    await page.moveMouseLikeAPerson({ x: 500, y: 400 });
    const next = (await takeMoves())[0] as Move;
    expect(Math.hypot(next.x - end.x, next.y - end.y)).toBeLessThan(50);
  });

  it("rejects an element that isn't displayed", async () => {
    const hidden = await page.getByTestId("hidden");
    await expect(page.moveMouseLikeAPerson(hidden)).rejects.toThrow("isn't displayed");
  });
});

describe("scrollLikeAPerson", () => {
  it("scrolls down, and sometimes back up", async () => {
    await page.evaluate("void (document.body.style.height = '5000px')");
    const position = () => page.evaluate<number>("window.scrollY");
    const random = vi.spyOn(Math, "random");
    try {
      random.mockReturnValue(0.5);
      await page.scrollLikeAPerson();
      const expected = 0.75 * (await page.evaluate<number>("window.innerHeight"));
      await vi.waitFor(async () => expect(Math.abs((await position()) - expected)).toBeLessThan(5));

      random.mockReturnValue(0.1); // Below the chance of 0.12 to scroll up.
      await page.scrollLikeAPerson();
      await vi.waitFor(async () => expect(await position()).toBeLessThan(expected - 100));
    } finally {
      random.mockRestore();
    }
  });
});

describe("download", () => {
  it("saves the file under the site's name, and replaces an older one", async () => {
    const button = await page.findByRole("button", { name: "Herunterladen" });
    const folder = join(dir, "new", "folder");
    for (let run = 0; run < 2; run++) {
      const path = await page.download(folder, () => page.click(button));
      expect(path).toBe(join(folder, "Datei.XML"));
      expect(await readFile(path, "utf8")).toBe("<a>ü</a>");
    }
    expect(await readdir(folder)).toEqual(["Datei.XML"]);
  });

  it("fails when no download starts, and leaves nothing behind", async () => {
    const folder = join(dir, "empty");
    await expect(page.download(folder, async () => {}, { timeout: 200 })).rejects.toThrow(
      "The download didn't start within 0.2 s.",
    );
    expect(await readdir(folder)).toEqual([]);
  });

  it("gives up when the check fails", async () => {
    const check = () => Promise.reject(new Error("The site is down."));
    await expect(page.download(dir, async () => {}, { check })).rejects.toThrow("site is down");
  });

  it("passes on the error when the action fails", async () => {
    const start = () => Promise.reject(new Error("No click."));
    await expect(page.download(dir, start)).rejects.toThrow("No click.");
  });
});

describe("openBrowser", () => {
  it("starts Chrome without a window", async () => {
    const version = await browser.connection?.send("Browser.getVersion");
    expect(version?.userAgent).toContain("HeadlessChrome");
  });

  it("connects again to the Chrome that's already running", async () => {
    const second = await openBrowser({ profileDir: join(dir, "profile") });
    const version = (b: Browser) => b.connection?.send("SystemInfo.getProcessInfo");
    const pid = async (b: Browser) =>
      (await version(b)).processInfo.find(({ type }: { type: string }) => type === "browser").id;
    expect(await pid(second)).toBe(await pid(browser));
    await second.close();
  });

  it("quits Chrome", async () => {
    const profileDir = join(dir, "quit-profile");
    const other = await openHeadlessBrowser({ profileDir });
    await other.quit();
    expect(other.connection).toBeUndefined();
    await vi.waitFor(
      () => expect(new Browser({ userDataDir: profileDir }).connect()).rejects.toThrow(),
      { timeout: 5_000 },
    );
  });
});

describe("openTab and finish", () => {
  const start = (name: string) => openHeadlessBrowser({ profileDir: join(dir, name) });
  const tabs = async (b: Browser): Promise<{ targetId: string; url: string }[]> =>
    (await b.connection?.send("Target.getTargets"))?.targetInfos.filter(
      ({ type }: { type: string }) => type === "page",
    );
  const hasQuit = (name: string) =>
    vi.waitFor(
      () => expect(new Browser({ userDataDir: join(dir, name) }).connect()).rejects.toThrow(),
      { timeout: 5_000 },
    );

  it("uses the tab that Chrome starts with, and quits", async () => {
    const other = await start("first-tab");
    const tab = await other.openTab();
    expect(await tabs(other)).toHaveLength(1);
    await tab.navigate(`${origin}/form`);
    expect(await tab.findByRole("search")).toBeTruthy();

    // The first tab is taken now.
    const second = await other.openTab();
    expect(second.targetId).not.toBe(tab.targetId);
    expect(await tabs(other)).toHaveLength(2);

    await other.finish();
    expect(other.connection).toBeUndefined();
    await hasQuit("first-tab");
  });

  it("keeps Chrome open while it shows another page", async () => {
    const person = await start("other-page");
    const theirs = await person.openTab();
    await theirs.navigate(`${origin}/form`);
    await theirs.findByRole("search");

    const program = await start("other-page");
    const tab = await program.openTab();
    expect(tab.targetId).not.toBe(theirs.targetId);
    await program.finish();
    await vi.waitFor(async () =>
      expect((await tabs(person)).map(({ targetId }) => targetId)).toEqual([theirs.targetId]),
    );

    await person.finish();
    await hasQuit("other-page");
  });

  it("can start again right after it finishes", async () => {
    for (let run = 0; run < 3; run++) {
      const other = await start("again");
      await other.openTab();
      expect(await tabs(other)).toHaveLength(1);
      await other.finish();
    }
  });

  it("finishes without an error when Chrome has quit already", async () => {
    const other = await start("gone");
    await other.openTab();
    const person = await start("gone");
    await person.quit();
    await other.finish();
    expect(other.connection).toBeUndefined();
    await other.finish();
  });
});

describe("locators", () => {
  it("clicks and waits for the result", async () => {
    const button = await locate(page, openDialog);
    await clickAndVerify(page, button ?? "", openDialog, { timeout: 3_000 });
    expect(await page.queryByRole("dialog")).toBeTruthy();
  });

  it("fails when the click doesn't do what it should", async () => {
    const wrong = { ...openDialog, verify: { appears: missing } };
    const button = await locate(page, wrong);
    await expect(clickAndVerify(page, button ?? "", wrong, { timeout: 300 })).rejects.toThrow(
      VerifyError,
    );
  });
});

describe("flows", () => {
  const rules: PageRules[] = [
    { platform: "Fixture", origin: "", loginPaths: ["/login"], checkpointPaths: [] },
  ];
  const failing = defineFlow({
    name: "press_missing",
    description: "Looks for a button that isn't there.",
    input: z.object({ timeout: z.number() }),
    run: (tab, { timeout }, { step, sleep }) =>
      step("find the button", () =>
        waitForValue(() => locate(tab, missing), timeout, "the button", sleep),
      ),
  });

  it("validates the input", async () => {
    // @ts-expect-error The timeout must be a number.
    await expect(failing(page, { timeout: "x" })).rejects.toThrow(/Invalid input: timeout/);
  });

  it("takes a snapshot and saves a report when a lookup fails", async () => {
    const reports = join(dir, "failures");
    const stop = saveFailureReports({
      dir: reports,
      rules: rules.map((rule) => ({ ...rule, origin })),
      profileDir: "/profile",
      version: "1.2.3",
      keep: 1,
    });
    let file = "";
    for (let run = 0; run < 2; run++) {
      const error = await failing(page, { timeout: 0 }).catch((error: unknown) => error);
      expect(error).toBeInstanceOf(FlowError);
      expect(snapshotOf(error)?.tree).toContain('button "Öffnen"');
      // The second report replaces the first one.
      file = await vi.waitFor(async () => {
        const [first = "", ...others] = await readdir(reports);
        expect(others).toEqual([]);
        expect(first).toMatch(/-press_missing\.json$/);
        expect(first).not.toBe(file);
        return first;
      });
    }
    stop();

    const report: FailureReport = JSON.parse(await readFile(join(reports, file), "utf8"));
    expect(report).toMatchObject({
      flow: "press_missing",
      version: "1.2.3",
      profileDir: "/profile",
      path: ["press_missing", "find the button"],
      language: "de",
      url: `${origin}/form`,
      diagnosis: { kind: "broken-lookup" },
      query: { by: "helper", misses: [{ notFound: "the missing button" }] },
    });

    const output = await probe("--report", join(reports, file), "--profile", join(dir, "profile"));
    expect(output).toContain("Page now: broken-lookup.");
    expect(output).toContain("report lookup 0: the missing button\nFinds nothing.");
  });

  it("stops when its signal aborts", async () => {
    const signal = AbortSignal.timeout(100);
    await expect(failing(page, { timeout: 5_000 }, { signal })).rejects.toThrow(/timeout|abort/i);
  });
});

describe("the repair-lookup probe", () => {
  it("runs locators from a TypeScript module, without clicking", async () => {
    const output = await probe(
      ...["--url", `${origin}/form`, "--profile", join(dir, "profile")],
      ...["--module", "test/locators.ts", "--locator", "openDialog", "--locator", "duplicate"],
      ...["--args", "[1]", "--query", '{"by":"testId","testId":"hidden"}', "--tree"],
    );
    expect(output).toMatch(/the open button\nFinds 1\..*\n {2}→ 0: <button .*id="open"> "Öffnen"/);
    expect(output).toContain("duplicate 1\nFinds 2. locate() returns match 1.");
    expect(output).toContain("matches 1\n\n## openDialog");
    expect(output).toContain('button "Öffnen"');
    expect(output).not.toContain('dialog "Neu"');
  });
});
