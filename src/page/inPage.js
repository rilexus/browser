// The functions in this file run inside the page, not in Node. `queryAll`
// in lookups.js sends their source to the page, so they can't use variables
// from Node, except `querySelectorAllDeep` and `keepInnermost`. Each
// `findAllBy` function takes the root to search first: the document, or the
// element of a `within()` scope.

/**
 * Returns every element matching `selector` inside `root` and in all open
 * shadow roots in it, at any depth. Closed shadow roots can't be searched.
 *
 * @param {string} selector
 * @param {Document | Element} [root=document]
 * @returns {Element[]}
 */
export function querySelectorAllDeep(selector, root = document) {
  const matches = [];
  const roots = [root];
  while (roots.length) {
    const next = roots.pop();
    matches.push(...next.querySelectorAll(selector));
    for (const element of next.querySelectorAll("*")) {
      if (element.shadowRoot) roots.push(element.shadowRoot);
    }
  }
  return matches;
}

/**
 * Removes elements that contain another element from `elements`, looking
 * through shadow roots too. When a text or placeholder matches, so do the
 * elements around it, and only the innermost one is wanted.
 *
 * @param {Element[]} elements
 * @returns {Element[]}
 */
export function keepInnermost(elements) {
  const ancestors = new Set();
  for (const element of elements) {
    // Unlike `parentElement`, this steps from a shadow root to its host.
    let node = element.parentNode ?? element.host;
    for (; node; node = node.parentNode ?? node.host) ancestors.add(node);
  }
  return elements.filter((element) => !ancestors.has(element));
}

/**
 * Returns every element whose `id` is exactly `id`, including inside shadow
 * DOM. Unlike `getElementById`, it doesn't stop at the first of several
 * duplicates.
 *
 * @param {Document | Element} root
 * @param {string} id
 * @returns {Element[]}
 */
export function findAllById(root, id) {
  return querySelectorAllDeep(`[id="${CSS.escape(id)}"]`, root);
}

/**
 * Returns every element whose `data-testid` is exactly `testId`, including
 * inside shadow DOM.
 *
 * @param {Document | Element} root
 * @param {string} testId
 * @returns {Element[]}
 */
export function findAllByTestId(root, testId) {
  return querySelectorAllDeep(`[data-testid="${CSS.escape(testId)}"]`, root);
}

/**
 * Returns every element that matches the CSS `selector`, including inside
 * shadow DOM. For a `Locator` candidate, such as one that finds an element by
 * a data attribute that has no role.
 *
 * @param {Document | Element} root
 * @param {string} selector
 * @returns {Element[]}
 */
export function findAllBySelector(root, selector) {
  return querySelectorAllDeep(selector, root);
}

/**
 * Returns the innermost visible elements, including inside shadow DOM, whose
 * on-screen text equals, or contains, `text`.
 *
 * @param {Document | Element} root
 * @param {string} text
 * @param {boolean} exact
 * @returns {Element[]}
 */
export function findAllByText(root, text, exact) {
  const normalize = (value) => value.replace(/\s+/g, " ").trim();
  // `innerText` matches the screen but needs layout, so first rule out
  // elements cheaply. Ignore case and whitespace, which `text-transform` and
  // block layout can change.
  const squash = (value) => value.replace(/\s+/g, "").toLowerCase();
  const wanted = normalize(text);
  const squashedWanted = squash(wanted);

  const matches = [];
  for (const element of querySelectorAllDeep("*", root)) {
    if (!squash(element.textContent).includes(squashedWanted)) continue;
    if (!element.checkVisibility()) continue;

    // SVG elements have no `innerText`.
    // biome-ignore lint/performance/useDomNodeTextContent: Only the text on screen counts.
    const shown = normalize(element.innerText ?? element.textContent);
    if (exact ? shown === wanted : shown.includes(wanted)) {
      matches.push(element);
    }
  }

  return keepInnermost(matches);
}

/**
 * Returns the elements, including inside shadow DOM, labeled with text that
 * equals, or contains, `text`: by a `<label>` around them or pointing at
 * them with `for`, by the elements their `aria-labelledby` names, or by
 * their `aria-label`. Hidden elements count, as in Testing Library, so it
 * finds a hidden `<input type="file">` behind a labeled button.
 *
 * @param {Document | Element} root
 * @param {string} text
 * @param {boolean} exact
 * @returns {Element[]}
 */
export function findAllByLabelText(root, text, exact) {
  const normalize = (value) => (value ?? "").replace(/\s+/g, " ").trim();
  const wanted = normalize(text);
  const matches = (label) => {
    const shown = normalize(label);
    return shown !== "" && (exact ? shown === wanted : shown.includes(wanted));
  };

  return querySelectorAllDeep("*", root).filter((element) => {
    if (matches(element.getAttribute("aria-label"))) return true;
    const labelledBy = element.getAttribute("aria-labelledby");
    if (labelledBy) {
      // The IDs name elements in the same document or shadow root.
      const scope = element.getRootNode();
      const label = labelledBy
        .split(/\s+/)
        .map((id) => scope.getElementById?.(id)?.textContent ?? "")
        .join(" ");
      if (matches(label)) return true;
    }
    // Only form fields, buttons, and the like have `labels`.
    return [...(element.labels ?? [])].some((label) => matches(label.textContent));
  });
}

/**
 * Returns the innermost visible elements, including inside shadow DOM, whose
 * `placeholder` equals, or contains, `text`.
 *
 * Components often copy their `placeholder` onto the field in their shadow
 * root, as in `<search-input placeholder="Search">` wrapping
 * `<textarea placeholder="Search">`. Only the field is returned.
 *
 * @param {Document | Element} root
 * @param {string} text
 * @param {boolean} exact
 * @returns {Element[]}
 */
export function findAllByPlaceholderText(root, text, exact) {
  const normalize = (value) => value.replace(/\s+/g, " ").trim();
  const wanted = normalize(text);

  const matches = querySelectorAllDeep("[placeholder]", root).filter((element) => {
    if (!element.checkVisibility()) return false;
    const placeholder = normalize(element.getAttribute("placeholder"));
    return exact ? placeholder === wanted : placeholder.includes(wanted);
  });

  return keepInnermost(matches);
}
