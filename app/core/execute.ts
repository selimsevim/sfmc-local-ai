// Runs a validated plan and pulls out exactly what was asked. Response shapes are ASSUMED until checked against a live account.
import { whereIs } from "./folders.ts";
import { norm, resolve, type Asset, type Call, type Environment } from "./catalogue.ts";
import { UPDATE_TYPES } from "./explanations.ts";
import { isDate, wholeDays, type Cond } from "./dates.ts";
import type { Logic } from "./logic.ts";
import { assertAllowed } from "./safety.ts";
import { MAX_ROWS, translate, type FromStep, type Outcome } from "./translate.ts";

export type Mcp = (tool: string, args: Record<string, unknown>) => Promise<any>;
export type Result = { type: "answer"; value: unknown; notes: string[] } | Exclude<Outcome, { type: "plan" }>;
export const MAX_PAGES = 3;

export interface Options { logic?: Logic; wholeDays?: boolean }
const SERVER = "Dates are compared as stored in Marketing Cloud (server time, UTC-6 all year). Nothing is converted.";
/** Filters with grouping, or with whole days. Only plain "and" and plain "or" are sent to Salesforce; anything mixed becomes several plain questions whose answers are combined here. */
export async function run(env: Environment, call: Call, mcp: Mcp, o: Options = {}): Promise<Result> {
  const a = call.arguments, de = /^(read|count)_rows$/.test(call.name) && a.conditions?.length ? resolve(env, ["data_extension"], a.de) : []; if (de.length !== 1 || !(o.logic || o.wholeDays)) return single(env, call, mcp);
  const cross = <T,>(l: T[][]): T[][] => l.reduce<T[][]>((x, y) => x.flatMap((p) => y.map((q) => [...p, q])), [[]]), date = (f: string) => isDate(de[0], f);
  const given: Logic = o.logic ?? (a.join === "or" ? [a.conditions.map((c: Cond) => [c])] : a.conditions.map((c: Cond) => [[c]])), logic: Logic = o.wholeDays ? given.map((any) => any.flatMap((all) => cross(all.map((c) => wholeDays(date(c.field), c))).map((x) => x.flat()))) : given;
  // Checked live: with "not X", Salesforce sometimes leaves out the rows where the field is empty.
  const not = [...new Set(logic.flat(2).filter((c) => c.op === "neq" && !date(c.field)).map((c) => c.field))], blank = not.length ? [`Rows where ${not.join(" or ")} is empty may be missing.`] : [];
  const used = logic.flat(2).filter((c) => date(c.field)), name: Record<string, string> = { gte: "from", gt: "after", lt: "before", lte: "up to", eq: "exactly", neq: "not" }, note = used.length ? [`Dates used: ${[...new Set(used.map((c) => `${c.field} ${name[c.op] ?? c.op} ${c.value}`))].join(", ")}. ${SERVER}`] : [], { join: _, ...rest } = a, tell = (r: Result): Result => (r.type === "answer" ? { ...r, notes: [...r.notes, ...note, ...blank] } : r);
  if (logic.every((any) => any.length === 1)) return tell(await single(env, { ...call, arguments: { ...rest, conditions: logic.flat(2) } }, mcp));
  if (logic.length === 1 && logic[0].every((all) => all.length === 1)) return tell(await single(env, { ...call, arguments: { ...rest, conditions: logic[0].flat(), join: "or" } }, mcp));
  return tell(await several(env, de[0], { ...call, arguments: rest }, cross(logic).map((x) => x.flat()), mcp));
}
const cannot = (text: string): Result => ({ type: "reject", reason: "unsupported_request", text });
const num = (t?: string) => t === "Number" || t === "Decimal";
async function several(env: Environment, de: Asset, call: Call, all: Cond[][], mcp: Mcp): Promise<Result> {
  const a = call.arguments, type = (f: string) => de.fields!.find((x) => x.name.toLowerCase() === f.toLowerCase())?.type, val = (c: Cond) => (num(type(c.field)) ? String(Number(c.value)) : c.value.trim().toLowerCase()), key = (l: Cond[]) => [...new Set(l.map((c) => `${c.field.toLowerCase()} ${c.op} ${val(c)}`))].sort().join("&");
  const parts = all.filter((l, i) => all.findIndex((m) => key(m) === key(l)) === i), apart = parts.every((x, i) => parts.slice(i + 1).every((y) => x.some((c) => c.op === "eq" && y.some((d) => d.op === "eq" && d.field.toLowerCase() === c.field.toLowerCase() && val(d) !== val(c)))));
  if (parts.length > 8 || (!apart && parts.length > 3)) return cannot("That combination of filters is too large to answer correctly. Please ask for fewer alternatives at a time.");
  const ask = (conditions: Cond[], args: object = {}, name = call.name) => single(env, { name, arguments: { de: a.de, conditions, ...args } }, mcp), how = `Combined from ${parts.length} separate lookups.`;
  if (call.name === "count_rows" && !a.distinct_field) { // Rows that fit several alternatives are counted once: add the parts, take away the overlaps.
    let n = 0; for (let m = 1; m < 1 << parts.length; m++) { const x = parts.filter((_, i) => m & (1 << i)); if (apart && x.length > 1) continue; const r = await ask(x.flat()); if (r.type !== "answer") return r; n += (r.value as any).count * (x.length % 2 ? 1 : -1); } return { type: "answer", value: { count: n, complete: true }, notes: [how] }; }
  const size = Math.min(a.limit ?? 10, MAX_ROWS), from = ((a.page ?? 1) - 1) * size, need = call.name === "count_rows" ? MAX_PAGES * MAX_ROWS : from + size, pks = de.fields!.filter((f) => f.primaryKey).map((f) => f.name); if (need > MAX_PAGES * MAX_ROWS) return cannot("That page is too far down for a combined filter. Please narrow the filters.");
  if (call.name === "read_rows" && !apart && !pks.length) return cannot("These alternatives can overlap, and this data extension has no primary key to tell the rows apart. Please ask for one alternative at a time.");
  const columns = a.distinct_field ? [a.distinct_field] : a.columns && [...new Set([...a.columns, ...pks, ...(a.order_by ? [a.order_by] : [])])], got: Record<string, string>[] = []; let more = false;
  for (const p of parts) for (let page = 1, read = 0; read < need; page++) { const args = { ...(columns && { columns }), ...(a.order_by && { order_by: a.order_by, order: a.order ?? "asc" }), limit: MAX_ROWS, page }, r = await ask(p, args, "read_rows"); if (r.type !== "answer") return r; const l = r.value as Record<string, string>[], total = (r as any).total as number; got.push(...l); read += l.length; if (!l.length || read >= total) break; if (read >= need) more = true; }
  const get = (r: Record<string, string>, f: string) => r[f] ?? Object.entries(r).find(([k]) => k.toLowerCase() === f.toLowerCase())?.[1] ?? "";
  if (a.distinct_field) { const seen = new Set(got.map((r) => get(r, a.distinct_field)).filter((v) => v !== "")); return { type: "answer", value: { count: seen.size, complete: !more }, notes: [how, ...(more ? [`Partial: read ${got.length} rows, there are more.`] : [])] }; }
  let rows = apart ? got : [...new Map(got.map((r) => [JSON.stringify(pks.map((k) => get(r, k))), r])).values()];
  if (a.order_by) { const t = type(a.order_by), v = (r: Record<string, string>) => { const x = get(r, a.order_by); return x === "" ? null : num(t) ? Number(x) : t === "Date" ? Date.parse(x) : x.toLowerCase(); }, sign = a.order === "desc" ? -1 : 1; rows = rows.map((r) => [v(r), r] as const).sort(([x], [y]) => (x === y ? 0 : x === null ? -sign : y === null ? sign : x < y ? -sign : sign)).map(([, r]) => r); }
  const shown = rows.slice(from, from + size).map((r) => (a.columns ? Object.fromEntries(a.columns.map((k: string) => { const f = de.fields!.find((x) => x.name.toLowerCase() === k.toLowerCase())!.name; return [f, get(r, f)]; })) : r));
  return { type: "answer", value: shown, notes: [how, ...(more || rows.length > from + size ? [`Showing ${shown.length} rows. More rows match.`] : []), ...(a.limit > MAX_ROWS ? [`Showing ${MAX_ROWS} rows per page; ${a.limit} were requested.`] : [])] };
}
async function single(env: Environment, call: Call, mcp: Mcp): Promise<Result & { total?: number }> {
  const plan = translate(env, call);
  if (plan.type !== "plan") return plan;
  const notes = [...plan.notes], responses: any[] = [];
  for (const step of plan.steps) {
    const args: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(step.args)) {
      if (!v || typeof v !== "object" || !("$fromStep" in v)) { args[k] = v; continue; }
      const { $fromStep, value } = v as FromStep;
      const found = value === "contact key" ? responses[$fromStep].keys ?? [] : [responses[$fromStep].lastRunInstanceId].filter(Boolean);
      if (!found.length) return { type: "not_found", what: value };
      if (found.length > 1) return { type: "clarify", reason: "multiple_matching_records", candidates: found };
      args[k] = found[0];
    }
    assertAllowed(step.tool, args);
    responses.push(await mcp(step.tool, args));
  }
  const last = plan.steps.at(-1)!;
  if (call.name === "count_rows" && last.args.page_size === MAX_ROWS) {
    const rows = [...responses[0].items], total = responses[0].count;
    for (let page = 2; rows.length < total && page <= MAX_PAGES; page++) rows.push(...(await mcp(last.tool, { ...last.args, page })).items);
    if (rows.length < total) notes.push(`Partial: read ${rows.length} of ${total} rows.`);
    const seen = new Set(rows.map((r: any) => Object.values({ ...r.keys, ...r.values })[0]).filter((v) => v !== ""));
    return { type: "answer", value: { count: seen.size, complete: rows.length >= total }, notes };
  }
  if (call.name === "get_sql_query" && UPDATE_TYPES[responses[0].queryUpdateTypeName]) notes.push(UPDATE_TYPES[responses[0].queryUpdateTypeName]);
  if (call.name === "get_automation" && call.arguments.include === "runs") notes.push("Times are Marketing Cloud server time: UTC-6 all year, no daylight saving.");
  const seen = responses.at(-1); // a search answers with one page, so say when there is more
  if (/^(find|list)_/.test(call.name) && seen.count > seen.items.length) notes.push(`Partial: looked at ${seen.items.length} of ${seen.count} results.`);
  const value = present(env, call, seen), page = call.arguments.page ?? 1; if (call.name === "read_rows" && seen.count > seen.items.length && !(page > 1 && !seen.items.length)) notes.push(`Showing ${seen.items.length} of ${seen.count} matching rows${page > 1 ? `, page ${page}` : ""}.`);
  return { type: "answer", value, notes, ...(call.name === "read_rows" && { total: seen.count }) };
}

