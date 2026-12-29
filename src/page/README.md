# Page

`Page` is one browser tab. [`Page.js`](Page.js) holds the class, and [`queries/`](queries) holds the query methods that find elements in it.

## Query priority

Find an element the way a user or a screen reader would. Use the first query in this list that works:

| Priority | Find by                  | Query                           | Use it for                                                                    |
| -------- | ------------------------ | ------------------------------- | ----------------------------------------------------------------------------- |
| 1        | Role and accessible name | `ByRole`                        | Almost everything, such as buttons, text fields, checkboxes, and list options |
| 2        | Label text               | `ByLabelText`                   | Form fields that `ByRole` can't find, such as hidden ones                     |
| 3        | Placeholder text         | `ByPlaceholderText`             | Fields without a label                                                        |
| 4        | Text                     | `ByText`                        | Elements that aren't interactive, such as a `div`, `span`, or paragraph       |
| 5        | Display value            | None yet                        | Fields that you can only recognize by their current value                     |
| 6        | Alt text                 | None yet                        | Images that `ByRole` can't find                                               |
| 7        | Title                    | None yet                        | Last of the visible properties, because screen readers don't always read it   |
| 8        | Test ID                  | `ByTestId`                      | Elements whose role and text can't identify them, such as text that changes   |
| 9        | ID or CSS selector       | `ById`, or `evaluateElement(…)` | Last resort, because a site can change them without any visible change        |

Never use generated class names, such as `combobox_combobox__vAKuh`, or generated IDs, such as `_R_2539bsnpfipfiv5b_`. They can change with every release of the site.

### Accessible names

The accessible name comes from an element's content, `<label>`, `aria-label`, or `aria-labelledby`. `ByRole` also matches a field's placeholder.

- Names must match completely, including case. To match a part, pass `exact: false`.
- Names depend on the language. Copy them from the page, and don't translate them yourself. To match any of several names, such as one for each language, pass a list.
- To check roles and names, use the **Accessibility** pane in Chrome DevTools.

### Elements without a unique name

Before you use a test ID, narrow down where the element is:

- **Search inside another element:** `page.within(form).findByRole("button", { name: "Search" })`.
- **Use the order:** if a form has two date fields named "Day", use `findAllByRole` and take the first one for the start date.

## Query forms

Each query starts with a prefix that sets how many matches it accepts and whether it waits:

| Form         | No match    | One match | More than one | Waits |
| ------------ | ----------- | --------- | ------------- | ----- |
| `getBy`      | Throws      | Returns   | Throws        | No    |
| `findBy`     | Throws      | Returns   | Throws        | Yes   |
| `queryBy`    | `null`      | Returns   | Throws        | No    |
| `getAllBy`   | Throws      | Array     | Array         | No    |
| `findAllBy`  | Throws      | Array     | Array         | Yes   |
| `queryAllBy` | Empty array | Array     | Array         | No    |

`ByText` and `ByPlaceholderText` have only the `findBy` form.

- **By default, use `findBy`.** It waits up to 10 seconds for the element. To change that, pass `timeout`.
- **Inside `page.waitFor()`, use `getBy`.** `waitFor` already retries.
- **To check that something is gone, use `queryBy`.**

A query returns a reference to the element, not a live lookup. The reference stops working when the page replaces the element. If a page rebuilds its elements often, look an element up again right before you use it.

## Move the mouse

`page.moveMouseLikeAPerson(target)` moves the pointer along a slight curve that starts and stops slowly. A longer way takes longer, up to about a second. Use it to open a menu or a tooltip that appears on hover, or before a click:

```ts
const button = await page.findByRole("button", { name: "Menu" });
await page.moveMouseLikeAPerson(button);
await page.click(button);
```

The target is an element or a point in the viewport, such as `{ x: 200, y: 100 }`. The pointer stops near the element's center. It starts where the last move, click, or scroll left it.

`page.click()` on its own moves the pointer to the element at once.

## Scroll

To load more content on a page that adds it as you scroll, call `page.scrollLikeAPerson()`. It scrolls once with the mouse wheel, by a random distance: usually down by most of a screen, and sometimes back up a little. `pauseAfterScroll()` returns a random time to wait before the next scroll, in milliseconds.

In a [flow](../flow/README.md):

```ts
import { pauseAfterScroll } from "@rilexus/browser";

await step("scroll", () => page.scrollLikeAPerson());
await sleep(pauseAfterScroll());
```

To bring one element into view, use `page.scrollIntoView(element)`.

## Download a file

`page.download()` runs an action that starts a download, such as a click, and waits until the file is complete:

```ts
const button = await page.findByRole("button", { name: "Download" });
const path = await page.download("downloads", () => page.click(button));
```

It returns the file's absolute path. The file keeps the name that the site gives it, and replaces a file with the same name in the folder.

| Option    | Description                                                                                                      |
| --------- | ---------------------------------------------------------------------------------------------------------------- |
| `timeout` | Milliseconds until the file must be complete. The default is 60,000.                                             |
| `check`   | A function that runs repeatedly while you wait. Throw an error in it to give up early, such as on an error page. |

Chrome has one download folder for all tabs of a profile, so download one file at a time.

## Add a query

See the comment in [`queries/index.js`](queries/index.js).
