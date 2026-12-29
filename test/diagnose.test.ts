import { describe, expect, it } from "vitest";
import { diagnoseFailure, type PageRules } from "../src/index.js";

const rules: PageRules[] = [
  {
    platform: "Example",
    origin: "https://example.com",
    loginPaths: ["/login"],
    checkpointPaths: ["/challenge"],
    languages: ["de"],
  },
];

describe("diagnoseFailure", () => {
  it.each([
    ["broken-lookup", "https://example.com/search", "de-DE", "complete"],
    ["broken-lookup", "https://example.com/login-help", "", "complete"],
    ["signed-out", "https://example.com/login/next", "de", "complete"],
    ["checkpoint", "https://example.com/challenge/", "de", "loading"],
    ["not-loaded", "https://example.com/", "de", "interactive"],
    ["unsupported-language", "https://example.com/", "en", "complete"],
    ["off-site", "https://example.org/", "de", "complete"],
    ["off-site", "about:blank", "", "complete"],
  ])("returns %s for %s in %j, %s", (kind, url, language, readyState) => {
    expect(diagnoseFailure({ url, language, readyState }, rules).kind).toBe(kind);
  });
});
