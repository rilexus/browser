import ByLabelText from "./byLabelText.js";

/**
 * Finds elements in a tab, in the forms Testing Library uses. `Page` has
 * these methods for the whole page, and `within(element)` returns them for
 * the inside of one element. Each returns CDP `objectId`s, which stop
 * working once the page navigates.
 *
 * What each form returns, as in Testing Library:
 *
 * | Form         | No match | 1 match | More than 1 | Waits |
 * | ------------ | -------- | ------- | ----------- | ----- |
 * | `getBy`      | throw    | return  | throw       | No    |
 * | `findBy`     | throw    | return  | throw       | Yes   |
 * | `queryBy`    | null     | return  | throw       | No    |
 * | `getAllBy`   | throw    | array   | array       | No    |
 * | `findAllBy`  | throw    | array   | array       | Yes   |
 * | `queryAllBy` | []       | array   | array       | No    |
 *
 * Every form returns a promise, since each lookup goes through CDP. "Waits"
 * means it retries until `timeout`, 10 seconds by default, with `retry`,
 * and throws then: `findBy` until exactly one element matches, `findAllBy`
 * until at least one does. The others check once. In `../lookups.js`, `only`,
 * `onlyOrNull`, and `some` turn the matches into each form's result, and
 * throw an `ElementNotFoundError` from `../errors.js`, which holds the query
 * as data. `findBy` and `findAllBy` keep it as the timeout error's `cause`.
 *
 * `ById`, `ByTestId`, `ByRole`, and `ByLabelText` have all six forms.
 * `ByRole` finds only elements the accessibility tree shows, and Chrome
 * leaves hidden elements out of it, so it has no `hidden` option.
 * `ByLabelText` finds hidden elements too, such as a hidden file input with
 * an `aria-label`. Not built yet, until a flow needs them:
 * - the forms other than `findBy…` for `ByText` and `ByPlaceholderText`.
 * - `ByAltText`, by an `<img>`'s `alt`.
 * - `ByTitle`, by a `title` attribute or an SVG `<title>`.
 * - `ByDisplayValue`, by a form field's current value.
 *
 * Each query has its own file in this folder, and its class extends the one
 * before: `base.js`, `byId.js`, `byTestId.js`, `byRole.js`, `byText.js`, and
 * `byLabelText.js`.
 * To add a query, add its `findAllBy` function to `inPage.js`, or a lookup to
 * `lookups.js`, put its forms in a new file whose class extends the last one,
 * and extend that class here.
 */
class Queries extends ByLabelText {
  /**
   * Returns these queries for the inside of `element`, such as the fields
   * of a dialog. The element itself doesn't count as a match.
   *
   * @param {string} element The element's `objectId`, from a query.
   * @returns {Queries}
   */
  within(element) {
    return new Queries(this._page, element);
  }
}

export default Queries;
