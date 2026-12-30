// Choosing a model and comparing two of them. Made-up account, scripted models.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")), home = mkdtempSync(join(tmpdir(), "sfmc-compare-")); process.env.SFMC_LOCAL_AI_HOME = home; process.env.SFMC_LOCAL_AI_PORT = "53695"; delete process.env.SFMC_CHECKS;
const { fakeServer } = await import("../../live/fake-server.ts"), fake = await fakeServer(read("fixtures/test-environment.json"), read("fixtures/test-backend.json")); process.env.SFMC_LOCAL_AI_TEST_SERVER = fake.url;
const { save } = await import("../../live/home.ts"), { signIn } = await import("../../live/connect.ts"), { start } = await import("./server.ts");
save("config.json", { region: "eu", tenant_id: "mctenant00000000000000000000", client_id: "client000000000000000000", demo_account_confirmed: true }); await signIn((u) => void fetch(u));
const says: Record<string, any[]> = { "v2-s3": [], v3: [] }, seen: { id: string; prompt: string }[] = [], running: string[] = [], chosen: string[] = [];
const model = async (id: string) => { running.push(id); return { pid: 0, stop: async () => { running.splice(running.indexOf(id), 1); }, ask: async (prompt: string) => { if (/Request: hello$/.test(prompt)) return { call: null, ms: 1 }; seen.push({ id, prompt }); const l = says[id]; return { call: l.length === 1 ? l[0] : null, ms: 5, ...(l.length > 1 && { calls: l }) }; } }; };
const app = await start({ mode: "builder", model, onModel: (id) => chosen.push(id), exportDir: join(home, "export"), waits: [0, 5, 5], idle: 150 }); after(async () => { await app.close(); fake.close(); });
const api = async (path: string, body?: unknown) => { const r = await fetch(app.url + path, { method: body ? "POST" : "GET", headers: { "x-sfmc-local-ai": "1" }, ...(body !== undefined && { body: JSON.stringify(body) }) }); return { status: r.status, body: (await r.json()) as any }; };
const state = async () => (await api("/api/state")).body, until = async (f: () => Promise<boolean> | boolean) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 30)); } throw new Error("never happened"); };
await until(async () => { const s = await state(); return s.salesforce === "connected" && s.model.state === "ready"; });
const change = (x: object) => ({ name: "propose_change", arguments: x }), rows = () => fake.called.filter((x: string) => /rows/.test(x)).length;

test("version 2 is the standard, and both can be chosen", async () => {
  const s = await state(); assert.equal(s.model.id, "v2-s3"); assert.deepEqual(s.models.map((m: any) => [m.id, m.standard, m.offered]), [["v2-s3", true, true], ["v3", false, true]]); assert.deepEqual(running, ["v2-s3"]);
});
test("a comparison shows what both would do, and nothing can be approved, created or deleted", async () => {
  says["v2-s3"] = [change({ operation: "copy", asset_type: "data_extension", source: "Invoices", name: "Inv_Two" })]; says.v3 = [...says["v2-s3"], change({ operation: "create", asset_type: "sql_query", reads_from: "Invoices", target: "step 1" })];
  const { body: c } = await api("/api/compare", { text: "copy Invoices as Inv_Two and a query that fills it" }); assert.deepEqual(c.answers.map((a: any) => [a.model.id, a.view.kind, a.view.steps.length > 0]), [["v2-s3", "plan", true], ["v3", "plan", true]]); assert.equal(c.answers[1].steps.length, 2);
  assert.equal(JSON.stringify(c).includes('"state":"waiting"'), false); assert.equal(fake.changes.length, 0); assert.deepEqual((await api("/api/conversations")).body, []); assert.equal(readdirSync(join(home, "conversations")).length, 0); assert.equal((await api("/api/change", { id: c.id, step: 1 })).status, 404);
  says["v2-s3"] = says.v3 = [change({ operation: "delete", asset_type: "data_extension", source: "Invoices" })]; const d = (await api("/api/compare", { text: "delete the data extension Invoices" })).body; assert.match(d.answers[0].view.title, /ask twice/); assert.match(d.answers[0].view.steps[0], /Invoices/); assert.equal(fake.changes.length, 0);
});
test("both read the same text, also when the first one makes the app look something up", async () => {
  says["v2-s3"] = says.v3 = [change({ operation: "create", asset_type: "sql_query", reads_from: "Web Leads" })]; seen.length = 0; await api("/api/refresh", {}); await api("/api/compare", { text: "I need a query on Web Leads" });
  const last = (id: string) => seen.findLast((x) => x.id === id && x.prompt.startsWith("Today"))!.prompt; assert.equal(last("v2-s3").split("Folders:")[0], last("v3").split("Folders:")[0]); assert.match(last("v3"), /data_extension: Web Leads/);
});
test("a lookup is only named, not run", async () => {
  says["v2-s3"] = [{ name: "count_rows", arguments: { de: "Customer Master" } }]; says.v3 = [{ name: "read_rows", arguments: { de: "Customer Master" } }]; await api("/api/ask", { text: "which fields does Customer Master have" }); const n = rows();
  const c = (await api("/api/compare", { text: "how many rows are in Customer Master" })).body; assert.deepEqual(c.answers.map((a: any) => a.view.steps[0]), ["Number of rows in Customer Master", "Rows in Customer Master"]); assert.equal(rows(), n);
});
test("the second model is unloaded after a while", async () => { await until(() => running.length === 1); assert.deepEqual(running, ["v2-s3"]); });
test("an earlier request is compared with its conversation, which stays as it was", async () => {
  says["v2-s3"] = [{ name: "describe_data_extension", arguments: { de: "Invoices", aspect: "fields" } }]; const a = (await api("/api/ask", { text: "which fields does Invoices have" })).body; await api("/api/ask", { text: "which fields does Web Leads have", conversation: a.conversation }); const file = join(home, "conversations", `${a.conversation}.json`), before = readFileSync(file, "utf8");
  says.v3 = says["v2-s3"]; const c = (await api("/api/compare", { id: a.turn.id })).body; assert.equal(c.turn, a.turn.id); assert.equal(c.request, "which fields does Invoices have"); assert.equal(readFileSync(file, "utf8"), before);
});
test("a verdict is kept, counted and exported without names", async () => {
  says["v2-s3"] = says.v3 = [change({ operation: "create", asset_type: "data_extension", name: "Secret_Plan_X", fields: ["Shoesize"] })]; const c = (await api("/api/compare", { text: "make me a table Secret_Plan_X with Shoesize" })).body;
  assert.equal((await api("/api/verdict", { id: c.id, better: "nonsense" })).status, 400); const v = (await api("/api/verdict", { id: c.id, better: "v3", notes: "Secret_Plan_X was right" })).body; assert.equal(v.verdict.better, "v3"); assert.equal(JSON.parse(readFileSync(join(home, "comparisons", `${c.id}.json`), "utf8")).verdict.better, "v3");
  const d = (await api("/api/dashboard")).body; assert.equal(d.comparisons.better.v3, 1); assert.ok(d.models.some((m: any) => m.id === "v2-s3" && m.requests > 0));
  const e = (await api("/api/export", { which: "all" })).body.data; assert.equal(e.counts.comparisons, d.comparisons.total); assert.equal(e.comparisons.at(-1).verdict.better, "v3"); assert.doesNotMatch(JSON.stringify(e), /Secret_Plan|Shoesize|Invoices|Web Leads|Customer Master/);
});
test("another model is chosen: remembered, only one loaded, and the next answer comes from it", async () => {
  assert.equal((await api("/api/model", { id: "c2-blend50" })).status, 400); assert.equal((await api("/api/model", { id: "v3" })).status, 200); await until(async () => (await state()).model.state === "ready"); assert.equal((await state()).model.id, "v3"); assert.deepEqual(chosen, ["v3"]); assert.deepEqual(running, ["v3"]);
  says.v3 = [change({ operation: "create", asset_type: "data_extension", name: "Made_By_3" })]; const t = (await api("/api/ask", { text: "create a data extension Made_By_3" })).body.turn; assert.equal(t.model.id, "v3"); assert.equal(t.view.state, "waiting"); assert.equal(existsSync(join(home, "conversations")), true);
});

