// Examples about changes and the lookups next to them.  node training/changes.ts   writes candidates to datasets/v2/. Independent of evaluation/ and fixtures/.
import { readFileSync, writeFileSync } from "node:fs";
import { Ajv } from "ajv";
import { buildContext, type Asset, type Call, type Environment, type Kind } from "../app/core/catalogue.ts";
import { foldersFor, renderPrompt2, type Place } from "../app/core/prompt-v2.ts";
import { shortlist } from "../app/core/shortlist.ts";
import { companies, type Company, type DeInfo } from "./bank/build-company.ts";
import { CHANGE_COMPANIES, CHANGE_HELD } from "./bank/change-companies.ts";
import { FIELDS, FOLDERS, HELD_NAMES, NAMES, WORDS } from "./bank/change-words.ts";
import { rng, type Rng } from "./expand.ts";
const functions = JSON.parse(readFileSync(new URL("../model/functions-v2.json", import.meta.url), "utf8")), ajv = new Ajv({ allErrors: true }), valid = new Map<string, any>(functions.map((f: any) => [f.name, ajv.compile(f.parameters)]));
const ORDER = Object.keys(functions.find((f: any) => f.name === "propose_change").parameters.properties);
const change = (a: Record<string, unknown>): Call => ({ name: "propose_change", arguments: Object.fromEntries(ORDER.filter((k) => a[k] !== undefined).map((k) => [k, a[k]])) }), f = (name: string, args: object): Call => ({ name, arguments: args as any });
type Key = keyof typeof WORDS; interface World { k: Company; env: Environment; folders: Place[]; r: Rng; held: boolean }
const hex = (r: Rng) => Array.from({ length: 8 }, () => r.n(16).toString(16)).join(""), mix = <T,>(l: T[], r: Rng) => l.map((x) => [r.n(1e9), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
const A = ["harbour", "copper", "monthly", "trial", "second", "north", "guest", "daily", "partner", "silver", "event", "open", "blue", "summer", "backup", "regional", "vip", "pilot", "paper", "field"], B = ["list", "pool", "log", "entries", "contacts", "register", "sample", "batch", "scores", "visits", "tickets", "answers", "group", "stock", "rota", "budget", "feed", "archive list", "check", "wishes"];
const HA = ["lantern", "spare", "evening", "wooden", "early"], HB = ["sheet", "cards", "circle", "tally", "keys"];
function name(w: World): string {
  const { r } = w; if (r.chance(0.35)) return r.pick(w.held ? HELD_NAMES : NAMES); const p = `${r.pick(w.held ? HA : A)} ${r.pick(w.held ? HB : B)}${r.chance(0.2) ? ` ${r.pick(["2", "3", "2026", "2027", "b", "v2"])}` : ""}`.split(" "), cap = p.map((x) => x[0].toUpperCase() + x.slice(1));
  return r.pick([cap.join(" "), p.join("_"), cap.join("_"), p.join("_").toUpperCase(), cap.join(""), p.join(" "), cap.join("-"), p.join(".")]);
}
function world(all: Company[], r: Rng, held: boolean): World {
  const k = r.pick(all), env: Environment = { ...k.env, assets: k.env.assets.map((a) => ({ ...a, id: `${hex(r)}-${a.id}` })) }, top = mix(FOLDERS, r).slice(0, 3 + r.n(4)).map((n): Place => ({ tree: "data_extension", name: n, id: hex(r) }));
  const own: Place[] = env.folders.filter((x) => x.tree === "data_extension").map((x) => ({ tree: x.tree, name: x.name, id: hex(r) })), folders = [...own, ...top]; for (const x of top) if (r.chance(0.4)) x.parent = r.pick(own).id; return { k, env, folders, r, held };
}
const word = { data_extension: ["data extension", "DE", "table"], sql_query: ["query", "SQL query"], automation: ["automation"], journey: ["journey"], email: ["email"], content_block: ["content block"], template: ["template"], folder: ["folder"] } as Record<string, string[]>;
const listed = (l: string[], r: Rng) => (l.length < 2 ? l[0] : r.pick([`${l.slice(0, -1).join(", ")} and ${l.at(-1)}`, l.join(", "), l.join(", "), l.join(" / ")]));
const of = (w: World, ...kinds: string[]) => w.r.pick(w.env.assets.filter((a) => kinds.includes(a.kind))), info = (w: World, a: Asset): DeInfo => w.k.des.find((d) => d.key === a.key)!;
const OPEN = ["", "", "", "", "", "", "Hi, ", "hey, ", "Hello! ", "ok, ", "One more thing: ", "Quick one. ", "Thanks! Next: ", "Morning. ", "For the audit: "], END = ["", "", "", "", "", "", ". Thanks!", " please", ", ok?"];
function slip(t: string, r: Rng) { const p = t.split(/(\{\w+\}|\s+)/), l = p.map((x, i) => [x, i] as const).filter(([x]) => /^[a-z]{5,}$/i.test(x)); if (l.length) { const [x, i] = r.pick(l), at = 1 + r.n(x.length - 2); p[i] = r.pick([x.slice(0, at) + x.slice(at + 1), x.slice(0, at) + x[at + 1] + x[at] + x.slice(at + 2)]); } return p.join(""); }
/** How a person writes it. What sits in {slots} is never touched. */
function write(w: World, t: string, v: Record<string, string>, plain = false): string {
  const { r } = w; if (!plain) { if (r.chance(0.1)) t = slip(t, r); if (r.chance(0.25) && /^[A-Z][a-z' ]/.test(t)) t = t[0].toLowerCase() + t.slice(1); if (r.chance(0.3)) t = t.replace(/[.?]$/, ""); if (!/^\{|:|\n/.test(t)) { const o = r.pick(OPEN); if (o) t = o + (/, $|: $/.test(o) && /^[A-Z][a-z' ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t); } if (/[a-z}]$/.test(t) && !/please|thanks/i.test(t)) t += r.pick(END); }
  const quote = r.chance(0.12); return t.replace(/\{(\w+)\}/g, (_, k) => { if (v[k] === undefined) throw new Error(`no ${k}: ${t}`); return quote && ["n", "x", "f"].includes(k) ? `"${v[k]}"` : v[k]; });
}
const SUFFIX = ["_test", "_copy", "_v2", "-old", "_2027", "_BACKUP", "_new", "_bak", "_dev", "-B", "_draft", "_final"], PREFIX = ["TEST_", "DEV_", "tmp_", "QA-", "old_", "NEW_", "x_", "Copy-"];
interface Made { user: string; call: Call; last?: Call; env?: Environment; folders?: Place[]; template: string }
/** One request of a kind. `on` fixes what it is about, so that several kinds can be made about the same things. */
function make(w: World, key: Key, t: string, on: { n?: Asset; f?: Place; x?: string } = {}): Made | null {
  const { r } = w, v: Record<string, string> = {}, a: Record<string, any> = {}, say = (l: Asset) => (l.kind === "data_extension" && r.chance(0.07) ? l.key : l.name), x = on.x ?? name(w), fold = on.f ?? r.pick(w.folders);
  const done = (call: Call): Made => ({ user: write(w, t, v), call, template: `${key}/${t}` }), de = (on.n?.kind === "data_extension" ? on.n : undefined) ?? of(w, "data_extension"), d = info(w, de), field = r.pick(d.fields).name;
  const list = mix(FIELDS, r).slice(0, r.pick([1, 2, 2, 3, 3, 3, 4, 4, 5, 6]));
  if (key.startsWith("copy_") && key !== "copy_other") {
    Object.assign(a, { operation: "copy", asset_type: "data_extension", source: de.name }); v.n = say(de); v.x = x; v.f = fold.name;
    if (["copy_name", "copy_folder", "copy_same"].includes(key)) a.name = x; if (["copy_folder", "copy_folder_only"].includes(key)) a.destination = fold.name; if (key === "copy_same" || /same folder/.test(t)) a.same_folder = true;
    if (key === "copy_suffix") { v.n = de.name; v.s = r.pick(SUFFIX); a.name = de.name + v.s; } if (key === "copy_prefix") { v.n = de.name; v.s = r.pick(PREFIX); a.name = v.s + de.name; } return done(change(a));
  }
  if (key.startsWith("create_") && key !== "create_other") {
    const type = key === "create_query" || key === "create_query_sql" ? "sql_query" : key === "create_automation" ? "automation" : key.startsWith("create_folder") ? "folder" : "data_extension"; Object.assign(a, { operation: "create", asset_type: type }); v.x = x; if (t.includes("{x}")) a.name = x;
    if (/fields/.test(key)) { v.l = listed(list, r); a.fields = list; } if (t.includes("{f}")) { v.f = fold.name; a.destination = fold.name; } if (t.includes("{n}")) { v.n = say(de); a.target = de.name; }
    if (t.includes("{sql}")) { const o = of(w, "data_extension"), q = info(w, o).fields; v.sql = r.pick([`SELECT ${q.slice(0, 2).map((y) => y.name).join(", ")} FROM [${o.name}]`, `SELECT * FROM [${o.name}] WHERE ${q.at(-1)!.name} IS NOT NULL`, `select distinct ${q[0].name}\nfrom [${o.name}]`]); }
    if (t.includes("{q}")) { const l = mix(w.env.assets.filter((y) => y.kind === "sql_query").map((y) => y.name), r).slice(0, 1 + r.n(2)); v.q = l.length > 1 ? r.pick([l.join(" and "), l.join(" and then "), l.join(", ")]) : l[0]; a.queries = l; } return done(change(a));
  }
  if (["delete", "move", "rename"].includes(key)) {
    const kinds = key === "delete" ? ["data_extension", "data_extension", "data_extension", "sql_query", "sql_query", "automation", "automation", "folder", "folder", "journey", "email"] : key === "move" ? ["data_extension", "data_extension", "data_extension", "sql_query", "automation", "email", "folder"] : ["data_extension", "data_extension", "sql_query", "automation", "journey", "email", "folder"], kind = on.n?.kind ?? r.pick(kinds);
    const n = on.n ?? (kind === "folder" ? (r.pick(w.folders.filter((y) => y !== fold)) as unknown as Asset) : of(w, kind)); v.n = kind === "folder" ? n.name : say(n); v.t = r.pick(word[kind]); v.f = fold.name; v.x = x; Object.assign(a, { operation: key, asset_type: kind, source: n.name }); if (key === "move") a.destination = fold.name; if (key === "rename") a.name = x; return done(change(a));
  }
  if (key === "edit_field") { const adds = /^(?:Add|Put an extra|insert|Extend|\{n\} needs|\{e\} is missing|Give)/.test(t), e = adds ? r.pick(FIELDS.filter((y) => !d.fields.some((z) => z.name === y))) : field; v.e = e; v.n = say(de); return done(change({ operation: "edit", asset_type: "data_extension", source: de.name, fields: [e] })); }
  const slots: [string, string[]][] = [["mail", ["email"]], ["query", ["sql_query"]], ["block", ["content_block"]], ["auto", ["automation"]], ["jour", ["journey"]], ["tmpl", ["template"]]], got: Record<string, Asset> = {}; for (const [s, kinds] of slots) if (t.includes(`{${s}}`)) { got[s] = on.n && kinds.includes(on.n.kind) ? on.n : of(w, ...kinds); v[s] = got[s].name; }
  v.persons = w.k.persons; v.field = field; v.de = de.name;
  if (key === "edit_other") { const s = /\{(\w+)\}/.exec(t)![1] === "query" && /to \{auto\}/.test(t) ? "auto" : /\{(\w+)\}/.exec(t)![1], n = s === "de" ? de : got[s]; return done(change({ operation: "edit", asset_type: n.kind, source: n.name })); }
  if (key === "rows") { if (t.includes("{de2}")) { const o = r.pick(w.env.assets.filter((y) => y.kind === "data_extension" && y !== de)); v.de2 = o.name; } return done(change({ operation: "change_rows", asset_type: "data_extension", source: de.name })); }
  if (key === "run") { const n = on.n ?? of(w, "automation", "automation", "sql_query"); v.r = n.name; return done(change({ operation: "run", asset_type: n.kind, source: n.name })); }
  if (key === "activate") { const n = Object.values(got)[0]; return done(change({ operation: "activate", asset_type: n.kind, source: n.name })); }
  if (key === "pause" || key === "copy_other") { const n = on.n ?? of(w, ...(key === "pause" ? ["journey", "automation"] : ["journey", "email", "sql_query", "automation", "content_block"])); v.o = n.name; v.x = x; return done(change({ operation: key === "pause" ? "pause" : "copy", asset_type: n.kind, source: n.name, ...(t.includes("{x}") && { name: x }) })); }
  if (key === "send") return done(change({ operation: "send", asset_type: "email", source: got.mail.name }));
  if (key === "create_other") { const [type, rest] = t.split("|"); v.x = x; const m = { user: write(w, rest, v), template: `${key}/${t}` }; return { ...m, call: change({ operation: "create", asset_type: type, ...(type === "filtered_data_extension" && { source: de.name }), ...(rest.includes("{x}") && { name: x }) }) }; }
  // ---- lookups
  v.n = say(de);
  if (key === "where") return done(f("describe_data_extension", { de: de.name, aspect: "folder" }));
  if (key === "inside") { v.f = fold.name; return done(f("list_folder", { kind: "data_extension", folder: fold.name })); }
  if (key === "structure") { const aspect = /sendable/.test(t) ? "sendable" : /rimary/.test(t) ? "primary_keys" : /how long/.test(t) ? "retention" : /required/.test(t) ? "required" : /types/.test(t) ? "types" : "fields"; return done(f("describe_data_extension", { de: de.name, aspect })); }
  if (key === "count") return done(f("count_rows", { de: de.name }));
  if (key === "newest") { const l = w.k.des.filter((y) => y.fields.filter((z) => z.type === "d").length === 1); if (!l.length) return null; const y = r.pick(l); v.de = y.name; return done(f("read_rows", { de: y.ref, order_by: y.fields.find((z) => z.type === "d")!.name, order: /oldest|first/.test(t) ? "asc" : "desc", limit: 1 })); }
  if (key === "live") { const j = w.env.assets.filter((y) => y.kind === "journey" && (!/live|publish|active|today/.test(t) || y.versions?.some((z) => z.status === "Published"))); if (!j.length) return null; v.jour = r.pick(j).name; return done(f("get_journey", { journey: v.jour, version_selector: /newest|latest/.test(t) ? "latest" : "published", aspect: "steps" })); }
  if (key === "search") { const s = r.pick(r.pick(w.k.des).label.split(" ")); if (["list", "book", "file"].includes(s)) return null; v.w = s; return done(f("find_data_extension", { name_query: s })); }
  throw new Error(key);
}
// ---- same sentence, another account
const SAME: Record<string, { train: string[]; held: string[] }> = {
  thing: { train: ["Delete {z}", "{z} is no longer needed, delete it", "please remove {z}", "get rid of {z} for me", "Rename {z} to {x}", "{z} should be renamed to {x}", "Move {z} to {f}", "{z} has to move into {f}", "scrap {z}, it was a trial"], held: ["We can throw {z} away", "Name {z} {x} from now on"] },
  to: { train: ["Copy {n} to {z}", "duplicate {n} to {z}", "clone {n} to {z} please", "I want {n} copied to {z}", "make a copy of {n} to {z}"], held: ["replicate {n} to {z}"] },
  put: { train: ["Put {n} into {z}", "put {n} in {z} please", "{n} should go into {z}", "Could you put {n} into {z}?"], held: ["get {n} into {z}"] },
  run: { train: ["run {z}", "start {z} now please", "Trigger {z} once"], held: ["execute {z} now"] },
};
function same(w: World, family: string, t: string): Made[] {
  const { r } = w, z = name(w), x = name(w), n = of(w, "data_extension"), fold = r.pick(w.folders), v = { z, x, n: n.name, f: fold.name }, user = write(w, t, v), out: Made[] = [], add = (kinds: string[], call: Call) => {
    let env = w.env, folders = w.folders; for (const k of kinds) { if (k === "folder") folders = [...folders, { tree: "data_extension", name: z, id: hex(r), ...(r.chance(0.5) && { parent: r.pick(w.folders).id }) }]; else { const like = r.pick(w.env.assets.filter((y) => y.kind === k && y !== n)); env = { ...env, assets: [...env.assets.filter((y) => y !== like), { ...like, name: z, key: k === "data_extension" ? `${like.key}${kinds.indexOf(k) === kinds.lastIndexOf(k) ? "" : hex(r).slice(0, 2)}` : `${k}:${z}`, id: `${hex(r)}-z` }] }; } }
    out.push({ user, call, env, folders, template: `same_${family}/${t}` }); };
  if (family === "thing") { const op = /renam|^Name/i.test(t) ? "rename" : /move/i.test(t) ? "move" : "delete", base = { operation: op, source: z, ...(op === "rename" && { name: x }), ...(op === "move" && { destination: fold.name }) }; for (const k of mix(["data_extension", "sql_query", "automation", "folder"], r).slice(0, 3)) add([k], change({ ...base, asset_type: k })); add([], change(base)); if (r.chance(0.6)) add(["data_extension", "folder"], change(base)); else add(["data_extension", "data_extension"], change({ ...base, asset_type: "data_extension" })); }
  if (family === "to") { const base = { operation: "copy", asset_type: "data_extension", source: n.name }; add([], change({ ...base, name: z })); add(["folder"], change({ ...base, destination: z })); add(["folder", "folder"], change({ ...base, destination: z })); }
  if (family === "put") { add(["folder"], change({ operation: "move", asset_type: "data_extension", source: n.name, destination: z })); add(["data_extension"], change({ operation: "change_rows", asset_type: "data_extension", source: z })); add(["folder", "folder"], change({ operation: "move", asset_type: "data_extension", source: n.name, destination: z })); }
  if (family === "run") { add(["automation"], change({ operation: "run", asset_type: "automation", source: z })); add(["sql_query"], change({ operation: "run", asset_type: "sql_query", source: z })); add([], change({ operation: "run", source: z })); }
  return out;
}
// ---- after an earlier answer or form
type Follow = [string, "de" | "auto" | "jour" | "mail" | "form" | "gone", (a: any, v: Record<string, string>) => Call];
const about = (operation: string, more: (v: Record<string, string>) => object = () => ({})) => (a: any, v: Record<string, string>) => change({ operation, asset_type: a.kind, source: a.name, ...more(v) }), again = (more: (a: any, v: Record<string, string>) => object) => (a: any, v: Record<string, string>) => change({ ...a, ...more(a, v) });
const FOLLOW: { train: Follow[]; held: Follow[] } = {
  train: [["copy it as {x}", "de", about("copy", (v) => ({ name: v.x }))], ["make a copy of it named {x}", "de", about("copy", (v) => ({ name: v.x }))], ["I need the same one in {f}", "de", about("copy", (v) => ({ destination: v.f }))], ["duplicate that one in the same folder, name {x}", "de", about("copy", (v) => ({ name: v.x, same_folder: true }))], ["delete it", "de", about("delete")], ["ok, that one can be removed", "de", about("delete")], ["then get rid of it", "de", about("delete")], ["move it to {f}", "de", about("move", (v) => ({ destination: v.f }))], ["it should sit in {f}", "de", about("move", (v) => ({ destination: v.f }))], ["rename it to {x}", "de", about("rename", (v) => ({ name: v.x }))], ["call it {x} from today", "de", about("rename", (v) => ({ name: v.x }))], ["empty it", "de", about("change_rows")], ["now clear all its rows", "de", about("change_rows")], ["add a column {e} to it", "de", about("edit", (v) => ({ fields: [v.e] }))],
    ["run it now", "auto", about("run")], ["start that again", "auto", about("run")], ["pause it", "auto", about("pause")], ["delete that automation", "auto", about("delete")], ["it can be deleted", "auto", about("delete")], ["publish it", "jour", about("activate")], ["stop it please", "jour", about("pause")], ["copy that journey", "jour", about("copy")], ["send it now", "mail", about("send")], ["change its text", "mail", about("edit")], ["delete it, it's old", "mail", about("delete")],
    ["no, call it {x}", "form", again((a, v) => ({ name: v.x }))], ["the name should be {x}", "form", again((a, v) => ({ name: v.x }))], ["better name: {x}", "form", again((a, v) => ({ name: v.x }))], ["in {f} please", "form", again((a, v) => ({ destination: v.f }))], ["put it in the folder {f}", "form", again((a, v) => ({ destination: v.f }))], ["and {e} as well", "form", again((a, v) => ({ fields: [...a.fields, v.e] }))], ["also a field {e}", "form", again((a, v) => ({ fields: [...a.fields, v.e] }))], ["without {e0}", "form", again((a) => ({ fields: a.fields.slice(1) }))],
    ["wait, what fields does it have?", "gone", (a) => f("describe_data_extension", { de: a.name, aspect: "fields" })], ["how many rows are in it?", "gone", (a) => f("count_rows", { de: a.name })], ["in which folder is it?", "gone", (a) => f("describe_data_extension", { de: a.name, aspect: "folder" })], ["show me what's in it first", "gone", (a) => f("read_rows", { de: a.name })]],
  held: [["clone this under the name {x}", "de", about("copy", (v) => ({ name: v.x }))], ["we don't need it, remove", "de", about("delete")], ["shift it to {f}", "de", about("move", (v) => ({ destination: v.f }))], ["trigger it once", "auto", about("run")], ["use {x} as the name", "form", again((a, v) => ({ name: v.x }))], ["it belongs in {f}", "form", again((a, v) => ({ destination: v.f }))], ["count its rows first", "gone", (a) => f("count_rows", { de: a.name })]],
};
function follow(w: World, [t, kind, call]: Follow): Made { const { r } = w, x = name(w), d = r.pick(w.k.des), have = mix(FIELDS, r).slice(0, 4), v: Record<string, string> = { x, f: r.pick(w.folders).name, e: have[3], e0: have[0] }; let a: any, last: Call;
  if (kind === "form") { a = { operation: "create", asset_type: "data_extension", name: name(w), fields: have.slice(0, 3) }; last = change(a); } else if (kind === "de" || kind === "gone") { a = d.asset; last = kind === "gone" ? change({ operation: "delete", asset_type: "data_extension", source: d.name }) : r.pick([f("describe_data_extension", { de: d.name, aspect: r.pick(["fields", "folder", "retention"]) }), f("count_rows", { de: d.name }), f("read_rows", { de: d.name, limit: 10 })]); }
  else if (kind === "auto") { a = of(w, "automation"); last = f("get_automation", { automation: a.name, include: r.pick(["runs", "status", "steps"]) }); } else if (kind === "jour") { a = of(w, "journey"); last = f("get_journey", { journey: a.name, aspect: "status" }); } else { a = of(w, "email"); last = f("get_asset", { asset: a.name, aspect: "subject_line" }); }
  return { user: write(w, t, v), call: call(a, v), last, template: `follow/${t}` }; }

const PLAN: Record<string, [Key, number][]> = {
  operations: [["copy_name", 140], ["copy_plain", 35], ["copy_folder", 85], ["copy_folder_only", 45], ["copy_same", 50], ["copy_suffix", 50], ["copy_prefix", 25], ["create_fields", 90], ["create_fields_folder", 50], ["create_plain", 25], ["create_folder", 25], ["create_folder_in", 30], ["create_query", 25], ["create_query_sql", 20], ["create_automation", 35], ["delete", 170]],
  unsupported: [["move", 65], ["rename", 55], ["edit_field", 50], ["edit_other", 45], ["rows", 70], ["run", 35], ["activate", 30], ["pause", 30], ["send", 25], ["create_other", 30], ["copy_other", 15]],
  lookups: [["where", 50], ["inside", 25], ["newest", 35], ["live", 30], ["search", 35], ["structure", 15], ["count", 10]],
};
const NEAR: Key[] = ["move", "copy_folder_only", "copy_folder", "copy_name", "create_folder_in", "delete", "rows", "rename", "where", "inside", "structure", "edit_field", "create_fields_folder", "copy_same", "count"];
function produce(text: string, seed: number, held: boolean, scale: number) {
  const all = companies(text), r = rng(seed), out: any[] = [], seen = new Set<string>(), side = held ? "held" : "train"; let dropped = 0;
  const put = (w: World, m: Made, part: string, group?: string): boolean => {
    const env = m.env ?? w.env, folders = [...(m.folders ?? w.folders)], context = buildContext(shortlist(env, m.user, m.last), m.user, m.last), shown = foldersFor(folders, m.user), prompt = renderPrompt2(m.user, context, shown, folders), id = `${m.user.toLowerCase()}|${group ? prompt : ""}|${JSON.stringify(m.last ?? "")}`; if (seen.has(id)) return false;
    const check = valid.get(m.call.name); if (!check(m.call.arguments)) throw new Error(`${m.template}: ${ajv.errorsText(check.errors)}`); const c = m.call.arguments as any; for (const n of [c.source, c.destination, c.target, c.de, c.journey, c.folder, c.order_by, ...(c.queries ?? []), ...(c.fields ?? [])].filter(Boolean)) if (!prompt.includes(n)) { dropped++; return false; }
    seen.add(id); out.push({ id: `v2${held ? "h" : ""}-${out.length + 1}`, part, kind: m.template.split("/")[0], template: m.template, company: env.name, category: m.call.name === "propose_change" ? "change" : m.last ? "follow_up" : "standard", ...(group && { group }), user: m.user, context: { ...context, ...(shown.length && { folders: shown.map((x) => ({ tree: x.tree, name: x.name, ...(x.parent && { in: folders.find((y) => y.id === x.parent)?.name }) })) }) }, prompt, prompt_version: shown.length ? 2 : 1, expected: m.call }); return true; };
  const deck = <T,>(l: T[]) => { let d: T[] = []; return () => { if (!d.length) d = mix(l, r); return d.pop()!; }; };
  for (const [part, l] of Object.entries(PLAN)) for (const [key, n] of l) { const next = deck(WORDS[key][side]); for (let k = 0, tries = 0; k < Math.ceil(n * scale) && tries < n * 30; tries++) { const w = world(all, r, held), m = make(w, key, next()); if (m && put(w, m, part)) k++; } }
  const cards = Object.fromEntries(NEAR.map((k) => [k, deck(WORDS[k][side])])); for (let g = 0; g < Math.ceil(100 * scale); g++) { const w = world(all, r, held), on = { n: of(w, "data_extension"), f: r.pick(w.folders), x: name(w) }; for (const key of mix(NEAR, r).slice(0, 4)) { const m = make(w, key, cards[key](), on); if (m) put(w, m, "similar", `s${g}`); } }
  const fam = deck(["thing", "thing", "to", "to", "put", "run"]), decks = Object.fromEntries(Object.entries(SAME).map(([k, x]) => [k, deck(x[side])])); for (let g = 0, k = 0; k < 250 * scale; g++) { const w = world(all, r, held), x = fam(); for (const m of same(w, x, decks[x]())) if (put(w, m, "same sentence", `a${g}`)) k++; }
  const fl = deck(FOLLOW[side]); for (let k = 0, tries = 0; k < 200 * scale && tries < 9000; tries++) { const w = world(all, r, held); if (put(w, follow(w, fl()), "follow-ups")) k++; }
  console.log(`${side}: ${out.length} candidates, ${dropped} dropped because the app would not have shown the asset`); return out;
}
const save = (n: string, l: object[]) => writeFileSync(new URL(`../datasets/v2/${n}`, import.meta.url), l.map((x) => JSON.stringify(x)).join("\n") + "\n");
save("changes.candidates.jsonl", produce(CHANGE_COMPANIES, 20261229, false, 1.15)); save("development.candidates.jsonl", produce(CHANGE_HELD, 4711, true, 0.13));
