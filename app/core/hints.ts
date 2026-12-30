// EXPERIMENT (arm D): one line, computed by the app, that says what in the context matches the request. Uses only what the model sees anyway.
import { norm, type Context } from "./catalogue.ts";
const STOP = new Set("a an the of for from to in on with and or by at is are it its our we you i me my do does did have has how many much what which who when where show list give get find open please can could there that this those all any one new data extension table email mail automation journey query block template rows records fields".split(" "));
const split = (s: string) => norm(s.replace(/([a-z0-9])([A-Z])/g, "$1 $2")).split(" ").filter((x) => x.length > 1);
const near = (a: string, b: string) => { if (a === b) return true; const n = Math.min(a.length, b.length); let p = 0; while (p < n && a[p] === b[p]) p++; return n >= 4 && p >= Math.max(4, n - 2); };
const DATE = /\b(\d{4}(-\d\d)?(-\d\d)?|yesterday|today|(this|last) (week|month|year)|january|february|march|april|may|june|july|august|september|october|november|december)\b/i;
export function hintLine(user: string, c: Context): string {
  const said = split(user).filter((w) => !STOP.has(w)), flat = ` ${norm(user)} `, label = (a: Context["assets"][number]) => `${a.name}${a.key ? ` [${a.key}]` : ""}`;
  const whole = c.assets.filter((a) => flat.includes(` ${norm(a.name)} `) || (a.key && flat.includes(` ${norm(a.key)} `))), exact = whole.filter((a) => !whole.some((b) => b !== a && norm(b.name) !== norm(a.name) && ` ${norm(b.name)} `.includes(` ${norm(a.name)} `)));
  const hits = c.assets.map((a) => ({ a, n: said.filter((w) => split(a.name).some((x) => near(w, x))).length })), top = Math.max(0, ...hits.map((h) => h.n)), close = top ? hits.filter((h) => h.n === top).map((h) => h.a) : [];
  const used = exact.length ? exact : close, out = [exact.length ? `exact name ${exact.map(label).join(", ")}` : close.length ? `part of the name ${close.map(label).join(", ")}` : "no name"];
  const values: string[] = [], tables = used.filter((a) => a.fields);
  for (const a of tables) for (const f of a.fields!) { const m = f.match(/^(\w+):\w+\{(.*)\}$/); if (!m) continue; const all = m[2].split("|"), full = all.filter((v) => flat.includes(` ${norm(v)} `)), part = full.length ? full : all.filter((v) => split(v).some((x) => x.length > 2 && !STOP.has(x) && said.some((w) => near(w, x) && !split(a.name).some((y) => near(y, w))))); for (const v of part) values.push(`${v} in ${m[1]}`); }
  if (values.length) out.push(`values ${[...new Set(values)].slice(0, 6).join(", ")}`);
  if (DATE.test(user)) { const d = [...new Set(tables.flatMap((a) => a.fields!.filter((f) => /:Date\b/.test(f)).map((f) => f.split(":")[0])))]; out.push(`date fields ${d.join(", ") || "none"}`); }
  return `Matches: ${out.join("; ")}`;
}
export const withHint = (prompt: string, user: string, c: Context) => { const at = prompt.lastIndexOf("\nRequest: "); return `${prompt.slice(0, at)}\n${hintLine(user, c)}${prompt.slice(at)}`; };