const row = (r: any) => ({ ...r.keys, ...r.values });
function present(env: Environment, { name, arguments: a }: Call, r: any): unknown {
  const words = norm(a.name_query ?? "").split(" ").filter(Boolean);
  const names = (items: any[]) => items.filter((x) => words.every((w) => norm(x.name).includes(w))).map((x) => x.id).filter((id, i, all) => all.indexOf(id) === i).sort();
  switch (name) {
    case "find_asset": return names(r.items.filter((x: any) => a.kind === "any" || x.assetType.name === a.kind));
    case "find_data_extension": case "find_automation": case "find_sql_query": case "find_journey": case "list_folder": return names(r.items);
    case "describe_data_extension": {
      const f = (r.fields ?? []).filter((x: any) => !a.field || x.name.toLowerCase() === a.field.toLowerCase());
      const folder = whereIs(env, "data_extension", r.categoryId);
      switch (a.aspect) {
        case "fields": return f.map((x: any) => x.name);
        case "primary_keys": return f.filter((x: any) => x.isPrimaryKey).map((x: any) => x.name);
        // A field with a default value may be left out of an import.
        case "required": return f.filter((x: any) => !x.isNullable && !x.defaultValue).map((x: any) => x.name);
        case "optional": return f.filter((x: any) => x.isNullable || x.defaultValue).map((x: any) => x.name);
        case "types": return f.map((x: any) => ({ name: x.name, type: x.type, length: x.length ?? null }));
        case "sendable": return r.isSendable;
        case "send_relationship": return r.sendableField ?? null;
        case "retention": return r.retentionDays ?? null;
        case "folder": return folder;
        default: return { type: r.deType, source: r.source ?? null, shared: r.shared, sendable: r.isSendable, field: r.sendableField ?? null, retention: r.retentionDays ?? null, folder };
      }
    }
    case "read_rows": return r.items.map(row);
    case "count_rows": return { count: r.count, complete: true };
    case "lookup_record": return (r.items ?? [r]).map(row);
    case "get_asset": {
      const all: Record<string, unknown> = { subject_line: r.views?.subjectline?.content ?? null, preheader: r.views?.preheader?.content ?? null, modified_date: r.modifiedDate, modified_by: r.modifiedBy.name, folder: whereIs(env, "asset", r.category.id) ?? r.category.name };
      return a.aspect && a.aspect !== "details" ? all[a.aspect] : all; // never the HTML
    }
    case "get_automation": return a.include === "runs" ? { status: r.status, start: r.startTime, end: r.endTime }
      // A paused automation keeps its schedule, so a schedule is never shown without the status.
      : a.include === "schedule" ? { schedule: r.schedule, status: r.status } : r[a.include];
    case "get_sql_query": {
      const all: Record<string, unknown> = { sql: r.queryText, target: r.targetName, update_type: r.queryUpdateTypeName };
      return a.aspect && a.aspect !== "details" ? all[a.aspect] : all;
    }
    case "validate_sql": return r.queryValid;
    case "get_journey": {
      if (a.aspect === "status" && !a.version) return r.items.map((x: any) => ({ version: x.version, status: x.status }));
      const j = r.items ? r.items[0] : r;
      if (!j) return null;
      const all: Record<string, unknown> = { status: j.status, version: j.version, steps: j.activities.map((x: any) => x.name) };
      return a.aspect && a.aspect !== "details" ? all[a.aspect] : all;
    }
    case "subscriber_status": return r.status;
  }
  throw new Error(`no presenter for ${name}`);
}
