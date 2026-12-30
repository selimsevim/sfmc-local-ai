// Question -> context -> local model -> checks -> read-only MCP calls -> answer. Every stage is timed and its failure is named.
import { backwards, carry } from "./carry.ts";
import { buildContext, norm, resolve, type Asset, type Call, type Context, type Environment } from "./catalogue.ts";
import { answerText } from "./answer.ts";
import { askedPlace, askedPlaceOfTable, folderChoices, onlyPlace, unseen, pathOf, placeOf, type Tree } from "./folders.ts";
import { countsWrongThing, headline, inventoryRequest, PLURAL, readInventory, type Inventory } from "./inventory.ts";
import { targetMeant } from "./related.ts";
import { cannotSay, fillIn, refer, toShown, type Thread, namedWithType, without, type Shown } from "./thread.ts";
import { spell } from "./spelling.ts";
import { shortlist } from "./shortlist.ts";
import { check, checksFrom, type Rule } from "./checks.ts";
import type { Grouped } from "./logic.ts";
import { run, type Mcp, type Result } from "./execute.ts";
import { TooLong, type LocalModel } from "./local-model.ts";
import { namedTable, onlyStructure, type Need } from "./need.ts";
import { renderPrompt } from "./prompt.ts";
import { validate } from "./validate.ts";
const KIND_ARG: Partial<Record<string, string>> = { sql_query: "query", automation: "automation", journey: "journey" };
/** "locate" is a lookup of the app. For a follow-up the model gets the nearest function it knows, about the same asset. */
const asKnown = ({ arguments: a }: Call): Call => (a.query ? { name: "get_sql_query", arguments: a } : a.automation ? { name: "get_automation", arguments: { ...a, include: "schedule" } } : { name: "get_journey", arguments: a });
export interface Look { names(l: string[]): Promise<void>; folders(l: Tree[]): Promise<void> }
export interface Trace { /** the request with a reference to an earlier answer filled in */ understood?: string; context: Context; predicted: Call | null; checked?: Rule; call?: Grouped; invalid?: string; result?: Result; inventory?: Inventory; error?: unknown; text?: string; ms: { model: number; total: number } }
export async function ask(env: Environment, model: LocalModel, mcp: Mcp, text: string, lastCall?: Grouped, checks: Set<Rule> = checksFrom(process.env.SFMC_CHECKS), thread?: Thread, /** reads the fields of data extensions the account list only knows by name; false when one could not be read */ learn?: (l: Asset[], need?: Need) => Promise<void>, /** looks up what an answer brings into play */ look?: Look): Promise<Trace> {
  const before = lastCall; if (lastCall?.name === "list_all") lastCall = undefined; // not a function the model knows
  if (lastCall?.name === "locate") lastCall = asKnown(lastCall);
  const start = performance.now(); let understood: string | undefined = thread ? spell(env, text) ?? undefined : undefined, meant: Shown | undefined; const found = (x: Shown) => { meant = x; }; if (understood) text = understood; // in the chat, typos are repaired first, so that every rule sees the same words
  let related = null; if (checks.has("related") && check(shortlist(env, text, lastCall), text, lastCall, null, checks).call?.name !== "reject") { // a request for a change is refused before anything is looked up
    const use = (s: string | null) => { if (s) { text = understood = s; lastCall = undefined; } return !!s; };
    // The steps of an automation with one query: "its target" is about that query, although the lookup was about the automation.
    const only = thread?.fresh && thread.shown.length === 1 && thread.shown[0].kind === "sql_query" ? thread.shown[0] : undefined, about = () => (only && lastCall && lastCall.name !== "get_sql_query" ? { name: "get_sql_query", arguments: { query: refer(env, only) } } : lastCall);
    use(fillIn(env, text, thread, lastCall, true, found)); related = targetMeant(env, text, about()); if (!related && use(fillIn(env, text, thread, lastCall, false, found))) related = targetMeant(env, text);
  }
  const back = thread && !related ? backwards(env, text, before) : null;
  if (back) return { context: buildContext(shortlist(env, text), text), predicted: null, checked: "unsupported", call: { name: "reject", arguments: { reason: "unsupported_request" } }, ...(understood && { understood }), result: { type: "reject", reason: "unsupported_request" } as Result, text: back, ms: { model: 0, total: performance.now() - start } };
  if (related) {
    const call: Call = { name: "get_sql_query", arguments: { query: refer(env, toShown(related.query)), aspect: "target" } }, stop = (x: Partial<Trace>): Trace => ({ context: buildContext(shortlist(env, text), text), predicted: null, checked: "related", call, ...(understood && { understood }), ms: { model: 0, total: performance.now() - start }, ...x });
    try { const r = await run(env, call, mcp); if (r.type !== "answer") return stop({ result: r, text: answerText(env, call, r) }); if (r.value) await look?.names([String(r.value)]); const de = resolve(env, ["data_extension"], String(r.value ?? ""));
      if (!de.length) return stop({ result: { type: "not_found", what: String(r.value ?? "") }, text: r.value ? `The query ${related.query.name} writes to ${r.value}, but I cannot find a data extension with that name in Salesforce. Check that it still exists.` : `Salesforce does not say where the query ${related.query.name} writes to.` });
      text = understood = related.put(de.length === 1 ? de[0].name : String(r.value)); lastCall = undefined; meant = de.length === 1 ? toShown(de[0]) : undefined; } catch (error) { return stop({ error }); }
  }
  const here = thread && checks.has("whole list") ? onlyPlace(env, text) : null;
  if (here) {
    const tree = ["email", "template", "content_block"].includes(here.kind) ? "asset" : here.kind as Tree, key = here.kind === "data_extension" ? "de" : KIND_ARG[here.kind] ?? "asset"; let error: unknown; await look?.folders([tree]).catch((e) => { error = e; }); const at = placeOf(env, here);
    return { context: buildContext(shortlist(env, text), text), predicted: null, checked: "whole list", call: key === "de" ? { name: "describe_data_extension", arguments: { de: refer(env, toShown(here)), aspect: "folder" } } : key === "asset" ? { name: "get_asset", arguments: { asset: refer(env, toShown(here)), aspect: "folder" } } : { name: "locate", arguments: { [key]: refer(env, toShown(here)) } }, ...(understood && { understood }), ...(at ? { result: { type: "answer", value: at, notes: [] } as Result, text: at } : error ? { error } : { result: { type: "not_found", what: "folder" } as Result, text: (here as { folderId?: string }).folderId ? unseen(here.name) : `Salesforce does not say in which folder ${here.name} is.` }), ms: { model: 0, total: performance.now() - start } };
  }
  if (thread) meant ??= namedWithType(env, text); const near = without(env, text, meant); // what the model and the checks may choose from
  const last = lastCall && { name: lastCall.name, arguments: lastCall.arguments }, state = (a: Asset) => a as Asset & { unread?: boolean; stale?: boolean; bare?: boolean }; let context = buildContext(shortlist(near, text, last), text, last);
  const quiet = !learn || (checks.has("whole list") && !!inventoryRequest(text, before)) || check(shortlist(env, text, lastCall), text, lastCall, null, checks).call?.name === "reject"; // nothing to read for a list of names or a refused change
  // The model has to see the fields of the data extensions it can choose from. Knowing them can bring in another one, so look twice.
  // With the exact name in the question there is nothing to choose, so only that one is read.
  const exact = quiet ? null : namedTable(near, text), values = !onlyStructure(text, exact), lacks = (a: Asset) => state(a).unread || (values && state(a).bare);
  if (exact) { if (lacks(exact)) { await learn!([exact], { values }).catch(() => {}); context = buildContext(shortlist(near, text, last), text, last); } }
  else if (!quiet) for (let i = 0; i < 2; i++) { const l = context.assets.flatMap((c) => env.assets.filter((a) => a.kind === "data_extension" && c.kind === a.kind && a.key === c.key && lacks(a))); if (!l.length) break; await learn!(l, { values }).catch(() => {}); context = buildContext(shortlist(near, text, last), text, last); }
  // Very wide data extensions: leave out field lists, the least likely ones first, rather than give no answer.
  let said: Awaited<ReturnType<typeof model.ask>> | undefined; for (const fields of [3, 1, 0]) { if (fields < 3) context = buildContext(shortlist(near, text, last), text, last, 8, fields); for (const a of context.assets) if (a.fields && !a.fields.length) delete a.fields; try { said = await model.ask(renderPrompt(text, context)); break; } catch (e) { if (!(e instanceof TooLong) || !fields) throw e; } }
  const { call: predicted, ms } = said!, t: Trace = { ...(understood && { understood }), context, predicted, ms: { model: ms, total: 0 } };
  // The request alone can already rule out an action, so an invalid call does not skip the checks. `predicted` keeps the model's own answer: both are measured.
  if (!quiet) { const p = predicted?.arguments?.de, l = env.assets.filter((a) => a.kind === "data_extension" && typeof p === "string" && [a.name, a.key].some((n) => norm(n) === norm(p)) && (state(a).unread || state(a).stale || (predicted?.name === "lookup_record" && !a.sendableField))); if (l.length) try { await learn!(l, { values, person: predicted?.name === "lookup_record" }); } catch (e) { if (l.some((a) => state(a).unread)) { t.call = predicted!; t.error = e; t.ms.total = performance.now() - start; return t; } } }
  if (predicted?.name === "list_folder" || predicted?.arguments?.aspect === "folder") await look?.folders(["data_extension", "asset"]).catch(() => {});
  const own = validate(predicted), done = () => { t.ms.total = performance.now() - start; return t; };
  if (checks.has("whole list")) {
    const all = inventoryRequest(text, before), same = all && !all.count && "call" in own && own.call.name === "find_journey" && all.kinds.join() === "journey" && all.statuses.join() === own.call.arguments.status && !own.call.arguments.name_query;
    if (all && !same) { t.checked = "whole list"; t.call = { name: "list_all", arguments: { kinds: all.kinds, ...(all.tree && { tree: all.tree }), ...(all.statuses.length && { status: all.statuses.join(" or ") }) } }; try { t.inventory = await readInventory(env, all, mcp); t.text = headline(t.inventory); } catch (e) { t.error = e; } return done(); }
    const placed = askedPlace(env, text, predicted);
    if (placed) { const place = placeOf(env, placed), what = KIND_ARG[placed.kind]!; t.checked = "whole list"; t.call = { name: "locate", arguments: { [what]: refer(env, toShown(placed)) } }; t.result = place ? { type: "answer", value: place, notes: [] } : { type: "not_found", what: "folder" }; t.text = place || `Salesforce does not say in which folder ${placed.name} is.`; return done(); }
    const de = "error" in own ? askedPlaceOfTable(env, text, predicted, lastCall) : null; if (de) { t.checked = "whole list"; t.call = { name: "describe_data_extension", arguments: { de: refer(env, toShown(de)), aspect: "folder" } }; try { t.result = await run(env, t.call, mcp); t.text = answerText(env, t.call, t.result); } catch (e) { t.error = e; } return done(); }
    const wrong = countsWrongThing(env, text, "error" in own ? null : own.call);
    if (wrong) { t.checked = "whole list"; t.call = { name: "reject", arguments: { reason: "unsupported_request" } }; t.result = { type: "reject", reason: "unsupported_request" } as Result; t.text = `I can count and list ${PLURAL[wrong]}${wrong === "journey" || wrong === "automation" ? ", all of them or by status" : ""}, but not with this condition. I looked nothing up, so that you do not get a wrong number.`; return done(); }
  }
  const c = check(shortlist(near, text, lastCall, predicted), text, lastCall, "error" in own ? null : own.call, checks); if (c.rule) t.checked = c.rule;
  const v = c.call ? validate(c.call) : own;
  if ("error" in v) t.invalid = v.error;
  else { const logic = c.call?.logic; t.call = logic ? { ...v.call, logic } : v.call;
    // "What does this query do?": the SQL alone does not say where the result goes.
    if (thread && v.call.name === "get_sql_query" && v.call.arguments.aspect === "sql" && /\bwhat (?:does|do|did)\b.*\bdo(?:es|ing)?\W*$|^\W*(?:please |can you |could you )?(?:explain|describe)\b|\btell me (?:more )?about\b/i.test(text) && !/\b(?:sql(?! query)|code)\b/i.test(text)) t.call = { name: "get_sql_query", arguments: { ...v.call.arguments, aspect: "details" } };
    let say = c.say; if (thread) { const x = carry(env, text, before, t.call); if ("ask" in x) { t.call = { name: "clarify", arguments: { reason: x.ask.length ? "multiple_matching_assets" : "missing_information", ...(x.ask.length && { candidates: x.ask }) } }; say = x.say; } else t.call = x.call; }
    const places = t.call.name === "list_folder" ? folderChoices(env, text, t.call) : []; if (places.length === 1 && places[0].tree !== t.call.arguments.kind) t.call = { name: "list_folder", arguments: { kind: places[0].tree, folder: pathOf(env, places[0]) } };
    try { t.result = places.length > 1 ? { type: "clarify", reason: "multiple_matching_assets", candidates: places.map((f) => pathOf(env, f)) } : await run(env, t.call, mcp, { logic, wholeDays: checks.has("whole days") }); if (thread && t.call.name === "read_rows" && t.call.arguments.order_by && t.call.arguments.order !== "desc" && t.result.type === "answer" && Array.isArray(t.result.value)) { const k = String(t.call.arguments.order_by), x = (t.result.value[0] as any)?.[k]; if (t.result.value.length && (x === undefined || x === null || x === "")) t.result.notes.push(`Rows without ${k} come first.`); }
      t.text = say ?? answerText(env, t.call, t.result);
      const known = c.rule === "no such asset" && t.result.type === "answer" && Array.isArray(t.result.value) && !t.result.value.length ? cannotSay(thread, String(t.call.arguments.name_query ?? "")) : null; if (known) { t.call = { name: "reject", arguments: { reason: "unsupported_request" } }; t.result = { type: "reject", reason: "unsupported_request" } as Result; t.text = known; } } catch (e) { t.error = e; } }
  return done();
}
