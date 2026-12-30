// What a follow-up may keep from the answer before it. The model likes to keep too much: the page, the filters, the folder. Only used in the chat.
import { norm, resolve, type Environment } from "./catalogue.ts";
import { allFolders } from "./folders.ts";
import type { Grouped } from "./logic.ts";
import { CAN, subjectOf, toShown, type Shown } from "./thread.ts";
const low = (s: unknown) => String(s ?? "").trim().toLowerCase(), esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PAGE = /\b(?:pages?|next|more|previous|further|continue|rest|remaining)\b/i, DOWN = /\b(?:desc|descending|reversed?|highest|largest|biggest|greatest|most|top|newest|latest|recent(?:ly)?|z\s*(?:-|to)\s*a|high to low|new to old)\b/i, UP = /\b(?:asc|ascending|lowest|smallest|least|oldest|earliest|a\s*(?:-|to)\s*z)\b/i;
const USED = /\b(?:which|what|any|how many)\s+(?:of\s+(?:my|the|our)\s+)?(automation|quer|sql quer|journey)\w*\s+(?:(?:that|which|do|does|are|is|currently)\s+)*(?:runs?|running|uses?|using|writes?|writing|fills?|filling|feeds?|populates?|targets?|reads?|reading|updates?|contains?|includes?|starts?|joins?|has|have)\b/i, OF: Record<string, string[]> = { automation: ["sql_query", "data_extension"], query: ["data_extension"], journey: ["data_extension", "email"] };
/** "Which automation runs this query?" No function looks backwards, and the model answers something else instead. */
export function backwards(env: Environment, text: string, last?: Grouped): string | null {
  const m = USED.exec(text); if (!m) return null; const asked = /quer/i.test(m[1]) ? "query" : m[1].toLowerCase(), s = ` ${norm(text)} `, now = subjectOf(env, last);
  const x: Shown | undefined = env.assets.filter((a) => OF[asked].includes(a.kind) && norm(a.name).length > 2 && s.includes(` ${norm(a.name)} `)).sort((a, b) => b.name.length - a.name.length).map(toShown)[0] ?? (/\b(?:it|this|that)\b(?:\s+(?:one|query|de|data extension|table|email))?\W*$/i.test(text) && now && OF[asked].includes(now.kind) ? now : undefined);
  return x ? `I cannot look up which ${asked === "query" ? "queries" : `${asked}s`} use ${x.name}. I looked nothing up, so that you do not get a wrong answer. About ${x.name} I can show ${CAN[x.kind as keyof typeof CAN]}.` : null;
}
const WHERE = /^\W*(?:(?:and|so|ok|okay)\W+)*(?:where\s+(?:is|are|can i find|do i find)|(?:in\s+)?(?:which|what)\s+folder\s+(?:is|has))\b/i;
export function carry(env: Environment, text: string, last: Grouped | undefined, call: Grouped): { call: Grouped } | { ask: string[]; say: string } {
  if (call.name === "list_folder") { // "what is inside Old" after a question about another folder
    const f = low(call.arguments.folder); if (last?.name !== "list_folder" || low(last.arguments.folder) !== f || low(text).includes(f.split(" > ").at(-1)!)) return { call };
    const m = /\b(?:inside|in|under|within|of)\s+(?:the\s+)?["“]?(.+?)["”]?(?:\s+folder)?[\s?.!]*$/i.exec(text), hit = m ? allFolders(env).filter((x) => low(x.name) === low(m[1])) : []; if (!hit.length) return { call };
    return { call: { ...call, arguments: { ...call.arguments, folder: hit[0].name, kind: hit.some((x) => x.tree === call.arguments.kind) ? call.arguments.kind : hit[0].tree } } };
  }
  if (!/^(?:read|count)_rows$/.test(call.name)) return { call };
  const de = resolve(env, ["data_extension"], String(call.arguments.de ?? "")), a = { ...call.arguments }; let logic = call.logic; if (de.length !== 1) return { call };
  const names = [de[0].name, de[0].key].map((x) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(x)}(?![\\p{L}\\p{N}])`, "iu")), named = names.some((x) => x.test(text)), rest = names.reduce((s, x) => s.replace(x, " "), text);
  if (WHERE.test(rest) && !norm(rest.replace(WHERE, " ").replace(/\b(?:it|this|that|one|the|data|extension|de|table|in|located|stored|saved|now|folder|exactly|placed)\b/gi, " "))) return { call: { name: "describe_data_extension", arguments: { de: call.arguments.de, aspect: "folder" } } as Grouped };
  if (a.page > 1 && !PAGE.test(rest)) delete a.page;
  // A whole new request about the same table, with no word that could be a filter: the old filter is not meant any more.
  const fields = de[0].fields ?? [], plain = fields.map((f) => f.name).sort((x, y) => y.length - x.length).reduce((s, n) => s.replace(new RegExp(`\\b(?:sort(?:ed)?|order(?:ed)?)?\\s*by\\s+${esc(n).replace(/(?<=[a-z])(?=[A-Z])/g, "\\s*")}\\b`, "gi"), " "), rest);
  const over = norm(plain).split(" ").filter((w) => w && !/^(?:\d+|show|me|list|give|get|display|open|see|view|how|many|much|count|number|total|what|are|is|there|does|do|have|has|we|the|a|an|all|any|first|last|rows?|records?|entries|of|in|from|for|de|des|data|extensions?|tables?|please|can|could|you|i|want|to|now|and|again|sort|sorted|order|ordered|by|asc|ascending|desc|descending|newest|latest|oldest)$/.test(w));
  if (named && !over.length && last && /_rows$/.test(last.name) && low(last.arguments.de) === low(a.de) && last.arguments.conditions?.length && a.conditions?.length) { delete a.conditions; delete a.join; logic = undefined; if (a.limit === last.arguments.limit && !/\d/.test(rest)) delete a.limit; }
  if (call.name === "read_rows") {
    const kept = last?.arguments.order_by === a.order_by && (last?.arguments.order ?? "asc") === (a.order ?? "asc"), type = (n: unknown) => fields.find((f) => low(f.name) === low(n))?.type, up = UP.test(rest), down = DOWN.test(rest);
    if (a.order_by && a.order === "desc" && !down && !kept && type(a.order_by) !== "Date") a.order = "asc";
    const time = /\b(newest|latest|most recent|oldest|earliest)\b/i.exec(rest); if (time && !a.order_by && (named || !last)) {
      const dates = fields.filter((f) => f.type === "Date"), said = dates.filter((f) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(f.name)}(?![\\p{L}\\p{N}])`, "iu").test(rest)), pick = said.length ? said : dates;
      if (pick.length > 1) return { ask: pick.map((f) => f.name), say: `${de[0].name} has several dates. Which one decides what is ${time[1].toLowerCase()}?` };
      if (!pick.length) return { ask: [], say: `${de[0].name} has no date field, so I cannot tell which rows are the ${time[1].toLowerCase()}.` };
      a.order_by = pick[0].name; a.order = up && !down ? "asc" : "desc"; }
  }
  const { logic: _, ...base } = call; return { call: { ...base, arguments: a, ...(logic && { logic }) } as Grouped };
}
