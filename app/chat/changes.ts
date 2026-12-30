// What stands between a form and Salesforce: checks before a change, the exact call, and a look afterwards whether it really happened.
import { randomUUID } from "node:crypto";
import { resolve, type Asset, type Environment } from "../core/catalogue.ts";
import type { ChangeCall } from "../core/approvals.ts";
import { allFolders, mayHold, pathOf, type Placed } from "../core/folders.ts";
import { LABEL, TYPES, type Draft, type FieldDraft, type FolderTree, type Target } from "../core/order.ts";
import { checkSql } from "../core/safety.ts";
import { everyPage } from "../../live/outline.ts";
import type { Live } from "../../live/connect.ts";
type Read = Live["call"]; const low = (s: unknown) => String(s ?? "").trim().toLowerCase(), j = JSON.stringify, SIZE = 50;
const page = (extra = {}) => (p: number) => ({ query_json: j({ $page: p, $pagesize: SIZE, ...extra }) }), idOf = (x: any) => String(x.id ?? x.queryDefinitionId);
const TYPE: Record<string, string> = { sql_query: "queryactivity", automation: "automations" };
async function complete(l: ReturnType<typeof everyPage>) { const r = await l; if (!r.complete) throw new Error("the list from Salesforce is not complete"); return r.items; }
const liveFolders = (read: Read, tree: string) => complete(tree === "data_extension" ? everyPage(read, "sfmc_get_data_extension_folders", page()) : tree === "asset" ? everyPage(read, "sfmc_get_content_categories", page()) : everyPage(read, "sfmc_get_activity_folders", (p) => ({ type: TYPE[tree], ...page()(p) })));
const queries = (read: Read) => complete(everyPage(read, "sfmc_get_sql_queries", (p) => ({ page: p, page_size: SIZE }))), automations = (read: Read) => complete(everyPage(read, "sfmc_get_automations", page()));
/** What Salesforce has now, not what the saved list says. */
async function now(read: Read, what: Draft["what"] | Target["what"], name: string, tree?: string): Promise<any[]> { return what === "data_extension" ? complete(everyPage(read, "sfmc_get_data_extensions", page({ $search: name }))) : what === "sql_query" ? queries(read) : what === "automation" ? automations(read) : liveFolders(read, tree!); }

