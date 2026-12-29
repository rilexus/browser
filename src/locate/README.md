# Locators

A `Locator` describes how to find an element as data. Use one instead of a [`Page` query](../page/README.md) when a site shows different versions of a page, or when you need more than one way to find an element.

```ts
import { clickAndVerify, type Locator, locate } from "@rilexus/browser";

const menuButton: Locator = {
  intent: "the menu button",
  within: {
    intent: "the page header",
    candidates: [{ query: { by: "role", role: "banner", exact: true } }],
  },
  candidates: [
    { query: { by: "role", role: "button", name: ["Menu", "Menü"], exact: true } },
    { query: { by: "testId", testId: "menu-button" } },
  ],
  verify: {
    appears: {
      intent: "the menu",
      candidates: [{ query: { by: "role", role: "menu", exact: true } }],
    },
  },
};

const button = await locate(page, menuButton);
if (button) await clickAndVerify(page, button, menuButton, { timeout: 5_000 });
```

| Field        | Description                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------ |
| `intent`     | What the element is for. It appears in errors and failure reports.                               |
| `within`     | Another locator, for the element to search inside. Optional.                                     |
| `candidates` | The ways to find the element. The first one that finds something wins.                           |
| `index`      | Which match `locate()` returns, counted from 0. The default is 0.                                |
| `verify`     | What a click on the element does: `{ appears: locator }` or `{ disappears: locator }`. Optional. |

A candidate has a `query` by `role`, `labelText`, `testId`, `id`, or `selector`. To filter its matches, add `where`: a function, as a string, that runs in the page with the match as `this`. Pass its arguments in `args`.

| Function                                              | Description                                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `locate(page, locator)`                               | Returns the element, or null. Doesn't wait.                                          |
| `locateAll(page, locator)`                            | Returns all matches of the first candidate that finds any. Doesn't wait.             |
| `clickAndVerify(page, element, locator, { timeout })` | Clicks the element, and throws a `VerifyError` if what `verify` says doesn't happen. |

To wait for an element, call `locate()` inside [`waitForValue()`](../flow/README.md#context). If it times out, its error lists the locators that found nothing.

Don't use `verify` for a click that you can't undo, such as one that publishes something. Such a click must never fail after it happened.
