// A request to create, copy or delete something, in any wording. The local model reads it, the app checks what it read, and the result only opens a form:
// nothing happens without the approvals. So a new wording needs no new rule here. What must hold for every request is checked below.
import { norm, type Asset, type Environment } from "./catalogue.ts";
import { order, pasted, type Order } from "./order.ts";
import { allFolders, mayHold, SHARED_NOTE, unseen } from "./folders.ts";
import type { Thread } from "./thread.ts";
const s = (description: string) => ({ type: "string", description }), fn = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []) => ({ name, description, parameters: { type: "object", properties, required } });
export const CREATE = [
  fn("create_data_extension", "Create a new data extension, empty or as a copy of an existing one", { name: s("Name of the new data extension, only if the user gives it"), copy_from: s("Existing data extension whose fields are copied"), folder: s("Folder for the new data extension, only if the user names it"), same_folder: { type: "boolean", description: "True when it goes in the same folder as the existing one" }, fields: { type: "array", items: { type: "string" }, description: "Field names the user lists" } }),
  fn("create_folder", "Create a new folder", { name: s("Name of the new folder"), folder: s("Folder it goes in"), kind: { type: "string", enum: ["data_extension", "content", "query", "automation"] } }),
  fn("create_query", "Create a new SQL query", { name: s("Name of the new query"), target: s("Data extension it writes to"), folder: s("Folder") }),
  fn("create_automation", "Create a new automation that runs queries", { name: s("Name of the new automation"), queries: { type: "array", items: { type: "string" } }, folder: s("Folder") }),
]; export const DELETE = fn("delete_item", "Delete an existing data extension, query, automation or folder", { name: s("Name of the existing item") }, ["name"]), OTHER = fn("not_possible", "The user wants something else: change, rename, move, run, send, import, add rows, edit fields, or create a journey or email", {});
export type Reader = (prompt: string, tools: object[]) => Promise<{ name: string; arguments: any } | null>;

/** Single words, never sentences: is this about making or removing something at all? */
const MAKE = /\b(?:creat|mak(?:e|ing)|build|add|set(?:ting)? ?up|prepar|put together|generat|new|another|copy|copies|copying|cop(?:y|ied)|duplicat|clon|replicat|template|same|identical|similar|based on|like)\w*/i, GONE = /\b(?:delet|remov|eras|drop|get(?:ting)? rid|throw away|trash|discard)\w*/i;
const LOOKING = /^\W*(?:(?:please|can you|could you|hey|hi|ok|and)\W+)*(?:show|list|find|search|count|how|what|which|who|when|where|why|is|are|was|does|did|do (?:we|i|you)|has|have|tell|explain|describe|compare|give me (?:the|a list|all))\b/i;
/** A kind of thing is not a name. */
const TYPE = /^(?:(?:an?|the|new|sql)[ _])*(?:de|data[ _]?extension|table|folder|subfolder|quer(?:y|ies)|sql|automation|copy|duplicate|clone|name|new|same)s?$/i;
const THE = "(?:(?:the|my|our|this|that)\\s+)?(?:(?:de|data extension|table|query|automation|folder)\\s+)?";
/** What the app cannot do, whatever the model makes of it. */
const CHANGES = /\b(?:renam|mov(?:e|ing)\b|edit|modif|chang|alter|updat|replac|publish|activat|paus|resum|send\b|import|export|upload|insert|subscrib|unsubscrib|schedul|desktop|computer|excel|csv|download)\w*/i, ROWS = /\b(?:rows?|records?|entries|subscribers?|contacts?)\b/i, NO_ROWS = /\b(?:without|no|not|excluding|except|but not)\b[^,.;]{0,20}\b(?:rows?|records?|data|entries)\b|\bempty\b/i;
/** Once it says "copy", a new name, another folder or other fields are about the copy, not about the original. */
const COPY = /\b(?:cop(?:y|ies|ied|ying)|duplicat\w*|clon\w*|replicat\w*|twin|mirror)\b/i, OF_COPY = /\b(?:renam|mov(?:e|ing)\b|edit|modif|chang|alter|updat|replac)\w*/gi;
const blocked = (plain: string) => { const at = plain.search(COPY); return CHANGES.test(at < 0 ? plain : plain.slice(0, at) + plain.slice(at).replace(OF_COPY, " ")); };
/** Something goes into, or out of, a thing that exists: that is not about the thing itself. */
const INSIDE = new RegExp(`\\b(?:add|put|includ|insert|writ|fill|load)\\w*\\b.*\\b(?:to|into|in)\\s+${THE}XNAMEX\\b|\\b(?:delet|remov|eras|drop|clean|clear)\\w*\\b(?!\\s+${THE}XNAMEX).*\\b(?:in|from|of|inside|within|on)\\s+${THE}XNAMEX\\b`, "i");
export const looking = (text: string) => LOOKING.test(text);
export const removing = (text: string) => GONE.test(text);
export const maybeWish = (text: string) => (MAKE.test(text) && !LOOKING.test(text)) || GONE.test(text);

