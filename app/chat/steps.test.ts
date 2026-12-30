// Model version 3: a request with several parts becomes one form after the other. Made-up account, scripted model.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")), home = mkdtempSync(join(tmpdir(), "sfmc-steps-")); process.env.SFMC_LOCAL_AI_HOME = home; process.env.SFMC_LOCAL_AI_PORT = "53694"; delete process.env.SFMC_CHECKS;
const { fakeServer } = await import("../../live/fake-server.ts"), acc = read("fixtures/test-environment.json"), db = read("fixtures/test-backend.json");
acc.folders.push({ tree: "data_extension", name: "Data Extensions", id: "900", parent: "0" }, { tree: "data_extension", name: "North", id: "901", parent: "900" }); acc.activityFolders = [{ tree: "sql_query", name: "Query", id: "920", parent: "0" }, { tree: "automation", name: "my automations", id: "930", parent: "0" }];
const fake = await fakeServer(acc, db); process.env.SFMC_LOCAL_AI_TEST_SERVER = fake.url;
const { save } = await import("../../live/home.ts"), { signIn } = await import("../../live/connect.ts"), { start } = await import("./server.ts"), { where } = await import("../core/steps.ts");
save("config.json", { region: "eu", tenant_id: "mctenant00000000000000000000", client_id: "client000000000000000000", demo_account_confirmed: true }); await signIn((u) => void fetch(u));
let next: any = null; const seen: string[] = [], model = async () => ({ pid: 0, stop: async () => {}, ask: async (p: string, tools?: any[], most?: number) => { if (/Request: hello$/.test(p)) return { call: null, ms: 1 }; assert.ok(tools!.find((f) => f.name === "propose_change").parameters.properties.reads_from); assert.equal(most, 1000); seen.push(p); return { call: next.length === 1 ? next[0] : null, ms: 5, ...(next.length > 1 && { calls: next }) }; } });
const app = await start({ mode: "builder", modelId: "v3", model, exportDir: join(home, "export"), waits: [0, 5, 5] }); after(async () => { await app.close(); fake.close(); });
const api = async (path: string, body?: unknown) => (await (await fetch(app.url + path, { method: body ? "POST" : "GET", headers: { "x-sfmc-local-ai": "1" }, ...(body !== undefined && { body: JSON.stringify(body) }) })).json()) as any;
for (let i = 0; i < 100 && (await api("/api/state")).salesforce !== "connected"; i++) await new Promise((r) => setTimeout(r, 50));
const DE = "data_extension", Q = "sql_query", CM = "Customer Master", want = (x: object) => ({ name: "propose_change", arguments: x }), make = (asset_type: string, x: object = {}) => want({ operation: "create", asset_type, ...x }), ask = async (text: string, calls: any[], conversation?: string) => { next = calls; return (await api("/api/ask", { text, conversation })) as any; };
const go = async (turn: any, x: object = {}) => { const d = turn.view.draft, r = await api("/api/change", { id: turn.id, step: 1, draft: { ...d, folder: d.folder ?? { data_extension: "901", sql_query: "920", automation: "930", folder: "900" }[d.what as string], ...(d.what === Q && { update: d.update ?? "overwrite" }), ...x } }); assert.deepEqual(r.problems, []); assert.equal(r.turn.view.state, "done", r.turn.view.text); return r; };
const wrote = () => fake.called.filter((t: string) => /create|delete/.test(t)).length;

