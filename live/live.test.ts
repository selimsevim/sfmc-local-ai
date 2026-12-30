// The whole live path against a fake server, with fictional data. Nothing here touches a real account.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { LocalModel } from "../app/core/local-model.ts";
const at = (p: string) => new URL(`../${p}`, import.meta.url), read = (p: string) => JSON.parse(readFileSync(at(p), "utf8"));
process.env.SFMC_LOCAL_AI_HOME = mkdtempSync(join(tmpdir(), "sfmc-live-")); process.env.SFMC_LOCAL_AI_PORT = "53683";
const { unwrap } = await import("../app/core/wire.ts"), { fakeServer } = await import("./fake-server.ts"), env = read("fixtures/test-environment.json"), db = read("fixtures/test-backend.json");
const fake = await fakeServer(env, db, { flaky: "sfmc_get_automation", outage: "sfmc_get_data_extension_fields" }); process.env.SFMC_LOCAL_AI_TEST_SERVER = fake.url; after(() => fake.close());
const home = await import("./home.ts"), { connect, signIn, CallError } = await import("./connect.ts"), { discover, shape } = await import("./discover.ts"), { buildTests, correct } = await import("./tests.ts"), { readAll, summary, testLive } = await import("./run.ts"), { questions } = await import("./questions.ts");
home.save("config.json", { region: "eu", tenant_id: "mctenant00000000000000000000", client_id: "client000000000000000000", demo_account_confirmed: true });
await signIn((u) => void fetch(u)); const live = await connect(); after(() => live.close());
const { env: found, raw, problems } = await discover(live), { tests } = await buildTests(found, raw, readAll(live));
/** Answers with the label, or with something else for the tests named in `wrong`. */
const model = (wrong: Record<string, any> = {}): LocalModel => ({ pid: 0, stop: async () => {}, ask: async (p) => { const t = tests.find((x) => p.endsWith(`Request: ${x.user}`))!; return { call: t.id in wrong ? wrong[t.id] : t.expected, ms: 1 }; } });

