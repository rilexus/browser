/** Reading a tab's address and content. */
import { evaluate } from "./evaluate.js";

/**
 * Returns the page's rendered HTML, including the doctype.
 *
 * @param {import("./Page.js").default} page
 * @returns {Promise<string>}
 */
export function content(page) {
  return readHtml(
    page,
    `(document.doctype ? new XMLSerializer().serializeToString(document.doctype) : "") + document.documentElement.outerHTML`,
  );
}

/**
 * Returns the page's current HTML, including the doctype and the content of
 * every open shadow root. Each shadow root appears as a
 * `<template shadowrootmode="open">` element inside its host, so a browser
 * that parses the HTML recreates it. Closed shadow roots are left out.
 *
 * @param {import("./Page.js").default} page
 * @returns {Promise<string>}
 */
export function html(page) {
  return readHtml(
    page,
    `(() => {
      const shadowRoots = [];
      const roots = [document];
      while (roots.length) {
        for (const element of roots.pop().querySelectorAll("*")) {
          if (element.shadowRoot) {
            shadowRoots.push(element.shadowRoot);
            roots.push(element.shadowRoot);
          }
        }
      }
      const doctype = document.doctype
        ? new XMLSerializer().serializeToString(document.doctype)
        : "";
      // getHTML returns only the inside of <html>, so add its tags back.
      const html = document.documentElement.cloneNode(false).outerHTML;
      const inner = document.documentElement.getHTML({ shadowRoots });
      return doctype + html.slice(0, -"</html>".length) + inner + "</html>";
    })()`,
  );
}

/** Runs `expression`, which returns HTML, and says so when it fails. */
async function readHtml(page, expression) {
  try {
    return await evaluate(page, expression);
  } catch (error) {
    throw new Error(`Failed to read the page HTML: ${error.message}`);
  }
}

/**
 * Returns the address of the document the tab currently shows. Includes
 * changes the page makes without reloading, such as with
 * `history.pushState`.
 *
 * @param {import("./Page.js").default} page
 * @returns {Promise<string>}
 */
export function url(page) {
  return evaluate(page, "location.href");
}
