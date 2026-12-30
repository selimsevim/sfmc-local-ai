// Puts dataset version 2 together: the old examples unchanged, the 247 reviewed ones, and 2,400 new ones.  node training/assemble-v2.ts
import { createHash } from "node:crypto"; import { readFileSync, writeFileSync } from "node:fs";
import { refused } from "./relabel.ts"; import { rng } from "./expand.ts";
const at = (p: string) => new URL(`../datasets/${p}`, import.meta.url), read = (p: string) => readFileSync(at(p), "utf8").trim().split("\n"), save = (p: string, l: string[]) => writeFileSync(at(p), l.join("\n") + "\n");
const SIZE: Record<string, number> = { operations: 900, unsupported: 450, similar: 400, "same sentence": 250, "follow-ups": 200, lookups: 200 };
const old = read("phase5/C.jsonl"), kept = old.filter((l) => !refused(JSON.parse(l))), changed = read("v2/relabelled.jsonl"), fresh: string[] = [], pool = read("v2/changes.clean.jsonl").map((l) => JSON.parse(l)), r = rng(99);
for (const [part, n] of Object.entries(SIZE)) { // every kind loses the same share; groups stay together as far as possible
  const l = pool.filter((x) => x.part === part), by = Object.groupBy(l, (x) => (x.group ?? x.kind) as string), share = n / l.length; let take: any[] = [];
  if (l[0].group) { for (const g of Object.values(by)) if (take.length + g!.length <= n) take.push(...g!); take.push(...l.filter((x) => !take.includes(x)).slice(0, n - take.length)); }
  else { for (const g of Object.values(by)) take.push(...g!.slice(0, Math.floor(g!.length * share))); take.push(...l.filter((x) => !take.includes(x)).slice(0, n - take.length)); }
  if (take.length !== n) throw new Error(`${part}: ${take.length} of ${n}`); fresh.push(...take.map((x) => JSON.stringify(x)));
}
if (kept.length !== 5753 || changed.length !== 247 || fresh.length !== 2400) throw new Error("wrong sizes");
const all = [...kept, ...changed, ...fresh].map((l) => [r.n(1e9), l] as const).sort((a, b) => a[0] - b[0]).map(([, l]) => l); save("v2/new-2400.jsonl", fresh); save("v2/train.jsonl", all);
save("v2/development.jsonl", read("v2/development.clean.jsonl"));
const files = ["phase5/C.jsonl", "training/train-3000.jsonl", "v2/new-2400.jsonl", "v2/relabelled.jsonl", "v2/train.jsonl", "v2/development.jsonl"]; writeFileSync(at("v2/SHA256SUMS"), files.map((f) => `${createHash("sha256").update(readFileSync(at(f))).digest("hex")}  datasets/${f}`).join("\n") + "\n");
console.log(`${all.length} examples`);
