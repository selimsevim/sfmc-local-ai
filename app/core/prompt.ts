// The one text every model gets. Change PROMPT_VERSION with any change here, and record it with each run.
import type { Context } from "./catalogue.ts";
export const PROMPT_VERSION = 1;
export const SYSTEM = "You are a model that can do function calling with the following functions";
export function renderPrompt(user: string, c: Context): string {
  const asset = (a: Context["assets"][number]) => `- ${a.kind}: ${a.name}` + (a.key ? ` [${a.key}]` : "") + (a.business_unit ? ` in ${a.business_unit}` : "") +
    (a.type ? ` (${a.type})` : "") + (a.versions ? ` versions ${a.versions.join(", ")}` : "") + (a.fields ? ` fields ${a.fields.join(", ")}` : "");
  return [`Today: ${c.today}`, "Assets:", ...c.assets.map(asset), ...(c.terms ? ["Terms:", ...c.terms.map((t) => `- ${t}`)] : []),
    ...(c.last_call ? [`Previous call: ${JSON.stringify(c.last_call)}`] : []), `Request: ${user}`].join("\n");
}
