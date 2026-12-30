// What the new model says the user wants (propose_change) becomes a filled-in form, a choice or an explanation. Nothing is carried out here.
// The model reads the wording. This file only looks at facts: does it exist, is it the only one, was the name really said, can the app do it.
// So there are no sentences or wordings here. A new way of saying something needs a better model, not a new line in this file.
import { readFileSync } from "node:fs";
import { Ajv } from "ajv";
import { norm, type Asset, type Call, type Environment } from "./catalogue.ts";
import { allFolders, mayHold, SHARED_NOTE, unseen } from "./folders.ts";
import { CAN, order, pasted, type Order, type Step, type Target } from "./order.ts";
import type { Thread } from "./thread.ts";
export const functions2: any[] = JSON.parse(readFileSync(new URL("../../model/functions-v2.json", import.meta.url), "utf8"));
export const functions3: any[] = JSON.parse(readFileSync(new URL("../../model/functions-v3.json", import.meta.url), "utf8"));
const fits = new Ajv({ allErrors: true }).compile(functions3.find((f) => f.name === "propose_change").parameters); // version 3 only adds to version 2
export interface Proposal { operation: string; asset_type?: string; source?: string; name?: string; destination?: string; same_folder?: boolean; fields?: string[]; queries?: string[]; target?: string; /** from here on only version 3 */ with_rows?: boolean; reads_from?: string; conditions?: { field: string; op: string; value: string }[]; update_type?: string }
export const proposalOf = (c: Call | null): Proposal | null => (c?.name === "propose_change" && fits(c.arguments) ? (c.arguments as unknown as Proposal) : null);
/** One change, or several of them when the model names every one. Null when anything else is among them. */
export function proposalsOf(r: { call: Call | null; calls?: Call[] }): Proposal[] | null { const l = (r.calls ?? [r.call]).map(proposalOf); return l.length && l.every((p) => !!p) ? (l as Proposal[]) : null; }
const WORD: Record<string, string> = { data_extension: "data extension", filtered_data_extension: "filtered data extension", sql_query: "query", automation: "automation", journey: "journey", email: "email", content_block: "content block", template: "template", folder: "folder" };
const SUPPORTED: Record<string, string[]> = { create: ["data_extension", "sql_query", "automation", "folder"], copy: ["data_extension"], delete: ["data_extension", "sql_query", "automation", "folder"] };
const DOING: Record<string, string> = { create: "create", copy: "copy", delete: "delete", move: "move", rename: "rename", edit: "change", change_rows: "change the data in", run: "start", activate: "activate", pause: "pause", send: "send" };
export const supported = (p: Proposal) => !!SUPPORTED[p.operation]?.includes(p.asset_type ?? "");
const plain = (s: string) => s.replace(/["“”]/g, "").trim();

/** Several changes become forms one after the other. Creating and deleting are never mixed in one row. */
export function ordersFrom(env: Environment, l: Proposal[], request: string, thread?: Thread, made?: Asset): Order {
  const first = orderFrom(env, l[0], request, thread, made); if (l.length === 1 || (("create" in first || "remove" in first) && first.rest?.length)) return first; if (l.length > 10) return { say: "That is more than 10 things at once. Please ask for fewer. Nothing was changed." };
  const all = [first, ...l.slice(1).map((p) => orderFrom(env, p, request, thread, made))], wrong = all.find((o) => !("create" in o) && !("remove" in o)); if (wrong) return wrong;
  if (all.every((o) => "create" in o)) { const [a, ...b] = all as Extract<Order, { create: unknown }>[]; return { ...a, rest: b.map((o): Step => ({ draft: o.create, notes: o.notes })) }; }
  if (all.every((o) => "remove" in o)) { const [a, ...b] = all as { remove: Target }[]; return { ...a, rest: b.map((o) => o.remove).filter((x, i, m) => x.id !== a.remove.id && m.findIndex((y) => y.id === x.id) === i) }; }
  return { say: "I cannot create and delete in one request. Please ask for one after the other. Nothing was changed." };
}
export function orderFrom(env: Environment, p: Proposal, request: string, thread?: Thread, /** the data extension created last in this conversation */ made?: Asset, /** one of several steps: only what the model said counts, the text is not read again */ alone = false): Order {
  const said = ` ${norm(request)} `, inText = (x?: string) => !!x && norm(x).length > 0 && said.includes(` ${norm(x)} `), pointed = (x?: string) => !!x && !!thread?.subjects.some((s) => norm(s.name) === norm(x) || norm(s.key ?? "") === norm(x));
  const only = (l: Asset[]) => { const k = l.length > 1 ? l.filter((a) => inText(a.key) && norm(a.key!) !== norm(a.name)) : []; return k.length ? k : l; }; // the key says which of several with one name
  const named = (x: string | undefined, kinds?: string[]): Asset[] => only(x ? env.assets.filter((a) => (!kinds || kinds.includes(a.kind)) && [a.name, a.key].some((n) => norm(n) === norm(x))) : []);
  const folders = (x?: string) => (x ? allFolders(env).filter((f) => norm(f.name) === norm(x)) : []);
  let type = p.asset_type; const src = p.source && plain(p.source);
  if (!type && src) { const l = [...new Set<string>([...named(src).map((a) => a.kind as string), ...(folders(src).length ? ["folder"] : [])])]; if (l.length === 1) type = l[0]; else if (l.length) return { choose: `Several things are called ${src}. Which one do you mean? Nothing was changed.`, options: l.map((k) => `${p.operation} the ${WORD[k]} ${src}`) }; }
  const label = src ? (inText(src) || pointed(src) || named(src).some((a) => inText(a.name) || inText(a.key)) ? src : undefined) : p.name && plain(p.name), /** a name the user did not give is not repeated as if they had */ thing = p.operation === "create" ? (type ? `${/^[ae]/.test(WORD[type]) ? "an" : "a"} ${WORD[type]}` : "") : `${type ? `${label ? "the" : /^[ae]/.test(WORD[type]) ? "an" : "a"} ${WORD[type]} ` : ""}${label ? `“${label}”` : ""}`.trim();
  // The parts of a longer request (types of fields, pasted SQL, several things at once) are read from the text itself, but only when they agree with the model.
  const detail = alone ? null : order(env, request, thread), what = type as "folder";
  if (type === "folder" && p.operation === "change_rows" && src) return detail && "empty" in detail ? detail : { say: `Do you want to delete what is in the folder “${src}”? Then write: delete everything in the folder ${src}. You see the whole list first. Nothing was changed.` };
  if (!SUPPORTED[p.operation] || (type && !SUPPORTED[p.operation].includes(type))) return { say: `I understand that you want to ${DOING[p.operation]} ${thing || "something"}, but I cannot do that. ${CAN} Nothing was changed.` };
  if (!type) return { say: `I understand that you want to ${DOING[p.operation]} ${thing || "something"}, but not what kind of thing it is${src ? ", and I cannot find that name in your account" : ""}. Nothing was changed.` };
  if (p.operation === "delete") {
    if (detail && ("empty" in detail || ("remove" in detail && detail.rest?.length))) return detail;
    if (!src) return { say: "I understand that you want to delete something, but not what. Please give the name. Nothing was changed." };
    // Never something the user did not name or point at.
    const spoken = inText(src) || named(src).some((a) => inText(a.name) || inText(a.key)), top = thread?.subjects[0], can = [...(top ? [{ kind: top.kind as string, name: top.name }] : []), ...(made && norm(made.name) !== norm(top?.name ?? "") ? [{ kind: made.kind as string, name: made.name }] : [])].filter((x) => SUPPORTED.delete.includes(x.kind));
    if (!spoken && can.length > 1) return { choose: "Which one do you want to delete? Nothing was changed.", options: can.map((x) => `delete the ${WORD[x.kind]} ${x.name}`) };
    if (!spoken && !can.some((x) => norm(x.name) === norm(src) || named(src).some((a) => norm(a.name) === norm(x.name)))) return { say: `I am not sure what you want to delete. Did you mean ${thing}? Then please write its name. Nothing was changed.` };
    const one = named(src, [type]), id = one.length === 1 && env.assets.filter((a) => a.kind === type && norm(a.name) === norm(one[0].name)).length > 1 ? one[0].key ?? src : src;
    return order(env, `delete the ${WORD[type]} "${id}"`, thread) ?? { say: `I cannot find ${thing}. Nothing was changed.` };
  }
  if (detail && "create" in detail && [detail.create, ...(detail.rest ?? []).map((x) => x.draft)].some((x) => x.what === what) && (detail.rest?.length || (p.operation === "create" && (!p.name || !norm(p.name) || (!!pasted(request) && !` ${norm(pasted(request)!.rest)} `.includes(` ${norm(p.name)} `)) || !detail.create.name || norm(detail.create.name) === norm(p.name))))) {
    if (!detail.create.name && !pasted(request) && inText(p.name)) detail.create.name = plain(p.name!); return detail; }
  const q = (x: string) => `"${plain(x)}"`, from = p.operation === "copy" ? named(src, ["data_extension"]) : [];
  if (p.operation === "copy" && !from.length) return { say: src ? `I cannot find a data extension called ${src}. Nothing was changed.` : "I understand that you want a copy, but not of what. Please give the name. Nothing was changed." };
  if (from.length > 1) return { choose: `There are ${from.length} data extensions with that name. Which one should be copied? Nothing is created yet.`, options: from.map((x) => `copy the data extension ${x.key}`) };
  const one = from[0] as (Asset & { folderId?: string }) | undefined, extra = one && p.name && norm(p.name).includes(norm(one.name)) ? norm(p.name).replace(norm(one.name), " ").trim() : "";
  const name = p.name && !(one && norm(p.name) === norm(one.name)) && (inText(p.name) || (extra && inText(extra))) ? plain(p.name) : "", place = !p.same_folder && p.destination && (inText(p.destination) || folders(p.destination).length) ? plain(p.destination) : "";
  const fields = (p.fields ?? []).filter(inText), target = p.target ? named(p.target, ["data_extension"])[0] : undefined, queries = (p.queries ?? []).flatMap((x) => named(x, ["sql_query"]));
  const o = order(env, `create a ${WORD[type]}${name ? ` called ${q(name)}` : ""}${one ? ` with the same fields as ${q(one.key ?? one.name)}` : ""}${place ? ` in the folder ${q(place)}` : ""}${target ? ` that writes to ${q(target.name)}` : ""}${fields.length && !one ? ` with fields ${fields.join(", ")}` : ""}`, thread);
  if (!o || !("create" in o)) return o ?? { say: `I understand that you want to ${DOING[p.operation]} a ${WORD[type]}, but I could not fill in the form. Nothing was changed.` };
  const d = o.create, sql = pasted(request)?.sql; if (sql && d.what === "sql_query") d.sql ??= sql;
  if (queries.length && d.what === "automation") d.queries = queries.map((x) => ({ key: x.key, name: x.name }));
  if ((p.fields?.length ?? 0) > fields.length) o.notes.push("I may have missed a field. Please check the list.");
  if ((p.queries?.length ?? 0) > queries.length) o.notes.push("I could not find every query you named. Please check the list.");
  if (one) {
    if (!d.name) d.name = `${one.name.slice(0, 95)}_Copy`;
    const f = one.folderId ? allFolders(env).find((x) => x.tree === "data_extension" && x.id === one.folderId) : undefined, may = f && mayHold(f, "data_extension");
    if (!place) { d.folder = undefined; if (f && (!f.shared || (p.same_folder && may))) { d.folder = f.id; if (f.shared) o.notes.push(SHARED_NOTE); } else o.notes.push(f ? `${one.name} is in the shared folder ${f.name}. ${may ? "Other business units can see what is in it, so please choose: that folder or another one." : "Salesforce fills that folder itself, so please choose another one."}` : `${one.folderId ? unseen(one.name) : `I do not know the folder of ${one.name}.`} Please choose a folder.`); }
  }
  return o;
}
