import { beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineFlow, type Page, toTools } from "../src/index.js";

// These flows don't use the page.
const page = {} as Page;

const greet = defineFlow({
  name: "greet",
  description: "Greets someone.",
  input: z.object({ name: z.string().default("you") }),
  run: async (_page, { name }, { report, commit }) => {
    report("greeting");
    return commit(async () => `Hello, ${name}`);
  },
});

const wait = defineFlow({
  name: "wait",
  description: "Waits.",
  run: (_page, _input, { sleep }) => sleep(60_000),
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

it("names each tool after its flow, with its description and input", () => {
  const tools = toTools(page, [greet, wait]);
  expect(Object.keys(tools)).toEqual(["greet", "wait"]);
  expect(tools.greet).toMatchObject({
    description: "Greets someone.",
    inputSchema: greet.definition.input,
  });
  expect(tools.wait?.inputSchema.parse({})).toEqual({});
});

it("runs the flow, and passes on reports and commits with the tool call's ID", async () => {
  const onReport = vi.fn();
  const onCommit = vi.fn();
  const tools = toTools(page, [greet], { onReport, onCommit });
  expect(await tools.greet?.execute({ name: "Ada" }, { toolCallId: "1" })).toBe("Hello, Ada");
  expect(onReport.mock.calls).toEqual([["1", "greeting"]]);
  expect(onCommit.mock.calls).toEqual([["1"]]);
});

it("gets the page again for each call", async () => {
  const getPage = vi.fn(async () => page);
  const tools = toTools(getPage, [greet]);
  await tools.greet?.execute({}, { toolCallId: "1" });
  await tools.greet?.execute({}, { toolCallId: "2" });
  expect(getPage).toHaveBeenCalledTimes(2);
});

it("stops the flow when the request is aborted", async () => {
  const controller = new AbortController();
  const tools = toTools(page, [wait]);
  const call = tools.wait?.execute({}, { toolCallId: "1", abortSignal: controller.signal });
  controller.abort(new Error("Stopped"));
  await expect(call).rejects.toThrow("Stopped");
});
