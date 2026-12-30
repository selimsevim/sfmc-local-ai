// What the app knows of the account, and how lists are read. When something is read: see lookup.ts.
// The fields of a data extension are read when a question first needs them (learn), then remembered. Example rows are only looked at in memory: what stays is a short list of values such as "Paid | Open".
import type { Asset, Environment, Field } from "../app/core/catalogue.ts";
import type { Placed } from "../app/core/folders.ts";
import type { Need } from "../app/core/need.ts";
import { list, normalizeResponse } from "../app/core/responses.ts";
import { log } from "./home.ts";

/** unread: the fields were never read. stale: read a while ago, so read again when used. */
export type Known = Asset & { folderId?: string; unread?: boolean; /** its fields are known, but no example values were read */ bare?: boolean; stale?: boolean; /** when Salesforce last named it */ seen?: number; /** when its fields were read */ readAt?: number };
export type Outline = Environment & { assets: Known[]; activityFolders?: Placed[]; /** what could not be read completely, by type */ gaps?: Record<string, string>; /** when every data extension was last read */ listed?: string; /** what was looked up, and when */ cache?: Record<string, { at: number; n: number }> };
type Read = (tool: string, args: Record<string, unknown>, x?: { discovery: true }) => Promise<any>;
const SIZE = 50, PAGES = 2000, SMALL = 500, j = JSON.stringify, idOf = (x: any) => String(x.id ?? x.queryDefinitionId);
const pool = async <T>(l: T[], n: number, f: (x: T) => Promise<unknown>) => { const q = [...l]; await Promise.all(Array.from({ length: n }, async () => { for (let x = q.shift(); x !== undefined; x = q.shift()) await f(x); })); };
const odata = (extra = {}) => (page: number) => ({ query_json: j({ $page: page, $pagesize: SIZE, ...extra }) }), none: Environment = { name: "", assets: [], folders: [], terms: [], now: "" };

/** Every page, until the server has no more. The first page says how many there are, so the others come several at a time. Says so when it had to stop early. */
export async function everyPage(read: Read, tool: string, way: (page: number) => Record<string, unknown>, max = PAGES): Promise<{ items: any[]; total: number; complete: boolean }> {
  const seen = new Map<string, any>(); let count: number | undefined, page = 1; const take = async (p: number) => { const r = await read(tool, way(p), { discovery: true }), items = list(tool, r), before = seen.size; for (const x of items) seen.set(`${idOf(x)}:${x.version ?? ""}`, x); count = r.count ?? r.totalResults ?? count; return { n: items.length, more: seen.size > before }; };
  const done = (n: number, more: boolean) => !more || (count !== undefined ? seen.size >= count : n < SIZE), end = (complete: boolean) => ({ items: [...seen.values()], total: count ?? seen.size, complete });
  for (; page <= max; ) { const first = await take(page++); if (done(first.n, first.more)) return end(count === undefined || seen.size >= count); if (count === undefined) continue;
    const rest = Array.from({ length: Math.min(max - page + 1, Math.ceil(count / first.n) - page + 1) }, (_, i) => page + i); page += Math.max(rest.length, 0); await pool(rest, 5, take); if (seen.size >= count) return end(true); }
  return end(false);
}

/** Every data extension, page by page through `add`. Folders give nearly all; a search on every letter finds those in folders this user cannot see. */
export async function allDataExtensions(read: Read, add: (l: any[]) => void): Promise<{ found: number; /** what is missing, in words */ gap?: string }> {
  const seen = new Set<string>(), take = (l: any[]) => { const n = l.filter((x) => !seen.has(idOf(x))); for (const x of n) seen.add(idOf(x)); if (n.length) add(n); return n.length; }; let bad = 0, cut = 0, error: unknown, found = 0;
  const part = async (tool: string, way: (page: number) => Record<string, unknown>, max = PAGES) => { try { const r = await everyPage(read, tool, way, max); if (max > 1 && !r.complete) cut++; return take(r.items); } catch (e) { log("all data extensions", e); bad++; error = e; return 0; } };
  let folders: any[] = []; try { folders = (await everyPage(read, "sfmc_get_data_extension_folders", odata())).items; } catch (e) { bad++; error = e; }
  await pool(folders, 6, (f) => part("sfmc_get_data_extensions_by_category", (page) => ({ categoryId: String(f.id), ...odata()(page) })));
  const letters = [..."abcdefghijklmnopqrstuvwxyz0123456789"], search = (max: number) => async (c: string) => { found += await part("sfmc_get_data_extensions", odata({ $search: c }), max); };
  if (seen.size <= SMALL) await pool(letters, 6, search(PAGES)); else { await pool(letters, 6, search(1)); if (found) await pool(letters, 6, search(PAGES)); } // in a large account all pages of every letter only when the first ones show that something is missing
  if (!seen.size && bad) throw error; return { found: seen.size, ...((bad || cut) && { gap: "some parts could not be read" }) };
}
export const saidNow = (d = new Date()) => d.toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** Short lists such as Paid | Open | Cancelled, so that the model can use the words of the account. */
const valuesOf = (rows: Record<string, unknown>[], f: { name: string; type: string; isPrimaryKey?: boolean }) => { const l = [...new Set(rows.map((r) => r[f.name.toLowerCase()]).filter((v) => typeof v === "string" && v !== ""))] as string[]; return f.type === "Text" && !f.isPrimaryKey && rows.length >= 10 && l.length > 1 && l.length <= 6 && l.every((v) => v.length <= 20) ? l.sort() : undefined; };
/** Reads the fields of these data extensions, and only when needed example values (for a filter) and the send field (to find a person). Throws only when fields cannot be read; without rows there are just no example values. */
export async function learn(call: (tool: string, args: Record<string, unknown>) => Promise<any>, l: Known[], need: Need = { values: true, person: true }): Promise<void> {
  await pool(l, 5, async (a) => {
    const [fields, rows, detail] = await Promise.all([call("sfmc_get_data_extension_fields", { id: a.id }), need.values ? call("sfmc_query_data_extension_rows", { key: a.key, page_size: SIZE }).catch(() => null) : null, need.person ? call("sfmc_get_data_extension", { id: a.id }).catch(() => null) : null]);
    const known = normalizeResponse(none, "sfmc_get_data_extension_fields", { id: a.id }, fields).fields as any[], sample = (rows?.items ?? []).map((r: any) => Object.fromEntries(Object.entries({ ...r.keys, ...r.values }).map(([k, v]) => [k.toLowerCase(), v])));
    let send: unknown; try { send = detail && normalizeResponse(none, "sfmc_get_data_extension", { id: a.id }, detail).sendableField; } catch { /* only needed to find a person by key */ }
    a.fields = known.map((f): Field => ({ name: f.name, type: f.type, length: f.length, primaryKey: f.isPrimaryKey || undefined, required: !f.isNullable || undefined, default: f.defaultValue, values: valuesOf(sample, f) })); if (typeof send === "string") a.sendableField = send; a.readAt = Date.now(); delete a.unread; delete a.stale; if (need.values) delete a.bare; else a.bare = true;
  });
}
