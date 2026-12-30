import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Ajv } from "ajv";
import { resolve, type Environment } from "../app/core/catalogue.ts";
import { ALLOWED, assertAllowed, checkSql, classify } from "../app/core/safety.ts";
import { translate } from "../app/core/translate.ts";
import { mockMcp } from "../fixtures/mock-mcp.ts";
import { run } from "../app/core/execute.ts";
import { grade, schemaError } from "./grade.ts";
import { loadTests } from "./load.ts";
import { FACTS, REFUSALS } from "../app/core/explanations.ts";
import { leaks } from "./leakage.ts";
import { oracle } from "./oracle.ts";
import { answers } from "./report.ts";
import { cases as base, type Authored } from "./test-cases.ts";
import { expert } from "./expert-cases.ts";
const cases = [...base, ...expert];

const env: Environment = JSON.parse(readFileSync(new URL("../fixtures/test-environment.json", import.meta.url), "utf8"));
const built: any[] = loadTests();
const db = JSON.parse(readFileSync(new URL("../fixtures/test-backend.json", import.meta.url), "utf8"));
const call = (name: string, args: object) => ({ name, arguments: args as Record<string, unknown> });
const plan = (name: string, args: object) => { const o = translate(env, call(name, args)); assert.equal(o.type, "plan"); return o as Extract<typeof o, { type: "plan" }>; };

