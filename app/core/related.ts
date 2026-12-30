// "How many rows does its target data extension have?" after a look at an SQL query. The model knows which lookup came before, not what the answer said.
// So the app finds the data extension the query writes to and puts its name into the request.
import { norm, resolve, type Asset, type Call, type Environment } from "./catalogue.ts";
const DE = "(?:data extension|de|table)", TARGET = new RegExp(`\\b(?:(?:its|it's|the|that|this|their)\\s+)?(?:(?:query|query's|sql)\\s+)?(?:(?:target(?:ed)?|destination|output)(?:\\s+${DE})?|${DE}\\s+(?:that\\s+|which\\s+)?(?:it|(?:this|that|the)\\s+query)\\s+(?:writes|saves|loads|goes|puts|inserts|fills|targets|populates)(?:\\s+(?:the\\s+)?(?:data|rows|results?))?(?:\\s+(?:to|into|in))?)(?![\\w-])`, "i");
const IT = new RegExp(`\\b(?:it|(?:that|this)(?:\\s+${DE})?|(?:the|that|this)\\s+${DE})(?![\\w'-])`, "i"), ROWS = /\b(rows?|records?|entries)\b/i, SHAPE = /\b(fields?|columns?|primary keys?|sendable|retention|how big|empty)\b/i;
/** These are about the query itself. */
const ABOUT_QUERY = /\b(overwrit\w*|append\w*|update type|update mode|sql|code)\b/i, FILLER = new Set("what which is are s the a an show me tell us name of please can you could and does do has have it its give see find where now for query called".split(" "));
export interface Related { query: Asset; put: (name: string) => string }
export function targetMeant(env: Environment, text: string, last?: Call): Related | null {
  if (ABOUT_QUERY.test(text)) return null;
  const all = env.assets.filter((a) => a.kind === "sql_query"), low = text.toLowerCase(), said = (n: string) => ` ${norm(text)} `.includes(` ${norm(n)} `), named = all.filter((q) => q.name.length > 3 && low.includes(q.name.toLowerCase()) && said(q.name) && !env.assets.some((a) => a.name.length > q.name.length && a.name.toLowerCase().includes(q.name.toLowerCase()) && said(a.name))).sort((a, b) => b.name.length - a.name.length)[0];
  const before = last?.name === "get_sql_query" ? resolve(env, ["sql_query"], last.arguments.query) : [], query = named ?? (before.length === 1 ? before[0] : undefined); if (!query) return null;
  // A data extension that is named in the request needs no guess.
  if (env.assets.some((a) => a.kind === "data_extension" && a.name.length > 3 && low.replace(query.name.toLowerCase(), " ").includes(a.name.toLowerCase()))) return null;
  let s = text; if (named) { const i = low.indexOf(named.name.toLowerCase()); s = (text.slice(0, i) + "\u0001" + text.slice(i + named.name.length)).replace(/\s+(?:of|for|from)\s+(?:the\s+)?(?:(?:sql\s+)?query\s+)?\u0001(?:\s+query)?/i, "").replace(/(?:the\s+)?(?:(?:sql\s+)?query\s+)?\u0001(?:'s|')?(?:\s+query)?\s*(?=target|destination|output)/i, "the ").replace("\u0001", " "); } else s = s.replace(/(\b(?:target|destination|output)(?:\s+(?:data extension|de|table))?)\s+of\s+(?:it|(?:the|this|that)\s+query)\b/i, "$1");
  if (!named && /\b(?:target|destination|output)(?:\s+(?:data extension|de|table))?\s+of\b/i.test(s)) return null; // of something this app did not recognise: no guess
  const phrase = TARGET.test(s) ? TARGET : !named && IT.test(s) && (ROWS.test(s) || (last?.arguments.aspect === "target" && SHAPE.test(s))) ? IT : null; if (!phrase) return null;
  if (norm(s.replace(phrase, " ")).split(" ").filter((w) => w && !FILLER.has(w)).length === 0) return null; // "what is its target?" is a question about the query
  return { query, put: (name) => s.replace(phrase, () => name).replace(/\s+/g, " ").trim() };
}
