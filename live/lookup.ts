// Looks up in Salesforce what a question is about, when it is asked, and remembers it for a while. The account is never read as a whole:
// data extensions, content and journeys are searched by the words of the question; automations and SQL queries have short lists; folders are read when a place matters.
// Only the wish to see or count ALL data extensions needs every one of them, because Salesforce has no list of those. That goes on in the background.
import type { Asset, Call, Kind } from "../app/core/catalogue.ts";
import { norm } from "../app/core/catalogue.ts";
import type { Placed, Tree } from "../app/core/folders.ts";
import { inventoryRequest } from "../app/core/inventory.ts";
import { removing } from "../app/core/wish.ts";
import { assetKind, JOURNEY_STATUS, list } from "../app/core/responses.ts";
import { CallError } from "./connect.ts";
import { log } from "./home.ts";
import { allDataExtensions, everyPage, saidNow, type Known, type Outline } from "./outline.ts";

/** Used without asking again. */ export const FRESH = 30 * 60_000;
/** Used at once, and looked up again in the background for the next question. */ const DAY = 24 * 3_600_000;
const NO = "Salesforce does not allow your user to read them";
const JUST = 10 * 60_000, SIZE = 50, LARGE = 500, CUT = 2, j = JSON.stringify, idOf = (x: any) => String(x.id ?? x.queryDefinitionId);
type Group = "data_extension" | "content" | "journey" | "automation" | "sql_query"; const GROUPS: Group[] = ["data_extension", "content", "journey", "automation", "sql_query"];
type Read = (tool: string, args: Record<string, unknown>) => Promise<any>;
const groupOf = (k: string): Group => (["email", "template", "content_block"].includes(k) ? "content" : k) as Group, treeOf = (g: Group): Tree => (g === "content" ? "asset" : g);
const WORDS: [RegExp, Group][] = [[/\bjourneys?\b/i, "journey"], [/\bautomations?\b/i, "automation"], [/\b(?:sql|quer(?:y|ies))\b/i, "sql_query"], [/\b(?:e-?mails?|mails?|blocks?|templates?|assets?|content|subject ?lines?|preheaders?)\b/i, "content"], [/\b(?:des?|tables?|data extensions?|rows?|records?|fields?|columns?|primary keys?|retention|sendable)\b/i, "data_extension"]];
const ELSEWHERE = { shared_dataextension: "Shared Data Extensions", synchronizeddataextension: "Synchronized Data Extensions", salesforcedataextension: "Salesforce Data Extensions" };
/** A change of a folder itself: its type is not said, or only its name sounds like one. */
const ANY_FOLDER = /\b(?:delete|remove|drop|erase|empty|clear|get rid)\b.*\bfolders?\b|\b(?:create|make|build|add|set ?up|new)\b(?:\s+\w+){0,3}\s+(?:sub)?folders?\b/i;
/** Words that bring a query into a question about a data extension. */
const QUERY = /\b(?:sql|quer|writ|fill|feed|target|updat|popul|load|sourc|com(?:es?|ing) from|made|built)/i;
const PLACE = /\b(?:sub)?folders?\b|\b(?:where|located|location|breadcrumbs?|path|inside|under|within)\b|\bwhat(?:'s| is| are| do we have)? in\b/i;
const STOP = new Set(("a an the and or but not no of in on at to for from with without by as is are was were be been am do does did done has have had having can could will would shall should may might must i me my we us our you your it its they them their this that these those there here " +
  "who whom whose what which when where why how many much more most less least few any all some each every both either other others another same such only just also too very again still now then than so if else one ones first second third last latest newest oldest recent recently next previous before after since until between during about above below over under into inside out up down off per via " +
  "please thanks thank hi hello hey ok okay yes show shows list lists give get gets find finds see look looks tell say want wants need needs like know open pull fetch check count counts number numbers total sum average create creates created make makes made new add adds build delete deletes deleted remove drop empty rename change update updated edit copy copies copied duplicate duplicates clone clones replicate mirror twin identical similar prefix suffix renamed move run runs running ran start started stop stopped pause paused schedule scheduled send sends sent publish published active inactive live draft use uses used using write writes written read reads fill fills filled work works contain contains containing called named name names mean means exist exists happen happened " +
  "today yesterday tomorrow day days week weeks month months year years hour hours minute minutes date dates time times january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday " +
  "de des data extension extensions table tables row rows record records field fields column columns type types key keys primary external required optional value values folder folders subfolder subfolders place path location located breadcrumb journey journeys automation automations query queries sql email emails mail mails template templates block blocks content asset assets item items step steps version versions status target targets source activity activities subject line preheader setting settings detail details size retention sendable subscribed unsubscribed subscriber subscribers person people customer's account marketing cloud salesforce sfmc sorted sort order by descending ascending equal equals greater where").split(" "));
const SAME = ["order purchase bought", "book booking", "signup registr sign-up", "consent opt", "refresh sync import", "welcome joined"].map((l) => l.split(" "));
const stem = (w: string) => (/ies$/i.test(w) && w.length > 5 ? w.slice(0, -3) : /[^s]s$/i.test(w) && w.length > 4 ? w.slice(0, -1) : w);

/** What to search for. Each part is something the question may name; `ways` are spellings of the whole of it, `words` its single words. */
export function parts(text: string): { said: string; ways: string[]; words: string[] }[] {
  const out: { said: string; ways: string[]; words: string[] }[] = []; let s = ` ${text.replace(/’/g, "'").replace(/\S+@\S+/g, " , ")} `; // a person's address is never the name of an asset
  const push = (said: string, exact = false) => { const w = said.trim().split(/\s+/).filter(Boolean); if (!w.length || said.trim().length < 2 || out.some((x) => x.said === said.trim())) return; const whole = w.join(" "); out.push({ said: whole, ways: w.length === 1 ? [exact || /[_\d]/.test(whole) ? whole : stem(whole)] : [whole, ...(w.length < 5 ? [w.join("_"), w.join("")] : [])], words: w.length === 1 ? (/[_-]|[a-z][A-Z]/.test(whole) ? whole.replace(/([a-z])([A-Z])/g, "$1 $2").split(/[\s_-]+/) : []).filter((x) => x.length > 2) : w.filter((x) => x.length > 2 && !STOP.has(x.toLowerCase())).map(stem) }); };
  s = s.replace(/["“”]([^"“”]{2,100})["“”]|'([^']{2,100})'(?=[\s,.?!])/g, (_, a, b) => { push(a ?? b, true); return " , "; });
  let run: string[] = [], first = true; const plain = (w: string) => STOP.has(w.toLowerCase());
  const end = () => { if (run.every(plain) || (run.length === 1 && /^\d{1,2}$/.test(run[0]))) run = []; if (run.length) push(run.join(" ")); run = []; };
  for (const raw of s.split(/(\s+|[,;:?!()[\]{}<>=]+|\.(?=\s))/)) { if (!raw || /^\s+$/.test(raw)) continue; const w = raw.replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu, "").replace(/'s$/i, ""); if (!w) { end(); continue; } if (plain(w) && (first || !/^\p{Lu}/u.test(w) || w === "I")) { first = false; end(); continue; } first = false; run.push(w); } // "Email Preferences": an everyday word with a capital inside a sentence can be part of a name
  end(); return out.slice(0, 6);
}
/** Not finished yet, so there is no honest answer now. */
export class Reading extends Error { readonly found: number; constructor(found: number) { super("still reading"); this.found = found; } }

export class Lookup {
  #env: Outline; #read: Read; #save: () => void; #wait: number; #now: Map<string, Promise<void>> = new Map(); #gone = new Map<string, number>(); #changed = false; /** data extensions found so far, while all of them are read */ reading: number | null = null; /** names in the last question that nothing in the account is like */ unknown: string[] = [];
  constructor(env: Outline, read: Read, save: () => void, wait = 20_000) { this.#env = env; this.#read = read; this.#save = save; this.#wait = wait; env.cache ??= {}; env.gaps ??= {}; for (const [k, v] of Object.entries(env.cache)) if (Date.now() - v.at > DAY) delete env.cache[k]; }
  flush() { if (this.#changed) { this.#changed = false; this.#save(); } }
  /** The user wants everything new from now on. */
  forget() { this.#env.cache = {}; this.#env.gaps = {}; for (const a of this.#env.assets) if (!a.unread && a.kind === "data_extension") a.stale = true; this.#changed = true; this.flush(); }
  /** Deleted a moment ago: Salesforce's search can still show it. */
  deleted(id: string) { this.#gone.set(id, Date.now()); }

  // ---- what is known
  #put(kind: Kind, x: any, more: Partial<Known> = {}) {
    const id = idOf(x), g = this.#gone.get(id); if (!x.name || (g && Date.now() - g < JUST)) return; const at = x.categoryId ?? x.category?.id, i = this.#env.assets.findIndex((a) => a.kind === kind && a.id === id), old = this.#env.assets[i];
    const now: Known = { ...(old ?? { ...(kind === "data_extension" && { fields: [], unread: true }) }), kind, name: x.name, id, key: x.key ?? x.customerKey ?? old?.key ?? `${kind}:${x.name}`, ...(at !== undefined && { folderId: String(at) }), ...more, seen: Date.now() } as Known;
    if (old?.readAt && Date.now() - old.readAt > FRESH) now.stale = true; if (!old) this.#env.assets.push(now); else if (old.name === now.name && old.key === now.key) Object.assign(old, now); else this.#env.assets[i] = now; this.#changed = true;
  }
  /** Takes over what an answer of Salesforce names, whatever it was asked for. */
  absorb(tool: string, r: any, complete = false) {
    let l: any[]; try { l = list(tool, r); } catch { return; }
    if (tool === "sfmc_get_data_extensions" || tool === "sfmc_get_data_extensions_by_category") for (const x of l) this.#put("data_extension", x);
    else if (tool === "sfmc_search_content_builder_assets") for (const x of l) { const k = assetKind(x.assetType); if (groupOf(k) === "content") this.#put(k as Kind, x, x.category?.name ? { folder: x.category.name } : {}); }
    else if (tool === "sfmc_get_automations") for (const x of l) this.#put("automation", x, { status: x.status });
    else if (tool === "sfmc_get_sql_queries") for (const x of l) this.#put("sql_query", x);
    else if (tool === "sfmc_get_journeys") for (const v of Object.values(Object.groupBy(l, idOf))) { const id = idOf(v![0]), old = complete ? [] : this.#env.assets.find((a) => a.kind === "journey" && a.id === id)?.versions ?? [], all = new Map(old.map((x) => [x.version, x])); for (const x of v!) all.set(x.version, { version: x.version, status: JOURNEY_STATUS(x.status) }); this.#put("journey", v!.toSorted((a, b) => b.version - a.version)[0], { versions: [...all.values()].sort((a, b) => a.version - b.version) }); }
  }
  /** Salesforce gave a complete answer without these, so they do not exist any more. What was made or seen a moment ago stays: its search is slow. */
  #drop(from: number, belongs: (a: Known) => boolean) { const l = this.#env.assets.filter((a) => !belongs(a) || (a.seen ?? 0) >= from - JUST); if (l.length !== this.#env.assets.length) { this.#env.assets.splice(0, Infinity, ...l); this.#changed = true; } }

  // ---- one thing at a time, and never twice while it is new
  async #once(key: string, about: string, f: () => Promise<number>): Promise<void> {
    const c = this.#env.cache![key], age = c ? Date.now() - c.at : Infinity; if (age < FRESH) return;
    const run = () => { let p = this.#now.get(key); if (!p) { p = f().then((n) => { this.#env.cache![key] = { at: Date.now(), n }; if (this.#env.gaps![about] === NO) delete this.#env.gaps![about]; this.#changed = true; }, (e) => { log(`lookup: ${about}`, e); if (e instanceof CallError && e.kind === "permission") this.#env.gaps![about] = NO; throw e; }).finally(() => this.#now.delete(key)); this.#now.set(key, p); } return p; };
    if (age < DAY && c!.n) { void run().then(() => this.flush(), () => {}); return; } await run();
  }
  #pages(tool: string, way: (page: number) => Record<string, unknown>, max?: number) { return everyPage(this.#read, tool, way, max); }
  /** Whole lists with small items, in few calls. When Salesforce refuses large pages or leaves something out, the usual size is used, also the next times. */
  async #large(tool: string, way: (page: number, size: number) => Record<string, unknown>) {
    const small = `small pages:${tool}`, usual = () => this.#pages(tool, (p) => way(p, SIZE)); if (this.#env.cache![small]) return usual();
    try { const r = await this.#pages(tool, (p) => way(p, LARGE)); if (r.complete) return r; } catch (e) { if (!(e instanceof CallError) || e.kind === "permission") throw e; log(`lookup: large pages of ${tool}`, e); }
    const r = await usual(); this.#env.cache![small] = { at: Date.now(), n: 1 }; return r;
  }
  #search(g: Group, word: string): Promise<void> {
    const w = word.trim(), low = w.toLowerCase(), named = (a: Known) => groupOf(a.kind) === g && a.name.toLowerCase().includes(low); if (/[*%]/.test(w) || w.length < 2) return Promise.resolve();
    const [tool, way]: [string, (page: number) => Record<string, unknown>] = g === "data_extension" ? ["sfmc_get_data_extensions", (page) => ({ query_json: j({ $page: page, $pagesize: SIZE, $search: w }) })] : g === "content" ? ["sfmc_search_content_builder_assets", (page) => ({ body_json: j({ page: { page, pageSize: SIZE }, query: { property: "name", simpleOperator: "like", value: w } }) })] : ["sfmc_get_journeys", (page) => ({ nameOrDescription: w, page, page_size: SIZE, mostRecentVersionOnly: false })];
    return this.#once(`${g}:${low}`, g, async () => { const from = Date.now(), r = await this.#pages(tool, way, CUT); this.absorb(tool, { items: r.items }, r.complete); if (r.complete) this.#drop(from, named); return r.items.length; });
  }
  /** Automations, SQL queries, and all journeys when somebody asks for all. */
  list(g: "automation" | "sql_query" | "journey"): Promise<void> {
    const [tool, way]: [string, (page: number, size: number) => Record<string, unknown>] = g === "automation" ? ["sfmc_get_automations", (page, size) => ({ query_json: j({ $page: page, $pagesize: size }) })] : g === "sql_query" ? ["sfmc_get_sql_queries", (page, size) => ({ page, page_size: size })] : ["sfmc_get_journeys", (page, size) => ({ page, page_size: size, mostRecentVersionOnly: false })];
    return this.#once(`${g}:`, g, async () => { const from = Date.now(), r = await this.#large(tool, way); this.absorb(tool, { items: r.items }, r.complete); if (r.complete) this.#drop(from, (a) => a.kind === g); return r.items.length; });
  }
  async folders(trees: Tree[]): Promise<void> {
    const TYPE: Partial<Record<Tree, string>> = { sql_query: "queryactivity", automation: "automations", journey: "journey" };
    await this.#each(trees.map((tree) => () => this.#once(`folders${tree === "data_extension" ? " and shared" : ""}:${tree}`, `${tree} folders`, async () => {
      const [tool, more] = tree === "asset" ? ["sfmc_get_content_categories", {}] : tree === "data_extension" ? ["sfmc_get_data_extension_folders", {}] : ["sfmc_get_activity_folders", { type: TYPE[tree] }], first = this.#large(tool as string, (page, size) => ({ ...more, query_json: j({ $page: page, $pagesize: size }) })); first.catch(() => {});
      // A business unit without shared or synchronized data extensions may get an error for these. Then there is nothing to add.
      const rest = tree !== "data_extension" ? [] : (await Promise.all(Object.entries(ELSEWHERE).map(([type, shared]) => this.#large(tool as string, (page, size) => ({ type, query_json: j({ $page: page, $pagesize: size }) })).then((x) => x.items.map((c) => ({ ...c, shared })), (e) => { log(`lookup: ${type} folders`, e); if (!(e instanceof CallError)) throw e; return []; })))).flat(), r = await first, known = new Set(r.items.map((c) => String(c.id)));
      const l: Placed[] = [...r.items, ...rest.filter((c) => !known.has(String(c.id)))].map((c) => ({ tree, ...(c.shared && { shared: c.shared as string }), name: String(c.name), id: String(c.id), ...(c.parentId !== undefined && { parent: String(c.parentId) }) })), into = (tree === "asset" || tree === "data_extension" ? this.#env.folders : (this.#env.activityFolders ??= [])) as Placed[]; into.splice(0, Infinity, ...into.filter((f) => f.tree !== tree), ...l); return l.length;
    })));
  }
  /** Every data extension. Waits a little; when it takes longer the question gets an honest "not yet". */
  async #everyDataExtension(): Promise<void> {
    const job = this.#once("data_extension:", "data_extension", async () => {
      const from = Date.now(); this.reading = 0; delete this.#env.gaps!.data_extension; try { const r = await allDataExtensions(this.#read, (l) => { this.absorb("sfmc_get_data_extensions", { items: l }); this.reading! += l.length; }); if (r.gap) this.#env.gaps!.data_extension = r.gap; else this.#drop(from, (a) => a.kind === "data_extension"); this.#env.listed = saidNow(); return r.found; } finally { this.reading = null; this.flush(); }
    }); let late: NodeJS.Timeout; job.catch(() => {}); await Promise.race([job, new Promise((_, no) => { late = setTimeout(() => no(new Reading(this.reading ?? 0)), this.#wait); })]).finally(() => clearTimeout(late));
  }
  /** Several at once. What the user may not read is left out; when nothing at all worked, the question fails with the reason. */
  async #each(l: (() => Promise<void>)[], n = 6) { const q = [...l], bad: unknown[] = []; await Promise.all(Array.from({ length: n }, async () => { for (let f = q.shift(); f; f = q.shift()) try { await f(); } catch (e) { bad.push(e); } })); const hard = bad.find((e) => !(e instanceof CallError) || e.kind === "service"); if (hard) throw hard; if (bad.length && bad.length === l.length && l.length > 1) throw bad[0]; }

  // ---- what a question needs
  /** Exact names, for example the tables in a piece of SQL. */
  names(l: string[], groups: Group[] = ["data_extension"]): Promise<void> { const w = [...new Set(l.map((x) => x.trim()).filter((x) => x.length > 1))].slice(0, 20); return this.#each(groups.flatMap((g) => (g === "automation" || g === "sql_query" ? [() => this.list(g)] : w.map((x) => () => this.#search(g, x))))); }
  #exact(p: ReturnType<typeof parts>, groups: Group[]) { return p.some((x) => x.said.length > 2 && this.#env.assets.some((y) => groups.includes(groupOf(y.kind)) && [y.name, y.key].some((n) => norm(n) === norm(x.said)))); }
  async gather(text: string, o: { last?: Call; /** a request to create or delete */ change?: boolean } = {}): Promise<void> {
    this.unknown = []; const all = inventoryRequest(text, o.last);
    if (all) { const g = [...new Set(all.kinds.filter((k) => k !== "folder").map(groupOf))], t = all.kinds.includes("folder") ? (all.tree ? [all.tree] : ["data_extension", "asset", "sql_query", "automation", "journey"] as Tree[]) : g.map(treeOf); await Promise.all([this.folders(t).catch((e) => { if (all.kinds.includes("folder")) throw e; }), g.includes("journey") ? this.list("journey") : undefined, g.includes("data_extension") ? this.#everyDataExtension() : undefined]); return; }
    // "Email Consent" is a name, not a question about emails.
    const p = parts(text).filter((x) => !o.change || !/^[_-]|[_-]$/.test(x.said)), bare = p.filter((x) => /\s/.test(x.said)).reduce((s, x) => s.replaceAll(x.said, " "), text), said = WORDS.filter(([re]) => re.test(bare)).map(([, g]) => g), a = o.last?.arguments ?? {}, before = [...(a.de ? ["data_extension"] : []), ...(a.query ? ["sql_query"] : []), ...(a.automation ? ["automation"] : []), ...(a.journey ? ["journey"] : []), ...(a.asset ? ["content"] : [])] as Group[];
    let groups = said.length ? said : before.length ? before : GROUPS; if (!groups.includes("sql_query")) groups = [...groups, "sql_query"]; if (o.change && !groups.includes("data_extension")) groups = [...groups, "data_extension"]; // one short list, and "which data extension does X write to" names a query
    // A copy of something: mostly the name says all, and then nothing else of the account has to be read than its own kind of folder.
    if (o.change && !said.length && p.length && !removing(text) && !ANY_FOLDER.test(text)) { await this.#each([...new Set(p.map((x) => x.ways[0].toLowerCase()))].map((w) => () => this.#search("data_extension", w))); if (this.#exact(p, ["data_extension"])) return this.folders(["data_extension"]); }
    const jobs: (() => Promise<void>)[] = []; const place = !o.change && PLACE.test(text) && p.length > 0; if (o.change || (PLACE.test(text) && !place)) { const t: Tree[] = said.length && (!o.change || !ANY_FOLDER.test(text)) ? [...new Set((o.change ? said : groups).map(treeOf))] : ["data_extension", "asset", "sql_query", "automation", "journey"]; jobs.push(() => this.folders(t)); }
    const look = async (gs: Group[], pick: (x: ReturnType<typeof parts>[number]) => string[]) => { const s = gs.filter((g) => g !== "automation" && g !== "sql_query"), l = gs.filter((g) => g === "automation" || g === "sql_query") as ("automation" | "sql_query")[], words = [...new Set(p.flatMap(pick).map((x) => x.toLowerCase()))].slice(0, 12); await this.#each([...jobs.splice(0), ...(p.length || said.some((g) => g === "automation" || g === "sql_query") ? l.map((g) => () => this.list(g)) : []), ...s.flatMap((g) => words.map((w) => () => this.#search(g, w)))]); };
    const has = (gs: Group[], x: ReturnType<typeof parts>[number]) => { const w = norm(x.said).replaceAll(" ", ""), v = norm(x.ways[0]).replaceAll(" ", ""); return this.#env.assets.some((y) => gs.includes(groupOf(y.kind)) && [y.name, y.key].some((n) => { const m = norm(n).replaceAll(" ", ""); return m.includes(w) || m.includes(v); })); };
    const later = !said.length && !before.length && !this.#env.cache!["automation:"]; const first = groups.filter((g) => (g !== "automation" || !later) && (g !== "sql_query" || said.includes(g) || !(said.length || before.length) || QUERY.test(text)));
    await look(first, (x) => x.ways.slice(0, 1)); if (!p.length || !this.#exact(p, groups)) await look(later ? groups.filter((g) => g !== "automation") : groups, (x) => x.ways); // found as it was written: no other spellings, and no list of queries // the list of automations can be long, so without the word it comes last
    const found = () => this.#exact(p, groups); let exact = found(); if (later && !exact && p.length) { await look(["automation"], () => []); exact = found(); } // the asset itself is found, so other words are most likely fields or values
    // The name says of which type it is, so only those folders are read.
    if (place) await this.folders(exact ? [...new Set(this.#env.assets.filter((y) => p.some((x) => [y.name, y.key].some((n) => norm(n) === norm(x.said)))).map((y) => treeOf(groupOf(y.kind))))] : said.length ? [...new Set(groups.map(treeOf))] : ["data_extension", "asset", "sql_query", "automation", "journey"]);
    let open = exact ? [] : p.filter((x) => !has(groups, x));
    if (open.length) await look(groups, (x) => (open.includes(x) ? [...x.words, ...SAME.filter((l) => l.includes(stem(x.said.toLowerCase()))).flat()] : []));
    // Typing mistakes: the beginning of the word is mostly right.
    const like = (x: (typeof p)[number]) => x.words.concat(x.ways[0]).some((w) => this.#env.assets.some((y) => groups.includes(groupOf(y.kind)) && norm(y.name).includes(norm(w)))); open = open.filter((x) => !like(x));
    if (open.length) await look(groups, (x) => (open.includes(x) ? (x.words.length ? x.words : [x.said]).filter((w) => w.length > 4).map((w) => w.slice(0, 4)) : []));
    if (!exact && said.length && !o.change && p.length && !p.some((x) => has(groups, x) || like(x))) await look(GROUPS.filter((g) => !groups.includes(g) && (g !== "automation" || this.#env.cache!["automation:"])), (x) => x.ways); // called by the wrong type
    if (!exact) this.unknown = p.filter((x) => !has(GROUPS, x) && !like(x)).map((x) => x.said);
  }
}
