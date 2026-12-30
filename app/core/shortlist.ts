// Large accounts. buildContext compares every asset with every other one, which takes seconds from about a thousand assets on. It is part of the frozen benchmark, so it stays as it is.
// Above LIMIT it gets the KEEP closest assets instead of all. Same scoring, but every different word is compared only once. Small accounts are not touched.
import { norm, type Asset, type Call, type Environment } from "./catalogue.ts";
export const LIMIT = 200, KEEP = 150;
const SAME = ["signup signups sign registration registrations register registers registered", "refresh refreshed refreshes sync synced import imported", "order orders purchase purchases bought", "book books booking bookings", "opt opted consent agreed", "joined welcome"].map((l) => l.split(" "));
const words = (s: string) => norm(s.replace(/([a-z])([A-Z])/g, "$1 $2")).split(" ").filter((t) => t.length > 1), grams = (s: string) => Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2));
function alike(a: string, b: string): number {
  if (a === b) return 1; let p = 0; while (p < Math.min(a.length, b.length) && a[p] === b[p]) p++; if (p >= 4 && p >= Math.min(a.length, b.length) - 1) return 0.9;
  if (Math.min(a.length, b.length) * 3 < Math.max(a.length, b.length)) return 0; const A = grams(a), B = new Set(grams(b)), d = (2 * A.filter((g) => B.has(g)).length) / (A.length + B.size || 1); return d >= 0.6 ? d * 0.8 : 0;
}
interface Entry { name: string[]; fields: string[]; from: unknown } const seen = new WeakMap<Asset, Entry>();
const entry = (a: Asset): Entry => { let e = seen.get(a); if (!e || e.from !== a.fields) seen.set(a, (e = { name: words(`${a.name} ${a.key}`), fields: (a.fields ?? []).flatMap((f) => words(f.name)), from: a.fields })); return e; };
/** `also`: names from the previous lookup and from the model's answer. Those assets, and all with the same name, always stay in. */
export function shortlist(env: Environment, text: string, ...also: (Call | null | undefined)[]): Environment {
  if (env.assets.length <= LIMIT) return env;
  const query = [...new Set(words(text))], entries = env.assets.map(entry), low = ` ${norm(text)} `, wanted = new Set(also.flatMap((c) => Object.values(c?.arguments ?? {}).filter((v): v is string => typeof v === "string").map(norm)));
  const vocabulary = new Set(entries.flatMap((e) => [...e.name, ...e.fields])), like = query.map((t) => { const same = SAME.find((g) => g.includes(t)), m = new Map<string, number>(); for (const w of vocabulary) { const s = Math.max(alike(t, w), same?.includes(w) ? 0.8 : 0); if (s) m.set(w, s); } return m; });
  const best = (m: Map<string, number>, l: string[]) => { let b = 0; for (const w of l) b = Math.max(b, m.get(w) ?? 0); return b; }, weight = like.map((m) => Math.log(1 + entries.length / (1 + entries.filter((e) => e.name.some((w) => m.has(w))).length)));
  const score = env.assets.map((a, i) => { const n = norm(a.name), k = norm(a.key); let s = wanted.has(n) || wanted.has(k) ? 1000 : 0; if (n.length > 2 && low.includes(` ${n} `) || k.length > 2 && low.includes(` ${k} `)) s += 500; like.forEach((m, q) => { s += weight[q] * Math.max(best(m, entries[i].name), 0.3 * best(m, entries[i].fields)); }); return { a, s }; }).sort((x, y) => y.s - x.s);
  const folders = env.folders.filter((f) => { const n = norm(f.name); return n.length > 2 && low.includes(` ${n} `); }); return { ...env, assets: score.slice(0, KEEP).map((x) => x.a), folders };
}
