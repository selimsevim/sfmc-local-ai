// Usage: node evaluation/leakage.ts datasets/training/train.jsonl [...]   Exits 1 if training data resembles the test set.
// Each line needs { user, context }. Compares sentences after names, numbers and quoted values are masked.
import { readFileSync, writeFileSync } from "node:fs";
import { norm, type Context } from "../app/core/catalogue.ts";
export interface Item { user: string; context: Context }

const names = (x: Item) => x.context.assets.flatMap((a) => [a.name, a.key]).filter(Boolean).map((s) => norm(s!));
function template(x: Item): Set<string> {
  let t = ` ${norm(x.user)} `;
  for (const n of names(x).sort((a, b) => b.length - a.length)) t = t.replaceAll(` ${n} `, " NAME ");
  return new Set(t.replace(/\S*\d\S*/g, "NUM").trim().split(/\s+/));
}
export function leaks(training: Item[], test: Item[], limit = 0.8): string[] {
  const known = new Set(test.flatMap(names)), masked = test.map((x) => ({ x, t: template(x) })), out: string[] = [];
  const shared = new Set(training.flatMap(names).filter((n) => known.has(n)));
  for (const n of shared) out.push(`shared asset name or key: ${n}`);
  for (const a of training) {
    const t = template(a);
    // Very short requests ("next page") are bound to coincide, so only an identical one counts.
    const hit = masked.find(({ x, t: u }) => norm(a.user) === norm(x.user) || (Math.min(t.size, u.size) >= 5 && t.intersection(u).size / t.union(u).size >= limit));
    if (hit) out.push(`too close: "${a.user}" ~ "${hit.x.user}"`);
  }
  return out;
}
/** Index of every training item that is too close to the test set. */
export const leaking = (training: Item[], test: Item[]) => { const known = new Set(test.flatMap(names)); return training.map((x, i) => (names(x).some((n) => known.has(n)) || leaks([x], test).length ? i : -1)).filter((i) => i >= 0); };
if (import.meta.main && process.argv[2] === "--drop") {
  // --drop IN OUT: writes IN without the items that are too close. It can only remove, never suggest.
  const read = (p: string | URL) => readFileSync(p, "utf8").trim().split("\n"), lines = read(process.argv[3]);
  const test = read(new URL("../datasets/testing/inputs.jsonl", import.meta.url)).map((l) => JSON.parse(l));
  const gone = new Set(leaking(lines.map((l) => JSON.parse(l)), test));
  writeFileSync(process.argv[4], lines.filter((_, i) => !gone.has(i)).join("\n") + "\n");
  console.log(`${process.argv[3]}: removed ${gone.size} of ${lines.length} as too close to the benchmark`);
} else if (import.meta.main) {
  const load = (p: string | URL) => readFileSync(p, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const found = leaks(process.argv.slice(2).flatMap(load), load(new URL("../datasets/testing/inputs.jsonl", import.meta.url)));
  console.log(found.length ? found.join("\n") : "no leakage found");
  process.exit(found.length ? 1 : 0);
}
