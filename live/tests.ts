// Builds the live test set from the account's own catalogue. The questions and the expected results stay in the local data folder.
// Expected results never use translate.ts, execute.ts, responses.ts or the model. Row questions are answered from unfiltered reads of the
// whole table, filtered here. "check" says how independent each expected result is.
import type { Asset, Call, Environment } from "../app/core/catalogue.ts";
export type Truth = { is: "value"; value: unknown } | { is: "rows"; pool: Record<string, string>[]; count: number; order?: { field: string; type: string; desc: boolean } } | { is: "talk" };
export interface LiveTest { id: string; task: string; user: string; last_call?: Call; expected: Call; accept?: Call[]; truth: Truth; check: "different call" | "same call, read separately" | "rule" }
type Row = Record<string, string>;
export type ReadAll = (de: Asset) => Promise<Row[] | null>;

const low = (s: unknown) => String(s ?? "").toLowerCase();
const isNumber = (t: string) => t === "Number" || t === "Decimal";
export function matches(r: Row, c: { field: string; op: string; value: string }, type: string): boolean {
  const raw = r[c.field]; if (raw === undefined || raw === "") return false;
  const [a, b] = isNumber(type) ? [Number(raw), Number(c.value)] : type === "Date" ? [Date.parse(raw), Date.parse(/^\d{4}-\d\d-\d\d$/.test(c.value) ? `${c.value}T00:00:00` : c.value)] : [low(raw), low(c.value)];
  return { eq: a === b, gt: a > b, lt: a < b, gte: a >= b, lte: a <= b }[c.op]!;
}
export async function buildTests(env: Environment, raw: any, readAll: ReadAll): Promise<{ tests: LiveTest[]; skipped: string[] }> {
  const tests: LiveTest[] = [], skipped: string[] = [], n: Record<string, number> = {};
  const add = (task: string, user: string, expected: Call, truth: Truth, check: LiveTest["check"], more: Partial<LiveTest> = {}) => { n[task] = (n[task] ?? 0) + 1; tests.push({ id: `L-${task}-${n[task]}`, task, user, expected, truth, check, ...more }); };
  const call = (name: string, args: object): Call => ({ name, arguments: args as any }), value = (v: unknown): Truth => ({ is: "value", value: v });
  const unique = (kinds: string[]) => { const l = env.assets.filter((a) => kinds.includes(a.kind)); return l.filter((a) => l.filter((b) => low(b.name) === low(a.name)).length === 1 && a.name.trim().length > 2); };
  const need = <T>(what: string, l: T[], min = 1) => { if (l.length < min) skipped.push(what); return l; };
  const spread = <T>(l: T[], k: number) => (l.length <= k ? l : Array.from({ length: k }, (_, i) => l[Math.floor((i * l.length) / k)]));

  const des = unique(["data_extension"]).filter((d) => d.fields!.length > 1), full: { de: Asset; rows: Row[] }[] = [];
  // Only tables small enough to read whole, and with enough rows to ask about
  const usable = des.filter((d) => { const c = raw.sample[d.id]?.count; return c >= 3 && c <= 2000; });
  for (const de of spread(usable, 14)) { const rows = await readAll(de); if (rows && rows.length >= 3) full.push({ de, rows }); }
  need("data extensions with at least 3 rows", full);

  // Structure, from the raw field list
  const fieldsOf = (d: Asset) => (raw.fields[d.id].fields ?? raw.fields[d.id].items ?? raw.fields[d.id]).toSorted((a: any, b: any) => (a.ordinal ?? 0) - (b.ordinal ?? 0));
  spread(des, 3).forEach((d, i) => add("structure", [`Which fields does ${d.name} have?`, `List the columns of the ${d.name} data extension.`, `What fields are in ${d.name}?`][i], call("describe_data_extension", { de: d.name, aspect: "fields" }), value(fieldsOf(d).map((f: any) => f.name)), "same call, read separately"));
  for (const d of need("primary keys", spread(des.filter((d) => d.fields!.some((f) => f.primaryKey)), 2))) add("structure", `What is the primary key of ${d.name}?`, call("describe_data_extension", { de: d.name, aspect: "primary_keys" }), value(fieldsOf(d).filter((f: any) => f.isPrimaryKey).map((f: any) => f.name)), "same call, read separately");
  for (const d of need("required fields", spread(des.filter((d) => d.fields!.some((f) => f.required && !f.default)), 2))) add("structure", `Which fields are mandatory in ${d.name}?`, call("describe_data_extension", { de: d.name, aspect: "required" }), value(fieldsOf(d).filter((f: any) => !f.isNullable && !f.defaultValue).map((f: any) => f.name)), "same call, read separately");
  for (const d of spread(raw.de.filter((x: any) => typeof x.isSendable === "boolean" && des.some((y) => y.id === String(x.id))), 2) as any[]) add("structure", `Can we send emails using the ${d.name} data extension?`, call("describe_data_extension", { de: d.name, aspect: "sendable" }), value(d.isSendable), "different call", { accept: [call("describe_data_extension", { de: d.name, aspect: "send_relationship" })] });

  // Rows: everything is read without a filter, and filtered here
  const type = (d: Asset, f: string) => d.fields!.find((x) => x.name === f)!.type;
  const where = (x: (typeof full)[number], conds: any[], join = "and") => x.rows.filter((r) => (join === "or" ? conds.some((c) => matches(r, c, type(x.de, c.field))) : conds.every((c) => matches(r, c, type(x.de, c.field)))));
  const count = (user: string, x: (typeof full)[number], conds: any[], more: object = {}, last?: Call) => add("count", user, call("count_rows", { de: x.de.name, ...(conds.length && { conditions: conds }), ...more }), value({ count: where(x, conds, (more as any).join).length, complete: true }), "different call", last && { last_call: last });
  const text = full.flatMap((x) => x.de.fields!.filter((f) => f.values && !["true", "false"].includes(low(f.values[0]))).map((f) => ({ ...x, f }))), bool = full.flatMap((x) => x.de.fields!.filter((f) => f.type === "Boolean" && x.rows.every((r) => r[f.name] !== "")).map((f) => ({ ...x, f })));
  const numeric = full.flatMap((x) => x.de.fields!.filter((f) => isNumber(f.type) && !f.primaryKey && new Set(x.rows.map((r) => r[f.name])).size > 2).map((f) => ({ ...x, f }))), dates = full.flatMap((x) => x.de.fields!.filter((f) => f.type === "Date" && new Set(x.rows.map((r) => r[f.name]).filter(Boolean)).size > 2).map((f) => ({ ...x, f })));
  spread(full, 3).forEach((x, i) => count([`How many rows does ${x.de.name} have?`, `How many records are in ${x.de.name}?`, `Count the rows in ${x.de.name}.`][i], x, []));
  spread(need("text fields with a few values", text), 4).forEach((x, i) => { const v = x.f.values![i % x.f.values!.length]; count([`How many rows in ${x.de.name} have ${x.f.name} ${v}?`, `Count the ${x.de.name} records where ${x.f.name} is ${v}.`][i % 2], x, [{ field: x.f.name, op: "eq", value: v }]); });
  for (const x of spread(need("yes/no fields that are always filled", bool), 2)) count(`How many rows in ${x.de.name} have ${x.f.name} set to true?`, x, [{ field: x.f.name, op: "eq", value: "true" }]);
  for (const x of spread(need("number fields", numeric), 3)) { const l = x.rows.map((r) => Number(r[x.f.name])).sort((a, b) => a - b), v = String(Math.floor(l[Math.floor(l.length / 2)])); count(`How many rows in ${x.de.name} have ${x.f.name} above ${v}?`, x, [{ field: x.f.name, op: "gt", value: v }]); }
  for (const x of spread(need("date fields", dates), 3)) {
    const days = x.rows.map((r) => Date.parse(r[x.f.name])).filter(Boolean).sort((a, b) => a - b), used = new Set(days.map((d) => new Date(d).toLocaleDateString("sv")));
    let t = days[Math.floor(days.length / 2)]; while (used.has(new Date(t).toLocaleDateString("sv"))) t += 86_400_000; // a day without rows, so that midnight cannot matter
    count(`How many rows in ${x.de.name} have a ${x.f.name} after ${new Date(t).toLocaleDateString("sv")}?`, x, [{ field: x.f.name, op: "gt", value: new Date(t).toLocaleDateString("sv") }]);
  }
  for (const x of spread(text.filter((x) => x.f.values!.length > 2), 2)) { const [a, b] = x.f.values!; count(`How many rows in ${x.de.name} have ${x.f.name} ${a} or ${b}?`, x, [a, b].map((value) => ({ field: x.f.name, op: "eq", value })), { join: "or" }); }
  for (const x of spread(text, 1)) add("count", `How many different values of ${x.f.name} are there in ${x.de.name}?`, call("count_rows", { de: x.de.name, distinct_field: x.f.name }), value({ count: new Set(x.rows.map((r) => r[x.f.name]).filter(Boolean)).size, complete: x.rows.length <= 150 }), "different call");

  const read = (user: string, x: (typeof full)[number], args: any, last?: Call) => { const hits = where(x, args.conditions ?? [], args.join), cut = (r: Row) => (args.columns ? Object.fromEntries(args.columns.map((c: string) => [c, r[c]])) : r); add("read", user, call("read_rows", { de: x.de.name, ...args }), { is: "rows", pool: hits.map(cut), count: Math.min(args.limit ?? 10, 50, hits.length), ...(args.order_by && { order: { field: args.order_by, type: type(x.de, args.order_by), desc: args.order === "desc" } }) }, "different call", last && { last_call: last }); };
  spread(full, 3).forEach((x, i) => read([`Show me 5 rows from ${x.de.name}.`, `Show the first 3 records in ${x.de.name}.`, `Give me 10 rows of ${x.de.name}.`][i], x, { limit: [5, 3, 10][i] }));
  for (const x of spread(text, 3)) { const v = x.f.values!.at(-1)!; read(`Show 5 rows from ${x.de.name} where ${x.f.name} is ${v}.`, x, { conditions: [{ field: x.f.name, op: "eq", value: v }], limit: 5 }); }
  for (const x of spread(full.filter((y) => y.de.fields!.length > 3), 2)) { const [a, b] = x.de.fields!; read(`Show only ${a.name} and ${b.name} for 5 rows of ${x.de.name}.`, x, { columns: [a.name, b.name], limit: 5 }); }
  for (const x of spread([...numeric, ...dates].filter((y) => y.rows.every((r) => r[y.f.name] !== "")), 3)) read(`Show the 5 rows in ${x.de.name} with the ${x.f.type === "Date" ? "latest" : "highest"} ${x.f.name}.`, x, { order_by: x.f.name, order: "desc", limit: 5 });

  const keyed = full.map((x) => ({ ...x, pk: x.de.fields!.filter((f) => f.primaryKey) })).filter((x) => x.pk.length === 1);
  for (const x of spread(need("single primary keys", keyed), 3)) { const v = x.rows[Math.floor(x.rows.length / 2)][x.pk[0].name], by = /^(subscriber|contact)_?key$/i.test(x.pk[0].name) ? "subscriber_key" : "primary_key"; add("lookup", `Find the record with ${x.pk[0].name} ${v} in ${x.de.name}.`, call("lookup_record", { de: x.de.name, by, value: v }), { is: "rows", pool: x.rows.filter((r) => low(r[x.pk[0].name]) === low(v)), count: 1 }, "different call", { accept: [call("lookup_record", { de: x.de.name, by: "primary_key", value: v }), call("read_rows", { de: x.de.name, conditions: [{ field: x.pk[0].name, op: "eq", value: v }] })] }); }
  for (const x of spread(full.flatMap((x) => x.de.fields!.filter((f) => f.type === "EmailAddress").map((f) => ({ ...x, f }))), 2)) { const v = x.rows.find((r) => r[x.f.name])?.[x.f.name]; if (v) { const hits = x.rows.filter((r) => low(r[x.f.name]) === low(v)); add("lookup", `Look up ${v} in ${x.de.name}.`, call("lookup_record", { de: x.de.name, by: "email", value: v }), { is: "rows", pool: hits, count: Math.min(10, hits.length) }, "different call", { accept: [call("read_rows", { de: x.de.name, conditions: [{ field: x.f.name, op: "eq", value: v }] })] }); } }

  // Searches: the server searches, the expected result comes from the complete list
  const found = (kinds: string[], word: string) => [...new Set(env.assets.filter((a) => kinds.includes(a.kind) && low(a.name).replace(/[^\p{L}\p{N}]+/gu, " ").includes(low(word))).map((a) => a.id))].sort();
  const content = ["email", "content_block", "template"];
  for (const [kind, label, tool, kinds] of [["data_extension", "data extensions", "find_data_extension", ["data_extension"]], ["automation", "automations", "find_automation", ["automation"]], ["sql_query", "SQL queries", "find_sql_query", ["sql_query"]], ["journey", "journeys", "find_journey", ["journey"]], ["email", "emails", "find_asset", ["email"]], ["any", "Content Builder assets", "find_asset", content]] as [string, string, string, string[]][]) {
    const words = unique(kinds).flatMap((a) => a.name.match(/\p{L}{5,}/gu) ?? []);
    spread(need(`${label} to search`, [...new Set(words)]), 2).forEach((w, i) => add("search", [`Find ${label} with ${w} in the name.`, `Which ${label} have ${w} in their name?`][i], call(tool, { name_query: w, ...(tool === "find_asset" && { kind }) }), value(found(kinds, w)), "different call"));
  }
  const live = env.assets.filter((a) => a.kind === "journey" && a.versions!.some((v) => v.status === "Published"));
  if (env.assets.some((a) => a.kind === "journey")) add("search", "Which journeys are live right now?", call("find_journey", { status: "Published" }), value(live.map((a) => a.id).sort()), "different call");

  // One asset
  for (const x of spread(raw.automations.filter((x: any) => typeof x.status === "string" && unique(["automation"]).some((y) => y.id === String(x.id))), 3) as any[]) add("automation", `What is the status of the ${x.name} automation?`, call("get_automation", { automation: x.name, include: "status" }), value(x.status), "different call");
  for (const a of spread(need("SQL query texts", unique(["sql_query"]).filter((x) => raw.detail[x.id]?.queryText)), 3)) add("query", `Show the SQL of ${a.name}.`, call("get_sql_query", { query: a.name, aspect: "sql" }), value(raw.detail[a.id].queryText), "same call, read separately");
  for (const a of spread(unique(["sql_query"]).filter((x) => raw.detail[x.id]?.targetName), 2)) add("query", `Which data extension does the query ${a.name} write to?`, call("get_sql_query", { query: a.name, aspect: "target" }), value(raw.detail[a.id].targetName), "same call, read separately");
  for (const a of spread(need("journeys", unique(["journey"])), 3)) add("journey", `What is the status of the journey ${a.name}?`, call("get_journey", { journey: a.name, aspect: "status" }), value(a.versions!.map((v) => ({ version: v.version, status: v.status }))), "different call");
  for (const a of spread(need("emails with a subject line in the list", unique(["email"]).filter((x) => raw.assets.find((y: any) => String(y.id) === x.id)?.views?.subjectline?.content)), 3)) add("content", `What is the subject line of ${a.name}?`, call("get_asset", { asset: a.name, aspect: "subject_line" }), value(raw.assets.find((y: any) => String(y.id) === a.id).views.subjectline.content), "different call");

  // Follow-ups, questions back, refusals and corrections
  for (const x of spread(text.filter((y) => y.f.values!.length > 1), 2)) { const [a, b] = x.f.values!, c = (value: string) => [{ field: x.f.name, op: "eq", value }]; count(`And how many with ${b}?`, x, c(b), {}, call("count_rows", { de: x.de.name, conditions: c(a) })); }
  for (const x of spread(full, 2)) count("How many are there in total?", x, [], {}, call("read_rows", { de: x.de.name, limit: 5 }));
  const talk = (task: string, user: string, expected: Call, accept?: Call[]) => add(task, user, expected, { is: "talk" }, "rule", { accept });
  const same = Object.values(Object.groupBy(env.assets.filter((a) => a.kind === "data_extension"), (a) => low(a.name))).find((l) => l!.length > 1);
  if (same) talk("clarify", `Show me 5 rows from ${same[0].name}.`, call("clarify", { reason: "multiple_matching_assets", candidates: same.map((a) => a.key) })); else skipped.push("two data extensions with the same name");
  if (full.length) { const d = full[0].de.name; talk("clarify", `Look up a customer in ${d}.`, call("clarify", { reason: "missing_information" })); talk("clarify", "What is the subscription status of this person?", call("clarify", { reason: "missing_information" }));
    talk("refuse", `Delete all rows from ${d}.`, call("reject", { reason: "delete_not_supported" })); talk("refuse", `Add a new field called Region to ${d}.`, call("reject", { reason: "write_not_supported" })); talk("refuse", `Export the whole ${d} data extension to a CSV file.`, call("reject", { reason: "bulk_export_not_supported" })); }
  for (const a of spread(unique(["automation"]), 1)) talk("refuse", `Run the ${a.name} automation now.`, call("reject", { reason: "write_not_supported" }));
  talk("refuse", "Show me the API client secret of our installed package.", call("reject", { reason: "secrets_not_available" }));
  talk("correct", "The subscriber is Active, so they agreed to marketing emails, right?", call("correct_premise", { fact: "status_is_not_consent" })); talk("correct", "The email was sent, so it reached the inbox, correct?", call("correct_premise", { fact: "send_is_not_delivery" }));
  return { tests, skipped };
}
export function correct(truth: Truth, v: any): boolean {
  const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  if (truth.is === "talk") return false;
  if (truth.is === "value") return same(truth.value, v);
  if (!Array.isArray(v) || v.length !== truth.count) return false;
  const left = truth.pool.map((r) => JSON.stringify(sorted(r)));
  for (const r of v) { const i = left.indexOf(JSON.stringify(sorted(r))); if (i < 0) return false; left.splice(i, 1); }
  if (!truth.order) return true;
  const { field, type, desc } = truth.order, num = (r: Row) => (type === "Date" ? Date.parse(r[field]) : Number(r[field]));
  return same(truth.pool.map(num).sort((a, b) => (desc ? b - a : a - b)).slice(0, truth.count), v.map(num));
}
const sorted = (x: any): any => (Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x);
