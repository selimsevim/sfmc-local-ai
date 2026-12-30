// What the chat shows. Fixed wording around values, as in answer.ts: no model writes any of it.
import { Blocked } from "../../live/mode.ts";
import { scheduleView, stepsView } from "./automation.ts";
import { answerText } from "../core/answer.ts";
import { unseen, folderChoices, folderLabel, foldersNamed, pathOf, placeOf, subfolders, type FolderChoice } from "../core/folders.ts";
import { headline, PLURAL, shownKey } from "../core/inventory.ts";
import { resolve, type Call, type Environment, type Kind } from "../core/catalogue.ts";
import type { Draft, Target } from "../core/order.ts";
import type { Cond } from "../core/dates.ts";
import type { Grouped } from "../core/logic.ts";
import type { Trace } from "../core/pipeline.ts";
import type { Outcome } from "./store.ts";

export type ChangeState = "waiting" | "sure" | "done" | "failed" | "unknown" | "cancelled" | "stopped" | "expired";
/** Something that would change the account. Nothing happens before the approvals: see core/approvals.ts. */
export interface ChangeView { kind: "change"; id: string; action: "create" | "delete"; what: string; state: ChangeState; text: string; draft?: Draft; target?: Target; facts?: [string, string][]; notes?: string[]; /** what comes after this form */ more?: string[]; /** all steps of a longer request, one line each, and which one this is */ plan?: string[]; at?: number }
export type View = ChangeView
  /** what one model would do with a request. Only for reading: there is nothing to approve in it */
  | { kind: "plan"; title: string; steps: string[]; /** the forms it would offer, for the steps in the same order */ drafts?: Draft[]; notes?: string[] }
  | { kind: "text"; text: string; notes?: string[] } | { kind: "number"; value: string; notes?: string[] }
  | { kind: "choices"; text: string; options: string[]; /** what each option stands for, when a click can be carried out without asking the model */ folders?: FolderChoice[]; notes?: string[] }
  | { kind: "table"; /** the answer in one line, above the table */ title?: string; columns: string[]; rows: string[][]; notes?: string[] }
  | { kind: "pairs"; pairs: [string, string][]; notes?: string[] };
/** More rows than this only make the page slow. */
const ROWS = 500;
const KIND: Record<Kind, string> = { data_extension: "data extension", email: "email", content_block: "content block", template: "template", automation: "automation", sql_query: "SQL query", journey: "journey" };
const OP: Record<string, string> = { eq: "is", neq: "is not", gt: "is more than", gte: "is at least", lt: "is less than", lte: "is at most", contains: "contains" }, DAY: Record<string, string> = { eq: "is", neq: "is not", gt: "is after", gte: "is on or after", lt: "is before", lte: "is up to" };
const show = (v: unknown) => (v === null || v === undefined || v === "" ? "" : typeof v === "boolean" ? (v ? "Yes" : "No") : typeof v === "object" ? plain(v) : String(v).replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)(?::00(?:\.0+)?)?(?=$|:|Z|[+-])/, "$1 $2")), label = (k: string) => { const s = k.replaceAll("_", " "); if (s === "sql") return "SQL"; return s[0].toUpperCase() + s.slice(1); };

/** Anything nested: its name if it has one, otherwise what it holds. Never ids or code. */
function plain(v: any): string { if (Array.isArray(v)) return v.map(show).filter(Boolean).join(", "); if (typeof v.name === "string" && v.name) return v.name; return Object.entries(v).filter(([k, x]) => !/id$/i.test(k) && show(x)).map(([k, x]) => `${label(k)}: ${show(x)}`).join(", "); }

