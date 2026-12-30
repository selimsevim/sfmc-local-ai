// node live/discover.ts: reads what the account offers and builds the local catalogue. Prints counts and API field names only.
import type { Placed } from "../app/core/folders.ts";
import { ALLOWED, classify } from "../app/core/safety.ts";
import type { Asset, Environment } from "../app/core/catalogue.ts";
import { assetKind, JOURNEY_STATUS, list, normalizeResponse } from "../app/core/responses.ts";
import { CallError, connect, type Live } from "./connect.ts";
import { hideCatalogue, load, log, main, save, say } from "./home.ts";

const MAX = 2000, j = JSON.stringify;
export async function discover(live: Live) {
  const problems: Record<string, string> = {}, raw: any = { detail: {}, fields: {}, sample: {} };
  const pool = async <T>(l: T[], f: (x: T) => Promise<void>) => { const q = [...l]; await Promise.all(Array.from({ length: 3 }, async () => { for (let x = q.shift(); x !== undefined; x = q.shift()) await f(x); })); };
  /** Reads pages until the server has no more, with the first way of asking that it accepts. */
  async function all(label: string, tool: string, ways: ((page: number) => Record<string, unknown>)[]) {
    for (const way of ways) try {
      const seen = new Map<string, any>(); let count = Infinity;
      for (let page = 1; seen.size < Math.min(count, MAX) && page <= 100; page++) {
        const r = await live.call(tool, way(page), { discovery: true }), items = list(tool, r), before = seen.size;
        for (const x of items) seen.set(`${x.id ?? x.queryDefinitionId ?? j(x)}:${x.version ?? ""}`, x);
        count = r.count ?? r.totalResults ?? Infinity; if (seen.size === before) break;
      }
      if (Number.isFinite(count) && seen.size < count) problems[label] = `incomplete: ${seen.size} of ${count}`; else delete problems[label];
      return [...seen.values()];
    } catch (e) { log(`discovery: ${label}`, e); problems[label] = e instanceof CallError ? e.kind : "unexpected answer"; if (e instanceof CallError && e.kind === "permission") break; }
    return [];
  }
  const odata = (extra = {}) => (page: number) => ({ query_json: j({ $page: page, $pagesize: 50, ...extra }) });
  /** There is no plain list: a search word is required. So search every letter and digit, and read every folder as a second way. */
  async function dataExtensions() {
    let parts = 0; const seen = new Map<string, any>(), failed: string[] = [], add = (l: any[]) => { for (const x of l) seen.set(String(x.id), x); };
    raw.deFolders = await all("data extension folders", "sfmc_get_data_extension_folders", [odata()]);
    const one = async (tool: string, way: (page: number) => Record<string, unknown>) => { const label = `part ${parts++}`, l = await all(label, tool, [way]); if (problems[label]) failed.push(problems[label]); delete problems[label]; add(l); };
    await pool([..."abcdefghijklmnopqrstuvwxyz0123456789"], (c) => one("sfmc_get_data_extensions", odata({ $search: c }))); raw.bySearch = seen.size;
    await pool(raw.deFolders.slice(0, 200), (f: any) => one("sfmc_get_data_extensions_by_category", (page) => ({ categoryId: String(f.id), ...odata()(page) })));
    if (failed.length) problems["data extensions"] = `${failed.length} of the partial lists failed: ${[...new Set(failed)].join(", ")}`;
    return [...seen.values()];
  }
  [raw.de, raw.assets, raw.automations, raw.queries, raw.journeys, raw.categories] = await Promise.all([
    dataExtensions(),
    all("content", "sfmc_search_content_builder_assets", [(page) => ({ body_json: j({ page: { page, pageSize: 50 } }) }), (page) => ({ body_json: j({ page: { page, pageSize: 50 }, query: { property: "name", simpleOperator: "like", value: "" } }) })]),
    all("automations", "sfmc_get_automations", [odata(), () => ({})]),
    all("SQL queries", "sfmc_get_sql_queries", [(page) => ({ page, page_size: 50 })]),
    all("journeys", "sfmc_get_journeys", [(page) => ({ page, page_size: 50, mostRecentVersionOnly: false }), () => ({ page_size: 50, mostRecentVersionOnly: false })]),
    all("content folders", "sfmc_get_content_categories", [odata()]),
  ]);
  const get = async (label: string, tool: string, id: string, into: any) => { try { into[id] = await live.call(tool, { id }); } catch (e) { log(`discovery: ${label}`, e); problems[label] = e instanceof CallError ? e.kind : "unexpected answer"; } };
  const idOf = (x: any) => String(x.id ?? x.queryDefinitionId);
  await pool(raw.de.slice(0, 300), async (d: any) => {
    await get("data extension fields", "sfmc_get_data_extension_fields", idOf(d), raw.fields); await get("data extension settings", "sfmc_get_data_extension", idOf(d), raw.detail);
    try { raw.sample[idOf(d)] = await live.call("sfmc_query_data_extension_rows", { key: d.key, page_size: 50 }); } catch (e) { log("discovery: rows", e); problems.rows = e instanceof CallError ? e.kind : "unexpected answer"; }
  });
  await Promise.all([pool(raw.automations.slice(0, 100), (x: any) => get("automation details", "sfmc_get_automation", idOf(x), raw.detail)), pool(raw.queries.slice(0, 100), (x: any) => get("SQL query details", "sfmc_get_sql_query", idOf(x), raw.detail))]);

  const assets: Asset[] = [];
  const none: Environment = { name: "live", assets: [], folders: [], terms: [], now: "" };
  const folderName = new Map(raw.categories.map((c: any) => [String(c.id), c.name]));
  for (const d of raw.de) {
    const id = idOf(d); if (!raw.fields[id]) continue; // without its fields the app could not check anything
    try {
      const { fields } = normalizeResponse(none, "sfmc_get_data_extension_fields", { id }, raw.fields[id]), detail = raw.detail[id] && normalizeResponse(none, "sfmc_get_data_extension", { id }, raw.detail[id]);
      const rows = (raw.sample[id]?.items ?? []).map((r: any) => Object.fromEntries(Object.entries({ ...r.keys, ...r.values }).map(([k, v]) => [k.toLowerCase(), v])));
      const values = (f: any) => { const l = [...new Set(rows.map((r: any) => r[f.name.toLowerCase()]).filter((v: any) => typeof v === "string" && v !== ""))] as string[]; return f.type === "Text" && !f.isPrimaryKey && rows.length >= 10 && l.length > 1 && l.length <= 6 && l.every((v) => v.length <= 20) ? l.sort() : undefined; };
      assets.push({ kind: "data_extension", name: d.name, key: d.key, id, sendableField: typeof detail?.sendableField === "string" ? detail.sendableField : undefined, fields: fields.map((f: any) => ({ name: f.name, type: f.type, length: f.length, primaryKey: f.isPrimaryKey || undefined, required: !f.isNullable || undefined, default: f.defaultValue, values: values(f) })) });
    } catch (e) { log("discovery: reading a data extension", e); problems["data extension fields"] = "unexpected answer"; }
  }
  for (const x of raw.assets) { const kind = assetKind(x.assetType); if (["email", "template", "content_block"].includes(kind)) assets.push({ kind: kind as any, name: x.name, id: idOf(x), key: x.customerKey ?? `${kind}:${x.name}`, folder: x.category?.name }); }
  for (const x of raw.automations) assets.push({ kind: "automation", name: x.name, id: idOf(x), key: x.key ?? `automation:${x.name}`, status: x.status });
  for (const x of raw.queries) assets.push({ kind: "sql_query", name: x.name, id: idOf(x), key: x.key ?? `sql_query:${x.name}` });
  for (const l of Object.values(Object.groupBy(raw.journeys as any[], idOf))) assets.push({ kind: "journey", name: l![0].name, id: idOf(l![0]), key: l![0].key ?? `journey:${l![0].name}`, versions: l!.toSorted((a, b) => a.version - b.version).map((x) => ({ version: x.version, status: JOURNEY_STATUS(x.status) })) });
  const folders: Environment["folders"] = raw.categories.map((c: any) => ({ tree: "asset" as const, name: c.name, id: String(c.id), ...(c.parentId && { parent: String(c.parentId) }) }));
  for (const c of raw.deFolders) folders.push({ tree: "data_extension" as any, name: c.name, id: String(c.id), ...(c.parentId && { parent: String(c.parentId) }) } as any);
  const activityFolders = await readActivityFolders(live).catch((e) => { log("discovery: folders of activities", e); problems["folders of queries, automations and journeys"] = e instanceof CallError ? e.kind : "unexpected answer"; return undefined; });
  const env: Environment & { activityFolders?: Placed[] } = { name: "live", assets, folders, ...(activityFolders && { activityFolders }), terms: load("terms.json") ?? [], now: new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 19) + "-06:00" };
  return { env, raw, problems };
}
/** Example rows are never written to disk, only how many there are. */
export const withoutRows = (raw: any) => ({ ...raw, sample: Object.fromEntries(Object.entries(raw.sample ?? {}).map(([k, v]: any) => [k, { count: v?.count }])) });
/** The folders of queries, automations and journeys: one short read-only list each. */
export async function readActivityFolders(live: Live): Promise<Placed[]> {
  return (await Promise.all(([["queryactivity", "sql_query"], ["automations", "automation"], ["journey", "journey"]] as const).map(async ([type, tree]) => {
    const seen = new Map<string, Placed>(); for (let page = 1; page <= 40; page++) { const r = await live.call("sfmc_get_activity_folders", { type, query_json: JSON.stringify({ $page: page, $pagesize: 50 }) }, { discovery: true }), l = list("sfmc_get_activity_folders", r), before = seen.size; for (const x of l) seen.set(String(x.id), { tree, name: String(x.name), id: String(x.id), ...(x.parentId !== undefined && { parent: String(x.parentId) }) }); if (seen.size === before || seen.size >= Number(r.count ?? 0)) break; }
    return [...seen.values()];
  }))).flat();
}
/** API field names of an answer, without anything that comes from the account itself. */
export function shape(x: any, hidden: Set<string>, path = "", depth = 0, out = new Set<string>()): Set<string> {
  if (Array.isArray(x)) { for (const y of x.slice(0, 20)) shape(y, hidden, path, depth, out); return out; }
  if (x && typeof x === "object" && depth < 3) for (const [k, v] of Object.entries(x)) {
    if (!/^[$a-zA-Z][A-Za-z]{0,40}$/.test(k) || hidden.has(k.toLowerCase())) continue;
    out.add(path + k); if (!/^(values|keys|attributes|data|content|views|slots|blocks|meta|metaData|metadata|arguments|configurationArguments|defaults|tags|links)$/.test(k)) shape(v, hidden, `${path}${k}.`, depth + 1, out);
  }
  return out;
}
if (import.meta.main) await main(async () => {
  const live = await connect(), needed = Object.keys(ALLOWED), offered = new Map(live.tools.map((t) => [t.name, t]));
  const { env, raw, problems } = await discover(live); hideCatalogue(env); save("tools.json", live.tools); save("raw.json", withoutRows(raw)); save("catalogue.json", env);
  say(`Server offers ${live.tools.length} tools: ${live.tools.filter((t) => t.annotations?.readOnlyHint === true).length} read-only, ${live.tools.filter((t) => t.annotations?.readOnlyHint !== true).length} that can change things (never called).`);
  say(`Lookups the app needs: ${needed.length}, of which ${needed.filter((n) => offered.has(n)).length} have their own tool. The others go through the server's general read tools.`);
  const odd = needed.flatMap((n) => { const t = offered.get(n); if (!t) return []; const p = Object.keys(t.inputSchema?.properties ?? {}), lost = ALLOWED[n].filter((k) => !p.includes(k)), must = (t.inputSchema?.required ?? []).filter((k: string) => !ALLOWED[n].includes(k)); return [lost.length && `${n} no longer takes ${lost.join(", ")}`, must.length && `${n} now requires ${must.join(", ")}`, t.annotations?.readOnlyHint !== true && `${n} is not labelled read-only, so it is blocked`].filter(Boolean); });
  say(`Differences from what the app expects: ${odd.join("; ") || "none"}`);
  say(`Folder tools the app does not use: ${live.tools.map((t) => t.name).filter((n) => /categor|folder/.test(n) && classify(n) === "read" && !ALLOWED[n]).join(", ") || "none"}`);
  say(`Catalogue: ${Object.entries(Object.groupBy(env.assets, (a) => a.kind)).map(([k, v]) => `${k} ${v!.length}`).join(", ") || "empty"}; folders ${env.folders.length}`);
  say(`Data extensions found by search: ${raw.bySearch}, by search and folders together: ${raw.de.length}`);
  say(`Problems: ${Object.entries(problems).map(([k, v]) => `${k} (${v})`).join(", ") || "none"}`);
  const names = new Set(env.assets.flatMap((a) => [a.name, a.key, ...(a.fields ?? []).map((f) => f.name)]).map((x) => x.toLowerCase()));
  for (const [label, x] of [["data extension", raw.de[0]], ["data extension settings", raw.detail[raw.de[0]?.id]], ["fields", raw.fields[raw.de[0]?.id]], ["rows", raw.sample[raw.de[0]?.id]], ["content", raw.assets[0]], ["automation", raw.automations[0]], ["automation details", raw.detail[raw.automations[0]?.id]], ["SQL query", raw.detail[raw.queries[0]?.queryDefinitionId ?? raw.queries[0]?.id]], ["journey", raw.journeys[0]]] as const) if (x) say(`Fields of ${label}: ${[...shape(x, names)].join(" ")}`);
  await live.close();
});