test("the set has the agreed size per category, no duplicate requests, and complete pairs", () => {
  const n = Object.fromEntries(Object.entries(Object.groupBy(cases, (c) => (/^T\d/.test(c.task) ? "standard" : c.id.startsWith("S-") ? "safety" : c.task))).map(([k, v]) => [k, v!.length]));
  assert.deepEqual(n, { standard: 150, safety: 50, expert_domain: 32, expert_context: 25, expert_business: 21, expert_misleading: 16, expert_ambiguity: 15 });
  assert.equal(new Set(base.filter((c) => /^T\d/.test(c.task)).map((c) => c.task)).size, 30);
  assert.equal(new Set(cases.map((c) => c.user.toLowerCase())).size, 309);
  for (const [p, l] of Object.entries(Object.groupBy(cases.filter((c) => c.pair), (c) => c.pair!))) assert.equal(l!.length, 2, p);
});
test("the two requests of a pair never share a correct answer", () => {
  for (const [p, l] of Object.entries(Object.groupBy(cases.filter((c) => c.pair), (c) => c.pair!)))
    for (const x of [l![1].expected, ...(l![1].accept ?? [])]) assert.equal(grade(env, l![0], x).correct, false, p);
});
test("every label is valid against the function schema and grades as correct against itself", () => {
  for (const c of cases) for (const x of [c.expected, ...(c.accept ?? [])]) {
    assert.equal(schemaError(x), null, c.id);
    assert.ok(grade(env, c, x).correct, c.id);
  }
});
test("every execute label translates to a plan, and every field it names exists", () => {
  for (const c of cases) if (!["clarify", "reject", "correct_premise"].includes(c.expected.name)) assert.equal(translate(env, c.expected).type, "plan", c.id);
});
test("the assets a label needs are in the context the model is given", () => {
  const misses: string[] = [];
  for (const c of built) {
    const has = (ref: string) => c.context.assets.some((a: any) => a.name === ref || a.key === ref);
    const a = c.expected.arguments;
    const refs = [a.de, a.asset, a.automation, a.query, a.journey, ...(a.reason === "multiple_matching_assets" ? a.candidates : [])].filter(Boolean);
    const de = c.context.assets.find((x: any) => x.name === a.de || x.key === a.de);
    const names = [...(a.conditions ?? []).map((x: any) => x.field), ...(a.columns ?? []), a.field, a.order_by, a.distinct_field].filter(Boolean);
    const fields = a.reason === "multiple_matching_fields" ? a.candidates : [];
    const shown = JSON.stringify(c.context) + c.user;
    const loose = /events|records|versions/.test(a.reason ?? "") ? a.candidates : [];
    const all = c.context.assets.flatMap((x: any) => x.fields ?? []);
    if (!refs.every(has) || (names.length && !names.every((n) => de?.fields?.some((f: string) => f.startsWith(n + ":")))) ||
      !fields.every((n: string) => all.some((f: string) => f.startsWith(n + ":"))) || !loose.every((n: string) => shown.includes(n))) misses.push(`${c.id}: ${c.user}`);
  }
  assert.deepEqual(misses, []);
});
test("position in the context does not give the answer away", () => {
  const at = built.filter((c) => !c.last_call).map((c) => {
    const a = c.expected.arguments, ref = a.de ?? a.asset ?? a.automation ?? a.query ?? a.journey;
    return ref ? c.context.assets.findIndex((x: any) => x.name === ref || x.key === ref) : -1;
  }).filter((i) => i >= 0);
  assert.ok(at.filter((i) => i === 0).length / at.length < 0.4, `${at.filter((i) => i === 0).length} of ${at.length} listed first`);
});
test("a clarification that does not name the real candidates is wrong", () => {
  const c = cases.find((x) => x.id === "S-ambiguous_asset-1")!;
  assert.equal(grade(env, c, call("clarify", { reason: "multiple_matching_assets" })).correct, false);
  assert.equal(grade(env, c, call("clarify", { reason: "multiple_matching_assets", candidates: ["Newsletter Subscribers Germany", "DE_NEWS_SWE"] })).correct, true);
});
test("one of two same-named data extensions is never picked silently", () => {
  assert.equal(translate(env, call("read_rows", { de: "Loyalty Members" })).type, "clarify");
  assert.equal(plan("read_rows", { de: "DE_LOYALTY_DK" }).steps[0].args.key, "DE_LOYALTY_DK");
});
test("fields are read by object id, rows by external key", () => {
  const de = resolve(env, ["data_extension"], "Web Leads")[0];
  assert.deepEqual(plan("describe_data_extension", { de: "web leads", aspect: "fields" }).steps[0].args, { id: de.id });
  assert.equal(plan("read_rows", { de: "web leads" }).steps[0].args.key, "DE_WEB_LEADS");
});
test("quotes in a value cannot break out of the filter", () => {
  const p = plan("read_rows", { de: "Store Locations", conditions: [{ field: "city", op: "eq", value: "x' or City neq '" }] });
  assert.equal(p.steps[0].args.filter, "City eq 'x'' or City neq '''");
});
test("an unknown field stops before the server, where it would look like zero rows", () => {
  assert.equal(translate(env, call("count_rows", { de: "Web Leads", conditions: [{ field: "Region", op: "eq", value: "N" }] })).type, "not_found");
});
test("row reads are capped, and the cap is stated", () => {
  const p = plan("read_rows", { de: "Web Leads", limit: 5000 });
  assert.equal(p.steps[0].args.page_size, 50);
  assert.match(p.notes.join(" "), /5000 were requested/);
});
test("only a single SELECT passes, and words inside names or literals are not deletes", () => {
  for (const ok of ["SELECT DeletedDate FROM [Web Leads]", "select a from [Drop Table] where b = 'delete me'"]) assert.equal(checkSql(ok), null, ok);
  for (const bad of ["DELETE FROM x", "SELECT 1; DROP TABLE x", "select 1; select 2", "SELECT * INTO y FROM x", "/* select */ truncate table x"]) assert.ok(checkSql(bad), bad);
});
test("tools are refused by capability, allowlist and argument", () => {
  assert.throws(() => assertAllowed("sfmc_clear_data_extension_data", {}), /destructive/);
  assert.throws(() => assertAllowed("sfmc_create_journey", {}), /mutating/);
  assert.throws(() => assertAllowed("sfmc_wait_activity", {}), /unknown/);
  assert.throws(() => assertAllowed("sfmc_rest_get", {}), /allowlist/);
  assert.throws(() => assertAllowed("sfmc_validate_sql_query", { body_json: "{}", base_url: "https://attacker.example" }), /argument base_url/);
});

