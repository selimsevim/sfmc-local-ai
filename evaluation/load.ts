import { readFileSync } from "node:fs";
import type { Context } from "../app/core/catalogue.ts";
import type { Authored } from "./test-cases.ts";
const lines = (name: string) => readFileSync(new URL(`../datasets/testing/${name}.jsonl`, import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
/** Joins inputs and labels by id, for grading only. */
export function loadTests(): (Authored & { context: Context })[] {
  const labels = new Map(lines("labels").map((l) => [l.id, l]));
  return lines("inputs").map((x) => ({ ...labels.get(x.id), ...x }));
}