const bare = (env: Environment, text: string) => env.assets.map((a) => a.name).filter((n) => n.length > 2 && text.toLowerCase().includes(n.toLowerCase())).sort((a, b) => b.length - a.length).reduce((t, n) => t.replaceAll(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " XNAMEX "), text);
const known = (env: Environment, name: unknown, kinds?: string[]): Asset[] => env.assets.filter((a) => (!kinds || kinds.includes(a.kind)) && [a.name, a.key].some((n) => norm(n) === norm(String(name ?? ""))));

/** A part added to the old name: "_test", "TEST_", "with v2 at the end", or the whole new name as the model put it together from words of the request. */
function added(one: string, plain: string, given: unknown): string {
  const g = typeof given === "string" ? given.trim() : "", has = (x: string) => norm(x).length > 0 && ` ${norm(plain)} `.includes(` ${norm(x)} `), low = g.toLowerCase(), old = one.toLowerCase();
  const m = /(?<![^\s"'“(])([_-][\p{L}\p{N}][\p{L}\p{N}_-]*)/u.exec(plain) ?? /(?<![^\s"'“(])()([\p{L}\p{N}][\p{L}\p{N}_-]*[_-])(?=["'”),.]?(?:\s|$))/u.exec(plain); if (m) return m[1] ? one + m[1] : m[2] + one;
  if (g.length > one.length && low.startsWith(old) && has(g.slice(one.length))) return g; if (g.length > one.length && low.endsWith(old) && has(g.slice(0, -one.length))) return g;
  const w = /\b(?:suffix|postfix|append(?:ing)?|ending(?: with| in)?|ends? with)\s+(?:it\s+)?(?:with\s+)?["'“]?([\p{L}\p{N}]+)/iu.exec(plain)?.[1] ?? /["'“]?([\p{L}\p{N}]+)["'”]?\s+(?:at|to|on) the end\b/iu.exec(plain)?.[1]; if (w) return `${one}_${w}`;
  const f = /\b(?:prefix|starting with|starts? with)\s+(?:it\s+)?(?:with\s+)?["'“]?([\p{L}\p{N}]+)/iu.exec(plain)?.[1] ?? /["'“]?([\p{L}\p{N}]+)["'”]?\s+(?:in front|at the (?:start|beginning|front))\b/iu.exec(plain)?.[1]; return f ? `${f}_${one}` : "";
}
/** The name for the copy: what follows "called" or "name", else the only word that looks like a technical name. */
function newName(env: Environment, plain: string, taken: string[]): string {
  const free = (x?: string) => (x && !TYPE.test(x) && !/^(?:XNAMEX|it|that|this|for|in|as|is|with|to|something|should|must|please|and|the|a)$/i.test(x) && !taken.some((t) => ` ${norm(t)} `.includes(` ${norm(x)} `)) && !allFolders(env).some((f) => ` ${norm(f.name)} `.includes(` ${norm(x)} `)) ? x : ""), m = /\b(?:call(?:ed)?(?:\s+it)?|(?:re)?named?(?:\s+(?:it|the copy|this|that))?)\s*(?:is|to|as|=|:)?\s*(?:"([^"]+)"|“([^”]+)”|([\p{L}\p{N}][\p{L}\p{N}_.-]*))/iu.exec(plain);
  const said = free((m?.[1] ?? m?.[2] ?? m?.[3])?.replace(/[.]+$/, "")); if (said) return said; const l = [...new Set(plain.match(/[\p{L}\p{N}]+(?:_[\p{L}\p{N}]+)+|\p{Lu}+\d+/gu) ?? [])].filter((x) => free(x)); return l.length === 1 ? l[0] : "";
}

