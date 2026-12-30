// Cuts the nested training sets and the larger validation set out of the checked candidates.
import { readFileSync, writeFileSync } from "node:fs";
const at = (p: string) => new URL(`../datasets/${p}`, import.meta.url), read = (p: string) => readFileSync(at(p), "utf8").trim().split("\n");
const hand = read("training/train-150.jsonl"), extra = read("candidates/train.clean.jsonl"), all = [...hand, ...extra];
if (all.length < 3000) throw new Error(`only ${all.length} examples`);
for (const n of [500, 1500, 3000]) writeFileSync(at(`training/train-${n}.jsonl`), all.slice(0, n).join("\n") + "\n");
writeFileSync(at("validation/validation-unseen.jsonl"), read("candidates/validation.clean.jsonl").slice(0, 300).join("\n") + "\n");
const share = (rows: any[], f: (x: any) => string) => Object.entries(Object.groupBy(rows, f)).map(([k, v]) => [k, v!.length] as const).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${((100 * n) / rows.length).toFixed(0)}%`).join(", ");
for (const n of [500, 1500, 3000]) { const rows = all.slice(0, n).map((l) => JSON.parse(l)), made = rows.filter((x) => x.style); console.log(`\ntrain-${n}\n  style (generated part): ${share(made, (x) => x.style)}\n  category: ${share(rows, (x) => x.category)}\n  distinct wordings ${new Set(made.map((x) => x.template)).size}, situations ${new Set(made.map((x) => x.intent)).size}`); }
