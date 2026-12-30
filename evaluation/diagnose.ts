// Prompts for the baseline check, from the 30 development examples. Never from the benchmark.
import { readFileSync, writeFileSync } from "node:fs";
import { renderPrompt } from "../app/core/prompt.ts";
import { development } from "../training/scenarios/development.ts";
const rows = readFileSync(new URL("../datasets/development/development.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const all = development.env.assets.map((a: any) => ({ kind: a.kind, name: a.name, ...(a.key && { key: a.key }), ...(a.fields && { fields: a.fields.map((f: any) => `${f.name}:${f.type}`) }) }));
const make: Record<string, (x: any) => object> = {
  "1-single-tool": (x) => ({ prompt: x.user, tools: [x.expected.name] }),
  "2-single-tool-with-assets": (x) => ({ prompt: x.prompt, tools: [x.expected.name] }),
  "3-all-tools-no-assets": (x) => ({ prompt: x.user }),
  "4-all-tools-with-assets": (x) => ({ prompt: x.prompt }),
  "5-all-tools-whole-company": (x) => ({ prompt: renderPrompt(x.user, { ...x.context, assets: all }) }),
};
for (const [k, f] of Object.entries(make)) writeFileSync(`${process.argv[2]}/${k}.jsonl`, rows.map((x) => JSON.stringify({ id: x.id, ...f(x) })).join("\n") + "\n");
console.log(Object.keys(make).join(" "), "assets in company:", all.length);
