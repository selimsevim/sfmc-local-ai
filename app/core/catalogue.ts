// Local metadata catalogue: resolution, search and the context shown to the model.
export type Kind = "data_extension" | "email" | "content_block" | "template" | "automation" | "sql_query" | "journey";
export interface Field { name: string; type: string; length?: number; primaryKey?: boolean; required?: boolean; default?: string; values?: string[] }
export interface Asset {
  kind: Kind; name: string; id: string; key: string; folder?: string; status?: string;
  versions?: { version: number; status: string }[]; businessUnit?: string; deType?: "standard" | "filtered" | "synchronized"; source?: string; shared?: boolean; sendableField?: string; fields?: Field[];
}
/** A business term the user has mapped once, e.g. what counts as marketing consent in this account. */
export interface Term { term: string; meaning: string }
export interface Folder { tree: "data_extension" | "asset"; name: string; id: string }
export interface Environment { name: string; assets: Asset[]; folders: Folder[]; terms: Term[]; now: string }
export interface Call { name: string; arguments: Record<string, any> }
export interface Context {
  today: string;
  assets: { kind: Kind; name: string; key?: string; business_unit?: string; type?: string; versions?: string[]; fields?: string[] }[];
  terms?: string[];
  last_call?: Call;
}

export const ASSET_KINDS: Kind[] = ["email", "content_block", "template"];
export const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Exact name or key, ignoring case and punctuation. Several results means: ask the user. */
export function resolve(env: Environment, kinds: Kind[], ref: string): Asset[] {
  const pool = env.assets.filter((a) => kinds.includes(a.kind));
  const byKey = pool.filter((a) => a.key.toLowerCase() === ref.trim().toLowerCase());
  return byKey.length ? byKey : pool.filter((a) => norm(a.name) === norm(ref));
}

/** Name search: every word must occur in the name. */
export function search(env: Environment, kinds: Kind[], query: string): Asset[] {
  const words = norm(query).split(" ").filter(Boolean);
  return env.assets.filter((a) => kinds.includes(a.kind) && words.length > 0 && words.every((w) => norm(a.name).includes(w)));
}

const STOP = new Set(("a an the me my our us we i you it its is are was be do does did in on of for from to with and or by at that this these those " +
  "show give get find list see can could please want need have has all any what whats which who how many much there look up pull fetch " +
  "de des data extension extensions table row rows record records field fields column columns name named called").split(" "));
const tokens = (s: string) => norm(s.replace(/([a-z])([A-Z])/g, "$1 $2")).split(" ").filter((t) => t.length > 1 && !STOP.has(t));

// Everyday words for the same thing. General marketing vocabulary, not one account's.
const SYNONYMS = ["signup signups sign registration registrations register registers registered", "refresh refreshed refreshes sync synced import imported", "order orders purchase purchases bought", "book books booking bookings", "opt opted consent agreed", "joined welcome"].map((l) => l.split(" "));
const expand = (t: string) => SYNONYMS.find((g) => g.includes(t)) ?? [t];

function similarity(a: string, b: string): number {
  if (a === b) return 1;
  let p = 0;
  while (p < Math.min(a.length, b.length) && a[p] === b[p]) p++;
  if (p >= 4 && p >= Math.min(a.length, b.length) - 1) return 0.9;
  const grams = (s: string) => Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2));
  const A = grams(a), B = grams(b);
  const dice = (2 * A.filter((g) => B.includes(g)).length) / (A.length + B.length || 1);
  return dice >= 0.6 ? dice * 0.8 : 0;
}

const KIND_WORDS: [RegExp, Kind[]][] = [
  [/\bjourneys?\b/i, ["journey"]], [/\bautomations?\b/i, ["automation"]],
  [/\b(sql|quer(y|ies))\b/i, ["sql_query"]], [/\b(emails?|mails?|blocks?|templates?|assets?)\b/i, ASSET_KINDS],
  [/\b(des?|tables?|data extensions?|rows?|records?|fields?|columns?)\b/i, ["data_extension"]],
];

/** What the app puts in the prompt: the few assets a request may be about, never the whole tenant. */
export function buildContext(env: Environment, text: string, lastCall?: Call, max = 8, withFields = 3, min = 4): Context {
  const query = tokens(text);
  const names = env.assets.map((a) => tokens(`${a.name} ${a.key}`));
  const idf = (t: string) => Math.log(1 + env.assets.length / (1 + names.filter((n) => n.some((x) => similarity(t, x) > 0)).length));
  const boosted = new Set(KIND_WORDS.filter(([re]) => re.test(text)).flatMap(([, kinds]) => kinds));
  const best = (t: string, pool: string[]) => Math.max(0, ...expand(t).flatMap((e) => pool.map((x) => similarity(t, x) || 0.8 * Number(e === x))));
  const ranked = env.assets.map((a, i) => {
    const fieldTokens = (a.fields ?? []).flatMap((f) => tokens(f.name));
    let score = 0;
    for (const t of query) score += idf(t) * Math.max(best(t, names[i]), 0.3 * best(t, fieldTokens));
    if (score > 0 && boosted.has(a.kind)) score += 0.5;
    if (lastCall && Object.values(lastCall.arguments).some((v) => v === a.name || v === a.key)) score += 100;
    return { a, score };
  }).sort((x, y) => y.score - x.score || x.a.id.localeCompare(y.a.id));
  // Pad with unrelated assets, so that being listed never gives the answer away.
  const picked = ranked.slice(0, Math.min(max, Math.max(min, ranked.filter((r) => r.score > 0).length)));

  let shown = 0;
  const chosen = picked.map(({ a }) => {
    const out: Context["assets"][number] = { kind: a.kind, name: a.name };
    if (a.versions) out.versions = a.versions.map((v) => `${v.version}:${v.status}`);
    if (a.kind === "data_extension") {
      out.key = a.key;
      if (env.assets.some((x) => x !== a && x.kind === a.kind && x.name === a.name)) out.business_unit = a.businessUnit;
      // Only what is unusual: a filtered copy or a CRM sync behaves differently from a normal data extension.
      if (a.deType && a.deType !== "standard") out.type = a.source ? `${a.deType} from ${a.source}` : a.deType;
      if (shown++ < withFields) out.fields = a.fields!.map((f) => `${f.name}:${f.type}${f.values ? `{${f.values.join("|")}}` : ""}`);
    }
    return { id: a.id, out };
  });
  // Neutral order: ranked order would let a model score well by always taking the first asset.
  const assets = chosen.sort((x, y) => x.id.localeCompare(y.id)).map((x) => x.out);
  const terms = env.terms.filter((x) => tokens(x.term).some((w) => query.some((q) => expand(q).some((e) => similarity(e, w) > 0)))).map((x) => `${x.term}: ${x.meaning}`);
  const day = env.now.slice(0, 10);
  const today = `${day} ${new Date(day).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })}`;
  return { today, assets, ...(terms.length && { terms }), ...(lastCall && { last_call: lastCall }) };
}
