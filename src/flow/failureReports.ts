import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Diagnosis, diagnoseFailure, type PageRules } from "./diagnose.js";
import { type FailureSnapshot, type FlowFailure, onFlowFailure } from "./snapshot.js";

export interface FailureReportOptions {
  /** The folder to save the reports in, created if needed. Keep only reports in it. */
  dir: string;
  /** Each site's pages that no lookup works on, to tell them from a broken lookup. */
  rules: readonly PageRules[];
  /** The Chrome profile the flows use, so the repair-lookup skill can open the same one. */
  profileDir?: string;
  /** Your project's version. */
  version?: string;
  /** How many reports to keep. The oldest ones are deleted. Defaults to 50. */
  keep?: number;
}

/** What a report's file holds, as JSON. */
export interface FailureReport extends FailureSnapshot {
  /** When the flow failed, as an ISO time. */
  at: string;
  version: string | null;
  /** The outermost flow. */
  flow: string;
  message: string;
  diagnosis: Diagnosis;
  profileDir: string | null;
  rules: readonly PageRules[];
}

/**
 * Saves a report each time a flow fails because a lookup did. The reports hold content from the
 * page, so treat them as private.
 *
 * @returns A function that stops saving reports.
 */
export function saveFailureReports(options: FailureReportOptions): () => void {
  return onFlowFailure((failure) => {
    writeFailureReport(failure, options).catch((error: unknown) =>
      console.error("Couldn't save the failure report:", error),
    );
  });
}

/**
 * Saves one report, named after the time and the flow, and deletes the oldest ones past `keep`.
 *
 * @returns The report's path.
 */
export async function writeFailureReport(
  { flow, message, snapshot }: FlowFailure,
  { dir, rules, profileDir, version, keep = 50 }: FailureReportOptions,
): Promise<string> {
  const at = new Date().toISOString();
  const report: FailureReport = {
    at,
    version: version ?? null,
    flow,
    message,
    diagnosis: diagnoseFailure(snapshot, rules),
    ...snapshot,
    profileDir: profileDir ?? null,
    rules,
  };
  await mkdir(dir, { recursive: true });
  // Windows doesn't allow colons in file names.
  const time = at.replaceAll(":", "-");
  const file = join(dir, `${time}-${flow}.json`);
  await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);

  // Only this function's own files. The names start with the time, so they sort oldest first.
  const reports = (await readdir(dir))
    .filter((name) => /^\d{4}-\d{2}-\d{2}T[\d.-]+Z-.+\.json$/.test(name))
    .sort();
  const old = reports.slice(0, Math.max(reports.length - keep, 0));
  await Promise.all(old.map((name) => rm(join(dir, name), { force: true })));
  return file;
}
