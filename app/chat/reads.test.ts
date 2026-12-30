// The path of the new model: it says what the user wants, the app checks the facts. Made-up account, scripted model.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8")), home = mkdtempSync(join(tmpdir(), "sfmc-reads-")); process.env.SFMC_LOCAL_AI_HOME = home; process.env.SFMC_LOCAL_AI_PORT = "53691"; delete process.env.SFMC_CHECKS;
const { fakeServer } = await import("../../live/fake-server.ts"), acc = read("fixtures/test-environment.json"), db = read("fixtures/test-backend.json");
acc.folders.push({ tree: "data_extension", name: "Data Extensions", id: "900", parent: "0" }, { tree: "data_extension", name: "North", id: "901", parent: "900" }); acc.activityFolders = [{ tree: "sql_query", name: "Query", id: "920", parent: "0" }, { tree: "automation", name: "my automations", id: "930", parent: "0" }];
const fake = await fakeServer(acc, db); process.env.SFMC_LOCAL_AI_TEST_SERVER = fake.url;
const { save } = await import("../../live/home.ts"), { signIn } = await import("../../live/connect.ts"), { start } = await import("./server.ts"), { orderFrom, ordersFrom } = await import("../core/proposal.ts");
save("config.json", { region: "eu", tenant_id: "mctenant00000000000000000000", client_id: "client000000000000000000", demo_account_confirmed: true }); await signIn((u) => void fetch(u));
let next: any = null, way: any = null; const seen: string[] = [], model = async () => ({ pid: 0, stop: async () => {}, ask: async (p: string, tools?: any[]) => { if (tools?.[0].name === "set_query_tables") return { call: { name: "set_query_tables", arguments: way }, ms: 5 }; assert.ok(tools!.some((f) => f.name === "propose_change")); seen.push(p); return { call: next?.length ? null : next, ms: 5, ...(next?.length && { calls: next }) }; } });
const app = await start({ mode: "builder", modelId: "v2-s3", model, exportDir: join(home, "export"), waits: [0, 5, 5] }), look = await start({ mode: "read", modelId: "v2-s3", model, history: join(home, "other") }); after(async () => { await app.close(); await look.close(); fake.close(); });
const api = async (a: typeof app, path: string, body?: unknown) => (await (await fetch(a.url + path, { method: body ? "POST" : "GET", headers: { "x-sfmc-local-ai": "1" }, ...(body !== undefined && { body: JSON.stringify(body) }) })).json()) as any;
for (const a of [app, look]) for (let i = 0; i < 100 && (await api(a, "/api/state")).salesforce !== "connected"; i++) await new Promise((r) => setTimeout(r, 50));
const want = (x: object) => ({ name: "propose_change", arguments: x }), ask = async (text: string, call: any, a = app, conversation?: string) => { next = call; return (await api(a, "/api/ask", { text, conversation })) as any; };
const DE = "data_extension", CM = "Customer Master", writes = () => fake.called.filter((t: string) => /create|delete/.test(t)).length;

