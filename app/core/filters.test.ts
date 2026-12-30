// The four fixes: dates, whole days, grouping, and saying no to what cannot be done.
import assert from "node:assert/strict";
import { test } from "node:test";
import { environment } from "../../training/lib.ts";
import type { Call, Environment } from "./catalogue.ts";
import { check, checksFrom } from "./checks.ts";
import { fixDates, phrases, serverNow } from "./dates.ts";
import { run, type Mcp } from "./execute.ts";
import { renderFilter } from "./translate.ts";
const env: Environment = environment("filters", "2026-03-10T09:00:00-06:00", `
de | Tool Loans | LOANS | Tools | LoanId | LoanId* Mail:e Branch{North|South|Harbour} State{Open|Returned|Lost} Fee:m Deposit:m Days:n LentOn:d Remark
de | Tool Repairs | REPAIRS | Tools | RepairId | RepairId* Branch{North|South|Harbour} SentOn:d BackOn:d`);
const C = (field: string, op: string, value: string) => ({ field, op, value }), rows = (conditions: any[], more = {}, de = "Tool Loans"): Call => ({ name: "read_rows", arguments: { de, conditions, ...more } }), count = (conditions: any[], more = {}): Call => ({ name: "count_rows", arguments: { de: "Tool Loans", conditions, ...more } });
const on = checksFrom("on"), off = checksFrom("off"), limits = (text: string, call = rows([C("LentOn", "eq", "2020-01-01")])) => { const d = fixDates(env, text, call); return d && "call" in d ? d.call.arguments.conditions.map((c: any) => `${c.op} ${c.value}`).join(", ") : d && "ask" in d ? "ask" : d && "fields" in d ? "field?" : null; };
test("date ranges are calculated", () => {
  for (const [text, want] of [["Tool Loans lent in the second quarter of 2025", "gte 2025-04-01, lt 2025-07-01"], ["lent last month", "gte 2026-02-01, lt 2026-03-01"], ["lent this week", "gte 2026-03-09, lt 2026-03-16"], ["lent yesterday", "gte 2026-03-09, lt 2026-03-10"], ["lent in February 2024", "gte 2024-02-01, lt 2024-03-01"], ["lent in the last 7 days", "gte 2026-03-04, lt 2026-03-11"], ["lent in January", "gte 2026-01-01, lt 2026-02-01"], ["lent last quarter", "gte 2025-10-01, lt 2026-01-01"],
    ["lent after 14 February 2026", "gt 2026-02-14"], ["lent after February 2026", "gte 2026-03-01"], ["lent before 14 February 2026", "lt 2026-02-14"], ["lent since 14 February 2026", "gte 2026-02-14"], ["lent until 14 February 2026", "lte 2026-02-14"], ["lent between 3 and 9 February 2026", "gte 2026-02-03, lt 2026-02-10"], ["lent from January to February 2026", "gte 2026-01-01, lt 2026-03-01"], ["lent after 1 January 2026 and before 1 March 2026", "gt 2026-01-01, lt 2026-03-01"], ["lent on 23/02/2026", "gte 2026-02-23, lt 2026-02-24"], ["from last month", "gte 2026-02-01, lt 2026-03-01"], ["from yesterday", "gte 2026-03-09, lt 2026-03-10"], ["from 2025", "gte 2025-01-01, lt 2026-01-01"], ["from last month onwards", "gte 2026-02-01"], ["starting from last month", "gte 2026-02-01"], ["since last month", "gte 2026-02-01"], ["from 14 February 2026", "gte 2026-02-14"]] as const) assert.equal(limits(text), want, text);
});
test("in a follow-up, a new period replaces the old one, and a missing end is added to it", () => {
  const f = (text: string, before: any[], now: any[]) => { const d = fixDates(env, text, rows(now), rows(before)); return d && "call" in d ? d.call.arguments.conditions.map((c: any) => `${c.field} ${c.op} ${c.value}`).join(", ") : d; }, feb = [C("LentOn", "gte", "2026-02-01"), C("LentOn", "lt", "2026-03-01")];
  assert.equal(f("what about since last month?", feb, [...feb, C("LentOn", "gte", "2026-02-10")]), "LentOn gte 2026-02-01"); assert.equal(f("and in January?", feb, [...feb, C("LentOn", "gte", "2026-01-01")]), "LentOn gte 2026-01-01, LentOn lt 2026-02-01");
  assert.equal(f("and before 1 March 2026", [C("LentOn", "gte", "2026-01-01")], [C("LentOn", "gte", "2026-01-01"), C("LentOn", "lt", "2026-03-01")]), "LentOn gte 2026-01-01, LentOn lt 2026-03-01");
});
test("dates with two readings are asked about, small talk is left alone", () => {
  for (const t of ["lent on 03/04/2026", "lent until April 2026", "lent in May", "lent on 31 February 2026", "lent recently"]) assert.equal(limits(t), "ask", t);
  assert.equal(limits("For tomorrow's meeting: open Tool Loans", rows([C("State", "eq", "Open")])), null); assert.equal(limits("Tool Repairs from last month", rows([], {}, "Tool Repairs")), "field?");
  assert.equal(phrases("nothing about days", "2026-03-10").length, 0); assert.equal(serverNow(Date.UTC(2026, 2, 10, 3)), "2026-03-09T21:00:00-06:00");
});
const DATA = [["1", "North", "Open", "10", "2026-02-13 23:00"], ["2", "South", "Open", "400", "2026-02-14 00:00"], ["3", "Harbour", "Lost", "400", "2026-02-14 15:30"], ["4", "North", "Returned", "400", "2026-02-15 00:00"], ["5", "South", "Lost", "20", "2026-02-15 08:00"], ["6", "North", "Lost", "30", "2026-03-01 00:00"]].map(([LoanId, Branch, State, Fee, LentOn]) => ({ LoanId, Branch, State, Fee, LentOn }) as Record<string, string>);
/** Salesforce as measured: a date without a time is midnight, and a filter is only plain "and" or plain "or". */
const seen: string[] = []; const mcp: Mcp = async (_tool, a: any) => { seen.push(a.filter ?? ""); const f: string = a.filter ?? "", mixed = / and /i.test(f) && / or /i.test(f); assert.ok(!mixed, f);
  const one = (r: any, s: string) => { const m = s.match(/^\(*'?"?\[?(\w+)\]?"?'? (eq|neq|gt|gte|lt|lte|=|<>|>|>=|<|<=) '?([^')]*)'?\)*$/i); assert.ok(m, s); const x = /^\d+$/.test(r[m[1]]) ? Number(r[m[1]]) : r[m[1]].length === 16 ? r[m[1]] : r[m[1]].toLowerCase(), y = typeof x === "number" ? Number(m[3]) : /^\d{4}-\d\d-\d\d$/.test(m[3]) ? `${m[3]} 00:00` : m[3].toLowerCase(), o = m[2].toLowerCase(); return o === "eq" || o === "=" ? x === y : o === "neq" || o === "<>" ? x !== y : o === "gt" || o === ">" ? x > y : o === "gte" || o === ">=" ? x >= y : o === "lt" || o === "<" ? x < y : x <= y; };
  const hit = DATA.filter((r) => !f || (/ or /i.test(f) ? f.split(/ or /i).some((s) => one(r, s)) : f.split(/ and /i).every((s) => one(r, s)))), size = a.page_size ?? 50; return { count: hit.length, items: hit.slice(((a.page ?? 1) - 1) * size, (a.page ?? 1) * size).map((r) => ({ keys: { LoanId: r.LoanId }, values: r })) }; };