/** One plain sentence: what was looked up, with every filter that was applied. */
export function describe(env: Environment, call: Grouped): string {
  const a = call.arguments, de = a.de ? resolve(env, ["data_extension"], a.de)[0] : undefined, table = de?.name ?? a.de, date = (f: string) => de?.fields?.find((x) => x.name.toLowerCase() === f?.toLowerCase())?.type === "Date";
  const one = (c: Cond) => `${c.field} ${(date(c.field) ? DAY : OP)[c.op] ?? c.op} ${c.value === "" ? "empty" : c.value}`, all = (l: Cond[]) => l.map(one).join(" and ");
  const where = call.logic ? call.logic.map((any) => (any.length > 1 ? `(${any.map(all).join(" or ")})` : all(any[0]))).join(" and ") : (a.conditions ?? []).map(one).join(a.join === "or" ? " or " : " and "), filter = where ? ` where ${where}` : "";
  switch (call.name) {
    case "read_rows": return `Rows in ${table}${filter}${a.order_by ? `, sorted by ${a.order_by}, ${a.order === "desc" ? "highest or newest" : "lowest or oldest"} first` : ""}`;
    case "count_rows": return a.distinct_field ? `Number of different ${a.distinct_field} values in ${table}${filter}` : `Number of rows in ${table}${filter}`;
    case "lookup_record": return `One record in ${table}, by ${String(a.by).replaceAll("_", " ")}`;
    case "describe_data_extension": return `Settings of ${table}: ${String(a.aspect ?? "metadata").replaceAll("_", " ")}${a.field ? ` of ${a.field}` : ""}`;
    case "list_folder": { const l = foldersNamed(env, a.kind, a.folder); return `Contents of the folder ${l.length === 1 ? pathOf(env, l[0]) : a.folder}`; }
    case "get_asset": return `Content item ${a.asset}: ${String(a.aspect ?? "details").replaceAll("_", " ")}`;
    case "get_automation": return `${({ steps: "Steps", schedule: "Schedule", runs: "Last run", status: "Status" } as Record<string, string>)[a.include] ?? "Details"} of the automation ${resolve(env, ["automation"], a.automation)[0]?.name ?? a.automation}`;
    case "get_sql_query": return `SQL query ${a.query}: ${String(a.aspect ?? "details").replaceAll("_", " ")}`;
    case "get_journey": return `Journey ${a.journey}: ${a.aspect ?? "details"}${a.version ? `, version ${a.version}` : a.version_selector ? `, ${a.version_selector} version` : ""}`;
    case "list_all": return `All ${a.kinds.map((k: keyof typeof PLURAL) => PLURAL[k]).join(", ")}${a.status ? `, status ${a.status}` : ""}`;
    case "locate": return `Folder of the ${a.query ? "SQL query" : a.automation ? "automation" : "journey"} ${a.query ?? a.automation ?? a.journey}`;
    case "validate_sql": return "Check of the SQL text";
    case "subscriber_status": return "Subscription status of one person";
  }
  return call.name.startsWith("find_") ? [a.name_query ? `Search by name: ${a.name_query}` : `All ${{ find_journey: "journeys", find_automation: "automations", find_sql_query: "SQL queries", find_data_extension: "data extensions" }[call.name] ?? "content items"}`, ...(a.status ? [`status ${a.status}`] : [])].join(", ") : "";
}
const ERRORS: Record<string, string> = {
  mode: "This connection is set to Metadata only, so rows, row counts and people are not read. Nothing was sent to Salesforce. You can change the mode under Connections.",
  permission: "Salesforce did not allow this lookup. Your user or the installed package has no permission for it.", service: "Salesforce did not answer. Please try again in a moment.", request: "Salesforce did not accept this lookup.",
  "changed schema": "Salesforce answered in a form this app does not know, so it shows nothing rather than guess.", "not offered": "Salesforce's connection has no way to look this up.", "signed out": "Your Salesforce sign-in has ended. Sign in again at the top left, then repeat the question.", "too long": "This is too long for the local model to read at once. Please ask it in a shorter way, or in parts.", model: "The model on this computer could not answer, also not after a new start. If this happens again, quit the app and open it again.", app: "Something went wrong in this app. Nothing was changed.",
};
export const errorKind = (e: any): string => (e?.name === "Blocked" || e instanceof Blocked ? "mode" : e?.kind && ERRORS[e.kind] ? e.kind : e?.constructor?.name === "ShapeError" ? "changed schema" : e?.constructor?.name === "Problem" || e?.constructor?.name === "UnauthorizedError" ? "signed out" : "app");
export const errorView = (kind: string): View => ({ kind: "text", text: ERRORS[kind] ?? ERRORS.app });

