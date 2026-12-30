// What the conversation is about. The model is only told which lookup came before, not what the answers said or what came earlier.
// So the app fills in what the user points at: "the second one", "that query", "it" after a search with one result. The words are replaced by the name; the rest of the request stays.
import { allFolders, type Placed } from "./folders.ts";
import { ASSET_KINDS, norm, resolve, type Asset, type Call, type Environment, type Kind } from "./catalogue.ts";
export interface Shown { kind: Kind | "folder"; name: string; key?: string }
export interface Thread { /** assets looked at, newest first */ subjects: Shown[]; /** the newest list of assets, in the order on screen */ shown: Shown[]; /** that list was the answer just before this request */ fresh?: boolean; /** the folder looked at last */ place?: Placed }
const ARG: [string, Kind[]][] = [["de", ["data_extension"]], ["query", ["sql_query"]], ["automation", ["automation"]], ["journey", ["journey"]], ["asset", ASSET_KINDS]];
export function subjectOf(env: Environment, call?: Call): Shown | undefined {
  for (const [k, kinds] of ARG) { const v = call?.arguments[k]; if (typeof v !== "string") continue; const l = resolve(env, kinds, v); if (l.length === 1) return toShown(l[0]); } return undefined;
}
export const toShown = (a: Asset): Shown => ({ kind: a.kind, name: a.name, key: a.key });
/** The name, or the key where two assets share the name. */
export const refer = (env: Environment, x: Shown) => (x.key && x.kind !== "folder" && resolve(env, [x.kind], x.name).length > 1 ? x.key : x.name);
const NOUN: [string, (Kind | "folder")[]][] = [["data extension|de|table", ["data_extension"]], ["sql query|query activity|query", ["sql_query"]], ["automation", ["automation"]], ["journey", ["journey"]], ["email", ["email"]], ["template", ["template"]], ["content block|block", ["content_block"]], ["folder", ["folder"]]];
const ANY = NOUN.map(([n]) => n).join("|"), kindsOf = (n?: string) => NOUN.find(([p]) => p.split("|").includes((n ?? "").toLowerCase()))?.[1];
const WORD: Record<Kind | "folder", string> = { data_extension: "data extension", sql_query: "query", automation: "automation", journey: "journey", email: "email", template: "template", content_block: "content block", folder: "folder" };
const holds = (text: string, name: string) => ` ${norm(text)} `.includes(` ${norm(name)} `);
/** Something of another type has this name, or a longer name with it: then the name alone does not say what is meant. */
const shared = (env: Environment, x: Shown) => x.kind !== "folder" && env.assets.some((a) => a.kind !== x.kind && holds(a.name, x.name));
/** "the query Orders", "Orders query": the type settles which of several assets with that name is meant. */
export function namedWithType(env: Environment, text: string): Shown | undefined {
  const t = ` ${norm(text)} `, hits = env.assets.filter((a) => { const n = norm(a.name), k = NOUN.find(([, l]) => l.includes(a.kind))![0]; return n.length > 1 && t.includes(` ${n} `) && new RegExp(`(?: (?:${k}) (?:called |named )?${n} | ${n} (?:${k}) )`).test(t); });
  const x = hits.length === 1 ? hits[0] : undefined; return x && !env.assets.some((a) => norm(a.name).length > norm(x.name).length && holds(a.name, x.name) && holds(text, a.name)) ? toShown(x) : undefined; // "Orders Automation" can be a name of its own, not the automation "Orders"
}
/** Known which one is meant: others that only look like it are left out of the choice. One that the request names in full stays. */
export const without = (env: Environment, text: string, x: Shown | undefined): Environment => (!x || x.kind === "folder" ? env : { ...env, assets: env.assets.filter((a) => (a.kind === x.kind && a.name === x.name) || !holds(a.name, x.name) || (norm(a.name) !== norm(x.name) && holds(text, a.name))) });
const NTH: Record<string, number> = { first: 0, "1st": 0, second: 1, "2nd": 1, third: 2, "3rd": 2, fourth: 3, "4th": 3, fifth: 4, "5th": 4, sixth: 5, "6th": 5, seventh: 6, "7th": 6, eighth: 7, "8th": 7, ninth: 8, "9th": 8, tenth: 9, "10th": 9, last: -1 };
const POINT = new RegExp(`\\b(?:the\\s+)?(${Object.keys(NTH).join("|")})(?:\\s+(one|item|result|${ANY})(?![\\w-])|(?=\\s*[?.!]*$|'s\\b))`, "i"), NUMBER = new RegExp(`(?:\\b(?:the\\s+)?(?:(?:one|item|${ANY})\\s+)?(?:number|nr\\.?|no\\.)\\s*|#)(\\d{1,3})\\b`, "i");

