import { readFileSync, writeFileSync } from "node:fs";
import { loadTests } from "./load.ts";
import { report } from "./report.ts";
import { route } from "./rules.ts";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const tests = loadTests();
const rows = await report("Keyword rules", JSON.parse(read("../fixtures/test-environment.json")), JSON.parse(read("../fixtures/test-backend.json")), tests, (t) => route(t.user, t.context), process.argv.includes("--misses"));
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6);
if (out) writeFileSync(out, rows.map((r) => JSON.stringify({ id: r.t.id, predicted: r.p, correct: r.g.correct, failure: r.g.failure, end_to_end: r.e2e })).join("\n") + "\n");
