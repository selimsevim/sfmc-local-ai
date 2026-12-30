// Writes the hand-written training, development and validation sets. Refuses anything that is not exactly right.
// Independence: this file and everything it imports must stay clear of evaluation/ and fixtures/ (checked in training/training.test.ts).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Ajv } from "ajv";
import { buildContext, type Call } from "../app/core/catalogue.ts";
import { PROMPT_VERSION, renderPrompt } from "../app/core/prompt.ts";
import { translate } from "../app/core/translate.ts";
import type { Scenario } from "./lib.ts";
import { books } from "./scenarios/books.ts";
import { development } from "./scenarios/development.ts";
import { energy } from "./scenarios/energy.ts";
import { ferry } from "./scenarios/ferry.ts";
import { gym } from "./scenarios/gym.ts";
import { hotel } from "./scenarios/hotel.ts";
import { validation } from "./scenarios/validation.ts";

const functions = JSON.parse(readFileSync(new URL("../model/functions.json", import.meta.url), "utf8"));
const ajv = new Ajv({ allErrors: true });
const valid = new Map<string, any>(functions.map((f: any) => [f.name, ajv.compile(f.parameters)]));
const talks = (c: Call) => ["clarify", "reject", "correct_premise"].includes(c.name);

const problems: string[] = [];
export function build({ env, examples }: Scenario, onProblem: (why: string) => void = (why) => { problems.push(why); }) {
  return examples.flatMap(([category, user, expected, x], i) => {
    const id = `${env.name}-${i + 1}`, context = buildContext(env, user, x?.last), shown = `${JSON.stringify(context)} ${user}`;
    let ok = true;
    const fail = (why: string) => { ok = false; onProblem(`${id} "${user}": ${why}`); };
    for (const c of [expected, ...(x?.accept ?? [])]) {
      if (!valid.get(c.name)?.(c.arguments)) fail(ajv.errorsText(valid.get(c.name)?.errors));
      if (!talks(c) && translate(env, c).type !== "plan") fail(`does not translate: ${JSON.stringify(translate(env, c))}`);
    }
    // The answer must be derivable: every name in the label is visible in the context or the request.
    const a = expected.arguments, names = [a.de, a.asset, a.automation, a.query, a.journey, a.field, a.order_by, a.distinct_field, ...(a.columns ?? []), ...(a.candidates ?? []), ...(a.conditions ?? []).map((c: any) => c.field)].filter(Boolean);
    for (const n of names) if (!shown.includes(n)) fail(`${n} is not visible to the model`);
    // Known values must be used exactly as listed.
    const de = env.assets.find((y) => y.kind === "data_extension" && (y.key === a.de || y.name === a.de));
    for (const c of a.conditions ?? []) { const v = de?.fields?.find((f) => f.name === c.field)?.values; if (v && !v.includes(c.value)) fail(`${c.value} is not a known value of ${c.field}`); }
    if (!ok) return [];
    return [{ id, category, user, context, prompt: renderPrompt(user, context), prompt_version: PROMPT_VERSION, expected, ...(x?.accept && { accept: x.accept }) }];
  });
}
/** Interleaves companies, so that every prefix of the file is a balanced mix. */
const interleave = <T,>(lists: T[][]) => Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => (i < l.length ? [l[i]] : []))).flat();

export const sets = {
  training: interleave([hotel, energy, books, gym, ferry].map(build)),
  development: build(development),
  validation: build(validation),
};
if (problems.length) throw new Error(`${problems.length} bad examples\n${problems.join("\n")}`);
if (import.meta.main) for (const [name, list] of Object.entries(sets)) {
  const file = { training: "training/train-150.jsonl", development: "development/development.jsonl", validation: "validation/validation.jsonl" }[name]!;
  mkdirSync(new URL(`../datasets/${name}/`, import.meta.url), { recursive: true });
  writeFileSync(new URL(`../datasets/${file}`, import.meta.url), list.map((x) => JSON.stringify(x)).join("\n") + "\n");
  const count = (key: (x: any) => string) => Object.entries(Object.groupBy(list, key)).map(([k, v]) => `${k} ${v!.length}`).join(", ");
  console.log(`\n${name}: ${list.length}\n  ${count((x) => x.category)}\n  ${count((x) => x.expected.name)}`);
}