test("two queries with two targets and an automation: overview, then five forms, each linked to the right one", async () => {
  const n = wrote(), { turn } = await ask("I'd like two queries, a target for each, and one automation", [make(DE), make(DE), make(Q, { target: "step 1" }), make(Q, { target: "step 2" }), make("automation", { queries: ["step 3", "step 4"] })]);
  assert.equal(turn.view.plan.length, 5); assert.match(turn.view.plan[3], /fills step 2/); assert.match(turn.view.plan[4], /runs step 3, then step 4/); assert.match(turn.view.text, /^Step 1 of 5/); assert.equal(wrote(), n);
  const fields = [{ name: "Id", type: "Text", length: 20, primaryKey: true }], sql = "SELECT [Email] AS [Id] FROM [Web Leads]"; let r = await go(turn, { name: "T One", fields }); r = await go(r.next, { name: "T Two", fields }); assert.equal(r.next.view.draft.target, "T One"); assert.equal(r.next.view.at, 3);
  r = await go(r.next, { name: "Q One", sql }); assert.equal(r.next.view.draft.target, "T Two"); r = await go(r.next, { name: "Q Two", sql }); assert.deepEqual(r.next.view.draft.queries.map((q: any) => q.name), ["Q One", "Q Two"]); r = await go(r.next, { name: "A One" }); assert.equal(r.next, undefined); assert.equal(wrote(), n + 5);
});
test("a new target gets the fields of what the query reads, and the conditions become the WHERE", async () => {
  const { turn } = await ask(`put the ${CM} people from SE in a new table Swedes`, [make(DE, { name: "Swedes" }), make(Q, { target: "step 1", reads_from: CM, conditions: [{ field: "Country", op: "eq", value: "SE" }] })]);
  assert.ok(turn.view.draft.fields.some((f: any) => f.name === "Country")); assert.match(turn.view.notes.join(" "), /You named no fields/); assert.match(turn.view.plan[1], /from Customer Master where Country is SE into step 1/);
  const r = await go(turn, { fields: turn.view.draft.fields.filter((f: any) => f.name !== "FirstName") }), q = r.next.view; assert.equal(q.draft.target, "Swedes"); assert.match(q.draft.sql, /FROM \[Customer Master\]\nWHERE \[Country\] = 'SE'$/); assert.ok(!q.draft.sql.includes("[FirstName]")); assert.match(q.notes.join(" "), /left out: FirstName/);
});
test("a skipped step is not forgotten by the ones that need it", async () => {
  const { turn } = await ask("a table, a query for it and an automation", [make(DE), make(Q, { target: "step 1", reads_from: CM }), make("automation", { queries: ["step 2"] })]), skip = async (t: any) => (await api("/api/change", { id: t.id, cancel: "skip" })).next;
  const q = await skip(turn); assert.equal(q.view.draft.target, undefined); assert.match(q.view.notes.join(" "), /Step 1 was skipped/); const a = await skip(q); assert.deepEqual(a.view.draft.queries, []); assert.match(a.view.notes.join(" "), /query of step 2 was skipped/);
});
test("a copy without a word about rows is one form; with rows a query follows", async () => {
  const one = (await ask(`twin of ${CM} as Twin A`, [want({ operation: "copy", asset_type: DE, source: CM, name: "Twin A" })])).turn; assert.equal(one.view.plan, undefined); assert.equal(one.view.more, undefined); assert.match(one.view.notes.join(" "), /rows are not copied/);
  const two = (await ask(`twin of ${CM} as Twin B, filled, plus Shoe Size`, [want({ operation: "copy", asset_type: DE, source: CM, name: "Twin B", with_rows: true, fields: ["Shoe Size"] })])).turn; assert.equal(two.view.plan.length, 2); assert.ok(two.view.draft.fields.some((f: any) => f.name === "Shoe Size")); assert.ok(!/are not copied/.test(two.view.notes.join(" ")));
  const q = (await go(two)).next.view.draft; assert.equal(q.target, "Twin B"); assert.match(q.sql, /FROM \[Customer Master\]$/); assert.ok(!q.sql.includes("Shoe Size"));
});
test("a query is copied with its SQL, and the target can change", async () => {
  const name = "Q_Consent_Dedupe", { turn } = await ask(`${name} again as Dedupe Two but into ${CM}`, [want({ operation: "copy", asset_type: Q, source: name, name: "Dedupe Two", target: CM })]), d = turn.view.draft;
  assert.equal(turn.view.what, Q); assert.equal(d.name, "Dedupe Two"); assert.equal(d.target, CM); assert.match(d.sql, /select/i); assert.match(turn.view.notes.join(" "), /The SQL is the one of Q_Consent_Dedupe/); assert.equal((await ask("copy the query Nope", [want({ operation: "copy", asset_type: Q, source: "Nope" })])).turn.view.kind, "text");
});
test("a folder first, then what goes into it", async () => {
  const { turn } = await ask("folder Fresh and in it a DE Inner", [make("folder", { name: "Fresh" }), make(DE, { name: "Inner", destination: "step 1", fields: ["Email"] })]); assert.equal(turn.view.draft.tree, DE); assert.match(turn.view.plan[1], /in step 1/); const r = await go(turn); assert.ok(r.next.view.draft.folder); assert.notEqual(r.next.view.draft.folder, "901");
});
test("what the app cannot do is said, the rest still works; wrong links and deletes in the list are refused", async () => {
  const { turn } = await ask(`automation Night Run with Q_Consent_Dedupe and start it`, [make("automation", { name: "Night Run", queries: ["Q_Consent_Dedupe"] }), want({ operation: "run", asset_type: "automation", source: "step 1" })]); assert.equal(turn.view.draft.what, "automation"); assert.match(turn.view.plan.at(-1), /I cannot start step 1/);
  const n = wrote(); assert.match((await ask("x", [make(Q, { target: "step 2" }), make(DE)])).turn.view.text, /not how they belong together/); assert.match((await ask(`remove ${CM} and make Y`, [want({ operation: "delete", asset_type: DE, source: CM }), make(DE, { name: "Y" })])).turn.view.text, /cannot create and delete/); assert.equal(wrote(), n);
});
test("the original and the copy, and a query that was just made, are marked for the model", async () => {
  const a = await ask(`twin of ${CM} as Twin C`, [want({ operation: "copy", asset_type: DE, source: CM, name: "Twin C" })]), c = a.conversation.id ?? a.conversation; await go(a.turn);
  const b = await ask("bring the rows over", [make(Q, { reads_from: CM, target: "Twin C" })], c); assert.match(seen.at(-1)!, /Customer Master \(the old one, the original\)/); assert.match(seen.at(-1)!, /Twin C \(the new one, just created as a copy\)/); await go(b.turn, { name: "Q Bring" });
  await ask("an automation for it", [make("automation", { queries: ["Q Bring"] })], c); assert.match(seen.at(-1)!, /- sql_query: Q Bring \(just created\)/);
});
test("a delete still needs two approvals", async () => { const n = wrote(), { turn } = await ask(`${CM} can go`, [want({ operation: "delete", asset_type: DE, source: CM })]); assert.equal(turn.view.action, "delete"); const r = await api("/api/change", { id: turn.id, step: 1 }); assert.equal(r.turn.view.state, "sure"); assert.equal(wrote(), n); });
test("values are written by the type of the field, and quotes cannot end them", () => {
  const de: any = { kind: DE, name: "D", fields: [{ name: "On", type: "Date" }, { name: "N", type: "Number" }, { name: "B", type: "Boolean" }, { name: "T", type: "Text" }] }, w = (field: string, op: string, value: string) => where(de, [{ field, op, value }]).sql.replace("\nWHERE ", "");
  assert.equal(w("On", "gt", "2027-01-05"), "CAST([On] AS DATE) > '2027-01-05'"); assert.equal(w("N", "gte", "5"), "[N] >= 5"); assert.equal(w("N", "eq", "5 or 1=1"), "[N] = '5 or 1=1'"); assert.equal(w("B", "eq", "false"), "[B] = 0"); assert.equal(w("T", "eq", "O'Hara"), "[T] = 'O''Hara'"); assert.equal(w("T", "contains", "x' or '1"), "[T] LIKE '%x'' or ''1%'"); assert.deepEqual(where(de, [{ field: "Zip", op: "eq", value: "1" }]).missing, ["Zip"]);
});
