// Typos in the words the app itself listens for: "quety", "automtion", "shwo". The model copes with many of these, the rules around it do not.
// Only the words below are repaired. A word that is part of a name, field or value in the account is never touched, and neither is a real word that only looks like one of these.
import { norm, type Environment } from "./catalogue.ts";
const KNOWN = ("query queries automation automations journey journeys extension extensions folder folders field fields column columns record records table tables step steps activity activities schedule scheduled status target template templates email emails content block blocks " +
  "subscriber subscribers version versions number contain contains retention sendable primary breadcrumb located location between before after during yesterday today tomorrow newest latest oldest different paused running published stopped draft rows what which where when does that this show list count many have there their with from write writes how the and " +
  "delete remove create update change activate deactivate publish export import pause rename trigger start send").split(" ");
/** Real words, one slip away from a word above. */
export const REAL = new Set(("acidity activated activates activator active actively activism activist activists afield alter aster automatic automatics automating automatism automaton automatons aversion befores betweens black blacks blocky blocs" + " " +
  "bolder buring cable cables captains cause caused certains chance changed changer changes charge clock clocks colder conjoins consent constrains contacts contagions contained container containers contend contents contest" + " " +
  "context contrails convent counts county court craft crate crease created creates cremate crunt cunning curing curtains daring deactivated deactivates deferent deleted deletes deplete detention differed difference" + " " +
  "differently differing doring drafts drafty drift dumber eldest expansion expansions expert exports extensive extensor extort extrusion fable fables fiend fiends filed flock flocks fodder folded fonder form gable gables" + " " +
  "golder golders graft gunning holder holders imports impost journals journeyed kraft latent legation libation locate locates locations locator locks lotion lumber lunation mails mendable molder mount numbed numbers older" + " " +
  "parse parsed passed polders polished prename primacy publisher publishers publishes punished querier quern reactivate reception recork redetention refection rejection remote removed remover removes renamed renames" + " " +
  "retentive reword rewords rigger ruining runnings sable sables sellable sendables sensible settable shopped slopped smart solder solders spendable stable stables stare stark stars starts states stats statue statues steeps" + " " +
  "stems stepped stews stomped stooped stopper stops stratus subscribe subscribed subscribes sunning tabled tablet tablets tales targets temperate temperates templars templated temple temples theirs theme these three tigger" + " " +
  "todays tomorrows topped tourney tourneys triggers umber updated updater updates versional versioned visions vocation wheres white whites wield wields writer writers wrote yesterdays yield yields").split(" "));
/** Usual mistakes that are more than one slip away, or have more than one way back. */
const USUAL: Record<string, string> = { udner: "under", undr: "under", undre: "under", uder: "under", insde: "inside", isnide: "inside", insdie: "inside", automaton: "automation", automatons: "automations", querys: "queries", querries: "queries", querry: "query", journies: "journeys", activitys: "activities", activites: "activities", wich: "which", whcih: "which", hw: "how", wat: "what" };
/** Slips between two words: a letter wrong, missing, extra, or two swapped. */
export function slips(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) { d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); }
  return d[a.length][b.length];
}
const swapped = (a: string, b: string) => a.length === b.length && a !== b && [...a].sort().join() === [...b].sort().join() && slips(a, b) === 1;
/** The one known word this can be. Short words only when two letters are swapped, because too many short words look alike. */
export function repair(w: string): string | null {
  if (USUAL[w]) return USUAL[w]; if (w.length < 3 || KNOWN.includes(w) || REAL.has(w)) return null;
  const near = KNOWN.filter((k) => Math.abs(k.length - w.length) <= (k.length < 5 ? 0 : k.length < 8 ? 1 : 2) && [...k].filter((c) => !w.includes(c)).length <= 2).map((k) => ({ k, n: k.length < 5 || w.length < 5 ? (swapped(w, k) ? 1 : 9) : slips(w, k) })).filter(({ k, n }) => n === 1 || (n === 2 && k.length >= 8 && w[0] === k[0])).sort((a, b) => a.n - b.n);
  if (!near.length || (near[1] && near[1].n === near[0].n && near[1].k !== `${near[0].k}s` && near[0].k !== `${near[1].k}s`)) return null; return near[0].k;
}
/** Null when there is nothing to repair. Text in quotes, codes, addresses and words with a capital inside the sentence stay as they are. */
export function spell(env: Environment, text: string): string | null {
  let own: Set<string> | undefined; const names = () => (own ??= new Set([...env.assets.flatMap((a) => [a.name, a.key, ...(a.fields ?? []).flatMap((f) => [f.name, ...(f.values ?? [])])]), ...env.folders.map((f) => f.name), ...env.terms.map((t) => t.term)].flatMap((x) => norm(String(x ?? "")).split(" "))));
  const said = text; text = text.replace(/^(\s*(?:(?:please|can you|could you)\s+)?)(c)rate(?=\s+(?:me\s+)?(?:an?|the|new|another|two|three)\s)/i, "$1$2reate"); // "crate" is a word, but nobody crates a folder
  const out = text.split(/(["“”][^"“”]*["“”]|\S+)/).map((part, i) => { const m = /^([("']*)(\p{L}+)((?:['’]s)?[)"'?!.,:;]*)$/u.exec(part); if (!m || /^["“”].*\s/.test(part) || /^["“'].*["”'][?!.,]*$/.test(part)) return part;
    const w = m[2]; if (i > 1 && w !== w.toLowerCase()) return part; const r = repair(w.toLowerCase()); if (!r || names().has(w.toLowerCase())) return part; return m[1] + (w[0] === w[0].toUpperCase() ? r[0].toUpperCase() + r.slice(1) : r) + m[3]; }).join("");
  return out === said ? null : out;
}
