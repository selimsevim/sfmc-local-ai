// Shared by all scenario files. Imports the app's own code only: nothing from evaluation/ or fixtures/.
import { createHash } from "node:crypto";
import type { Asset, Call, Environment, Field, Kind } from "../app/core/catalogue.ts";

export type Category = "standard" | "conversational" | "technical" | "complex" | "follow_up" | "ambiguous" | "refusal" | "correction" | "misspelling";
export type Example = [category: Category, user: string, expected: Call, extra?: { last?: Call; accept?: Call[] }];
export interface Scenario { env: Environment; examples: Example[] }

const f = (name: string) => (args: Record<string, unknown> = {}): Call => ({ name, arguments: args });
export const call = {
  findDe: (name_query: string) => f("find_data_extension")({ name_query }),
  folder: (kind: "data_extension" | "asset", folder: string) => f("list_folder")({ kind, folder }),
  de: (de: string, aspect: string, field?: string) => f("describe_data_extension")({ de, aspect, ...(field && { field }) }),
  rows: (de: string, where: object[] = [], rest: object = {}) => f("read_rows")({ de, ...(where.length && { conditions: where }), ...rest }),
  count: (de: string, where: object[] = [], rest: object = {}) => f("count_rows")({ de, ...(where.length && { conditions: where }), ...rest }),
  lookup: (de: string, by: "subscriber_key" | "email" | "primary_key", value: string) => f("lookup_record")({ de, by, value }),
  findAsset: (kind: string, name_query: string) => f("find_asset")({ kind, name_query }),
  asset: (asset: string, aspect?: string) => f("get_asset")({ asset, ...(aspect && { aspect }) }),
  findAuto: (name_query: string) => f("find_automation")({ name_query }),
  auto: (automation: string, include: string) => f("get_automation")({ automation, include }),
  findSql: (name_query: string) => f("find_sql_query")({ name_query }),
  sql: (query: string, aspect?: string) => f("get_sql_query")({ query, ...(aspect && { aspect }) }),
  validate: (text: string) => f("validate_sql")({ text }),
  findJourney: (args: { name_query?: string; status?: string }) => f("find_journey")(args),
  journey: (journey: string, rest: object = {}) => f("get_journey")({ journey, ...rest }),
  status: (by: "subscriber_key" | "email", value: string) => f("subscriber_status")({ by, value }),
  which: (...candidates: string[]) => f("clarify")({ reason: "multiple_matching_assets", candidates }),
  field: (...candidates: string[]) => f("clarify")({ reason: "multiple_matching_fields", candidates }),
  ask: (reason: string, ...candidates: string[]) => f("clarify")({ reason, ...(candidates.length && { candidates }) }),
  no: (reason: string) => f("reject")({ reason }),
  fact: (fact: string) => f("correct_premise")({ fact }),
};
export const w = (field: string, op: string, value: string) => ({ field, op, value });

const TYPES: Record<string, string> = { e: "EmailAddress", d: "Date", n: "Number", m: "Decimal", b: "Boolean", p: "Phone" };
/**
 * One line per asset:  kind | name | then, by kind
 *   de:       key | folder | send field or - | fields | options (bu=, filtered=, synced, shared)
 *   journey:  folder | 1:Stopped,2:Published       automation: folder | status       others: folder
 *   term:     meaning
 * Fields: * primary key, ! required, =default, :type letter (text if none), {known values, _ for a space}
 */
export function environment(name: string, now: string, text: string): Environment {
  const id = (s: string) => createHash("sha256").update(`${name}:${s}`).digest("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, "$1-$2-$3-$4-$5");
  const env: Environment = { name, now, assets: [], folders: [], terms: [] };
  for (const l of text.trim().split("\n")) {
    const [kind, title, ...x] = l.split("|").reduce<string[]>((parts, p) => { // keep | inside {a|b}
      const open = parts.at(-1); if (open && open.lastIndexOf("{") > open.lastIndexOf("}")) parts[parts.length - 1] += `|${p}`; else parts.push(p);
      return parts;
    }, []).map((s) => s.trim());
    if (kind === "term") { env.terms.push({ term: title, meaning: x[0] }); continue; }
    if (kind !== "de") {
      env.assets.push({ kind: kind as Kind, name: title, key: `${kind}:${title}`, id: id(kind + title), folder: x[0],
        ...(kind === "automation" && { status: x[1] }),
        ...(kind === "journey" && { versions: x[1].split(",").map((v) => ({ version: +v.split(":")[0], status: v.split(":")[1] })) }) });
      continue;
    }
    const [key, folder, send, fields, options = ""] = x, opt = Object.fromEntries(options.split(";").filter(Boolean).map((o) => o.split("=")));
    env.assets.push({
      kind: "data_extension", name: title, key, id: id(key), folder, businessUnit: opt.bu ?? "Main", ...(send !== "-" && { sendableField: send }),
      deType: opt.filtered ? "filtered" : "synced" in opt ? "synchronized" : "standard", ...(opt.filtered && { source: opt.filtered }), ...("shared" in opt && { shared: true }),
      fields: fields.split(/\s+/).map((s): Field => {
        const m = s.match(/^(\w+)([*!]?)(?:=(\w+))?(?::([a-z]))?(?:\{(.+)\})?$/);
        if (!m) throw new Error(`${name}/${title}: cannot read field ${s}`);
        const [, field, mark, def, type, values] = m;
        return { name: field, type: type ? TYPES[type] : "Text", ...(!type && { length: 50 }), ...(mark === "*" && { primaryKey: true }), ...(mark && { required: true }), ...(def && { default: def }), ...(values && { values: values.split("|").map((v) => v.replaceAll("_", " ")) }) };
      }),
    });
  }
  for (const a of env.assets) {
    const tree = a.kind === "data_extension" ? "data_extension" as const : ["email", "content_block", "template"].includes(a.kind) ? "asset" as const : null;
    if (tree && !env.folders.some((x) => x.tree === tree && x.name === a.folder)) env.folders.push({ tree, name: a.folder!, id: id(tree + a.folder) });
  }
  return env;
}