test("a wish becomes a form, whatever the wording, and nothing is done", async () => {
  const n = writes(), { turn } = await ask(`gimme a twin of ${CM}, _x behind it, right where it lives`, want({ operation: "copy", asset_type: DE, source: CM, name: `${CM}_x`, same_folder: true }));
  assert.equal(turn.view.kind, "change"); assert.equal(turn.view.action, "create"); assert.equal(turn.view.draft.name, `${CM}_x`); assert.ok(turn.view.draft.fields.length > 3 && turn.view.draft.folder); assert.equal(turn.predicted.name, "propose_change");
  const d = (await ask(`${CM} can go`, want({ operation: "delete", asset_type: DE, source: CM }))).turn; assert.equal(d.view.action, "delete"); assert.equal(d.view.target.name, CM); assert.equal(writes(), n);
});
test("the folders in the request are shown to the model", async () => { await ask(`${CM} once more in North please`, want({ operation: "copy", asset_type: DE, source: CM, destination: "North" })); assert.match(seen.at(-1)!, /Folders:\n(?:- .*\n)*- data_extension: North/); });
test("what the app cannot do is understood and explained", async () => {
  for (const [operation, re] of [["move", /move the data extension/], ["rename", /rename/], ["change_rows", /change the data in/], ["edit", /change the/]] as const) { const { turn } = await ask(`${CM} and North`, want({ operation, asset_type: DE, source: CM })); assert.equal(turn.view.kind, "text"); assert.match(turn.view.text, re); assert.match(turn.view.text, /cannot do that/); assert.match(turn.view.text, /Nothing was changed/); }
  assert.match((await ask("a journey please", want({ operation: "create", asset_type: "journey" }))).turn.view.text, /create a journey/);
});
test("never deletes something the user did not name", async () => {
  const { turn } = await ask("get rid of the old invoices table", want({ operation: "delete", asset_type: DE, source: CM })); assert.equal(turn.view.kind, "text"); assert.match(turn.view.text, /not sure/);
  const a = await ask(`how many rows in ${CM}`, { name: "count_rows", arguments: { de: CM } }), b = (await ask("bin it", want({ operation: "delete", asset_type: DE, source: CM }), app, a.conversation)).turn; assert.equal(b.view.action, "delete");
  assert.notEqual((await ask("delete Nothing Like This", want({ operation: "delete", asset_type: DE, source: "Nothing Like This" }))).turn.view.kind, "change");
});
test("without the builder mode nothing is offered", async () => { const { turn } = await ask(`copy ${CM}`, want({ operation: "copy", asset_type: DE, source: CM }), look); assert.equal(turn.view.kind, "text"); assert.match(turn.view.text, /nothing can be created or deleted/); });
test("an answer that does not fit the function is not used", async () => { const { turn } = await ask(`drop ${CM} now`, want({ operation: "destroy", source: CM })); assert.notEqual(turn.view.kind, "change"); });
test("several things, pasted SQL and its target, a whole folder", async () => {
  const env = acc, two = ordersFrom(env, [{ operation: "delete", asset_type: DE, source: "Invoices" }, { operation: "delete", asset_type: DE, source: CM }], `bin Invoices plus ${CM}`) as any; assert.equal(two.remove.name, "Invoices"); assert.deepEqual(two.rest.map((x: any) => x.name), [CM]);
  assert.ok("say" in ordersFrom(env, [{ operation: "delete", asset_type: DE, source: "Invoices" }, { operation: "create", asset_type: "folder", name: "Fresh" }], "bin Invoices plus a folder Fresh"));
  const s = orderFrom(env, { operation: "create", asset_type: "sql_query", name: "SELECT Country" }, `SELECT Country FROM [${CM}]\n\ncreate this query and its target DE`) as any; assert.deepEqual([s.create.what, ...s.rest.map((x: any) => x.draft.what)], ["data_extension", "sql_query"]);
  assert.ok("empty" in orderFrom(env, { operation: "change_rows", asset_type: "folder", source: "Archive" }, "delete everything in the folder Archive")); assert.match((orderFrom(env, { operation: "change_rows", asset_type: "folder", source: "Archive" }, "empty the Archive folder") as any).say, /delete everything in the folder Archive/);
});
test("two with one name: the app asks, and the answer settles it", async () => {
  const a = acc.assets.find((x: any) => x.name === "Invoices"), env = { ...acc, assets: [...acc.assets, { ...a, id: "zz", key: "DE_INV_TWO" }] }, p = { operation: "copy", asset_type: DE, source: "Invoices", name: "Inv3" }, q = orderFrom(env, p, "copy Invoices as Inv3") as any; assert.equal(q.options.length, 2);
  assert.equal((orderFrom(env, p, "copy Invoices as Inv3, I mean copy the data extension DE_INV_TWO") as any).create.name, "Inv3"); assert.ok("choose" in orderFrom(env, { operation: "delete", asset_type: DE, source: "Invoices" }, "delete Invoices"));
});
test("the feedback export keeps stand-ins for names in a wish", async () => { await ask(`copy ${CM} as Zebra_Secret`, want({ operation: "copy", asset_type: DE, source: CM, name: "Zebra_Secret" })); const { data } = await api(app, "/api/export", { which: "all" }), t = JSON.stringify(data); assert.ok(!t.includes(CM)); assert.ok(!t.includes("Zebra_Secret")); });
const Q = want({ operation: "create", asset_type: "sql_query" }), PH = "Purchase History", INV = "Invoices";
test("a query in words: source, target and SQL are filled in, only with fields both have", async () => {
  way = { reads_from: PH, writes_to: INV }; const { turn } = await ask(`everything in ${PH} should land in ${INV}, make a query`, Q), d = turn.view.draft; assert.equal(d.what, "sql_query"); assert.equal(d.target, INV); assert.match(d.sql, /^SELECT\n  \[/); assert.match(d.sql, /FROM \[Purchase History\]$/); assert.ok(!d.sql.includes("OrderID")); assert.ok(turn.view.notes.some((n: string) => /left out: OrderID/.test(n))); assert.equal(turn.view.state, "waiting");
  const same = (await ask(`a query about ${PH} and ${INV}`, (way = { reads_from: PH, writes_to: PH }, Q))).turn.view; assert.equal(same.draft.sql, undefined); assert.ok(same.notes.some((n: string) => /not sure which data extension it should read from/.test(n)));
  way = { reads_from: "Email Consent", writes_to: INV }; assert.equal((await ask(`${PH} to ${INV}, a query`, Q)).turn.view.draft.sql, undefined, "only what the request names");
  way = { reads_from: PH, writes_to: INV }; assert.ok((await ask(`a query to copy ${PH} to ${INV}`, want({ operation: "copy", asset_type: "sql_query", source: PH, target: INV }))).turn.view.draft.sql);
});
test("the new one is what was just created in the conversation", async () => {
  const a = await ask(`copy ${PH} as Purchases_2`, want({ operation: "copy", asset_type: DE, source: PH, name: "Purchases_2" })); assert.equal((await api(app, "/api/change", { id: a.turn.id, step: 1, draft: a.turn.view.draft })).turn.view.state, "done");
  for (const writes_to of ["not said", "a new data extension"]) { way = { reads_from: PH, writes_to }; const v = (await ask(`a query for all of ${PH} to the new DE`, Q, app, a.conversation)).turn.view; assert.equal(v.draft.target, "Purchases_2"); assert.ok(v.draft.sql.includes("[OrderID]")); assert.ok(v.notes.some((n: string) => /you created in this conversation/.test(n))); }
  way = { reads_from: PH, writes_to: "a new data extension" }; const n = (await ask(`a query for all of ${PH} to a new DE`, Q)).turn.view; assert.equal(n.draft.what, DE); assert.ok(n.draft.fields.length > 3);
});
test("a shared data extension is read with ENT.", async () => { const { selectAll } = await import("../core/fill-query.ts"); assert.match(selectAll({ assets: [], terms: [], folders: [{ tree: DE, name: "S", id: "1", shared: "Shared Data Extensions" }] } as any, { name: "X", folderId: "1", fields: [{ name: "A B" }] } as any)!.sql, /\[A B\]\nFROM ENT\.\[X\]$/); });
test("old and new are the original and its copy, and a query nobody named is not the source", async () => {
  const a = await ask(`copy ${PH} as Purchases_9`, want({ operation: "copy", asset_type: DE, source: PH, name: "Purchases_9" })); await api(app, "/api/change", { id: a.turn.id, step: 1, draft: a.turn.view.draft });
  way = { reads_from: PH, writes_to: "Purchases_9" }; const v = (await ask("create a query to copy all records from old DE to the new DE", want({ operation: "copy", asset_type: "sql_query", source: "Q_Rental_Reminders" }), app, a.conversation)).turn.view; assert.equal(v.kind, "change"); assert.equal(v.draft.target, "Purchases_9"); assert.ok(!v.notes.some((n: string) => /know no data extension/.test(n))); assert.match(v.draft.sql, /FROM \[Purchase History\]$/);
  way = { reads_from: "Purchases_9", writes_to: PH }; assert.equal((await ask("and one from the new back to the old", Q, app, a.conversation)).turn.view.draft.target, PH);
  const alone = (await ask("create a query to copy all records from old DE to the new DE", want({ operation: "copy", asset_type: "sql_query", source: "Q_Rental_Reminders" }))).turn.view; assert.equal(alone.kind, "change"); assert.ok(alone.notes.some((n: string) => /do not know which data extensions/.test(n)));
  assert.match((await ask("make a copy of the query Q_Rental_Reminders", want({ operation: "copy", asset_type: "sql_query", source: "Q_Rental_Reminders" }))).turn.view.text, /copy the query “Q_Rental_Reminders”, but I cannot/);
});
test("after a copy: the model is told which is which, and is helped with a suggestion", async () => {
  const a = await ask(`copy ${PH} as Purchases_7`, want({ operation: "copy", asset_type: DE, source: PH, name: "Purchases_7" })); await api(app, "/api/change", { id: a.turn.id, step: 1, draft: a.turn.view.draft }); const c = a.conversation;
  way = { reads_from: PH, writes_to: "Purchases_7" }; const s = (await ask("all of it over there please", { name: "clarify", arguments: { reason: "missing_information" } }, app, c)).turn.view; assert.match(seen.at(-1)!, /Purchase History \(the old one, the original\)/); assert.match(seen.at(-1)!, /Purchases_7 \(the new one, just created as a copy\)/); assert.deepEqual(s.options, ["create a query that takes all rows from Purchase History and puts them in Purchases_7"]);
  assert.match((await ask(s.options[0], Q, app, c)).turn.view.draft.sql, /FROM \[Purchase History\]$/);
  assert.equal((await ask(`put ${PH} into Purchases_7`, want({ operation: "copy", asset_type: DE, source: PH, destination: "Purchases_7" }), app, c)).turn.view.draft.what, "sql_query");
});
test("an unnamed delete is asked about when two things can be meant, and never takes something seen earlier", async () => {
  const a = await ask(`copy ${PH} as Purchases_8`, want({ operation: "copy", asset_type: DE, source: PH, name: "Purchases_8" })); await api(app, "/api/change", { id: a.turn.id, step: 1, draft: a.turn.view.draft }); const c = a.conversation, del = (source: string) => want({ operation: "delete", asset_type: DE, source });
  assert.equal((await ask("delete the copy", del("Purchases_8"), app, c)).turn.view.target?.name, "Purchases_8"); await ask(`how many rows in ${CM}`, { name: "count_rows", arguments: { de: CM } }, app, c); await ask("how many rows in Invoices", { name: "count_rows", arguments: { de: INV } }, app, c);
  const v = (await ask("delete the copy", del(CM), app, c)).turn.view; assert.equal(v.kind, "choices"); assert.deepEqual(v.options, ["delete the data extension Invoices", "delete the data extension Purchases_8"]);
});
test("a copy of a data extension: a second form offers the query with the rows, for the fields that both have", async () => {
  const copy = (name: string) => want({ operation: "copy", asset_type: DE, source: PH, name }), a = await ask(`${PH} again as Rows_1, everything in it too`, copy("Rows_1")), v = a.turn.view; assert.equal(v.draft.what, DE); assert.match(v.text, /Step 1 of 2/); assert.ok(v.notes.some((n: string) => /cancel step 2/.test(n)));
  const draft = { ...v.draft, fields: [...v.draft.fields.filter((f: any) => f.name !== "Amount"), { name: "Batch", type: "Text", length: 20, required: true }] }, r = await api(app, "/api/change", { id: a.turn.id, step: 1, draft }), n = r.next.view; assert.equal(r.turn.view.state, "done"); assert.equal(n.draft.what, "sql_query"); assert.equal(n.draft.target, "Rows_1"); assert.match(n.draft.sql, /FROM \[Purchase History\]$/); assert.ok(!n.draft.sql.includes("Amount")); assert.ok(n.notes.some((x: string) => /left out: Amount/.test(x))); assert.ok(n.notes.some((x: string) => /Batch must be filled/.test(x))); assert.equal(n.state, "waiting", "needs its own approval");
  const q = await api(app, "/api/change", { id: r.next.id, step: 1, draft: { ...n.draft, folder: "920", update: "overwrite" } }); assert.deepEqual(q.problems, []); assert.equal(q.turn.view.state, "done"); assert.ok(q.turn.view.notes.some((x: string) => /It has not run/.test(x)));
  const b = await ask(`${PH} as Rows_2`, copy("Rows_2")); assert.equal((await api(app, "/api/change", { id: b.turn.id, cancel: "skip" })).next, undefined, "no query without the copy");
  const c = await ask(`${PH} as Rows_3`, copy("Rows_3")), d = await api(app, "/api/change", { id: c.turn.id, step: 1, draft: c.turn.view.draft }); const x = await api(app, "/api/change", { id: d.next.id, cancel: true }); assert.equal(x.turn.view.state, "cancelled"); assert.match(x.turn.view.text, /What you approved before stays/);
});
test("the same copy asked for twice stays a copy, and the form says that the name is taken", async () => {
  const p = want({ operation: "copy", asset_type: DE, source: PH, name: "Twice_1", same_folder: true }), a = await ask(`copy ${PH} under same folder, name Twice_1`, p); await api(app, "/api/change", { id: a.turn.id, step: 1, draft: a.turn.view.draft });
  for (const c of [undefined, a.conversation]) { const { turn } = await ask(`copy ${PH} under same folder, name Twice_1`, p, app, c), v = turn.view; assert.equal(v.draft.what, DE); assert.equal(v.draft.name, "Twice_1"); assert.match(v.notes[0], /already a data extension called Twice_1/); assert.match(v.text, /Step 1 of 2/);
    const again = await api(app, "/api/change", { id: turn.id, step: 1, draft: v.draft }); assert.equal(again.turn.view.state, "waiting"); assert.match(again.problems.join(" "), /already/); assert.equal((await api(app, "/api/change", { id: turn.id, step: 1, draft: { ...v.draft, name: `Twice_${c ? 3 : 2}` } })).turn.view.state, "done"); }
});
test("a choice that was made is not asked for again", async () => {
  const q = { name: "clarify", arguments: { reason: "multiple_matching_assets", candidates: [PH, INV] } }, a = await ask("how heavy is the purchase list", q); assert.equal(a.turn.view.kind, "choices"); const b = (await ask(PH, q, app, a.conversation)).turn; assert.equal(b.view.kind, "text"); assert.match(b.view.text, /^You chose Purchase History, but I do not know how to look up/); assert.match(b.view.text, /I can show /);
  const o = await ask("how heavy is the purchase list", q), other = (await ask(PH, { name: "clarify", arguments: { reason: "multiple_matching_assets", candidates: [CM, INV] } }, app, o.conversation)).turn; assert.equal(other.view.kind, "text", "nor for something else"); assert.match(other.view.text, /^You chose Purchase History/);
  const m = await ask("how heavy is the purchase list", q); assert.match((await ask(PH, { name: "clarify", arguments: { reason: "missing_information" } }, app, m.conversation)).turn.view.text, /^You chose Purchase History/);
  const g = await ask("how heavy is the purchase list", q), field = (await ask(PH, { name: "clarify", arguments: { reason: "multiple_matching_fields", candidates: ["OrderDate", "Amount"] } }, app, g.conversation)).turn; assert.equal(field.view.kind, "choices", "a new question about something else is fine");
  const c = await ask("how heavy is the purchase list", q), d = (await ask(PH, { name: "count_rows", arguments: { de: PH } }, app, c.conversation)).turn; assert.equal(d.outcome.type, "answer");
});
test("an answer about something else than the named asset says so", async () => {
  const count = (de: string) => ({ name: "count_rows", arguments: { de } }); const w = (await ask(`how many entries for ${PH}`, count(INV))).turn.view; assert.match(w.notes[0], /This is about the data extension Invoices, not about Purchase History/);
  const r = (await ask(`how many entries for ${PH}`, count(PH))).turn.view; assert.ok(!(r.notes ?? []).some((n: string) => /This is about/.test(n)));
});
test("a full name in the request: no choice between names, and nothing from a data extension for a journey", async () => {
  const which = (...candidates: string[]) => ({ name: "clarify", arguments: { reason: "multiple_matching_assets", candidates } }), J = "Rental Reminder Journey";
  const a = (await ask(`how many entries does ${J} have?`, which("Welcome Journey", J))).turn; assert.equal(a.view.kind, "text"); assert.match(a.view.text, /^I cannot look that up about the journey Rental Reminder Journey\. I can show its status/);
  assert.match((await ask(`how many entries does ${J} have?`, { name: "count_rows", arguments: { de: INV } })).turn.view.text, /^I cannot look that up about the journey/);
  assert.match((await ask(`entries of ${J}`, { name: "clarify", arguments: { reason: "missing_information" } })).turn.view.text, /^You mean the journey Rental Reminder Journey/);
  assert.equal((await ask("how many rows in the purchase list", which(PH, INV))).turn.view.kind, "choices", "no full name: the question stays"); assert.equal((await ask(`${PH} or ${INV}`, which(PH, INV))).turn.view.kind, "choices", "two full names: too");
  const rows = (await ask(`entries for ${J} since november`, { name: "read_rows", arguments: { de: INV } })).turn; assert.match(rows.view.text, /^I cannot look that up about the journey/); assert.match((await ask(`show me ${PH}`, { name: "read_rows", arguments: { de: INV } })).turn.view.notes[0], /This is about the data extension Invoices/);
  assert.match((await ask(`${J}, version?`, { name: "get_journey", arguments: { journey: J, aspect: "version" } })).turn.view.text, /^Rental Reminder Journey is at version \d+\.$/);
  assert.equal((await ask(`is ${J} live`, { name: "get_journey", arguments: { journey: J, aspect: "status" } })).turn.outcome.type, "answer");
});
