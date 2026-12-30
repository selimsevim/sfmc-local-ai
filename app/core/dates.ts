// Dates are worked out here, not by the model. "Today" is env.now: Marketing Cloud's server day (UTC-6 all year). Stored dates are compared as stored: nothing is converted.
import { resolve, type Call, type Environment } from "./catalogue.ts";
export interface Cond { field: string; op: string; value: string }
export interface Phrase { at: number; end: number; from: string; to: string; day: boolean; weak?: boolean; options?: string[]; relative?: boolean } // to = the first day after it
const M = "jan feb mar apr may jun jul aug sep oct nov dec".split(" "), FULL = "January February March April May June July August September October November December".split(" "), DAYS = "sunday monday tuesday wednesday thursday friday saturday".split(" ");
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?", mon = (s: string) => M.indexOf(s.slice(0, 3));
const NUM: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, twelve: 12, fourteen: 14, thirty: 30 };
export const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10), plus = (d: string, n: number) => iso(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n);
const real = (y: number, m: number, d: number) => m >= 0 && m < 12 && d > 0 && new Date(Date.UTC(y, m, d)).getUTCDate() === d;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Names of assets blanked out, at the same length, so that "Appeal Winter 2025" is not a period and "Average Spend List" is not a calculation. */
export function withoutNames(env: Environment, text: string): string {
  const names = [...new Set(env.assets.flatMap((a) => [a.name, a.key]))].filter((n) => n.length > 2).sort((a, b) => b.length - a.length); let t = text;
  for (const n of names) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${n.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(escape).join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}_])`, "giu"), (m) => " ".repeat(m.length));
  return t;
}
export function phrases(text: string, now: string): Phrase[] {
  const s = text.toLowerCase(), out: Phrase[] = [], Y = +now.slice(0, 4), m0 = +now.slice(5, 7) - 1, monday = plus(now, -((new Date(`${now}T00:00:00Z`).getUTCDay() + 6) % 7));
  type R = [string, string, boolean] | null; const put = (re: RegExp, f: (m: RegExpMatchArray) => R | { options: string[] }, more: Partial<Phrase> = {}) => { for (const m of s.matchAll(re)) { const at = m.index!, end = at + m[0].length; if (out.some((h) => at < h.end && end > h.at)) continue; const r = f(m); if (Array.isArray(r)) out.push({ at, end, from: r[0], to: r[1], day: r[2], ...more }); else if (r) out.push({ at, end, from: "", to: "", day: false, options: r.options, ...more }); } };
  const day = (y: number, m: number, d: number): R | { options: string[] } => (real(y, m, d) ? [iso(y, m, d), iso(y, m, d + 1), true] : { options: [] }), span = (a: string, b: string): R => [a, b, false], say = (y: number, m: number, d?: number) => `${d ? `${d} ` : ""}${FULL[m]} ${y}`;
  put(/\b(\d{4})-(\d\d)-(\d\d)\b/g, (m) => day(+m[1], +m[2] - 1, +m[3])); put(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/g, (m) => day(+m[3], +m[2] - 1, +m[1]));
  // 03/04/2026 is 3 April in Europe and March 4 in the United States. Only when one number is over 12 is it clear.
  put(/(?<![\w/])(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m) => (+m[1] > 12 ? day(+m[3], +m[2] - 1, +m[1]) : +m[2] > 12 ? day(+m[3], +m[1] - 1, +m[2]) : m[1] === m[2] ? day(+m[3], +m[1] - 1, +m[1]) : { options: [say(+m[3], +m[2] - 1, +m[1]), say(+m[3], +m[1] - 1, +m[2])] }));
  put(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MON},? (\\d{4})\\b`, "g"), (m) => day(+m[3], mon(m[2]), +m[1])); put(new RegExp(`\\b${MON} (?:the )?(\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})\\b`, "g"), (m) => day(+m[3], mon(m[1]), +m[2]));
  const yr = "(?:of |in )?(\\d{4}|this year|last year)", year = (x: string) => (x === "this year" ? Y : x === "last year" ? Y - 1 : +x), Q: Record<string, number> = { first: 0, second: 1, third: 2, fourth: 3, "1st": 0, "2nd": 1, "3rd": 2, "4th": 3, last: 3 }, quarter = (q: number, y: number) => span(iso(y, q * 3, 1), iso(y, q * 3 + 3, 1));
  put(new RegExp(`\\bq([1-4]),? ${yr}`, "g"), (m) => quarter(+m[1] - 1, year(m[2]))); put(new RegExp(`\\b(first|second|third|fourth|last|1st|2nd|3rd|4th) quarter,? ${yr}`, "g"), (m) => quarter(Q[m[1]], year(m[2])));
  const bare = (q: number): R | { options: string[] } => (iso(Y, q * 3, 1) <= now ? quarter(q, Y) : { options: [`quarter ${q + 1} of ${Y - 1}`, `quarter ${q + 1} of ${Y}`] });
  put(/\bq([1-4])\b(?! ?\d)/g, (m) => bare(+m[1] - 1)); put(/\b(first|second|third|fourth|1st|2nd|3rd|4th) quarter\b(?! ?\d)/g, (m) => bare(Q[m[1]]));
  put(new RegExp(`\\b${MON},? (\\d{4})\\b`, "g"), (m) => span(iso(+m[2], mon(m[1]), 1), iso(+m[2], mon(m[1]) + 1, 1)));
  // Without a year: the past one if this year's has begun. Otherwise it could be last year's or the coming one.
  const noYear = (m: number, d?: number) => (iso(Y, m, d ?? 1) <= now ? (d ? day(Y, m, d) : span(iso(Y, m, 1), iso(Y, m + 1, 1))) : { options: [say(Y - 1, m, d), say(Y, m, d)] });
  put(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MON}\\b(?! \\d)`, "g"), (m) => (mon(m[2]) < 0 ? null : noYear(mon(m[2]), +m[1]))); put(new RegExp(`\\b(?<=(?:in|during|since|of|before|after|until|from|on|by|and|to) )${MON}(?: (\\d{1,2})(?:st|nd|rd|th)?)?\\b(?! ?\\d)`, "g"), (m) => noYear(mon(m[1]), m[2] ? +m[2] : undefined));
  const rel = { relative: true }, week = { ...rel, weak: true };
  put(/\bthe day before yesterday\b/g, () => [plus(now, -2), plus(now, -1), true], rel); put(/\byesterday\b/g, () => [plus(now, -1), now, true], rel); put(/\btoday\b(?!['’]s)/g, () => [now, plus(now, 1), true], rel); put(/\btomorrow\b(?!['’]s)/g, () => [plus(now, 1), plus(now, 2), true], week);
  put(/\blast week\b/g, () => span(plus(monday, -7), monday), rel); put(/\bthis week\b/g, () => span(monday, plus(monday, 7)), rel); put(/\bnext week\b(?!['’]s)/g, () => span(plus(monday, 7), plus(monday, 14)), week);
  put(/\blast month\b/g, () => span(iso(Y, m0 - 1, 1), iso(Y, m0, 1)), rel); put(/\bthis month\b/g, () => span(iso(Y, m0, 1), iso(Y, m0 + 1, 1)), rel); put(/\bnext month\b(?!['’]s)/g, () => span(iso(Y, m0 + 1, 1), iso(Y, m0 + 2, 1)), week);
  const q0 = Math.floor(m0 / 3); put(/\blast quarter\b/g, () => quarter(q0 - 1, Y), rel); put(/\bthis quarter\b/g, () => quarter(q0, Y), rel);
  put(/\b(?<=(?:in|during|since|before|after|from|until|of|for) )(\d{4})\b(?![-\d])/g, (m) => (+m[1] > 1990 && +m[1] < 2100 ? span(iso(+m[1], 0, 1), iso(+m[1] + 1, 0, 1)) : null)); put(/\blast year\b(?!['’]s)/g, () => span(iso(Y - 1, 0, 1), iso(Y, 0, 1)), rel); put(/\bthis year\b(?!['’]s)/g, () => span(iso(Y, 0, 1), iso(Y + 1, 0, 1)), rel); put(/\bnext year\b(?!['’]s)/g, () => span(iso(Y + 1, 0, 1), iso(Y + 2, 0, 1)), week);
  // Rolling: the last 30 days are today and the 29 before it.
  put(/\b(?:last|past|previous) (\d+|two|three|four|five|six|seven|ten|twelve|fourteen|thirty) (days|weeks|months)\b/g, (m) => { const n = NUM[m[1]] ?? +m[1]; return span(m[2] === "days" ? plus(now, 1 - n) : m[2] === "weeks" ? plus(now, 1 - 7 * n) : plus(iso(Y, m0 - n, Math.min(+now.slice(8), new Date(Date.UTC(Y, m0 - n + 1, 0)).getUTCDate())), 1), plus(now, 1)); }, rel);
  put(new RegExp(`\\blast (${DAYS.join("|")})\\b(?!['’]s)`, "g"), (m) => { const back = (new Date(`${now}T00:00:00Z`).getUTCDay() - DAYS.indexOf(m[1]) + 6) % 7 + 1; return [plus(now, -back), plus(now, 1 - back), true]; }, week);
  put(/\b(?:last|this|next|the) (?:spring|summer|autumn|fall|winter|season)\b|\b(?:recently|lately|a while ago|the other day|not long ago)\b|\b(?:early|late|mid|around|about|roughly) (?=(?:in )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{4}))/g, () => ({ options: [] }), { weak: true });
  return out.sort((a, b) => a.at - b.at);
}
const MODE = { from: /\b(since|starting|starting in|as of|from|on or after|after or on|or after) (the )?$/, to: /\b(until|till|up to|up to and including|up until|through|no later than|by|on or before|before or on) (the |the end of )?$/, after: /\b(after|later than|newer than|following) (the )?$/, before: /\b(before|earlier than|older than|prior to|ahead of) (the )?$/ };
type Read = { limits: { op: string; value: string }[]; phrase: Phrase[] } | { ask: string[] } | null;
/** "sincce", "befor": a slip in the word that says before or after. */
const slip = (w: string) => ["since", "after", "before", "until", "from"].some((x) => { if (w === x || w.length < 4 || Math.abs(w.length - x.length) > 1) return false; let i = 0, j = 0; while (i < w.length && w[i] === x[i]) i++; while (j < w.length - i && j < x.length - i && w.at(-1 - j) === x.at(-1 - j)) j++; return Math.max(w.length, x.length) - i - j <= 1 || (w.length === x.length && w.length - i - j === 2 && w[i] === x[i + 1] && w[i + 1] === x[i]); });
/** One phrase (or "from A to B") read as limits. */
function one(s: string, p: Phrase, q?: Phrase): Read {
  const unclear = [p, q].find((x) => x?.options); if (unclear) return { ask: unclear.options! };
  if (q) return p.from < q.to ? { limits: [{ op: "gte", value: p.from }, { op: "lt", value: q.to }], phrase: [p, q] } : { ask: [] };
  const pre = s.slice(0, p.at), post = s.slice(p.end), is = (limits: { op: string; value: string }[]) => ({ limits, phrase: [p] });
  if (/(>=|=>|≥)\s*$/.test(pre)) return is([{ op: "gte", value: p.from }]); if (/(<=|=<|≤)\s*$/.test(pre)) return is([p.day ? { op: "lte", value: p.from } : { op: "lt", value: p.to }]); if (/>\s*$/.test(pre)) return is([p.day ? { op: "gt", value: p.from } : { op: "gte", value: p.to }]); if (/<\s*$/.test(pre)) return is([{ op: "lt", value: p.from }]);
  // "orders from last month", "from 2025", "from yesterday": that period. "Since last month", "starting from last month", "from last month onwards" and "from 1 March 2026" have no end.
  const within = /\bfrom (the )?$/.test(pre) && !/\b(starting|beginning|effective|valid|counting|running) from (the )?$/.test(pre) && (!p.day || p.relative) && !/^,? ?(or later|onwards?|or after|or newer|and later|and after|on\b|until now|till now|to now|to date|up to now|to today)/.test(post) && !/^ on\w*w\w*ds?\b/.test(post);
  if (within) return is([{ op: "gte", value: p.from }, { op: "lt", value: p.to }]);
  if (/^,? ?(or later|onwards?|or after|or newer|(?:and later|and after)(?=[,.?!]|$)|on(?=[,.?!]|$))\b/.test(post) || MODE.from.test(pre)) return is([{ op: "gte", value: p.from }]); if (/^ on\w*w\w*ds?\b/.test(post)) return is([{ op: "gte", value: p.from }]);
  if (/^,? ?(or earlier|or before|or older|at the latest|(?:and earlier|and before)(?=[,.?!]|$))\b/.test(post)) return p.day ? is([{ op: "lte", value: p.from }]) : { ask: [] };
  if (MODE.to.test(pre)) return p.day ? is([{ op: "lte", value: p.from }]) : /\b(up to and including|through|the end of) $/.test(pre) ? is([{ op: "lt", value: p.to }]) : { ask: [`before ${p.from}`, `up to and including ${plus(p.to, -1)}`] };
  if (MODE.after.test(pre)) return is([p.day ? { op: "gt", value: p.from } : { op: "gte", value: p.to }]); if (MODE.before.test(pre)) return is([{ op: "lt", value: p.from }]);
  if (/\b(not|except|outside|excluding|without|other than|apart from) (in |on |during |from |the )*$/.test(pre)) return null;
  if (slip(pre.trim().split(/\s+/).at(-1) ?? "")) return null;
  return is([{ op: "gte", value: p.from }, { op: "lt", value: p.to }]);
}
/** Everything the text says about dates, one entry per limit or range. */
export function readDates(text: string, now: string): Exclude<Read, null>[] | null {
  const s = text.toLowerCase(), l = phrases(text, now), out: Exclude<Read, null>[] = [];
  // "from 3 to 9 May 2026", "between May 3 and 9, 2026"
  const short = s.match(new RegExp(`\\b(?:from|between) (?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:to|and|until|till|-) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MON} (\\d{4})`)) ?? undefined, swapped = short ? undefined : s.match(new RegExp(`\\b(?:from|between) ${MON} (\\d{1,2})(?:st|nd|rd|th)? (?:to|and|until|till|-) (\\d{1,2})(?:st|nd|rd|th)?,? (\\d{4})`)) ?? undefined, m = short ?? swapped;
  if (m) { const [a, b, mo, y] = short ? [+m[1], +m[2], mon(m[3]), +m[4]] : [+m[2], +m[3], mon(m[1]), +m[4]], at = m.index!, end = at + m[0].length; if (!real(y, mo, a) || !real(y, mo, b) || a > b) return [{ ask: [] }]; const p: Phrase = { at, end, from: iso(y, mo, a), to: iso(y, mo, b + 1), day: false }; out.push({ limits: [{ op: "gte", value: p.from }, { op: "lt", value: p.to }], phrase: [p] }); for (let i = l.length; i--; ) if (l[i].at < end && l[i].end > at) l.splice(i, 1); }
  for (let i = 0; i < l.length; i++) { const p = l[i], q = l[i + 1], gap = q && s.slice(p.end, q.at);
    // "between 3 May and 9 May 2026": the first takes its year from the second.
    const pair = q && ((/\b(between|from) (the )?$/.test(s.slice(0, p.at)) && /^,? (and|to|until|till|up to|through|-) (the )?$/.test(gap)) || (/^ ?(-|–) ?$/.test(gap) && !/[<>]/.test(gap)));
    const first = pair && q && !/\d{4}|yesterday|today|week|month|year/.test(s.slice(p.at, p.end)) && q.from ? phrases(`${s.slice(p.at, p.end)} ${q.from.slice(0, 4)}`, now)[0] ?? p : p, r = one(s, first, pair ? q : undefined); if (!r) return null; out.push(r); if (pair) i++; }
  return out;
}
/** Marketing Cloud server time: UTC-6 all year. */
export const serverNow = (ms = Date.now()) => `${new Date(ms - 6 * 3600_000).toISOString().slice(0, 19)}-06:00`;
export const isDate = (de: { fields?: { name: string; type: string }[] }, f: string) => de.fields?.find((x) => x.name.toLowerCase() === f?.toLowerCase())?.type === "Date";
export type DateCheck = { call: Call } | { ask: string[] } | { fields: string[] } | null;
/** The model's date limits replaced by calculated ones. null = nothing to say. `ask` = the date can be read in more than one way. */
export function fixDates(env: Environment, user: string, call: Call, last?: Call): DateCheck {
  if (!/^(read|count)_rows$/.test(call.name)) return null; const hit = resolve(env, ["data_extension"], call.arguments.de ?? ""), de = hit[0]; if (hit.length !== 1 || !de.fields) return null;
  const conds: Cond[] = call.arguments.conditions ?? [], old = new Set((last?.arguments.conditions ?? []).map((c: Cond) => JSON.stringify([c.field, c.op, c.value]))), dated = conds.filter((c) => isDate(de, c.field)), fresh = dated.filter((c) => !old.has(JSON.stringify([c.field, c.op, c.value]))), chosen = fresh.length ? fresh : dated, // in a follow-up the earlier date filter stays, unless it is the one being changed
     text = withoutNames(env, user), own = de.fields.filter((f) => f.type === "Date").map((f) => f.name); if (!own.length) return null;
  // "Since last month" after "last month" replaces the whole earlier period, its end included. "And before June" after "since May" only adds an end.
  const side = (op: string) => op[0], again = readDates(text, env.now.slice(0, 10))?.flatMap((r) => ("limits" in r ? r.limits : [])) ?? [], mine = last ? dated.filter((c) => chosen.includes(c) || (chosen.some((x) => x.field === c.field) && dated.some((x) => x.field === c.field && !chosen.includes(x) && again.some((y) => side(y.op) === side(x.op))))) : chosen;
  const values = conds.filter((c) => !isDate(de, c.field)).map((c) => String(c.value).toLowerCase()), low = text.toLowerCase(), all = readDates(text, env.now.slice(0, 10)); if (!all) return mine.length && !/\b(not|except|outside|excluding|without|other than|apart from)\b/.test(low) ? null : mine.length ? { ask: [] } : null;
  const l = all.filter((r) => { const p = "phrase" in r ? r.phrase : [], weak = "phrase" in r ? p.some((x) => x.weak) : phrases(text, env.now.slice(0, 10)).some((x) => x.weak && x.options); if (weak && !mine.length) return false; return !p.some((x) => values.some((v) => v.includes(low.slice(x.at, x.end)))); }); // part of a filter on text, or small talk ("for tomorrow's meeting")
  if (!l.length) return null; const unclear = l.find((r) => "ask" in r) as { ask: string[] } | undefined; if (unclear) return { ask: unclear.ask };
  const ranges = l as { limits: { op: string; value: string }[] }[], used = [...new Set(mine.map((c) => c.field))], same = (f: string, r: { limits: { op: string; value: string }[] }) => { const x = mine.filter((c) => c.field === f).map((c) => `${c.op}${c.value}`).sort().join(), y = r.limits.map((z) => `${z.op}${z.value}`).sort().join(); return x === y; };
  if (ranges.length > 1) { if (used.length === 1 && call.arguments.join !== "or" && ranges.length === 2 && ranges.every((r) => r.limits.length === 1)) { const both = ranges.flatMap((r) => r.limits), up = both.find((x) => x.op.startsWith("g")), down = both.find((x) => x.op.startsWith("l")); if (up && down && up.value < down.value) return put([{ field: used[0], limits: both }]); } // "after 1 May 2026 and before 1 June 2026"
    if (ranges.every((r) => used.some((f) => same(f, r)))) return { call }; if (used.length === ranges.length && call.arguments.join !== "or") return put(used.map((field, i) => ({ field, limits: ranges[i].limits }))); return { ask: [] }; }
  if (used.length > 1) return { ask: [] }; const field = used[0] ?? (own.length === 1 ? own[0] : null); if (!field) return { fields: own };
  return put([{ field, limits: ranges[0].limits }]);
  function put(x: { field: string; limits: { op: string; value: string }[] }[]): DateCheck { const at = conds.findIndex((c) => mine.includes(c)), rest = conds.filter((c) => !mine.includes(c)), add = x.flatMap((y) => y.limits.map((z) => ({ field: y.field, ...z }))), i = at < 0 ? rest.length : conds.slice(0, at).filter((c) => !mine.includes(c)).length; return { call: { ...call, arguments: { ...call.arguments, conditions: [...rest.slice(0, i), ...add, ...rest.slice(i)] } } }; }
}
/** Salesforce reads a date without a time as midnight, so a whole day needs two limits. Each entry of the result is an alternative, all of whose parts must hold. */
export function wholeDays(date: boolean, c: Cond): Cond[][] {
  if (!date || !/^\d{4}-\d\d-\d\d$/.test(c.value)) return [[c]]; const next = plus(c.value, 1), w = (op: string, value: string) => ({ ...c, op, value });
  return c.op === "gt" ? [[w("gte", next)]] : c.op === "lte" ? [[w("lt", next)]] : c.op === "eq" ? [[w("gte", c.value), w("lt", next)]] : c.op === "neq" ? [[w("lt", c.value)], [w("gte", next)]] : [[c]];
}