export async function readWish(env: Environment, text: string, read: Reader, thread?: Thread, /** loads what the request turned out to be about */ load?: (l: Asset[]) => Promise<void>, /** the app would refuse otherwise, so the words of the request do not have to look like a wish */ refused = false): Promise<Order | null> {
  const p = pasted(text), ask = p ? p.rest : text, plain = bare(env, ask), gone = GONE.test(plain); if ((!refused && !maybeWish(plain)) || blocked(plain)) return null; if (ROWS.test(plain) && !NO_ROWS.test(plain)) return null; if (INSIDE.test(plain)) return null;
  const said = ` ${norm(ask)} `, rest = ` ${norm(plain)} `, inText = (x: unknown) => typeof x === "string" && norm(x).length > 0 && said.includes(` ${norm(x)} `), fresh = (x: unknown) => typeof x === "string" && norm(x).length > 0 && rest.includes(` ${norm(x)} `) && !TYPE.test(x.trim()), clean = (x: unknown) => (inText(x) ? String(x).replace(/["“”]/g, "").replace(/^(?:an?|the|new|de|data extension|table|folder|query|automation)\s+/i, "").trim() : "");
  const about = env.assets.filter((a) => ["data_extension", "sql_query", "automation"].includes(a.kind) && [a.name, a.key].some((n) => norm(n).length > 2 && said.includes(` ${norm(n)} `))), it = !about.length && /\b(?:it|this|that|this one|that one)\b/i.test(plain) ? thread?.subjects[0] : undefined, places = [...new Set(allFolders(env).map((f) => f.name).filter((n) => said.includes(` ${norm(n)} `)))].slice(0, 10);
  const lines = [...about.slice(0, 6).map((a) => `- ${a.kind}: ${a.name}`), ...(it && it.kind !== "folder" ? [`- ${it.kind}: ${it.name} (the one just talked about)`] : [])];
  const got = await read([`Assets:`, ...(lines.length ? lines : ["- none"]), ...(places.length ? [`Folders: ${places.join(", ")}`] : []), `Request: ${ask.slice(0, 1500)}${p ? " [SQL]" : ""}`].join("\n"), [...(MAKE.test(plain) || !gone ? CREATE : []), ...(gone ? [DELETE] : []), OTHER]); if (!got || got.name === "not_possible") return null; const a = got.arguments ?? {};
  if (got.name === "delete_item") { if (!gone) return null; const name = (known(env, a.name).length && clean(a.name)) || (about.length === 1 ? about[0].name : "") || clean(a.name) || (it && norm(a.name) === norm(it.name) ? it.name : ""); return name && !/\b(?:fields?|columns?|contents?|everything|all)\b/i.test(plain) ? order(env, `delete ${name}`, thread) : null; }
  // The kind of thing has to be in the text too, so that "create a journey" never becomes a query.
  const tables = about.filter((x) => x.kind === "data_extension"); if (!a.copy_from && got.name === "create_data_extension" && tables.length === 1 && about.length === 1 && (COPY.test(plain) || /\b(?:again|once more|one more|another one|same|identical)\b/i.test(plain))) a.copy_from = tables[0].name; // it says "copy" and names only one
  if (a.copy_from && !about.some((x) => [x.name, x.key].some((n) => norm(n) === norm(String(a.copy_from))))) { const l = about.filter((x) => x.kind === "data_extension" && ` ${norm(x.name)} `.includes(` ${norm(String(a.copy_from))} `)); if (l.length === 1) a.copy_from = l[0].name; } // the model left out a part of the name
  const fields: string[] = got.name === "create_data_extension" && Array.isArray(a.fields) ? a.fields.map(String) : [], real = fields.filter((f) => inText(f));
  const from = a.copy_from ? (it && norm(a.copy_from) === norm(it.name) ? known(env, it.name) : inText(a.copy_from) ? known(env, a.copy_from) : []) : [], source = from.filter((x) => x.kind === "data_extension"), KIND: Record<string, [RegExp, string]> = { create_data_extension: [/\b(?:data ?extensions?|des?|tables?)\b/i, "data extension"], create_folder: [/\b(?:sub)?folders?\b/i, "folder"], create_query: [/\b(?:sql|quer(?:y|ies)|select)\b/i, "query"], create_automation: [/\bautomations?\b/i, "automation"] }, kind = KIND[got.name];
  if (!kind || (!kind[0].test(plain) && !source.length && !p && !(got.name === "create_data_extension" && fresh(a.name) && real.length > 1))) return null; if (/\b(?:journeys?|campaigns?|templates? (?:called|named)|e-?mails? (?:called|named))\b/i.test(plain) && !kind[0].test(plain)) return null;
  if (a.copy_from && !source.length && from.length) return { say: "I can copy data extensions only. Nothing was changed." };
  if (source.length > 1) return { choose: `There are ${source.length} data extensions with that name. Which one should be copied? Nothing is created yet.`, options: source.map((x) => `create a data extension with the same fields as ${x.key}`) };
  const one = source[0], q = (x: string) => `"${x}"`, isFolder = (x: string) => allFolders(env).some((f) => norm(f.name) === norm(x)), where = clean(a.folder), same = a.same_folder === true || /\b(?:same|its|original) (?:folder|place|location)\b|\bnext to (?:it|the original)\b/i.test(plain) || /^same\b|\bsame (?:folder|place)$/.test(norm(String(a.folder ?? ""))) || (!!one && norm(where) === norm(one.name));
  let name = fresh(a.name) ? clean(a.name) : "", place = !same && where && (isFolder(where) || fresh(a.folder)) ? where : ""; if (one && !name && place && !isFolder(place) && !/\bfolder\b/i.test(plain)) { name = place; place = ""; } // "copy A to B": B is the new name
  const longer = one ? added(one.name, plain, a.name) : ""; if (longer) { if (place && norm(longer).includes(norm(place))) place = ""; name = longer; }
  if (!name && !one && real.length < 2 && !p && (about.length || refused)) return null; // nothing in the request says what to make
  if (one && !name) name = newName(env, plain.replaceAll("XNAMEX", " , "), [place]); // the model gave the old name
  if (one && /\badd\w*/i.test(plain) && !MAKE.test(plain.replace(/\badd\w*/gi, " "))) return null; // "add" alone is about the original
  if (one && ((!name && !MAKE.test(plain)) || about.filter((x) => x.kind === "data_extension" && x !== one && !norm(one.name).includes(norm(x.name)) && !norm(x.name).includes(norm(one.name))).length)) return null; // nothing says "copy", or it is about two that exist
  if (one) await load?.([one]).catch(() => {});
  const type = got.name === "create_folder" && ["data_extension", "content", "query", "automation"].includes(a.kind) && new RegExp({ data_extension: "data ext|\\bdes?\\b|table", content: "content|e-?mail", query: "quer|sql", automation: "automation" }[a.kind as "content"], "i").test(plain) ? `${a.kind.replace("_", " ")} ` : "", queries = (Array.isArray(a.queries) ? a.queries : []).flatMap((x: unknown) => (inText(x) ? known(env, x, ["sql_query"]) : [])), target = got.name === "create_query" ? known(env, inText(a.target) ? a.target : "", ["data_extension"])[0] : undefined;
  const o = order(env, `create a ${type}${kind[1]}${name && !(one && norm(name) === norm(one.name)) ? ` called ${q(name)}` : ""}${one ? ` with the same fields as ${q(one.name)}` : ""}${place ? ` in the folder ${q(place)}` : ""}${target ? ` that writes to ${q(target.name)}` : ""}${real.length && !one ? ` with fields ${real.join(", ")}` : ""}`, thread); if (!o || !("create" in o)) return o;
  const d = o.create; if (p && d.what === "sql_query") d.sql ??= p.sql;
  if (queries.length && d.what === "automation") d.queries = queries.map((x) => ({ key: x.key, name: x.name }));
  if (one) { if (!d.name) d.name = `${one.name.slice(0, 95)}_Copy`; const at = (one as Asset & { folderId?: string }).folderId, f = at ? allFolders(env).find((x) => x.tree === "data_extension" && x.id === at) : undefined;
    if (!place && (same || !d.folder)) { if (f && (!f.shared || (same && mayHold(f, "data_extension")))) { d.folder = f.id; if (f.shared) o.notes.push(SHARED_NOTE); } else o.notes.push(f ? `${one.name} is in the shared folder ${f.name}. ${mayHold(f, "data_extension") ? "Other business units can see what is in it, so please choose: that folder or another one." : "Salesforce fills that folder itself, so please choose another one."}` : `${at ? unseen(one.name) : `I do not know the folder of ${one.name}.`} Please choose a folder.`); } }
  if (one && (gone || /\b(?:edit|modif|chang|alter|updat|replac|add)\w*\b.*\b(?:fields?|columns?|types?|lengths?|keys?)\b/i.test(plain))) o.notes.push("This only makes the copy, with the same fields. Change the fields here before you create it. The original stays as it is.");
  if (fields.length > real.length && !one) o.notes.push("I may have missed a field. Please check the list."); return o;
}
