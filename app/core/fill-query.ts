// "Create a query that takes everything from A and puts it in B": the model says which data extension is read and which is filled, the app writes the SELECT from the real fields.
// Only the plain case, every row and field. Conditions are for the person: the form says so.
import { norm, type Asset, type Environment } from "./catalogue.ts";
import { allFolders } from "./folders.ts";
import { renderPrompt } from "./prompt.ts";
import { buildContext } from "./catalogue.ts";
import type { Order, Step } from "./order.ts";
import type { Proposal } from "./proposal.ts";
import type { Shown } from "./thread.ts";
const NEW = "a new data extension", NONE = "not said", MAX = 6;
type Table = Asset & { folderId?: string };
/** Data extensions named in the request. A longer name goes first, so that "Orders" is not found inside "Orders Archive". */
export function tablesIn(env: Environment, text: string): Table[] {
  let left = ` ${norm(text)} `; const l = env.assets.filter((a) => a.kind === "data_extension").flatMap((a) => [...new Set([norm(a.name), norm(a.key ?? "")])].filter((n) => n.length > 2).map((n) => ({ a, n }))).sort((x, y) => y.n.length - x.n.length), names = new Set<string>(), out: Table[] = [];
  for (const { a, n } of l) if (names.has(n) || left.includes(` ${n} `)) { if (!names.has(n)) { names.add(n); left = left.replaceAll(` ${n} `, "  \u0001  "); } if (!out.includes(a)) out.push(a); }
  return out;
}
/** A new query without SQL. "Copy" is one too, unless the user named the query to copy or was just looking at it: then the copying is about the rows. */
export const fillsQuery = (env: Environment, p: Proposal, text: string, latest?: Shown) => p.asset_type === "sql_query" && (p.operation === "create" || (p.operation === "copy" && !env.assets.some((a) => a.kind === "sql_query" && norm(a.name) === norm(p.source ?? "") && ([a.name, a.key].some((n) => norm(n).length > 0 && ` ${norm(text)} `.includes(` ${norm(n)} `)) || (latest?.kind === "sql_query" && norm(latest.name) === norm(a.name))))));
/** What was copied in this conversation: "the old one" and "the new one" are these two, and the model is told so. */
export interface Pair { made?: Table; from?: Table }
const LABEL = { from: " (the old one, the original)", made: " (the new one, just created as a copy)" };
/** The original and the copy of this conversation, as the first assets the model sees, each marked as what it is. Without this "the old one" means nothing to it. */
export function withPair(env: Environment, prompt: string, pair: Pair): string {
  if (!pair.made) return prompt; const lines = prompt.split("\n"), at = lines.indexOf("Assets:"); if (at < 0) return prompt; const end = lines.findIndex((l, i) => i > at && !l.startsWith("- ")), rest = lines.slice(at + 1, end < 0 ? undefined : end).filter((l) => l !== "- none"), top: string[] = [];
  for (const k of ["from", "made"] as const) { const a = pair[k]; if (!a) continue; const head = `- data_extension: ${a.name}`, i = rest.findIndex((l) => (l === head || l.startsWith(`${head} [`)) && (!a.key || !l.includes(" [") || l.includes(`[${a.key}]`))); const line = i >= 0 ? rest.splice(i, 1)[0] : renderPrompt("", buildContext({ ...env, assets: [a] }, a.name)).split("\n").find((l) => l.startsWith(head)); if (line) top.push(`${head}${LABEL[k]}${line.slice(head.length)}`); }
  return [...lines.slice(0, at + 1), ...top, ...rest.slice(0, Math.max(0, 8 - top.length)), ...(end < 0 ? [] : lines.slice(end))].join("\n");
}
/** The model gave an existing data extension as the place to copy to: the rows are meant, and that is a query. A new name that is taken is not that: it stays a copy, and the form says that the name is taken. */
export const intoExisting = (env: Environment, p: Proposal): boolean => { const des = (x?: string) => env.assets.filter((a) => a.kind === "data_extension" && !!x && [a.name, a.key].some((n) => norm(n) === norm(x))); return p.operation === "copy" && p.asset_type === "data_extension" && des(p.source).length > 0 && des(p.destination).some((a) => !des(p.source).includes(a)) && !allFolders(env).some((f) => norm(f.name) === norm(p.destination ?? "")); };
export function question(l: Table[], text: string, pair: Pair = {}): { prompt: string; tool: object } {
  const names = [...new Set(l.map((a) => a.name))].slice(0, MAX), one = (e: string[], description: string) => ({ type: "string", enum: e, description });
  return { prompt: `Assets:\n${names.map((n) => `- data_extension: ${n}${n === pair.made?.name ? LABEL.made : n === pair.from?.name ? LABEL.from : ""}`).join("\n")}\nRequest: ${text.slice(0, 1000)}`, tool: { name: "set_query_tables", description: "The query reads rows from one data extension and writes them into another one", parameters: { type: "object", required: ["reads_from", "writes_to"], properties: { reads_from: one([...names, NONE], "Data extension the rows are taken from. The source"), writes_to: one([...names, NEW, NONE], "Data extension that is filled with the rows. The target") } } } };
}
export interface Way { from?: Table; to?: Table; /** the target does not exist yet */ fresh?: boolean; notes: string[] }
/** The answer, checked: only named data extensions, never the same one twice. "The new one" is the one made in this conversation, and so is an open target right after making one. */
export function wayOf(l: Table[], a: any, made?: Table, justNow = false): Way {
  const notes: string[] = [], pick = (x: unknown) => { const k = l.filter((t) => t.name === x); if (k.length > 1) notes.push(`There are ${k.length} data extensions called ${x}. Please fill in which one you mean.`); return k.length === 1 ? k[0] : undefined; };
  const to = pick(a?.writes_to), said = a?.reads_from === a?.writes_to ? undefined : pick(a?.reads_from), fresh = a?.writes_to === NEW;
  if (to || !(fresh || (justNow && said)) || !made || made.id === said?.id) return { from: said, to, fresh, notes }; return { from: said, to: made, notes: [...notes, `It writes to ${made.name}, which you created in this conversation. Change it if you mean another one.`] };
}
const q = (x: string) => `[${x}]`;
export function selectAll(env: Environment, from: Table, to?: Table): { sql: string; left: string[]; none?: boolean } | null {
  const all = (from.fields ?? []).map((f) => f.name); if (!all.length) return null; const there = to?.fields?.length ? new Set(to.fields.map((f) => f.name.toLowerCase())) : undefined, use = there ? all.filter((f) => there.has(f.toLowerCase())) : all; if (!use.length) return { sql: "", left: all, none: true };
  const shared = from.folderId ? allFolders(env).find((f) => f.tree === "data_extension" && f.id === from.folderId)?.shared : undefined;
  return { sql: `SELECT\n${use.map((f) => `  ${q(f)}`).join(",\n")}\nFROM ${shared === "Shared Data Extensions" ? "ENT." : ""}${q(from.name)}`, left: all.filter((f) => !use.includes(f)) };
}
/** After every copy of a data extension: a second form, with the query that brings the rows. Whether the user wants them is not guessed; a form that is not wanted is cancelled. */
export function withRows(env: Environment, o: Order, source?: string): Order {
  if (!("create" in o) || o.create.what !== "data_extension" || o.rest?.length) return o; const name = o.create.name; if (name && env.assets.some((a) => a.kind === "data_extension" && a.name.toLowerCase() === name.toLowerCase())) o = { ...o, notes: [`There is already a data extension called ${name}. Choose another name for this copy.`, ...o.notes] };
  const l = env.assets.filter((a) => a.kind === "data_extension" && !!source && [a.name, a.key].some((n) => norm(n) === norm(source))), s = l.length === 1 ? selectAll(env, l[0]) : null; if (!s?.sql) return o;
  const notes = o.notes.map((n) => n.replace(/Its rows are not copied\.$/, `Its rows are not copied in this step. Step 2 is a query that brings them. If you want an empty copy, cancel step 2.`));
  return { ...o, notes, rest: [{ draft: { what: "sql_query", name: "", sql: s.sql }, notes: [], fills: l[0] }] };
}
/** The offered query, once the copy exists: only the fields that both have, because the form could be edited. */
export function filling(env: Environment, x: Step, made: { name: string }, fields: { name: string; required?: boolean }[] = []): Step | null {
  const s = selectAll(env, x.fills!, { fields } as Table); if (!s?.sql) return null; const had = new Set((x.fills!.fields ?? []).map((f) => f.name.toLowerCase())), must = fields.filter((f) => f.required && !had.has(f.name.toLowerCase())).map((f) => f.name);
  return { ...x, draft: { ...x.draft, name: made.name, target: made.name, sql: s.sql }, notes: [`This query brings all rows of ${x.fills!.name} into ${made.name}, once you run it in Automation Studio. If you want an empty copy, cancel this step.`, ...(s.left.length ? [`Not in ${made.name}, so left out: ${s.left.slice(0, 8).join(", ")}${s.left.length > 8 ? ` and ${s.left.length - 8} more` : ""}.`] : []), ...(must.length ? [`${must.join(", ")} must be filled but is not in ${x.fills!.name}, so please add it to the SQL.`] : [])] };
}
/** Puts source, target and SQL into the form of a new query. */
export function fillQuery(env: Environment, o: Order, w: Way): Order {
  if (!("create" in o) || o.create.what !== "sql_query" || o.create.sql) return o; const d = o.create; o.notes.push(...w.notes); d.target = w.to?.name; if (w.to) d.name ||= w.to.name;
  if (!w.from) { o.notes.push("I am not sure which data extension it should read from, so please write the SQL, or ask again with \u201Cfrom \u2026 to \u2026\u201D."); return o; }
  const s = selectAll(env, w.from, w.to); if (!s) { o.notes.push(`I could not read the fields of ${w.from.name}, so please write the SQL.`); return o; }
  if (s.none) { o.notes.push(`${w.from.name} and ${w.to!.name} have no field with the same name, so please write the SQL.`); return o; }
  d.sql = s.sql; o.notes.push(`The SQL takes every row of ${w.from.name}. If you want only some of them, add a WHERE.`);
  if (s.left.length) o.notes.push(`Not in ${w.to!.name}, so left out: ${s.left.slice(0, 8).join(", ")}${s.left.length > 8 ? ` and ${s.left.length - 8} more` : ""}.`); if (!w.to && !w.fresh) o.notes.push("Please fill in which data extension it writes to."); return o;
}