const n = async (call: Call, o = {}) => { const r = await run(env, call, mcp, o); return r.type === "answer" ? (r.value as any).count ?? (r.value as any[]).map((x) => x.LoanId).sort().join("") : r.type; };
test("a day is a whole day", async () => {
  const w = { wholeDays: true }; for (const [op, whole, midnight] of [["gt", 3, 4], ["lte", 3, 2], ["eq", 2, 1], ["neq", 4, 5], ["gte", 5, 5], ["lt", 1, 1]] as const) { assert.equal(await n(count([C("LentOn", op, "2026-02-14")]), w), whole, op); assert.equal(await n(count([C("LentOn", op, "2026-02-14")])), midnight, op); }
  const r = await run(env, count([C("LentOn", "gt", "2026-02-14")]), mcp, w); assert.ok(r.type === "answer" && r.notes.some((x) => /from 2026-02-15.*UTC-6/.test(x)));
});
test("contains is sent the way Salesforce accepts it", () => { const de = env.assets.find((a) => a.name === "Tool Loans")!, f = (op: string, v: string) => renderFilter(de, [C("Remark", op, v)]);
  assert.equal(f("contains", "rust"), "Remark like '%rust%'"); assert.equal(f("contains", "A_1 50%"), "Remark like '%A[_]1 50[%]%'"); assert.equal(f("like", "rust%"), "Remark like 'rust%'"); assert.equal(f("eq", "O'Hara_1"), "Remark eq 'O''Hara_1'"); });