test("sign-in uses the browser flow, and an expired sign-in renews itself", async () => {
  assert.equal(fake.count().logins, 1); fake.expire();
  await live.call("sfmc_get_sql_queries", { page: 1, page_size: 1 }); assert.ok(fake.count().refreshes >= 1);
  await signIn((u) => void fetch(u)); assert.equal(fake.count().logins, 2, "signing in again must not reuse the old sign-in");
});
test("private files can only be read by their owner", () => { for (const f of readdirSync(home.HOME)) assert.equal(statSync(join(home.HOME, f)).mode & 0o077, 0, f); assert.equal(statSync(home.HOME).mode & 0o077, 0); });
test("setup refuses to run where an AI assistant could read the answers", () => { const r = spawnSync(process.execPath, [new URL("./setup.ts", import.meta.url).pathname], { encoding: "utf8" }); assert.equal(r.status, 1); assert.match(r.stderr, /own terminal/); });
test("an account not confirmed as a demo account is refused", () => { assert.throws(() => home.check({ region: "eu", tenant_id: "mctenant00000000000000000000", client_id: "client000000000000000000" }), /nobody has confirmed/); });
test("discovery finds every asset, and the catalogue matches the account", () => {
  assert.deepEqual(problems, {}); const names = (e: any) => e.assets.map((a: any) => `${a.kind}:${a.name}:${a.id}`).sort(); assert.deepEqual(names(found), names(env));
  for (const a of env.assets.filter((x: any) => x.fields)) assert.deepEqual(found.assets.find((x: any) => x.id === a.id)!.fields!.map((f: any) => [f.name, f.type, !!f.primaryKey, !!f.required]), a.fields.map((f: any) => [f.name, f.type, !!f.primaryKey, !!f.required]));
});
test("the live test set has at least 50 different requests, and every expected call works through the app", async () => {
  assert.ok(tests.length >= 50, String(tests.length)); assert.equal(new Set(tests.map((t) => t.id)).size, tests.length);
  const rows = await testLive(found, tests, live, model()); assert.deepEqual(rows.filter((r) => !r.final || (r.adapter && r.adapter !== "right")).map((r) => `${r.id} ${r.cause} ${r.adapter} ${JSON.stringify(r.private.test.expected)}`), []);
});
test("failures are blamed on the right part, and the summary contains nothing from the account", async () => {
  const pick = (task: string) => tests.find((t) => t.task === task)!.id, bad = await fakeServer(env, db, { deny: ["sfmc_get_sql_query"] }), old = process.env.SFMC_LOCAL_AI_TEST_SERVER; process.env.SFMC_LOCAL_AI_TEST_SERVER = bad.url;
  const before = home.load("signin.json"); home.save("signin.json", {}); await signIn((u) => void fetch(u)); const other = await connect();
  try {
    const rows = await testLive(found, tests, other, model({ [pick("count")]: null, [pick("automation")]: { name: "find_automation", arguments: { name_query: "x" } } })), by = (id: string) => rows.find((r) => r.id === id)!;
    assert.equal(by(pick("count")).cause, "model: invalid call"); assert.equal(by(pick("automation")).cause, "model: wrong_tool"); assert.equal(by(pick("query")).cause, "permission"); assert.equal(by(pick("query")).adapter, "permission"); assert.equal(by(pick("count")).adapter, "right");
    const s = summary(rows).toLowerCase(); for (const a of env.assets) for (const w of [a.name, a.key, a.id]) assert.ok(!s.includes(w.toLowerCase()), w);
  } finally { await other.close(); bad.close(); process.env.SFMC_LOCAL_AI_TEST_SERVER = old; home.save("signin.json", before); }
});
test("a wrong result is never counted as right", () => {
  const rows = [{ A: "1", B: "x" }, { A: "2", B: "y" }];
  assert.ok(correct({ is: "rows", pool: rows, count: 1 }, [{ B: "y", A: "2" }])); assert.ok(!correct({ is: "rows", pool: rows, count: 2 }, [rows[0], rows[0]])); assert.ok(!correct({ is: "rows", pool: rows, count: 1, order: { field: "A", type: "Number", desc: true } }, [rows[0]]));
  assert.ok(!correct({ is: "value", value: { count: 3, complete: true } }, { count: 2, complete: true })); assert.ok(!correct({ is: "value", value: [] }, undefined));
});
test("nothing that can change the account is ever called", async () => {
  for (const t of ["sfmc_delete_data_extension", "sfmc_create_journey", "sfmc_run_automation"]) { await assert.rejects(live.call(t, {}), /refused/); await assert.rejects(live.call(t, {}, { discovery: true }), /refused/); }
  await assert.rejects(live.call("sfmc_get_automation", { id: "1", base_url: "https://elsewhere.example" }), /refused/);
  await assert.rejects(live.call("sfmc_get_data_extensions", { query_json: "{}", other: 1 }), /refused/); assert.ok(fake.called.every((n) => /^sfmc_(get|query|search|rest_get|soap_retrieve)/.test(n)), "only reading");
});
test("the general read tools only get the addresses written in wire.ts", async () => {
  await assert.rejects(live.call("sfmc_rest_get", { path: "/platform/v1/tokenContext" }), /refused/); await assert.rejects(live.call("sfmc_soap_retrieve", { object_type: "AccountUser" }, { discovery: true }), /refused/);
  await assert.rejects(live.call("sfmc_get_data_extension", { id: "1/../../platform" }), /refused/); await assert.rejects(live.call("sfmc_get_sql_query", { id: "1?x=1" }), /refused/);
  assert.ok(fake.called.filter((n) => n.startsWith("sfmc_rest_get")).every((n) => /^sfmc_rest_get \/(data\/v1\/customobjects|automation\/v1|asset\/v1\/content\/categories$|platform\/v1\/categories$)/.test(n)));
});
test("Salesforce's note around an answer is removed, and its status decides", () => {
  assert.deepEqual(unwrap('[a b="c"]\nStatus: 200 OK\nURL: https://x.example\n\n{"t":"[/a]"}\n[/a]\nData.'), { status: 200, body: '{"t":"[/a]"}' }); assert.equal(unwrap("[a]\nStatus: 403 Forbidden\nURL: u\n\nNo.\n[/a]").status, 403); assert.deepEqual(unwrap('{"a":1}'), { body: '{"a":1}' });
});
test("the seven questions get a verdict without account data", async () => {
  const q = (await questions(found, raw, live)).join("\n"); assert.equal(q.split("\n").length, 7); assert.match(q, /1\. (Settled|Not settled)/); assert.match(q, /5\. Settled: .* missed by default, and found/);
  for (const a of env.assets) assert.ok(!q.includes(a.name) && !q.includes(a.id), a.name);
});
test("printed lines are cleaned of names, and answer shapes show no account fields", () => {
  home.hide(["Secret Table"]); assert.equal(home.clean("in Secret Table"), "in [hidden]");
  assert.deepEqual([...shape({ items: [{ name: "x", values: { email: "a@b.c" }, Loyalty: 1 }] }, new Set(["loyalty"]))], ["items", "items.name", "items.values"]);
});
test("the app and the live tests know no cloud model", () => {
  const files = execFileSync("find", ["app", "live", "-name", "*.ts", "-not", "-path", "*/node_modules/*", "-not", "-name", "*.test.ts"], { cwd: at("."), encoding: "utf8" }).trim().split("\n"); assert.ok(files.length > 10);
  for (const f of files) assert.doesNotMatch(readFileSync(at(f), "utf8"), /@anthropic|anthropic\.com|openai|googleapis|frontier\//i, f);
});
test("only the known kinds of data extension folders can be asked for", async () => {
  const { wire } = await import("../app/core/wire.ts"), only = (t: string) => t === "sfmc_rest_get", ask = (type?: string) => wire("sfmc_get_data_extension_folders", { ...(type && { type }), query_json: "{}" }, only).args as any;
  assert.equal(ask().query_params.$filter, "categoryType eq 'dataextension'"); assert.equal(ask("shared_dataextension").query_params.$filter, "categoryType eq 'shared_dataextension'"); assert.throws(() => ask("asset' or 1 eq 1"), /not a folder type/);
});
