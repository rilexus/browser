import type { Locator } from "../src/index.js";
// Checks that the probe resolves `.js` imports to TypeScript files.
import { FORM } from "./names.js";

const form: Locator = {
  intent: "the search form",
  candidates: [{ query: { by: "role", role: FORM, exact: true } }],
};

export const openDialog: Locator = {
  intent: "the open button",
  candidates: [{ query: { by: "role", role: "button", name: ["Open", "Öffnen"], exact: true } }],
  verify: {
    appears: {
      intent: "the dialog",
      candidates: [{ query: { by: "role", role: "dialog", name: "Neu", exact: true } }],
    },
  },
};

export const missing: Locator = {
  intent: "the missing button",
  within: form,
  candidates: [{ query: { by: "role", role: "button", name: "Fehlt", exact: true } }],
};

export const duplicate = (index: number): Locator => ({
  intent: `duplicate ${index}`,
  within: form,
  candidates: [{ query: { by: "role", role: "button", name: "Doppelt", exact: true } }],
  index,
});
