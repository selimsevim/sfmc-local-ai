// What has to be read before the model is asked. Every read is a call to Salesforce that somebody waits for.
import { norm, type Asset, type Environment } from "./catalogue.ts";
export interface Need { values?: boolean; person?: boolean }
const STRUCTURE = new Set(("a an the of in on for from to with and or is are was do does did has have had can could you i me my we our it its this that please hi hey what whats which who show list give get tell see find want need check again now all every each any many much how there here " +
  "de des data extension extensions table tables field fields column columns name names called type types length lengths size key keys primary required mandatory optional nullable default structure schema setting settings detail details description sendable send relationship retention row rows record records count number total contain contains exist exists").split(" "));
/** The one data extension whose full name is in the text. Others with a similar name are then not candidates. A single everyday word is not a clear name. */
export function namedTable(env: Environment, text: string): Asset | null {
  const s = ` ${norm(text)} `, l = env.assets.filter((a) => a.kind === "data_extension" && [a.name, a.key].some((n) => (/[\s_\-.\d]/.test(n.trim()) || /[a-z][A-Z]/.test(n)) && norm(n).length > 3 && s.includes(` ${norm(n)} `))); if (!l.length) return null;
  const long = l.reduce((x, y) => (norm(y.name).length > norm(x.name).length ? y : x)), rest = s.replaceAll(` ${norm(long.name)} `, "  ").replaceAll(` ${norm(long.key)} `, "  ");
  return l.every((x) => x === long || (norm(x.name) !== norm(long.name) && ![x.name, x.key].some((n) => rest.includes(` ${norm(n)} `)))) ? long : null;
}
/** Only about the build of a data extension or its number of rows, without a filter: example values do not help. */
export function onlyStructure(text: string, de: Asset | null): boolean { let s = ` ${norm(text)} `; if (de) for (const n of [de.name, de.key]) s = s.replaceAll(` ${norm(n)} `, "  "); return !!de && s.split(" ").filter(Boolean).every((w) => STRUCTURE.has(w)); }
