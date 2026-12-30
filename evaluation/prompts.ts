// node evaluation/prompts.ts OUT.jsonl: the benchmark requests as model prompts, without labels.
import { readFileSync, writeFileSync } from "node:fs";
import { renderPrompt } from "../app/core/prompt.ts";
const rows = readFileSync(new URL("../datasets/testing/inputs.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
writeFileSync(process.argv[2], rows.map((x) => JSON.stringify({ id: x.id, prompt: renderPrompt(x.user, x.context) })).join("\n") + "\n");
console.log(`${rows.length} prompts`);