/** Only the known parts of a form, whatever the page sent. */
export function clean(b: any, what: Draft["what"]): Draft {
  const s = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n), d: Draft = { what, name: s(b?.name, 200), folder: s(b?.folder, 64) || undefined };
  if (what === "folder") d.tree = ["data_extension", "asset", "sql_query", "automation"].includes(b?.tree) ? b.tree : undefined;
  if (what === "data_extension") { d.fields = (Array.isArray(b?.fields) ? b.fields : []).slice(0, 60).map((f: any): FieldDraft => ({ name: s(f?.name, 100), type: TYPES.includes(f?.type) ? f.type : "Text", ...(f?.type === "Text" && Number(f?.length) > 0 && { length: Math.floor(Number(f.length)) }), ...(f?.type === "Decimal" && { length: Math.floor(Number(f?.length)) || 18, scale: Math.floor(Number(f?.scale ?? 2)) || 0 }), ...(f?.primaryKey === true && { primaryKey: true }), ...((f?.required === true || f?.primaryKey === true) && { required: true }) })).filter((f: FieldDraft) => f.name); d.sendField = s(b?.sendField, 100) || undefined; d.key = s(b?.key, 200) || undefined; }
  if (what === "sql_query") { d.sql = String(b?.sql ?? "").trim().slice(0, 30_000); d.target = s(b?.target, 200) || undefined; d.update = ["overwrite", "append", "update"].includes(b?.update) ? b.update : undefined; }
  if (what === "automation") d.queries = (Array.isArray(b?.queries) ? b.queries : []).slice(0, 30).map((q: any) => ({ key: s(q?.key, 100), name: s(q?.name, 200) })).filter((q: any) => q.key);
  return d;
}
const targets = (env: Environment, d: Draft): Asset[] => (d.target ? resolve(env, ["data_extension"], d.target) : []);
/** What is missing or wrong, in words. Empty when it can be created. */
export function problems(env: Environment, d: Draft): string[] {
  const out: string[] = [], trees = d.what === "folder" ? d.tree : (d.what as FolderTree);
  if (!d.name) out.push("Give it a name."); else if (d.name.length > 100) out.push("The name can have at most 100 characters."); else if (d.what === "data_extension" && /[!@#$%^*()={}[\]\\.<>/":?|,&]/.test(d.name)) out.push("The name of a data extension can only have letters, numbers, spaces, - and _."); if (/^_/.test(d.name) && d.what === "data_extension") out.push("The name cannot start with _.");
  if (d.what === "folder" && !d.tree) out.push("Choose what the folder is for."); else if (!d.folder) out.push("Choose a folder."); else if (!allFolders(env).some((f) => mayHold(f, d.what) && f.id === d.folder && f.tree === trees)) out.push("I cannot find that folder in Salesforce. Choose another one.");
  if (d.what === "data_extension" && d.key) { if (!/^[\p{L}\p{N}_ -]{1,36}$/u.test(d.key)) out.push("The external key can only have letters, numbers, spaces, - and _, and at most 36 characters."); else if (env.assets.some((a) => a.kind === "data_extension" && low(a.key) === low(d.key))) out.push("Another data extension already has this external key."); }
  if (d.what === "data_extension") { const f = d.fields ?? [], names = f.map((x) => low(x.name)); if (!f.length) out.push("Add at least one field."); if (f.length > 50) out.push("At most 50 fields."); for (const x of new Set(names.filter((n, i) => names.indexOf(n) !== i))) out.push(`There are two fields called ${x}.`);
    for (const x of f) { if (!/^[\p{L}\p{N}_ -]{1,50}$/u.test(x.name)) out.push(`The field name ${x.name} can only have letters, numbers, spaces, - and _, and at most 50 characters.`); if (x.type === "Text" && (x.length ?? 0) > 4000) out.push(`${x.name}: a text can have at most 4000 characters.`); if (x.type === "Decimal" && ((x.length ?? 18) < 1 || (x.length ?? 18) > 38 || (x.scale ?? 2) < 0 || (x.scale ?? 2) > (x.length ?? 18))) out.push(`${x.name}: a decimal can have 1 to 38 digits in total, and not more than that after the point.`); if (x.primaryKey && x.type === "Text" && !x.length) out.push(`${x.name}: a primary key needs a length.`); }
    if (d.sendField) { const k = f.find((x) => low(x.name) === low(d.sendField)); if (!k) out.push("The field for sending is not one of the fields."); } }
  if (d.what === "sql_query") { const e = checkSql(d.sql ?? ""); if (!d.sql) out.push("Write the SQL."); else if (e) out.push(`The SQL cannot be used: ${e}.`); const t = targets(env, d); if (!d.target) out.push("Choose the data extension the result goes into."); else if (t.length !== 1) out.push(t.length ? `${t.length} data extensions are called ${d.target}. Use the key of the right one.` : `I know no data extension called ${d.target}.`); if (!d.update) out.push("Choose what happens to the rows that are already there."); }
  if (d.what === "automation") { const l = d.queries ?? []; if (!l.length) out.push("Choose at least one query."); if (l.length > 20) out.push("At most 20 queries."); for (const q of l) if (!env.assets.some((a) => a.kind === "sql_query" && a.key === q.key)) out.push(`The query ${q.name} is not in the account list. Choose another one.`); }
  return out;
}
/** The ids of the chosen queries as Salesforce has them now. An older account list, or a query made a moment ago, can lack the real one. */
export async function current(read: Read, env: Environment, d: Draft): Promise<string[]> {
  const l = await queries(read); return d.queries!.flatMap((q) => { const x = l.find((y) => y.key === q.key), a = env.assets.find((y) => y.kind === "sql_query" && y.key === q.key); if (!x || !a) return [`Salesforce does not show the query ${q.name} at the moment. If it is new, wait a minute and click again.`]; a.id = idOf(x); q.name = x.name; return []; });
}
export function creation(env: Environment, d: Draft): ChangeCall {
  const key = d.key ?? randomUUID().toUpperCase();
  if (d.what === "folder") return d.tree === "asset" ? { tool: "sfmc_create_content_folder", args: { name: d.name, parent_id: Number(d.folder) } } : { tool: "sfmc_create_folder", args: { content_type: d.tree === "data_extension" ? "dataextension" : TYPE[d.tree!], name: d.name, parent_folder_id: d.folder } };
  if (d.what === "sql_query") { const t = targets(env, d)[0]; return { tool: "sfmc_create_sql_query", args: { body_json: j({ name: d.name, key, queryText: d.sql, targetName: t.name, targetKey: t.key, targetUpdateTypeId: { overwrite: 0, update: 1, append: 2 }[d.update!], categoryId: Number(d.folder) }) } }; }
  if (d.what === "automation") return { tool: "sfmc_rest_create", args: { path: "/automation/v1/automations", body: { name: d.name, key, categoryId: Number(d.folder), steps: d.queries!.map((q, i) => ({ annotation: "", stepNumber: i, activities: [{ name: q.name, activityObjectId: env.assets.find((a) => a.kind === "sql_query" && a.key === q.key)!.id, objectTypeId: 300, displayOrder: 1 }] })) } } };
  const no = { isTemplateField: false, isHidden: false, isReadOnly: false, isInheritable: false, isOverridable: false, mustOverride: false };
  return { tool: "sfmc_create_data_extension", args: { body_json: j({ name: d.name, key, categoryId: Number(d.folder), isSendable: !!d.sendField, ...(d.sendField && { sendableCustomObjectField: d.fields!.find((f) => low(f.name) === low(d.sendField))!.name, sendableSubscriberField: "_SubscriberKey" }),
    fields: d.fields!.map((f, i) => ({ name: f.name, type: f.type, ...(f.type === "Text" && f.length && { length: f.length }), ...(f.type === "EmailAddress" && { length: 254 }), ...(f.type === "Decimal" && { length: f.length ?? 18, scale: f.scale ?? 2 }), isNullable: !(f.required || f.primaryKey), ordinal: i + 1, ...(f.primaryKey && { isPrimaryKey: true }), ...no })) }) } };
}
export function deletion(t: Target): ChangeCall {
  if (t.what === "sql_query") return { tool: "sfmc_rest_delete", args: { path: `/automation/v1/queries/${t.id}` } };
  if (t.what === "folder") return t.tree === "asset" ? { tool: "sfmc_delete_content_folder", args: { id: t.id } } : { tool: "sfmc_delete_folder", args: { folder_id: t.id } };
  return { tool: "sfmc_soap_delete", args: { object_type: t.what === "automation" ? "Automation" : "DataExtension", keys: { CustomerKey: t.key } } };
}
/** The same name in Salesforce now. Two folders may share a name when they are in different places. */
export async function taken(read: Read, d: Draft): Promise<boolean> { const l = await now(read, d.what, d.name, d.tree); return l.some((x) => low(x.name) === low(d.name) && (d.what !== "folder" || String(x.parentId ?? "") === d.folder)); }
type Made = Asset | { folder: string };
const asset = (d: Draft, x: { name: string; key: string; id: string }): Made => (d.what === "folder" ? { folder: x.id } : { kind: d.what, ...x, folderId: d.folder, ...(d.what === "data_extension" && { fields: d.fields!.map((f) => ({ name: f.name, type: f.type, length: f.length, primaryKey: f.primaryKey, required: f.required })), ...(d.sendField && { sendableField: d.sendField }) }) } as Asset);
/** The new asset as Salesforce shows it, or null when it is not there (yet). */
export async function created(read: Read, d: Draft): Promise<Made | null> {
  const x = (await now(read, d.what, d.name, d.tree)).find((y) => low(y.name) === low(d.name) && (d.what !== "folder" || String(y.parentId ?? "") === d.folder)); return x ? asset(d, { name: x.name, key: x.key, id: idOf(x) }) : null;
}
/** The new asset from the answer to the create call itself. The search of Salesforce finds new things only after a while. */
export function answered(d: Draft, call: ChangeCall, body: string, noId = false): Made | null {
  let r: any; try { r = JSON.parse(body); } catch { r = undefined; } const l = [r, r?.items?.[0], r?.data, r?.result].filter((x) => x && typeof x === "object"), id = l.map((x) => (d.what === "sql_query" ? x.queryDefinitionId ?? x.id : x.id)).find((x) => (typeof x === "string" && x) || typeof x === "number") ?? /<NewID>([1-9]\d*)<|"NewID"\s*:\s*"?([1-9]\d*)/i.exec(body)?.slice(1).find(Boolean);
  const sent = typeof call.args.body_json === "string" ? JSON.parse(call.args.body_json) : (call.args.body as any) ?? {}, key = l.map((x) => x.key ?? x.customerKey).find((x) => typeof x === "string" && x) ?? sent.key; if (id === undefined && noId && d.what !== "folder") return asset(d, { name: d.name, key: sent.key, id: sent.key }); return id === undefined ? null : asset(d, { name: d.name, key, id: String(id) });
}
const find = async (read: Read, t: Target) => (await now(read, t.what, t.name, t.tree)).find((x) => idOf(x) === t.id && low(x.name) === low(t.name));
export const exists = async (read: Read, t: Target): Promise<boolean> => !!(await find(read, t));

/** What is in a folder in Salesforce now: only this folder, not the folders in it. */
export async function within(env: Environment, read: Read, f: Placed): Promise<{ items: Target[]; folders: Target[]; other: number }> {
  const tree = f.tree as FolderTree, sub = (await liveFolders(read, tree)).filter((x) => String(x.parentId ?? "") === f.id && idOf(x) !== f.id).map((x): Target => ({ what: "folder", id: idOf(x), name: x.name, tree, place: `${pathOf(env, f)} > ${x.name}` }));
  const l = tree === "data_extension" ? await complete(everyPage(read, "sfmc_get_data_extensions_by_category", (p) => ({ categoryId: f.id, ...page()(p) }))) : tree === "sql_query" ? (await queries(read)).filter((x) => String(x.categoryId) === f.id) : tree === "automation" ? (await automations(read)).filter((x) => String(x.categoryId) === f.id) : [];
  return { items: l.map((x): Target => ({ what: tree as Target["what"], id: idOf(x), name: x.name, ...(x.key && { key: String(x.key) }) })).sort((a, b) => a.name.localeCompare(b.name)), folders: sub, other: tree === "asset" ? 1 : 0 };
}
/** Before a delete: is it still the same thing, what is in it, and what uses it. `stop` means it must not be deleted. */
export async function look(env: Environment, read: Read, t: Target): Promise<{ facts: [string, string][]; stop?: string; /** the real key: an older account list can have a stand-in */ key?: string }> {
  const facts: [string, string][] = [["Name", t.name]], few = (l: string[]) => (l.length ? `${l.slice(0, 5).join(", ")}${l.length > 5 ? ` and ${l.length - 5} more` : ""}` : "None found");
  if (t.place) facts.push(["Place", t.place]); else { const a = env.assets.find((x) => x.id === t.id && x.kind === t.what) as (Asset & { folderId?: string }) | undefined, f = a?.folderId ? allFolders(env).find((x) => x.tree === t.what && x.id === a.folderId) : undefined; if (f) facts.push(["Folder", pathOf(env, f)]); }
  const real = await find(read, t); if (!real) return { facts, stop: `Salesforce no longer has this ${LABEL[t.what]} under this name. Update the account list and ask again.` };
  if (t.what === "folder") { const sub = (await liveFolders(read, t.tree!)).filter((x) => String(x.parentId ?? "") === t.id && idOf(x) !== t.id), self = allFolders(env).find((f) => f.id === t.id && f.tree === t.tree); if (self?.shared) return { facts, stop: "This is a shared folder. It belongs to another business unit, so I do not delete it." }; if (!self?.parent || self.parent === "0") return { facts, stop: "This is a main folder of Marketing Cloud. It cannot be deleted." };
    const inside = t.tree === "data_extension" ? (await everyPage(read, "sfmc_get_data_extensions_by_category", (p) => ({ categoryId: t.id, ...page()(p) }), 1)).total : t.tree === "sql_query" ? (await queries(read)).filter((x) => String(x.categoryId) === t.id).length : t.tree === "automation" ? (await automations(read)).filter((x) => String(x.categoryId) === t.id).length : 0;
    if (sub.length || inside) return { facts: [...facts, ["Inside", [sub.length && `${sub.length} folder${sub.length === 1 ? "" : "s"}`, inside && `${inside} item${inside === 1 ? "" : "s"}`].filter(Boolean).join(", ")]], stop: "This folder is not empty. Only empty folders can be deleted." }; facts.push(["Inside", t.tree === "asset" ? "Salesforce refuses if it is not empty" : "Empty"]); }
  if (t.what === "data_extension") { const rows = await read("sfmc_query_data_extension_rows", { key: t.key, page_size: 1 }).then((r) => Number(r.count).toLocaleString("en-US"), () => "Could not be counted"); facts.push(["Rows that are lost", rows]);
    const name = new RegExp(`(?<![\\p{L}\\p{N}_])${t.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "iu"); facts.push(["Queries that use it", await queries(read).then((l) => few(l.filter((x) => low(x.targetName) === low(t.name) || (x.targetKey && x.targetKey === t.key) || name.test(String(x.queryText ?? ""))).map((x) => x.name)), () => "Could not be checked")]); }
  if (t.what === "sql_query") { const uses = await automations(read).then(async (l) => { if (l.length > 150) return `Not checked: there are ${l.length} automations`; const hit: string[] = [], q = [...l]; let bad = 0; await Promise.all(Array.from({ length: 5 }, async () => { for (let x = q.shift(); x; x = q.shift()) try { const d = await read("sfmc_get_automation", { id: idOf(x) }); if ((d.steps ?? []).some((s: any) => (s.activities ?? []).some((a: any) => String(a.activityObjectId) === t.id))) hit.push(x.name); } catch { bad++; } })); return `${few(hit)}${bad ? `. ${bad} could not be checked` : ""}`; }, () => "Could not be checked"); facts.push(["Automations that run it", uses]); }
  if (t.what === "automation") { const x = (await automations(read)).find((y) => idOf(y) === t.id); if (x?.status) { facts.push(["Status", String(x.status)]); if (/^running$/i.test(String(x.status))) return { facts, stop: "This automation is running now. Wait until it is done." }; } }
  const key = real.key ?? (t.what === "automation" ? (await read("sfmc_get_automation", { id: t.id })).key : undefined); if (!key && ["automation", "data_extension"].includes(t.what)) return { facts, stop: "Salesforce does not give the key of this one, so it cannot be deleted safely here." };
  return { facts, key: key && String(key) };
}
