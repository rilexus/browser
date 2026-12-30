import { z } from "zod";
import type Page from "../page/index.js";
import type { Flow } from "./flow.js";

/** A flow as a tool, in the form that the AI SDK's `generateText` and `streamText` take. */
export interface FlowTool {
  description: string;
  inputSchema: z.ZodType<Record<string, unknown>>;
  execute: (
    input: Record<string, unknown>,
    options: { toolCallId: string; abortSignal?: AbortSignal | undefined },
  ) => Promise<unknown>;
}

export interface ToToolsOptions {
  /** Receives what a tool's flow passes to `report()`, with the ID of its tool call. */
  onReport?: ((toolCallId: string, data: unknown) => void) | undefined;
  /**
   * Called with the ID of the tool call right before its flow takes an action it can't take back.
   */
  onCommit?: ((toolCallId: string) => void) | undefined;
}

/**
 * Turns flows into AI SDK tools, by flow name. A flow without an `input` schema takes no
 * arguments. When the model's request is aborted, the running flow stops too.
 *
 * @param page The tab the flows run in, or a function that returns it. Pass a function when the tab
 *   can close, so each tool call can get a working one.
 */
export function toTools(
  page: Page | (() => Promise<Page>),
  // Flows have different input and output types, so accept any of them.
  // biome-ignore lint/suspicious/noExplicitAny: No other type accepts every flow.
  flows: readonly Flow<any, any>[],
  { onReport, onCommit }: ToToolsOptions = {},
): Record<string, FlowTool> {
  const getPage = typeof page === "function" ? page : async () => page;
  return Object.fromEntries(
    flows.map((flow): [string, FlowTool] => {
      const { name, description, input } = flow.definition;
      return [
        name,
        {
          description,
          inputSchema: input ?? z.object({}),
          execute: async (args, { abortSignal, toolCallId }) =>
            flow(await getPage(), args, {
              ...(abortSignal && { signal: abortSignal }),
              ...(onReport && { onReport: (data: unknown) => onReport(toolCallId, data) }),
              ...(onCommit && { onCommit: () => onCommit(toolCallId) }),
            }),
        },
      ];
    }),
  );
}