export function fillIn(env: Environment, text: string, thread: Thread | undefined, last?: Call, /** only "the second one", "number 4": these go before everything else */ listOnly = false, /** told which asset was meant */ found?: (x: Shown) => void): string | null {
  if (!thread) return null; const { shown, subjects, fresh } = thread, put = (re: RegExp, x: Shown) => { found?.(x); return text.replace(re, (m) => `${shared(env, x) ? `the ${WORD[x.kind]} ` : ""}${refer(env, x)}${/'s$/.test(m) ? "'s" : ""}`); };
  const named = (kinds: string[]) => { const s = ` ${norm(text)} `; if (kinds.includes("folder") && allFolders(env).some((f) => norm(f.name).length > 1 && s.includes(` ${norm(f.name)} `))) return true; return env.assets.some((a) => kinds.includes(a.kind) && [a.name, a.key].some((n) => norm(n).length > 2 && s.includes(` ${norm(n)} `))); };
  if (shown.length) {
    let m = text.match(POINT); if (m) { const k = kindsOf(m[2]), l = k ? shown.filter((x) => k.includes(x.kind)) : shown, i = NTH[m[1].toLowerCase()], x = i < 0 ? l.at(-1) : l[i]; if (x) return put(POINT, x); }
    m = text.match(NUMBER); if (m && shown[Number(m[1]) - 1]) return put(NUMBER, shown[Number(m[1]) - 1]);
    const ONE = /\bthe\s+((?:[\p{L}\d_-]+\s+){1,3})one\b/iu; m = text.match(ONE); if (m) { const w = norm(m[1]).split(" "), l = shown.filter((x) => w.every((y) => norm(x.name).split(" ").includes(y))); if (l.length === 1) return put(ONE, l[0]); }
  }
  if (listOnly) return null;
  // One query on screen, for example the only step of an automation: "this sql", "that activity" and "what does that step do" are about it.
  const PART = /\b(?:that|this)\s+(?:sql|activity|step)\b(?!\s+(?:is|a|query)\b)/i; if (fresh && shown.length === 1 && shown[0].kind === "sql_query" && PART.test(text) && !named(["sql_query"])) return put(PART, shown[0]);
  // "that query", "the journey": the newest one of that type, unless the lookup before this one was about it (the model knows that one) or the request names one.
  const THAT = new RegExp(`\\b(that|this|the)\\s+(?:(?:same|previous|earlier)\\s+)?(${ANY})(?=\\s*(?:'s\\b|[?.!,]|$)|\\s+(?!(?:called|named|name|folder|with|that|which|in|from|for|activity|address|key|consent)\\b)[a-z])`, "i"), t = text.match(THAT);
  if (t) { const kinds = kindsOf(t[2])!, one = (fresh ? shown : []).filter((x) => kinds.includes(x.kind)), now = subjectOf(env, last), x = one.length === 1 ? one[0] : subjects.find((y) => kinds.includes(y.kind)); if (x && !(now && kinds.includes(now.kind)) && !named(kinds) && !(t[1].toLowerCase() === "the" && kinds.some((k) => ["email", "template", "content_block"].includes(k)))) return put(THAT, x); }
  // One result, so "it" can only be that one.
  const IT = /\b(?:it|this one|that one)(?![\w'-])/i; if (fresh && shown.length === 1 && IT.test(text) && !named([shown[0].kind])) return put(IT, shown[0]);
  return null;
}
export const CAN: Partial<Record<Kind, string>> = { data_extension: "its rows, the number of rows, its fields and its settings", sql_query: "its SQL, its target and its update type", automation: "its steps, its schedule, its status and its last run", journey: "its status, its versions with their status, and its steps", email: "its subject line, preheader and content", template: "its details", content_block: "its content" };
/** The model fell back to searching for the very asset the conversation is about: "nothing found" would be wrong. */
export function cannotSay(thread: Thread | undefined, query: string): string | null {
  const w = norm(query), x = w.length > 2 ? thread?.subjects.slice(0, 3).find((y) => ` ${norm(y.name)} `.includes(` ${w} `)) : undefined; return x && x.kind !== "folder" ? `You mean ${x.name}, but I cannot look that up about it. I can show ${CAN[x.kind]}.` : null;
}
