// node live/run.ts build                                   makes the live test set from the catalogue (run discover.ts first)
// node live/run.ts check                                   every expected call without the model, about 15 seconds
// node live/run.ts test LLAMA_SERVER MODEL.gguf [--gpu]    runs it. Prints counts and times only; full results stay in the local data folder.
import type { Asset, Environment } from "../app/core/catalogue.ts";
import { serverNow } from "../app/core/dates.ts";
import { run, type Mcp } from "../app/core/execute.ts";
import { startLocalModel } from "../app/core/local-model.ts";
import { ask } from "../app/core/pipeline.ts";
import { normalizeResponse, ShapeError } from "../app/core/responses.ts";
import { grade } from "../evaluation/grade.ts";
import { CallError, connect, type Live } from "./connect.ts";
import { load, log, main, Problem, save, say } from "./home.ts";
import { buildTests, correct, type LiveTest, type ReadAll } from "./tests.ts";

const LIMIT = 2000;
/** The whole table, unfiltered. Its own small reader, so that a mistake in responses.ts shows up as a difference. */
export const readAll = (live: Live): ReadAll => async (de: Asset) => {
  const rows: any[] = []; let total = Infinity;
  for (let page = 1; rows.length < total; page++) {
    let r: any; try { r = await live.call("sfmc_query_data_extension_rows", { key: de.key, page_size: 50, page }); } catch (e) { if (e instanceof CallError && e.kind === "permission") return null; throw e; } // not readable for this user
    total = r.count;
    if (typeof total !== "number" || total > LIMIT || !r.items?.length) break;
    for (const x of r.items) { const o = Object.fromEntries(Object.entries({ ...x.keys, ...x.values }).map(([k, v]) => [k.toLowerCase(), v])); rows.push(Object.fromEntries(de.fields!.map((f) => [f.name, String(o[f.name.toLowerCase()] ?? "")]))); }
  }
  return rows.length === total ? rows : null;
};
const why = (e: unknown) => (e instanceof CallError ? (e.kind === "permission" ? "permission" : e.kind === "service" ? "Salesforce" : "application") : "application");
export async function testLive(env: Environment, tests: LiveTest[], live: Live, model: Awaited<ReturnType<typeof startLocalModel>>) {
  const rows: any[] = [];
  const mcp: Mcp = async (tool, args) => normalizeResponse(env, tool, args, await live.call(tool, args));
  for (const t of tests) {
    const talk = t.truth.is === "talk"; let adapter: string | null = null;
    // 1. The expected call through the app: tests translation and Salesforce without the model.
    if (!talk) try { const r = await run(env, t.expected, mcp); adapter = r.type === "answer" && correct(t.truth, r.value) ? "right" : "application"; if (adapter !== "right") log(`${t.id}: app result differs`, { t, r }); } catch (e) { adapter = why(e); log(`${t.id}: expected call failed`, e); }
    // 2. The question through everything.
    const from = live.times.length, r = await ask(env, model, mcp, t.user, t.last_call), g = grade(env, t as any, r.predicted);
    const used = live.times.slice(from), sf = used.reduce((s, x) => s + x.ms, 0), final = talk ? g.correct : r.result?.type === "answer" && correct(t.truth, r.result.value);
    const a: any = t.expected.arguments, ref = a.de ?? a.asset ?? a.automation ?? a.query ?? a.journey, shown = !ref || r.context.assets.some((x) => x.name === ref || x.key === ref);
    // The first broken link gets the blame.
    const cause = final ? null : !shown ? "metadata search" : r.invalid ? "model: invalid call" : !g.correct ? `model: ${g.failure}` : r.error ? why(r.error) : "application";
    rows.push({ id: t.id, task: t.task, check: t.check, shown, tool: g.tool, valid: g.valid, model: g.correct, adapter, calls: used.length, calls_ok: used.filter((x) => x.ok).length, final, cause, ms: { model: r.ms.model, salesforce: sf, total: r.ms.total }, private: { test: t, predicted: r.predicted, result: r.result, text: r.text, error: String(r.error ?? "") } });
  }
  return rows;
}
export function summary(rows: any[]): string {
  const p = (l: any[], ok: (r: any) => boolean) => `${l.filter(ok).length} / ${l.length}${l.length ? ` (${((100 * l.filter(ok).length) / l.length).toFixed(1)}%)` : ""}`, act = rows.filter((r) => r.adapter !== null), right = rows.filter((r) => r.tool && r.valid);
  const q = (k: string, l = rows) => { const s = l.map((r) => r.ms[k]).sort((a, b) => a - b); return s.length ? `median ${(s[Math.floor(s.length / 2)] / 1000).toFixed(2)} s, P95 ${(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] / 1000).toFixed(2)} s` : "none"; };
  const calls = rows.reduce((s, r) => s + r.calls, 0), ok = rows.reduce((s, r) => s + r.calls_ok, 0), causes = Object.groupBy(rows.filter((r) => !r.final), (r) => r.cause);
  const table: [string, string][] = [["Needed asset shown to the model", p(rows, (r) => r.shown)], ["Model: call fully right", p(rows, (r) => r.model)], ["Model: right function", p(rows, (r) => r.tool)], ["Model: parameters right, given the right function", p(right, (r) => r.model)],
    ["MCP translation: the expected call gives the expected result", p(act, (r) => r.adapter === "right")], ["Salesforce calls that succeeded", `${ok} / ${calls}`], ["Final answer right", p(rows, (r) => r.final)],
    ["Time in total", q("total")], ["Time in the local model", q("model")], ["Time in Salesforce, where it was called", q("salesforce", rows.filter((r) => r.calls))]];
  return ["| Measure | Result |\n|---|---|", ...table.map(([a, b]) => `| ${a} | ${b} |`), "", "| Kind of request | Model right | Final answer right |\n|---|---|---|", ...Object.entries(Object.groupBy(rows, (r) => r.task)).map(([k, l]) => `| ${k} | ${p(l!, (r) => r.model)} | ${p(l!, (r) => r.final)} |`), "",
    `Why final answers were wrong: ${Object.entries(causes).map(([k, l]) => `${k} ${l!.length} [${l!.map((r) => r.id).join(" ")}]`).join("; ") || "none"}`,
    `Expected calls that did not give the expected result: ${Object.entries(Object.groupBy(act.filter((r) => r.adapter !== "right"), (r) => r.adapter)).map(([k, l]) => `${k} ${l!.length} [${l!.map((r) => r.id).join(" ")}]`).join("; ") || "none"}`,
    `Expected results come from: ${Object.entries(Object.groupBy(rows, (r) => r.check)).map(([k, l]) => `${k} ${l!.length}`).join(", ")}`].join("\n");
}
if (import.meta.main) await main(async () => {
  const [mode, server, file] = process.argv.slice(2).filter((x) => !x.startsWith("--")), env: Environment | undefined = load("catalogue.json");
  if (!env) throw new Problem("no catalogue yet. Run: node live/discover.ts");
  env.now = serverNow(); // the catalogue may be days old, "yesterday" may not
  if (mode === "build") {
    const live = await connect(), { tests, skipped } = await buildTests(env, load("raw.json"), readAll(live)); await live.close(); save("tests.json", tests);
    say(`${tests.length} live tests: ${Object.entries(Object.groupBy(tests, (t) => t.task)).map(([k, l]) => `${k} ${l!.length}`).join(", ")}`); say(`Not possible in this account: ${skipped.join("; ") || "none"}`);
    if (tests.length < 50) say("Fewer than 50. The account has too few assets of the kinds listed above.");
    console.log("Check a few expected results yourself in Marketing Cloud: they are in tests.json in the local data folder.");
  } else if (mode === "check") { // every expected call, without the model: quick, for example after a change of permissions
    const tests: LiveTest[] = (load("tests.json") ?? []).filter((t: LiveTest) => t.truth.is !== "talk"), live = await connect(), mcp: Mcp = async (tool, args) => normalizeResponse(env, tool, args, await live.call(tool, args)), got: Record<string, number> = {};
    const one = async (label: string, call: any, ok: (v: any) => boolean) => { let r: string; try { const x = await run(env, call, mcp); r = x.type === "answer" && ok(x.value) ? "right" : x.type === "answer" ? "different" : x.type; } catch (e) { r = why(e); log(`check ${label}`, e); } got[r] = (got[r] ?? 0) + 1; if (r !== "right") say(`${label}: ${r}`); };
    for (const t of tests) await one(t.id, t.expected, (v) => correct(t.truth, v));
    await one("subscriber status", { name: "subscriber_status", arguments: { by: "subscriber_key", value: "nobody-000000" } }, (v) => v === "NotFound");
    const ran = env.assets.find((a) => a.kind === "automation" && load("raw.json").detail[a.id]?.lastRunInstanceId); if (ran) await one("automation runs", { name: "get_automation", arguments: { automation: ran.key, include: "runs" } }, (v) => !!v.status);
    await live.close(); say(`Expected calls against Salesforce: ${Object.entries(got).map(([k, n]) => `${k} ${n}`).join(", ")}`);
  } else if (mode === "test" && server && file) {
    const tests: LiveTest[] | undefined = load("tests.json"); if (!tests) throw new Problem("no tests yet. Run: node live/run.ts build");
    const model = await startLocalModel(server, file, { gpu: process.argv.includes("--gpu") }), live = await connect();
    try { await model.ask("Today: 2026-01-01 Thursday\nAssets:\nRequest: hello"); const rows = await testLive(env, tests, live, model); save(`results-${new Date().toISOString().slice(0, 19).replaceAll(":", "")}.json`, rows); console.log(summary(rows)); } finally { await model.stop(); await live.close(); }
  } else throw new Problem("see the top of live/run.ts");
});
