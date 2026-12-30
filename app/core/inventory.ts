// "How many queries do we have?", "list all automations", "which journeys are paused?". The model's functions search by name or read one asset; none lists everything of a type.
// So the app recognises these requests itself. Strict on purpose: every word must be understood, otherwise the model's own choice stands.
import type { Call, Environment, Folder, Kind } from "./catalogue.ts";
import { allFolders, pathOf, placeOf, SEP } from "./folders.ts";
import type { Mcp } from "./execute.ts";
export type Listed = Kind | "folder";
export interface Request { kinds: Listed[]; tree?: Folder["tree"]; statuses: string[]; /** a status word Marketing Cloud does not use for this type */ unclear?: string; count: boolean }
export interface Item { kind: Listed; name: string; key: string; folder: string; status: string }
export interface Inventory { request: Request; items: Item[]; /** types that could not be read, with the error */ failed: { kind: Listed; error: unknown }[]; /** the saved account list was used, not Salesforce itself */ saved: Listed[]; partial: Listed[] }
export const PLURAL: Record<Listed, string> = { data_extension: "data extensions", sql_query: "SQL queries", automation: "automations", journey: "journeys", email: "emails", template: "templates", content_block: "content blocks", folder: "folders" };
export const SINGULAR: Record<Listed, string> = { data_extension: "data extension", sql_query: "SQL query", automation: "automation", journey: "journey", email: "email", template: "template", content_block: "content block", folder: "folder" };
const EVERYTHING: Listed[] = ["data_extension", "sql_query", "automation", "journey", "email", "template", "content_block"];
const NOUNS: [RegExp, Listed[], Folder["tree"]?][] = [
  [/\b(?:data extension|de) folders\b/g, ["folder"], "data_extension"], [/\b(?:content|content builder|email|asset) folders\b/g, ["folder"], "asset"], [/\bfolders\b/g, ["folder"]],
  [/\b(?:sql )?query activities\b|\b(?:sql )?queries\b|\bsqls\b/g, ["sql_query"]], [/\bdata extensions\b|\bdes\b|\bde's\b|\b(?:data )?tables\b/g, ["data_extension"]], [/\b(?:email )?templates\b/g, ["template"]], [/\b(?:content )?blocks\b/g, ["content_block"]],
  [/\bemails\b/g, ["email"]], [/\bjourneys\b/g, ["journey"]], [/\bautomations\b/g, ["automation"]], [/\bassets\b/g, EVERYTHING],
];
const FILLER = new Set("a the of our we us i me my you do does have has had got there are is in on it all any every each what which how many much number count total overall altogether together list show display give get see find tell know want need would like to can could please currently now right today exist exists existing available different account marketing cloud engagement sfmc salesforce system here and or with status statuses their name names by per also ones hi hello hey".split(" "));
const BACK = new Set("them those these they only just ones one that".split(" "));
// A journey counts once, not once per version. "Live" and similar words mean published.
const JOURNEY: Record<string, string> = { draft: "Draft", drafts: "Draft", published: "Published", live: "Published", running: "Published", active: "Published", activated: "Published", ongoing: "Published", paused: "Paused", stopped: "Stopped", sent: "Sent" };
const AUTOMATION: Record<string, string> = { paused: "Paused", scheduled: "Scheduled", running: "Running", ready: "Ready", building: "Building", stopped: "Stopped", error: "Error" };
const UNCLEAR = new Set(["active", "inactive", "live"]);

export function inventoryRequest(text: string, last?: Call): Request | null {
  let s = ` ${text.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ")} `; const kinds: Listed[] = []; let tree: Folder["tree"] | undefined;
  const count = /\bhow many\b|\bnumber of\b|\bcount\b|\btotal\b/.test(s);
  for (const [re, k, t] of NOUNS) s = s.replace(re, () => { for (const x of k) if (!kinds.includes(x)) kinds.push(x); if (t) tree = t; return " "; });
  if (kinds.includes("journey") || last?.arguments.kinds?.includes("journey")) s = s.replace(/\bin progress\b|\bup and running\b/g, "live");
  const words = s.split(" ").filter(Boolean); let back = false;
  if (!kinds.length) { if (last?.name !== "list_all" || !words.some((w) => BACK.has(w)) && !words.some((w) => w in JOURNEY || w in AUTOMATION)) return null; back = true; kinds.push(...last.arguments.kinds); tree = last.arguments.tree; }
  else if (!/\b(how many|number of|count|total|all|every|list|show|display|give|get|see|find)\b/.test(s) && !(/\b(what|which|any|do|are)\b/.test(s) && /\b(have|there|exist|exists|got|available)\b/.test(s)) && !(/\b(what|which)\b/.test(s) && words.some((w) => w in JOURNEY || w in AUTOMATION))) return null;
  const statuses: string[] = []; let unclear: string | undefined;
  for (const w of words) {
    const map = kinds.length === 1 ? (kinds[0] === "journey" ? JOURNEY : kinds[0] === "automation" ? AUTOMATION : undefined) : undefined;
    if (map && w in map) { if (!statuses.includes(map[w])) statuses.push(map[w]); } else if (kinds.length === 1 && kinds[0] === "automation" && UNCLEAR.has(w)) unclear = w; else if (!FILLER.has(w) && !(back && BACK.has(w))) return null;
  }
  return { kinds, ...(tree && { tree }), statuses, ...(unclear && { unclear }), count };
}
/** "How many automations failed yesterday?" must never be answered by counting the rows of some table. */
export function countsWrongThing(env: Environment, text: string, call: Call | null): Listed | null {
  if (call?.name !== "count_rows") return null; const s = text.toLowerCase(), m = s.match(/\b(?:how many|number of)\s+(?:[\p{L}-]+\s+){0,2}?(journeys|automations|sql queries|queries|templates|folders|data extensions)\b/u); if (!m || /\b(rows?|records?|entries)\b/.test(s)) return null;
  const named = env.assets.some((a) => a.kind === "data_extension" && [a.name, a.key].some((n) => n.length > 2 && s.includes(n.toLowerCase()))); return named ? null : ({ journeys: "journey", automations: "automation", templates: "template", folders: "folder", "data extensions": "data_extension" } as Record<string, Listed>)[m[1]] ?? "sql_query";
}
/** Where Salesforce gives no key, the account list holds a stand-in such as "journey:Welcome". That one is not for the reader. */
export const shownKey = (a?: { kind: string; name: string; key: string }) => (!a || a.key === `${a.kind}:${a.name}` ? "" : a.key);
const SIZE = 50, PAGES = 400;
export async function readInventory(env: Environment, request: Request, mcp: Mcp): Promise<Inventory> {
  const out: Inventory = { request, items: [], failed: [], saved: [], partial: [] }, known = (id: string) => env.assets.find((a) => a.id === id), item = (kind: Listed, x: any, status = ""): Item => ({ kind, name: x.name, key: shownKey(known(String(x.id))), folder: placeOf(env, known(String(x.id))), status });
  /** Every page. `complete` is false when Salesforce has more than was read. */
  const pages = async (tool: string, args: (page: number) => Record<string, unknown>, max = PAGES) => { const seen = new Map<string, any>(); let read = 0, total = 0; for (let p = 1; p <= max; p++) { const r = await mcp(tool, args(p)); total = r.count; read += r.items.length; for (const x of r.items) seen.set(`${x.id} ${x.version ?? ""}`, x); if (!r.items.length || read >= total) break; const l = Array.from({ length: Math.max(0, Math.min(max, Math.ceil(total / r.items.length)) - p) }, (_, i) => p + 1 + i); /* the first page says how many there are */ if (l.length > 1) { p += l.length; await Promise.all(Array.from({ length: 5 }, async () => { for (let n = l.shift(); n; n = l.shift()) { const x = await mcp(tool, args(n)); read += x.items.length; for (const y of x.items) seen.set(`${y.id} ${y.version ?? ""}`, y); } })); if (read >= total) break; } } return { items: [...seen.values()], complete: read >= total }; };
  const content = request.kinds.filter((k) => ["email", "template", "content_block"].includes(k)); let blocks: ReturnType<typeof pages> | undefined;
  await Promise.all(request.kinds.map(async (kind) => {
    try {
      if (kind === "folder") { for (const f of allFolders(env)) if (!request.tree || f.tree === request.tree) out.items.push({ kind, name: f.name, key: "", folder: pathOf(env, f).split(SEP).slice(0, -1).join(SEP), status: "" }); return; }
      if (kind === "data_extension") { out.saved.push(kind); for (const a of env.assets) if (a.kind === kind) out.items.push(item(kind, a)); if ((env as { gaps?: Record<string, string> }).gaps?.[kind]) out.partial.push(kind); return; } // Salesforce has no plain list of them: finding all takes about 60 calls
      if (content.includes(kind)) { const r = await (blocks ??= pages("sfmc_search_content_builder_assets", (page) => ({ body_json: JSON.stringify({ page: { page, pageSize: SIZE }, query: { property: "name", simpleOperator: "like", value: "" } }) }))); out.items.push(...r.items.filter((x) => x.assetType.name === kind).map((x) => item(kind, x))); if (!r.complete) out.partial.push(kind); return; }
      if (kind === "automation") { const r = await pages("sfmc_get_automations", (p) => ({ query_json: JSON.stringify({ $page: p, $pagesize: SIZE }) })); out.items.push(...r.items.map((x) => item(kind, x, x.status ?? known(x.id)?.status ?? ""))); if (!r.complete) out.partial.push(kind); return; }
      if (kind === "sql_query") { const r = await pages("sfmc_get_sql_queries", (page) => ({ page, page_size: SIZE })); out.items.push(...r.items.map((x) => item(kind, x))); if (!r.complete) out.partial.push(kind); return; }
      // Every version comes on its own line. A journey counts once: as published if any version is, otherwise by its newest version.
      let r = await pages("sfmc_get_journeys", () => ({ mostRecentVersionOnly: false, page_size: SIZE }), 1), versions = r.items.map((x) => ({ id: x.id, name: x.name, version: x.version, status: x.status }));
      if (!r.complete) { /* all of them were read just before: see live/lookup.ts */ versions = env.assets.filter((a) => a.kind === "journey").flatMap((a) => (a.versions ?? []).map((v) => ({ id: a.id, name: a.name, ...v }))); }
      for (const l of Object.values(Object.groupBy(versions, (v) => v.id))) { const live = l!.find((v) => v.status === "Published"), newest = l!.toSorted((a, b) => b.version - a.version)[0]; out.items.push(item(kind, newest, (live ?? newest).status)); }
    } catch (error) { out.failed.push({ kind, error }); }
  }));
  if (out.failed.length === request.kinds.length) throw out.failed[0].error;
  if (request.statuses.length) out.items = out.items.filter((x) => request.statuses.some((s) => (s === "Paused" ? /^paused/i.test(x.status) : x.status.toLowerCase() === s.toLowerCase())));
  out.items.sort((a, b) => request.kinds.indexOf(a.kind) - request.kinds.indexOf(b.kind) || a.name.localeCompare(b.name)); return out;
}
export const amount = (n: number, k: Listed) => `${n.toLocaleString("en-US")} ${n === 1 ? SINGULAR[k] : PLURAL[k]}`;
/** The answer in one line: "44 automations: 24 Ready, 15 Scheduled, 4 PausedSchedule, 1 Building". */
export function headline(v: Inventory): string {
  const q = v.request, part = (k: Listed) => { const l = v.items.filter((x) => x.kind === k), by = Object.entries(Object.groupBy(l, (x) => x.status || "")).filter(([s]) => s).sort((a, b) => b[1]!.length - a[1]!.length); return `${v.partial.includes(k) ? "At least " : ""}${l.length ? "" : "No "}${l.length ? amount(l.length, k) : PLURAL[k]}${q.statuses.length ? ` with status ${q.statuses.join(" or ")}` : by.length ? `: ${by.map(([s, x]) => `${x!.length} ${s}`).join(", ")}` : ""}`; };
  return q.kinds.filter((k) => !v.failed.some((f) => f.kind === k)).map(part).join(q.kinds.length > 1 ? "; " : "");
}
