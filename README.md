# @rilexus/browser

Automates a visible Chrome over the Chrome DevTools Protocol (CDP), without Puppeteer or Playwright. It gives you the following:

- **[Page queries](src/page/README.md):** Find elements by role, label, or text, with the query names that Testing Library uses, such as `findByRole`.
- **[Flows](src/flow/README.md):** Named sequences of steps with validated input, clear errors, and reports when a lookup fails.
- **[Locators](src/locate/README.md):** Several ways to find one element, as data.
- **[A Claude Code skill](#repair-broken-lookups-with-claude-code)** that repairs a lookup after a site changes its page.

## Requirements

- Node.js 22.12 or later
- Google Chrome on macOS, Windows, or Linux. For another Chromium browser, set `CHROME_PATH` to its executable.

## Install

The package installs from GitHub and builds itself during the installation.

With npm:

```sh
npm install github:rilexus/browser zod
```

With pnpm, first allow the package to run its build in your project's `package.json`:

```json
{
  "pnpm": {
    "onlyBuiltDependencies": ["@rilexus/browser"]
  }
}
```

Then install it:

```sh
pnpm add github:rilexus/browser zod
```

To pin a version, add a tag or a commit, such as `github:rilexus/browser#v0.1.0`.

## Usage

```ts
import { homedir } from "node:os";
import { join } from "node:path";
import { openBrowser } from "@rilexus/browser";

const browser = await openBrowser({ profileDir: join(homedir(), ".my-project", "chrome-profile") });
const page = await browser.openTab();

await page.navigate("https://www.example.com");
const link = await page.findByRole("link");
await page.click(link);

await browser.finish(); // Closes the tab, and quits Chrome if nothing else is open in it.
```

`openBrowser()` connects to the Chrome that uses `profileDir`, and starts it if needed. Chrome allows remote debugging only for a profile other than your default one, so give each project its own. The profile keeps cookies and logins between runs.

To run without a window, use `openHeadlessBrowser()` with the same options. Give it a separate `profileDir`, because it connects to a Chrome that already runs with the profile, even one with a window.

To open a tab, choose one of these methods:

- **`browser.openTab()`** uses the empty tab that Chrome shows when it starts. If there is none, it opens a new tab.
- **`browser.newTab()`** always opens a new tab. Use it if several programs share a profile at the same time.

To end your work with the browser, choose one of these methods:

- **`browser.finish()`** closes the tabs that you opened, and quits Chrome unless another page is open in it.
- **`browser.close()`** only disconnects. Chrome and your tabs stay open, even in a headless Chrome. Close single tabs with `page.close()`.
- **`browser.quit()`** quits Chrome with all its tabs, including those that you didn't open.

## Repair broken lookups with Claude Code

When a site changes its page, a flow can stop finding an element. The `repair-lookup` skill reads the flow's [failure report](src/flow/README.md#failure-reports), checks the live page without clicking anything, and changes the lookup.

1. In your project, call [`saveFailureReports()`](src/flow/README.md#failure-reports) before you run flows.
2. Copy the skill into your project:

   ```sh
   mkdir -p .claude/skills
   cp -R node_modules/@rilexus/browser/.claude/skills/repair-lookup .claude/skills/
   ```

3. When a flow fails, ask Claude Code to repair it, or run `/repair-lookup`.

## Develop

```sh
pnpm install
pnpm check
```

`pnpm check` runs lint, the type check, and the tests. The tests start a headless Chrome with a temporary profile, so they need Chrome but don't touch your own profiles.

The `Page` code is JavaScript with JSDoc types, and the rest is TypeScript. The build compiles both to `dist`, with type declarations.

## Release a new version

Commit your changes on `main`, then run the command with the part of the version to increase:

```sh
pnpm release patch # Or minor, or major.
```

The command stops if you have uncommitted changes, if `origin/main` has commits that you don't have, or if `pnpm check` fails. Otherwise, it updates the version in `package.json`, commits the change, adds a tag such as `v0.1.1`, and pushes the commit and the tag to GitHub.

Projects that pin a version keep it until you change the tag in their `package.json`.

## License

[MIT](LICENSE)