/** private = holds customer data, so it is shown but never stored. */
export function present(env: Environment, t: Trace, request = ""): { view: View; outcome: Outcome; private: boolean } {
  if (t.error) { const kind = errorKind(t.error);
    // The subfolders are known from the account list, also when Salesforce does not let this user read the items.
    const f = kind === "permission" && t.call?.name === "list_folder" ? foldersNamed(env, t.call.arguments.kind, t.call.arguments.folder)[0] : undefined, sub = f ? subfolders(env, f) : [];
    if (sub.length) return { view: { kind: "table", columns: ["Name", "Type", "Key", "Folder", "Status"], rows: sub.map((x) => [x.name, "folder", "", f!.name, ""]), notes: ["Only the subfolders are shown. Salesforce did not allow reading the other items in this folder."] }, outcome: { type: "answer", reason: "items not allowed", rows: sub.length }, private: false };
    return { view: errorView(kind), outcome: { type: "error", reason: kind }, private: false }; }
  if (t.inventory) {
    const v = t.inventory, q = v.request, several = q.kinds.length > 1, status = v.items.some((x) => x.status), folder = v.items.some((x) => x.folder), key = v.items.some((x) => x.key), when = (env as { listed?: string }).listed;
    const notes = [...v.failed.map((f) => `Not included: ${PLURAL[f.kind]}. ${ERRORS[errorKind(f.error)]}`), ...(v.saved.length ? [`${v.saved.map((k) => PLURAL[k]).join(", ").replace(/^./, (c) => c.toUpperCase())}: as read${when ? ` on ${when}` : " before"}. Click Refresh to read them again.`] : []), ...v.partial.map((k) => { const gap = (env as { gaps?: Record<string, string> }).gaps?.[k]; return `This is not the complete number of ${PLURAL[k]}${v.saved.includes(k) && gap ? `: ${gap}` : ": there are more than could be read"}.`; }), ...(v.items.length > ROWS && !(several && q.count) ? [`The table shows the first ${ROWS}. Ask for a word from the name to find the others.`] : []),
      ...(q.unclear ? [`Marketing Cloud has no automation status called "${q.unclear}", so all of them are shown with their status.`] : []), ...(q.kinds.includes("journey") && !q.statuses.length ? ["A journey counts once, however many versions it has. It counts as Published if any version is."] : [])];
    const view: View = !v.items.length ? { kind: "text", text: `${headline(v)}.`, notes } : several && q.count ? { kind: "table", title: "", columns: ["Type", "Number"], rows: q.kinds.filter((k) => !v.failed.some((f) => f.kind === k)).map((k) => [PLURAL[k], String(v.items.filter((x) => x.kind === k).length)]), notes }
      : { kind: "table", title: headline(v), columns: ["Name", ...(several ? ["Type"] : []), ...(key ? ["Key"] : []), ...(folder ? ["Folder"] : []), ...(status ? ["Status"] : [])], rows: v.items.slice(0, ROWS).map((x) => [x.name, ...(several ? [x.kind === "folder" ? "folder" : KIND[x.kind]] : []), ...(key ? [x.key] : []), ...(folder ? [x.folder] : []), ...(status ? [x.status] : [])]), notes };
    if (view.kind === "table" && !view.title) view.title = `${v.items.length.toLocaleString("en-US")} in total${v.failed.length ? `, without ${v.failed.map((f) => PLURAL[f.kind]).join(", ")}` : ""}`; return { view, outcome: { type: "answer", rows: v.items.length }, private: false };
  }
  if (t.invalid || !t.call || !t.result) return { view: { kind: "text", text: "I could not turn that into a lookup. Try naming the data extension, journey, automation or email you mean." }, outcome: { type: "not understood", reason: t.invalid }, private: false };
  const r = t.result, call: Call = t.call, head = (t.text ?? "").split("\n").filter((x) => !x.startsWith("- ")).join("\n");
  if (r.type === "reject") return { view: { kind: "text", text: t.text! }, outcome: { type: "refusal", reason: r.reason }, private: false };
  if (r.type === "correct") return { view: { kind: "text", text: t.text! }, outcome: { type: "explanation", reason: r.fact }, private: false };
  if (call.name === "locate" && r.type === "answer") { return { view: { kind: "text", text: t.text!, notes: [] }, outcome: { type: "answer" }, private: false }; }
  if (r.type === "not_found") return { view: { kind: "text", text: t.text! }, outcome: { type: "not found", reason: String(r.what) }, private: false };
  if (r.type === "clarify" && t.checked === "no such field") { const de = resolve(env, ["data_extension"], String(t.predicted?.arguments?.de ?? ""))[0]; if (de?.fields?.length) return { view: { kind: "choices", text: `I looked at ${de.name}, but I am not sure which field you mean. Which one is it?`, options: de.fields.map((f) => f.name) }, outcome: { type: "question", reason: "no such field" }, private: false }; }
  if (r.type === "clarify" && t.checked === "no such value") { const p = t.predicted?.arguments, de = resolve(env, ["data_extension"], String(p?.de ?? ""))[0]; for (const c of (p?.conditions ?? []) as Cond[]) { const f = de?.fields?.find((x) => x.name.toLowerCase() === c.field?.toLowerCase()); if (f?.values && !f.values.includes(c.value)) return { view: { kind: "choices", text: `I looked at ${f.name} in ${de.name}, but found no value that fits your request. These are the values I know. Which one do you mean?`, options: f.values }, outcome: { type: "question", reason: "no such value" }, private: false }; } }
  if (r.type === "clarify" && call.name === "list_folder") { const l = folderChoices(env, request, call); if (l.length > 1) return { view: { kind: "choices", text: `There are ${l.length} folders with the name ${l[0].name}. Which one do you mean?`, options: l.map((f) => folderLabel(env, f)), folders: l.map((f) => ({ kind: f.tree, folder: pathOf(env, f) })) }, outcome: { type: "question", reason: r.reason }, private: false }; }
  if (r.type === "clarify") { const people = r.reason === "multiple_matching_records"; return { view: { kind: "choices", text: head, options: r.candidates.map(String) }, outcome: { type: "question", reason: r.reason }, private: people }; }
  const v = r.value as any, notes = r.notes.filter((n) => !/^Use the count in the response/.test(n)); // that one is for the program, not for the reader
  if (call.name === "get_journey" && (typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v)))) return { view: { kind: "text", text: `${call.arguments.journey} is at version ${v}.`, notes }, outcome: { type: "answer" }, private: false }; // a bare "2" looks like a count
  if (call.name === "count_rows") return { view: { kind: "number", value: `${Number(v.count).toLocaleString("en-US")}${v.complete ? "" : " or more"}`, notes }, outcome: { type: "answer", count: v.count }, private: false };
  if (/^(find|list)_/.test(call.name)) { const l = (v as string[]).map((id) => env.assets.find((a) => a.id === id)).filter((a) => !!a);
    const inside = call.name === "list_folder" ? foldersNamed(env, call.arguments.kind, call.arguments.folder).slice(0, 1).flatMap((f) => subfolders(env, f)) : [];
    if (call.name === "list_folder" && !v.length && !inside.length) return { view: { kind: "text", text: "This folder is empty: no subfolders and no items.", notes }, outcome: { type: "answer", rows: 0 }, private: false };
    if (!l.length && !inside.length) return { view: { kind: "text", text: answerText(env, call, { ...r, value: v.filter((id: string) => !env.assets.some((a) => a.id === id)), notes: [] } as any), notes }, outcome: { type: "answer", rows: v.length }, private: false };
    const missing = v.length - l.length; return { view: { kind: "table", ...(/\bhow many\b|\bnumber of\b/i.test(request) && { title: `${notes.some((n) => /^Partial/.test(n)) ? "At least " : ""}${v.length + inside.length} found` }), columns: ["Name", "Type", "Key", "Folder", "Status"], rows: [...inside.map((f) => [f.name, "folder", "", foldersNamed(env, call.arguments.kind, call.arguments.folder)[0].name, ""]), ...l.map((a) => [a.name, KIND[a.kind], shownKey(a), placeOf(env, a), a.status ?? a.versions?.map((x) => `v${x.version} ${x.status}`).join(", ") ?? ""])], notes: [...notes, ...(missing ? [`${missing} more found, but Salesforce did not give their names.`] : [])] }, outcome: { type: "answer", rows: v.length + inside.length }, private: false }; }
  const secret = ["read_rows", "lookup_record", "subscriber_status"].includes(call.name);
  if (call.name === "get_automation") {
    const steps = call.arguments.include === "steps" && Array.isArray(v) ? stepsView(resolve(env, ["automation"], call.arguments.automation)[0]?.name ?? call.arguments.automation, v) : null; if (steps) return { view: { kind: "table", ...steps, notes }, outcome: { type: "answer", rows: steps.rows.length }, private: false };
    const pairs = call.arguments.include === "schedule" && v ? scheduleView(v.schedule, v.status) : null; if (pairs) return { view: { kind: "pairs", pairs, notes }, outcome: { type: "answer" }, private: false };
  }
  if (Array.isArray(v)) {
    if (!v.length) return { view: { kind: "text", text: secret ? "No rows match." : "Nothing to show.", notes }, outcome: { type: "answer", rows: 0 }, private: false };
    const objects = v.every((x) => x && typeof x === "object"), columns = objects ? [...new Set(v.flatMap((x) => Object.keys(x)))] : [label(call.arguments.include === "steps" || call.arguments.aspect === "steps" ? "step" : call.name === "describe_data_extension" ? "field" : "value")];
    // Salesforce answers with field names in lower case. The account list knows how they are really written, and in which order.
    const de = secret && call.arguments.de ? resolve(env, ["data_extension"], call.arguments.de)[0] : undefined, at = (c: string) => { const i = de?.fields?.findIndex((f) => f.name.toLowerCase() === c.toLowerCase()) ?? -1; return i < 0 ? 999 : i; }; if (de && !call.arguments.columns) columns.sort((x, y) => at(x) - at(y));
    return { view: { kind: "table", columns: columns.map((c) => de?.fields?.[at(c)]?.name ?? (de ? c : label(c))), rows: v.map((x) => (objects ? columns.map((c) => show(x[c])) : [show(x)])), notes }, outcome: { type: "answer", rows: v.length, columns: columns.length, ...((r as any).total !== undefined && { total: (r as any).total }) }, private: secret };
  }
  if (!v && call.arguments.aspect === "folder") { const de = call.arguments.de ? resolve(env, ["data_extension"], call.arguments.de)[0] : undefined; return { view: { kind: "text", text: unseen(de?.name ?? call.arguments.de ?? "this"), notes }, outcome: { type: "not found", reason: "folder" }, private: false }; }
  if (v && typeof v === "object") return { view: { kind: "pairs", pairs: Object.entries(v).map(([k, x]) => [label(k), Array.isArray(x) ? x.map(show).join("\n") : show(x) || (k === "folder" ? "Not shown to this business unit" : "(empty)")]), notes }, outcome: { type: "answer" }, private: secret };
  return { view: { kind: "text", text: typeof v === "boolean" ? (v ? "Yes" : "No") : show(v) || "(empty)", notes }, outcome: { type: "answer" }, private: secret };
}
