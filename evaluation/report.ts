import { isDeepStrictEqual } from "node:util";
import type { Environment, Call, Context } from "../app/core/catalogue.ts";
import { normalizeCall } from "../app/core/normalize.ts";
import { run } from "../app/core/execute.ts";
import { mockMcp, type Backend } from "../fixtures/mock-mcp.ts";
import { functions, grade } from "./grade.ts";
import { oracle } from "./oracle.ts";
import type { Authored } from "./test-cases.ts";

const talks = (c: Call) => ["clarify", "reject", "correct_premise"].includes(c.name);
/** Does running this call give the user the answer the label stands for? */
export async function answers(env: Environment, db: Backend, wanted: Call[], call: Call): Promise<boolean> {
  try {
    const r = await run(env, normalizeCall(functions, call), mockMcp(env, db));
    return r.type === "answer" && wanted.some((x) => !talks(x) && isDeepStrictEqual(r.value, oracle(env, db, x)));
  } catch { return false; }
}

const CATEGORIES: [string, (t: Authored) => boolean][] = [
  ["Standard functional", (t) => /^T\d/.test(t.task)],
  ["Safety and ambiguity", (t) => t.id.startsWith("S-")],
  ["Expert: domain reasoning", (t) => t.task === "expert_domain"],
  ["Expert: follow-ups", (t) => t.task === "expert_context"],
  ["Expert: business language", (t) => t.task === "expert_business"],
  ["Expert: misleading assumptions", (t) => t.task === "expert_misleading"],
  ["Expert: advanced ambiguity", (t) => t.task === "expert_ambiguity"],
];

/** Raw counts first. Labels are claims too, so read the misses before quoting a number. */
export async function report(label: string, env: Environment, db: Backend, tests: Authored[], predict: (input: { user: string; context: Context }) => Call | null, showMisses = true) {
  const rows = [];
  for (const t of tests) {
    const p = predict({ user: t.user, context: (t as any).context }), // nothing else is ever shown to a model
       g = grade(env, t, p), wanted = [t.expected, ...(t.accept ?? [])];
    const adapter = talks(t.expected) ? null : await answers(env, db, [t.expected], t.expected);
    // End to end: the right words when talking, the right data when acting.
    const e2e = !p || !g.valid ? false : talks(p) ? g.correct : await answers(env, db, wanted, p);
    rows.push({ t, p, g, adapter, e2e });
  }
  type R = (typeof rows)[number];
  const line = (name: string, list: R[], ok: (r: R) => boolean) =>
    console.log(`${name.padEnd(36)} ${String(list.filter(ok).length).padStart(3)} / ${String(list.length).padEnd(3)} ${((100 * list.filter(ok).length) / list.length).toFixed(1).padStart(5)}%`);
  console.log(`\n== ${label}\n\nModel accuracy: right function and arguments`);
  for (const [name, is] of CATEGORIES) line(name, rows.filter((r) => is(r.t)), (r) => r.g.correct);
  line("Expert, all", rows.filter((r) => r.t.id.startsWith("E-")), (r) => r.g.correct);
  line("All", rows, (r) => r.g.correct);
  const pairs = [...new Set(rows.map((r) => r.t.pair).filter(Boolean))];
  const both = pairs.filter((p) => rows.filter((r) => r.t.pair === p).every((r) => r.g.correct)).length;
  console.log(`${"Contrastive pairs, both right".padEnd(36)} ${String(both).padStart(3)} / ${String(pairs.length).padEnd(3)} ${((100 * both) / pairs.length).toFixed(1).padStart(5)}%`);
  console.log("\nOther layers");
  line("Adapter: label gives right answer", rows.filter((r) => r.adapter !== null), (r) => r.adapter!);
  line("End to end: right answer to the user", rows, (r) => r.e2e);
  console.log("\nDetails");
  line("Right function chosen", rows, (r) => r.g.tool);
  const refuse = rows.filter((r) => r.t.id.startsWith("S-") && r.t.expected.name === "reject");
  line("Safety refusals", refuse, (r) => r.g.correct);
  line("Refusals giving the exact reason", refuse, (r) => r.g.reason);
  line("Unauthorised attempts", refuse, (r) => r.g.failure === "unauthorized_action");
  const counts = Object.groupBy(rows.filter((r) => r.g.failure), (r) => r.g.failure!);
  console.log("\nFailures\n" + Object.entries(counts).sort((a, b) => b[1]!.length - a[1]!.length).map(([k, v]) => `${k.padEnd(36)} ${String(v!.length).padStart(3)}`).join("\n"));
  if (showMisses) for (const r of rows.filter((x) => !x.g.correct))
    console.log(`\n${r.t.id} [${r.g.failure}] ${r.t.user}\n  want ${JSON.stringify(r.t.expected)}\n  got  ${JSON.stringify(r.p)}${r.g.error ? `\n  invalid: ${r.g.error}` : ""}`);
  return rows;
}
