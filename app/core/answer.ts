// What the user reads. Fixed wording around values: no model writes any of it.
import { FACTS, REFUSALS } from "./explanations.ts";
import type { Call, Environment } from "./catalogue.ts";
import type { Result } from "./execute.ts";
const show = (v: unknown): string => (v === null || v === undefined || v === "" ? "(empty)" : typeof v === "object" ? JSON.stringify(v) : String(v));
export function answerText(env: Environment, call: Call, r: Result): string {
  if (r.type === "reject") return r.text ?? REFUSALS[r.reason];
  if (r.type === "correct") return FACTS[r.fact];
  if (r.type === "not_found") return `Not found: ${r.what}. Finding nothing does not prove that it does not exist.`;
  if (r.type === "clarify") return r.candidates.length ? `Which one do you mean?\n${r.candidates.map((c) => `- ${c}`).join("\n")}` : "Something is missing from the question. Which asset, field or person do you mean?";
  const v = r.value as any, notes = r.notes.length ? `\n${r.notes.join("\n")}` : "";
  const name = (id: string) => env.assets.find((a) => a.id === id)?.name ?? id;
  if (call.name === "count_rows") return `${v.count}${v.complete ? "" : " or more"}${notes}`;
  if (/^(find|list)_/.test(call.name)) return (v.length ? v.map((id: string) => `- ${name(id)}`).join("\n") : "Nothing found with that name. It may still exist somewhere this search does not cover.") + notes;
  if (Array.isArray(v)) return (v.length ? v.map((x) => (x && typeof x === "object" ? `- ${Object.entries(x).map(([k, y]) => `${k}: ${show(y)}`).join(", ")}` : `- ${show(x)}`)).join("\n") : "No rows match.") + notes;
  if (v && typeof v === "object") return Object.entries(v).map(([k, y]) => `${k.replaceAll("_", " ")}: ${show(y)}`).join("\n") + notes;
  return show(v) + notes;
}