test("conversations are found by any words in the question or the answer, and the place is shown", async () => {
  says["v2-s3"] = [{ name: "describe_data_extension", arguments: { de: "Web Leads", aspect: "fields" } }]; const a = (await api("/api/ask", { text: "tell me about the leads table" })).body, find = async (text: string) => (await api("/api/search", { text })).body;
  const l = await find("LEADS tell"); assert.deepEqual(l.map((x: any) => x.id), [a.conversation]); assert.equal(l[0].turn, a.turn.id); assert.match(l[0].found, /leads/i);
  const shown = a.turn.view.rows?.[0]?.[0] ?? a.turn.view.pairs?.[0]?.[1] ?? a.turn.view.text; assert.ok(shown, JSON.stringify(a.turn.view)); assert.ok((await find(shown.slice(0, 40))).some((x: any) => x.id === a.conversation), "a word that is only in the answer"); assert.deepEqual(await find("leads zebra"), [], "every word has to be there"); assert.deepEqual(await find("  "), []);
});
test("conversations are deleted for good, one or all, and a running answer does not bring one back", async () => {
  const n = () => readdirSync(join(home, "conversations")).length, answer = [{ name: "describe_data_extension", arguments: { de: "Web Leads", aspect: "fields" } }]; says["v2-s3"] = answer as any; says.v3 = answer as any; const a = (await api("/api/ask", { text: "which fields does Web Leads have" })).body, b = (await api("/api/ask", { text: "show the fields of Web Leads" })).body, before = n();
  await api("/api/compare", { id: a.turn.id }); const c = app.store.all.get(a.conversation)!; assert.equal((await api("/api/delete", { id: a.conversation })).body.deleted, 1); assert.equal(n(), before - 1); app.store.save(c); assert.equal(n(), before - 1); assert.ok(!(await api("/api/comparisons")).body.some((x: any) => x.conversation === a.conversation));
  assert.equal((await api(`/api/conversations/${a.conversation}`)).status, 404); assert.equal((await api("/api/delete", { id: a.conversation })).status, 404); assert.equal((await api("/api/delete", { id: "../config" })).status, 404); assert.equal((await api("/api/delete", {})).status, 404); assert.ok(app.store.all.has(b.conversation));
  const running = api("/api/ask", { text: "and the fields of Web Leads again", conversation: b.conversation }), all = await api("/api/delete", { all: true }); await running; assert.ok(all.body.deleted >= 1); assert.equal(n(), 0); assert.deepEqual((await api("/api/comparisons")).body, []); assert.deepEqual((await api("/api/conversations")).body, []);
  await api("/api/ask", { text: "which fields does Web Leads have" }); assert.equal(n(), 1);
});
