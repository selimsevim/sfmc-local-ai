// Attaches the context the app would supply and writes the JSONL that every model is run against.
// Every case carries the same 19 functions, so the choice of tools never hints at the answer.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { buildContext, type Environment } from "../app/core/catalogue.ts";
import { cases } from "./test-cases.ts";
import { expert } from "./expert-cases.ts";
const env: Environment = JSON.parse(readFileSync(new URL("../fixtures/test-environment.json", import.meta.url), "utf8"));
const all = [...cases, ...expert], lines = (l: object[]) => l.map((x) => JSON.stringify(x)).join("\n") + "\n";
// Two files, so that labels, pairs and reviewer notes cannot end up in a prompt by accident.
const inputs = lines(all.map((c) => ({ id: c.id, user: c.user, context: buildContext(env, c.user, c.last_call) })));
const labels = lines(all.map(({ user, ...label }) => ({ environment: env.name, ...label })));
writeFileSync(new URL("../datasets/testing/inputs.jsonl", import.meta.url), inputs);
writeFileSync(new URL("../datasets/testing/labels.jsonl", import.meta.url), labels);
const out = inputs + labels;
console.log(`${cases.length + expert.length} cases, sha256 ${createHash("sha256").update(out).digest("hex")} (frozen as benchmark v1.0: run npm run benchmark:verify)`);
