// Folders with the same name are told apart by their place. A full path ("Data Extensions > Team A > Archive") names one folder exactly.
import { norm, resolve, type Asset, type Call, type Environment, type Folder } from "./catalogue.ts";
export type Tree = Folder["tree"] | "sql_query" | "automation" | "journey";
export interface Placed { tree: Tree; name: string; id: string; parent?: string; /** not only of this business unit: the name of the place. No folder is made or deleted there. */ shared?: string }
/** Folders of queries, automations and journeys are kept apart: the function "list what is inside a folder" only knows the two other trees. */
export type Located = Environment & { activityFolders?: Placed[] };
export const allFolders = (env: Environment): Placed[] => [...env.folders, ...((env as Located).activityFolders ?? [])];
export const SEP = " > ";
export interface FolderChoice { kind: Folder["tree"]; folder: string }
const TREE: Partial<Record<Tree, string>> = { data_extension: "Data Extensions", asset: "Content Builder" }, low = (s: string) => s.trim().toLowerCase();
const place = (env: Environment, f: Placed): string => {
  const up: string[] = [], seen = new Set<string>(); let x: Placed | undefined = f;
  while (x && !seen.has(x.id)) { seen.add(x.id); up.unshift(x.name); const p: string | undefined = x.parent; x = p ? allFolders(env).find((y) => y.tree === f.tree && y.id === p) : undefined; }
  const top = f.shared ?? TREE[f.tree]; return (!top || low(up[0]) === low(top) ? up : [top, ...up]).join(SEP);
};
export const pathOf = (env: Environment, f: Placed): string => { const p = place(env, f); return allFolders(env).some((y) => y.id !== f.id && y.tree === f.tree && low(y.name) === low(f.name) && low(place(env, y)) === low(p)) ? `${p} (ID ${f.id})` : p; };
/** By name, or by full path. */
export function foldersNamed(env: Environment, tree: Folder["tree"] | undefined, ref: string): Placed[] {
  const l = env.folders.filter((f) => !tree || f.tree === tree), named = l.filter((f) => low(f.name) === low(ref)); return named.length ? named : l.filter((f) => low(ref).includes(low(f.name)) && low(pathOf(env, f)) === low(ref).replaceAll(" / ", SEP));
}
export const subfolders = (env: Environment, f: Placed): Placed[] => (env.folders as Placed[]).filter((x) => x.tree === f.tree && x.parent === f.id && x.id !== f.id).sort((a, b) => a.name.localeCompare(b.name));
/** Every folder the user can mean. The model has to pick one of the two folder trees, so the other one counts too, unless the request says which. */
export function folderChoices(env: Environment, text: string, call: Call): Placed[] {
  const own = foldersNamed(env, call.arguments.kind, call.arguments.folder); if (own.length === 1 && low(own[0].name) !== low(call.arguments.folder)) return own; // a full path
  const name = low(call.arguments.folder), rest = low(text).split(name).join(" "), de = /\b(des?|data extensions?|tables?)\b/.test(rest), content = /\b(content|emails?|templates?|blocks?|images?|assets?)\b/.test(rest);
  const said = de !== content ? foldersNamed(env, de ? "data_extension" : "asset", call.arguments.folder) : []; return said.length ? said : foldersNamed(env, undefined, call.arguments.folder).sort((x, y) => Number(y.tree === call.arguments.kind) - Number(x.tree === call.arguments.kind));
}
/** Data extensions can also be made in the shared folders. What Salesforce itself fills (synchronized, Salesforce) is only for looking. */
export const mayHold = (f: Placed, what: string): boolean => !f.shared || (what === "data_extension" && f.tree === "data_extension" && f.shared === "Shared Data Extensions");
export const SHARED_NOTE = "This is a shared folder: other business units can see what is in it.";
/** Salesforce names a folder that it does not show to this business unit. */
export const unseen = (name: string) => `Salesforce does not show me the folder of ${name}. Most likely it is a shared folder that belongs to another business unit, or your user has no access to it.`;
/** Nothing but "where is <exact name>", and only one asset has the name: the app knows the answer itself. */
export function onlyPlace(env: Environment, text: string): Asset | null {
  const m = /^\s*(?:please\s+)?(?:(?:where\s+(?:is|are|can i find|do i find)|(?:in\s+)?(?:which|what)\s+folder\s+(?:is|are))\s+)(.+?)(?:\s+(?:located|stored|saved|in|at))*[\s?!.]*$/i.exec(text); if (!m) return null;
  const s = norm(m[1]), bare = norm(m[1].replace(/^(?:the|my|our)\s+/i, "").replace(/^(?:de|data extension|table|(?:sql )?query|automation|journey|email|template|content block)\s+/i, "")), l = env.assets.filter((a) => [s, bare].includes(norm(a.name))); return l.length === 1 ? l[0] : null;
}
const PLACE = /\b(breadcrumbs?|located|location|(?:which|what) folder|folder path|full path|parent folder|where (?:is|are|can i find|do i find))\b/i;
/** The model knows "folder" as a setting of a data extension, but not every word for it. */
export function askedPlaceOfTable(env: Environment, text: string, call: Call | null, last?: Call): Asset | null { if (!PLACE.test(text)) return null; for (const v of [call?.arguments?.de, last?.arguments.de]) if (typeof v === "string") { const l = resolve(env, ["data_extension"], v); if (l.length === 1) return l[0]; } return null; }
/** "Where is this query?" The model has no function for that and answers something else, such as the query's target. */
export function askedPlace(env: Environment, text: string, call: Call | null): Asset | null {
  if (!PLACE.test(text) || ["describe_data_extension", "get_asset", "list_folder"].includes(call?.name ?? "")) return null;
  for (const [k, kind] of [["query", "sql_query"], ["automation", "automation"], ["journey", "journey"]] as const) { const l = typeof call?.arguments?.[k] === "string" ? resolve(env, [kind], call.arguments[k]) : []; if (l.length === 1) return l[0]; }
  const s = ` ${norm(text)} `, l = env.assets.filter((a) => ["sql_query", "automation", "journey"].includes(a.kind) && norm(a.name).length > 3 && s.includes(` ${norm(a.name)} `)); return l.length === 1 ? l[0] : null;
}
const count = (n: number) => (n ? `${n} subfolder${n === 1 ? "" : "s"}` : "no subfolders");
export const folderLabel = (env: Environment, f: Placed) => `${pathOf(env, f)} · ${count(subfolders(env, f).length)}`;
const FILLER = new Set("the a one that this i mean in under from folder please of is it with its".split(" ")), NTH: Record<string, number> = { first: 0, "1": 0, "1st": 0, second: 1, "2": 1, "2nd": 1, third: 2, "3": 2, "3rd": 2, last: -1 };
/** Which option a reply points at: the option itself, its number, or words that fit only one place. */
export function pickOption(options: string[], reply: string): number {
  const same = options.findIndex((o) => low(o) === low(reply)); if (same >= 0) return same;
  const words = (s: string) => low(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean), w = words(reply).filter((x) => !FILLER.has(x)); if (!w.length || w.length > 8) return -1;
  if (w.length === 1 && w[0] in NTH) { const i = NTH[w[0]] < 0 ? options.length - 1 : NTH[w[0]]; return i < options.length ? i : -1; }
  const fit = options.flatMap((o, i) => { const have = words(o.split(" · ")[0]); return w.every((x) => have.includes(x)) ? [i] : []; }); return fit.length === 1 ? fit[0] : -1;
}
export const asksDifference = (s: string) => /\b(differen(?:ce|t)|differ|compare|which is which|tell (?:them|those|these) apart)\b/i.test(s) && s.trim().split(/\s+/).length <= 12;
/** Where a folder is, from the top. Without known parents only its name: half a path would look like the whole one. */
export const whereIs = (env: Environment, tree: Tree, id?: string): string | undefined => { const f = allFolders(env).find((x) => x.tree === tree && x.id === String(id)); return f && (f.parent === undefined ? f.name : pathOf(env, f)); };
/** Older account lists were saved without the parents. The raw answer kept beside them has them. */
export function addParents(env: Environment, raw: any): void {
  for (const [tree, l] of [["asset", raw?.categories], ["data_extension", raw?.deFolders]] as const) { const up = new Map<string, string>((l ?? []).map((x: any) => [String(x.id), String(x.parentId ?? "")])); for (const f of env.folders as Placed[]) if (f.tree === tree && f.parent === undefined && up.get(f.id)) f.parent = up.get(f.id); }
  const at = new Map<string, string>([...(raw?.de ?? []).map((x: any) => [String(x.id), x.categoryId ?? raw.detail?.[x.id]?.categoryId]), ...(raw?.assets ?? []).map((x: any) => [String(x.id), x.category?.id]), ...[...(raw?.queries ?? []), ...(raw?.automations ?? []), ...(raw?.journeys ?? [])].map((x: any) => [String(x.id ?? x.queryDefinitionId), x.categoryId])].filter(([, c]) => c).map(([i, c]) => [i, String(c)]));
  for (const a of env.assets as (Environment["assets"][number] & { folderId?: string })[]) if (!a.folderId && at.has(a.id)) a.folderId = at.get(a.id);
}
/** Full path of the folder an asset is in, as far as the account list knows it. */
export const placeOf = (env: Environment, a?: Environment["assets"][number] & { folderId?: string }): string => (a ? (a.folderId && whereIs(env, ["email", "template", "content_block"].includes(a.kind) ? "asset" : a.kind as Tree, a.folderId)) || a.folder || "" : "");