const logic = (text: string, call: Call, last?: Call) => check(env, text, last, call, on);
test("and/or is grouped the way it was said, and carried out", async () => {
  const run2 = async (text: string, call: Call) => { const c = logic(text, call); return c.call?.name === "clarify" ? "ask" : n(c.call!, { logic: c.call!.logic, wholeDays: true }); };
  assert.equal(await run2("Lost Tool Loans in North or South", rows([C("State", "eq", "Lost"), C("Branch", "eq", "North"), C("Branch", "eq", "South")])), "56");
  assert.equal(await run2("Lost Tool Loans in North or South", rows([C("State", "eq", "Lost"), C("Branch", "eq", "North"), C("Branch", "eq", "South")], { join: "or" })), "56");
  assert.equal(await run2("Lost Tool Loans in North or South", rows([C("State", "eq", "Lost"), C("Branch", "eq", "North")])), "56"); // the dropped one is put back
  assert.equal(await run2("Tool Loans that are either open or over 300 in fee, and lent after 13 February 2026", count([C("State", "eq", "Open"), C("Fee", "gt", "300"), C("LentOn", "gt", "2026-02-13")])), 3); // overlap counted once
  assert.equal(await run2("Tool Loans that are open or have a fee over 300", count([C("State", "eq", "Open"), C("Fee", "gt", "300")])), 4); assert.equal(await run2("open Tool Loans with a fee of 300 or more", count([C("State", "eq", "Open"), C("Fee", "gte", "300")], { join: "or" })), 1);
  assert.equal(await run2("Tool Loans in North and open or over 300 in fee", count([C("Branch", "eq", "North"), C("State", "eq", "Open"), C("Fee", "gt", "300")])), "ask");
});
test("what cannot be done is refused by name, its neighbour is not", () => {
  const no: [string, Call, RegExp][] = [["What is the average fee in Tool Loans?", count([]), /Averages/], ["Total fee of the open Tool Loans", count([C("State", "eq", "Open")]), /Adding up/], ["What percentage of Tool Loans is lost?", count([C("State", "eq", "Lost")]), /Percentages/], ["How many Tool Loans per branch?", count([]), /per group/], ["Tool Loans where the remark does not mention rust", rows([C("Remark", "neq", "rust")]), /NOT contain/], ["Tool Loans without a remark", rows([C("Remark", "eq", "")]), /empty/], ["Tool Loans where the deposit is higher than the fee", rows([C("Deposit", "gt", "Fee")]), /one field with another/], ["Tool Loans by branch, then by fee", rows([], { order_by: "Branch" }), /two fields/], ["Tool Loans lent after 2 pm yesterday", rows([C("LentOn", "gte", "2026-03-09")]), /time of day/]];
  for (const [text, call, re] of no) { const c = logic(text, call); assert.equal(c.call?.name, "reject", text); assert.match(c.say ?? "", re); assert.equal(check(env, text, undefined, call, off).rule, undefined); }
  for (const [text, call] of [["What is the total number of open Tool Loans?", count([C("State", "eq", "Open")])], ["Tool Loans with the 3 highest fees", rows([], { order_by: "Fee", order: "desc", limit: 3 })], ["How many Tool Loans are lost?", count([C("State", "eq", "Lost")])], ["Tool Loans that got lost, I mean the number of lost ones", count([C("State", "eq", "Lost")])], ["Tool Loans with a fee over 100", rows([C("Fee", "gt", "100")])]] as [string, Call][]) assert.equal(logic(text, call).rule, undefined, text);
  assert.equal(logic("How many different branches are in Tool Loans?", count([])).call?.name, "clarify");
});