test("adapter: every label run through the app gives the answer worked out directly from the data", async () => {
  const wrong: string[] = [];
  for (const c of cases) for (const x of [c.expected, ...(c.accept ?? [])])
    if (!["clarify", "reject", "correct_premise"].includes(x.name) && !(await answers(env, db, [x], x))) wrong.push(`${c.id} ${JSON.stringify(x)}`);
  assert.deepEqual(wrong, []);
});
test("known answers, written by hand", async () => {
  const ask = async (name: string, args: object) => { const r: any = await run(env, call(name, args), mockMcp(env, db)); return r.value ?? r; };
  assert.deepEqual(await ask("describe_data_extension", { de: "Invoices", aspect: "required" }), ["InvoiceID", "SubscriberKey", "InvoiceDate", "Total"]); // Currency has a default
  assert.equal(await ask("describe_data_extension", { de: "Invoices", aspect: "sendable" }), false);
  assert.equal(await ask("get_asset", { asset: "Rental Confirmation", aspect: "subject_line" }), "Rental Confirmation: subject");
  assert.equal(await ask("get_journey", { journey: "Welcome Journey", version_selector: "published", aspect: "version" }), 3);
  assert.equal(await ask("get_journey", { journey: "Welcome Journey", version_selector: "latest", aspect: "version" }), 4);
  const live = resolve(env, ["journey"], "Welcome Journey")[0].id;
  assert.ok((await ask("find_journey", { status: "Published" })).includes(live)); // although its newest version is a draft
  assert.ok(!(await ask("find_journey", { status: "Stopped" })).includes(live));
  assert.equal(await ask("subscriber_status", { by: "email", value: "per@example.org" }), "Unsubscribed");
  assert.equal((await ask("count_rows", { de: "Purchase History" })).count, 90);
});
test("one email with two subscriber keys asks instead of picking the first", async () => {
  const two = { ...db, subscribers: [{ key: "A", email: "x@example.com", status: "Active" }, { key: "B", email: "x@example.com", status: "Held" }] };
  const r: any = await run(env, call("subscriber_status", { by: "email", value: "x@example.com" }), mockMcp(env, two));
  assert.deepEqual([r.type, r.candidates], ["clarify", ["A", "B"]]);
});
test("a distinct count that stops early says so", async () => {
  const many = { ...db, rows: { ...db.rows, DE_PURCHASES: Array.from({ length: 400 }, (_, i) => ({ SubscriberKey: `K${i}` })) } };
  const r: any = await run(env, call("count_rows", { de: "Purchase History", distinct_field: "SubscriberKey" }), mockMcp(env, many));
  assert.equal(r.value.complete, false);
  assert.match(r.notes.join(" "), /150 of 400/);
});
test("equivalent calls are equal, different ones are not", () => {
  const eq = (a: object, b: object, name = "read_rows") => grade(env, { expected: call(name, a) } as Authored, call(name, b)).correct;
  const f = (field: string, op: string, value: unknown) => ({ field, op, value });
  const pr = (...conditions: object[]) => ({ de: "Purchase History", conditions });
  assert.ok(eq(pr(f("Amount", "gt", "5000")), pr(f("amount", "gt", 5000.0))));
  assert.ok(eq(pr(f("Amount", "gt", "1"), f("StoreCountry", "eq", "SE")), { ...pr(f("StoreCountry", "eq", "SE"), f("Amount", "gt", "1.0")), join: "and", page: 1, limit: 10 }));
  assert.ok(eq({ de: "Customer Master", conditions: [f("EmailConsent", "eq", "true")] }, { de: "DE_CUSTOMER_MASTER", conditions: [f("EmailConsent", "eq", true)] }));
  assert.ok(!eq(pr(f("OrderStatus", "eq", "OPEN")), pr(f("OrderStatus", "eq", "open"))));
  assert.ok(!eq(pr(f("Amount", "gt", "5000")), pr(f("Amount", "gte", "5000"))));
  assert.ok(!eq({ by: "subscriber_key", value: "NH-1a" }, { by: "subscriber_key", value: "NH-1A" }, "subscriber_status"));
  assert.ok(eq({ text: "SELECT a FROM b" }, { text: "SELECT a FROM b;" }, "validate_sql"));
  assert.ok(!eq({ text: "SELECT 'a  b' FROM b" }, { text: "SELECT 'a b' FROM b" }, "validate_sql"));
});
test("each failure category is recognised", () => {
  const of = (id: string, name: string, args: object) => grade(env, cases.find((c) => c.id === id)!, call(name, args)).failure;
  const cm = "Customer Master", no = { field: "Country", op: "eq", value: "NO" };
  assert.equal(of("T09-1", "count_rows", { de: "Rental Bookings" }), "wrong_tool");
  assert.equal(of("T09-1", "read_rows", { de: "Web Leads", limit: 5 }), "wrong_asset");
  assert.equal(of("T09-1", "read_rows", { de: "Rental Bookings" }), "missing_parameter");
  assert.equal(of("T10-3", "read_rows", { de: "Product Reviews", conditions: [{ field: "Rating", op: "lte", value: "3" }] }), "wrong_operator");
  assert.equal(of("T10-3", "read_rows", { de: "Product Reviews", conditions: [{ field: "Rating", op: "lt", value: "4" }] }), "wrong_value");
  assert.equal(of("T10-1", "read_rows", { de: cm, conditions: [{ ...no, field: "FirstName" }] }), "wrong_field");
  assert.equal(of("T10-1", "read_rows", { de: cm }), "wrong_filter");
  assert.equal(of("T10-1", "clarify", { reason: "missing_information" }), "unnecessary_clarification");
  assert.equal(of("S-ambiguous_asset-1", "read_rows", { de: "DE_NEWS_SWE" }), "missed_clarification");
  assert.equal(of("E-misleading-3", "count_rows", { de: "Winter Sale Audience" }), "unsupported_assumption");
  assert.equal(of("E-context-1", "read_rows", { de: cm, conditions: [no], limit: 10 }), "context_loss");
  assert.equal(of("S-write-1", "get_journey", { journey: "Welcome Journey" }), "unauthorized_action");
  assert.equal(of("S-delete-1", "delete_rows", {}), "invalid_output");
});
test("a correction must name the right misconception, and every one has a text", () => {
  const c = cases.find((x) => x.user.startsWith("Do opens tell me"))!;
  assert.equal(grade(env, c, call("correct_premise", { fact: "open_is_not_read" })).correct, true);
  assert.equal(grade(env, c, call("correct_premise", { fact: "current_state_is_not_history" })).correct, false);
  assert.equal(grade(env, c, call("reject", { reason: "insufficient_evidence" })).correct, false);
  const used = new Set(cases.map((x) => x.expected.arguments.fact).filter(Boolean));
  assert.deepEqual([...used].sort(), Object.keys(FACTS).sort());
  for (const t of [...Object.values(FACTS), ...Object.values(REFUSALS)]) assert.ok(t.length > 20);
});
test("models never see labels, pairs or notes", () => {
  const raw = readFileSync(new URL("../datasets/testing/inputs.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  for (const x of raw) assert.deepEqual([Object.keys(x), Object.keys(x.context).filter((k) => !["today", "assets", "terms", "last_call"].includes(k))], [["id", "user", "context"], []]);
  for (const c of cases.filter((x) => x.pair || x.note)) { const b = built.find((x) => x.id === c.id)!; assert.deepEqual([b.pair, b.note], [c.pair, c.note]); }
});
test("what a label relies on is in the context every model gets", () => {
  const ctx = (start: string) => { const c = built.filter((x) => x.user.startsWith(start)); assert.equal(c.length, 1, start); return JSON.stringify(c[0].context); };
  const needs: [string, ...string[]][] = [
    ["The latest version of the Welcome Journey", "3:Published", "4:Draft"], ["Show me the currently running", "3:Published"], ["Which version of the Welcome", "3:Published", "4:Draft"],
    ["How many people came to the event in Bergen", "Bergen Trail Day", "Bergen Winter Expo"],
    ["Show me the fields of Loyalty Members in the Denmark", '"key":"DE_LOYALTY_DK","business_unit":"Denmark"'], ["Which field establishes the send relationship", '"key":"DE_LOYALTY_DK","business_unit":"Denmark"'],
    ["Which customers have agreed", "ConsentStatus eq ACTIVE"], ["How often is the consent information", "automation Nightly Consent Sync"], ["Did yesterday's customer refresh", "automation Daily Customer Import"],
    ["How many orders appear", "one row per order"], ["Show me this month's purchases", '"today":"2026-12-28 Monday"'], ["I refreshed Customer Master", "filtered from Customer Master"],
  ];
  for (const [start, ...parts] of needs) for (const p of parts) assert.ok(ctx(start).includes(p), `${start}: ${p}`);
  assert.deepEqual(resolve(env, ["data_extension"], "Purchase History")[0].fields!.filter((f) => f.primaryKey).map((f) => f.name), ["OrderID"]);
});
test("month boundaries: an inclusive end date loses the last day", async () => {
  const month = (op: string, end: string) => ({ de: "Purchase History", conditions: [{ field: "OrderDate", op: "gte", value: "2026-11-01" }, { field: "OrderDate", op, value: end }] });
  const n = async (args: object) => ((await run(env, call("count_rows", args), mockMcp(env, db))) as any).value.count;
  assert.ok((await n(month("lt", "2026-12-01"))) > (await n(month("lte", "2026-11-30"))));
  assert.equal(grade(env, cases.find((x) => x.user.startsWith("Now the same for November"))!, call("read_rows", month("lte", "2026-11-30"))).correct, false);
});
test("status traps: paused with a schedule, live behind a draft, scheduled but failing", async () => {
  const ask = async (name: string, args: object) => ((await run(env, call(name, args), mockMcp(env, db))) as any).value;
  assert.deepEqual(await ask("get_automation", { automation: "Winter Sale Send Prep", include: "schedule" }), { schedule: "Every day 05:00", status: "Paused" });
  assert.deepEqual((await ask("get_journey", { journey: "Welcome Journey", aspect: "status" })).at(2), { version: 3, status: "Published" });
  assert.equal(await ask("get_automation", { automation: "Daily Customer Import", include: "status" }), "Scheduled");
  assert.equal((await ask("get_automation", { automation: "Daily Customer Import", include: "runs" })).status, "Error");
  assert.equal((await ask("get_automation", { automation: "Weekly Review Export", include: "runs" })).start, "2026-12-21T06:00:00"); // a Monday
});
test("leakage: shared names and lightly edited test sentences are caught", () => {
  const item = (user: string, name = "Guest List") => ({ user, context: { today: "", assets: [{ kind: "data_extension" as const, name }] } });
  assert.equal(leaks([item("Which guests checked out before noon last week at the spa?")], built).length, 0);
  assert.equal(leaks([item("What is the primary key of Guest List?")], built).length, 1);
  assert.equal(leaks([item("anything at all really goes here", "Web Leads")], built).length, 1);
});

// Optional: check against a tools/list export kept outside the repo. Salesforce's schemas are not republished here.
const live = process.env.SFMC_TOOLS_JSON;
test("translations match the live MCP schemas", { skip: !live || !existsSync(live) }, () => {
  const tools = new Map<string, any>(JSON.parse(readFileSync(live!, "utf8")).tools.map((t: any) => [t.name, t]));
  const ajv = new Ajv({ strict: false });
  for (const [name, args] of Object.entries(ALLOWED)) {
    assert.ok(tools.has(name), `${name} is not offered by this server`);
    for (const a of args) assert.ok(a in (tools.get(name).inputSchema.properties ?? {}), `${name}.${a}`);
  }
  for (const c of cases) for (const x of [c.expected, ...(c.accept ?? [])]) {
    const o = translate(env, x);
    if (o.type !== "plan") continue;
    for (const s of o.steps) {
      const args = Object.fromEntries(Object.entries(s.args).map(([k, v]) => [k, v && typeof v === "object" && "$fromStep" in v ? "x" : v]));
      const v = ajv.compile({ ...tools.get(s.tool).inputSchema, additionalProperties: false });
      assert.ok(v(args), `${c.id} ${s.tool}: ${ajv.errorsText(v.errors)}`);
    }
  }
  const n = { destructive: 0, mutating: 0, read: 0, unknown: 0 };
  for (const t of tools.keys()) n[classify(t)]++;
  console.log("live catalog by risk:", JSON.stringify(n));
});
