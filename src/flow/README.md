# Flows

A flow is a named sequence of page actions with a [Zod](https://zod.dev) schema for its input. It checks its input, names the step that failed, can be stopped, and takes a snapshot of the page when a lookup fails.

## Define and run a flow

```ts
import { defineFlow } from "@rilexus/browser";
import { z } from "zod";

export const search = defineFlow({
  name: "search",
  description: "Searches the site and returns the titles of the results.",
  input: z.object({ query: z.string().trim().min(1) }),
  run: async (page, { query }, { step }) => {
    await step("open the page", () => page.navigate("https://www.example.com"));
    await step("search", async () => {
      await page.type(await page.findByRole("searchbox"), query);
      await page.click(await page.findByRole("button", { name: "Search" }));
    });
    return step("read the results", async () => {
      const titles = await page.findAllByRole("heading");
      return page.evaluateOnAll(titles, "(...all) => all.map((title) => title.textContent)");
    });
  },
});

const titles = await search(page, { query: "TypeScript" });
```

| Field         | Description                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------- |
| `name`        | Up to 64 letters, digits, underscores, and hyphens. It appears in logs, errors, and reports. |
| `description` | What the flow does, for people and AI models.                                                |
| `input`       | The schema for the input. Leave it out for a flow without input.                             |
| `output`      | The schema for what `run` returns. Optional.                                                 |
| `run`         | Does the work, with the page, the validated input, and the [context](#context).              |

When you call a flow, you can pass these options as the third argument:

| Option     | Description                                                |
| ---------- | ---------------------------------------------------------- |
| `signal`   | An `AbortSignal` that stops the flow.                      |
| `onReport` | Gets the progress that the flow passes to `report()`.      |
| `onCommit` | Runs right before an action that the flow can't take back. |

A flow that you call inside another flow shares the outer flow's options, unless you pass its own.

## Context

| Function          | Description                                                                                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| `step(label, fn)` | Runs `fn` as a named step. The label appears in the log, which goes to stderr, and in errors. You can nest steps. |
| `sleep(ms)`       | Waits. It rejects as soon as the flow is stopped.                                                                 |
| `report(data)`    | Passes progress to `onReport`.                                                                                    |
| `commit(fn)`      | Calls `onCommit`, then `fn`. Use it for an action that you can't undo, such as a click that sends a form.         |
| `signal`          | The flow's signal, for work that accepts one.                                                                     |

To wait for something that isn't a single query, use `waitForValue(lookup, timeout, what, sleep)`. It calls `lookup` every 250 ms until it returns something other than null.

## Give flows to a model

`toTools()` turns flows into tools for the [AI SDK](https://ai-sdk.dev). Each tool has its flow's name, description, and input schema:

```ts
import { toTools } from "@rilexus/browser";
import { generateText, stepCountIs } from "ai";

const { text } = await generateText({
  model,
  prompt: "Find pages about TypeScript.",
  tools: toTools(page, [search]),
  stopWhen: stepCountIs(5),
});
```

If the tab can close between calls, pass a function that returns a working page instead of `page`. When the request is aborted, the running flow stops too.

To follow the calls, pass `onReport(toolCallId, data)` or `onCommit(toolCallId)` in the third argument. They work like the [flow options](#define-and-run-a-flow) with the same names, and also get the ID of the tool call.

## Errors

A flow throws a `FlowError` if its input or output doesn't match the schema, a step fails, or its signal aborts. The message starts with the flows and steps that were running, such as `search > read the results: …`. `path` holds them as a list, and `cause` holds the original error.

A stopped or failed flow might already have run an action that you can't undo. To know for sure, use `commit()` and `onCommit`.

## Failure reports

When a lookup finds no element, or too many, the flow takes a snapshot: the page's address, language, loading state, and accessibility tree, and what the lookup searched for. To get it from an error, call `snapshotOf(error)`.

To save each snapshot as a JSON file, call `saveFailureReports()` once, before you run flows:

```ts
import { saveFailureReports } from "@rilexus/browser";

saveFailureReports({
  dir: "/path/to/failures",
  profileDir: "/path/to/chrome-profile",
  rules: [
    {
      platform: "Example",
      origin: "https://www.example.com",
      loginPaths: ["/login"],
      checkpointPaths: ["/blocked"],
      languages: ["en"],
    },
  ],
});
```

The `rules` tell a broken lookup from a page that no lookup works on, such as a login page. Each report includes this diagnosis. The function keeps the newest 50 reports, unless you set `keep`.

Reports hold content from the page, which can include personal data. Keep them out of version control.

To save failures some other way, use `onFlowFailure(listener)` and `diagnoseFailure(snapshot, rules)`. To repair a broken lookup, use the [`repair-lookup` skill](../../README.md#repair-broken-lookups-with-claude-code).
