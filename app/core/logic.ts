// How filters belong together. The model gives a flat list and one "and" or "or". The words between the filters say what was meant. Where they do not, the user is asked.
import { resolve, type Call, type Environment } from "./catalogue.ts";
import { isDate, phrases, readDates, withoutNames, type Cond } from "./dates.ts";
/** All of: any of: all of. [[[a]], [[b], [c]]] is "a and (b or c)". */
export type Logic = Cond[][][];
export type Grouped = Call & { logic?: Logic };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), words = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean), J = JSON.stringify;
/** "or" that compares instead of choosing: "5 or more", "on or before". */
const joinWords = (s: string) => s.replace(/\b(on|at|day|week|month|year|\d[\d.,]*) or (more|less|fewer|higher|lower|above|below|over|under|later|earlier|before|after|older|newer|greater|up|so)\b/g, (m) => " ".repeat(m.length)).replace(/\bor (more|less|fewer|higher|lower|later|earlier|older|newer|greater|so|on)\b(?! than)/g, (m) => " ".repeat(m.length)).replace(/\b(whether|if) or not\b|\bor not\b/g, (m) => " ".repeat(m.length));
const OR = /\bor\b|\band\/or\b|(?<=\w) ?\/ ?(?=\w)|\bnor\b/, ANY = /\b(one of (?:these|the two|them|both)|at least one|any of (?:these|the|them)|either one|either will do)\b/;
const NEG = /\b(not|except|excluding|without|neither|leaving out|leave out|other than|apart from|but no|isn['’]t|aren['’]t|skip|minus)( (?:in|from|at|the|for|with|those|ones|marked|\w+)){0,2} ?$/;
interface Unit { conds: Cond[]; field: string; at: number; end: number }
export function alternatives(user: string, de: { fields?: { name: string; values?: string[] }[] }): { field: string; values: string[]; not: boolean }[] {
  const s = joinWords(user.toLowerCase()), out: { field: string; values: string[]; not: boolean }[] = [];
  for (const f of de.fields ?? []) { if (!f.values || f.values.length < 2) continue; const hits: { v: string; at: number; end: number }[] = [];
    for (const v of [...f.values].sort((a, b) => b.length - a.length)) if (v.length > 1 && !/^(true|false|yes|no|or|in|on)$/i.test(v)) for (const m of s.matchAll(new RegExp(`(?<![\\p{L}\\p{N}_])${words(v).map(esc).join("[^\\p{L}\\p{N}]*")}(?![\\p{L}\\p{N}_])`, "giu"))) if (!hits.some((h) => m.index! < h.end && m.index! + m[0].length > h.at)) hits.push({ v, at: m.index!, end: m.index! + m[0].length });
    hits.sort((a, b) => a.at - b.at); let run = hits.slice(0, 1), or = false; const close = () => { const v = [...new Set(run.map((h) => h.v))]; if (or && v.length > 1) out.push({ field: f.name, values: v, not: NEG.test(s.slice(0, run[0].at)) }); };
    for (let i = 1; i < hits.length; i++) { const gap = s.slice(run.at(-1)!.end, hits[i].at); if (/^["”]?\s*(,|\/|,?\s*(and\/)?or|,?\s*nor)\s*["“]?((a|an|the|in|from|at|for|on|with|is|=|marked) )*["“]?$/.test(gap)) { run.push(hits[i]); or ||= OR.test(gap); } else { close(); run = [hits[i]]; or = false; } } close(); }
  return out;
}
function place(s: string, now: string, de: any, u: { conds: Cond[]; field: string }): [number, number] | null {
  const find = (re: RegExp): [number, number] | null => { const m = s.match(re); return m ? [m.index!, m.index! + m[0].length] : null; };
  const f = de.fields.find((x: any) => x.name.toLowerCase() === u.field.toLowerCase()), v = u.conds[0].value;
  if (f.type === "Date") { const r = readDates(s, now)?.find((x) => "limits" in x && J(x.limits) === J(u.conds.map(({ op, value }) => ({ op, value })))); if (r && "phrase" in r) return [r.phrase[0].at, r.phrase.at(-1)!.end]; const p = phrases(s, now); return p.length === 1 ? [p[0].at, p[0].end] : null; }
  if (f.type === "Number" || f.type === "Decimal") { const n = u.conds.map((c) => find(new RegExp(`(?<![\\d.,])${[...String(Math.trunc(+c.value))].reverse().map((d, i) => (i && i % 3 === 0 ? `${d}[,. ]?` : d)).reverse().join("")}(?![\\d])`))); if (n.every(Boolean)) return [Math.min(...n.map((x) => x![0])), Math.max(...n.map((x) => x![1]))]; }
  if (f.type !== "Boolean") { const w = words(v), whole = w.length ? find(new RegExp(`(?<![\\p{L}\\p{N}])${w.map(esc).join("[^\\p{L}\\p{N}]*")}(?![\\p{L}\\p{N}])`, "iu")) : null; if (whole) return whole; for (const x of w) if (x.length > 3) { const h = find(new RegExp(`\\b${esc(x.slice(0, Math.max(4, x.length - 2)))}\\w*`)); if (h) return h; } }
  const name = words(f.name).filter((x) => x.length > 2 && !/^(is|has|the|date|time)$/.test(x)), h = name.map((x) => find(new RegExp(`\\b${esc(x.slice(0, Math.max(4, x.length - 2)))}\\w*`))).filter(Boolean) as [number, number][]; return h.length ? [Math.min(...h.map((x) => x[0])), Math.max(...h.map((x) => x[1]))] : null;
}
export type LogicCheck = { call: Grouped } | { ask: string[] } | null;
const strip = (c: Cond) => J([c.field.toLowerCase(), c.op, String(c.value).toLowerCase()]);
export function fixLogic(env: Environment, user: string, last: Grouped | undefined, call: Call): LogicCheck {
  if (!/^(read|count)_rows$/.test(call.name)) return null; const hit = resolve(env, ["data_extension"], call.arguments.de ?? ""), de = hit[0]; if (hit.length !== 1 || !de.fields) return null;
  const a = call.arguments; let conds: Cond[] = [...(a.conditions ?? [])]; if (conds.some((c) => !de.fields!.some((f) => f.name.toLowerCase() === c.field.toLowerCase()))) return null;
  const raw = withoutNames(env, user), s = joinWords(raw.toLowerCase());
  // "Advanced or Racing": both have to be there. The model sometimes keeps one, or none.
  const alts = alternatives(raw, de), taken = new Set<string>(); for (const x of alts.filter((x) => alts.every((y) => y === x || J([...y.values].sort()) !== J([...x.values].sort())) || conds.some((c) => c.field.toLowerCase() === x.field.toLowerCase()))) { if (taken.has(x.field)) continue; taken.add(x.field);
    const mine = conds.filter((c) => c.field.toLowerCase() === x.field.toLowerCase()), want = x.values.map((value) => ({ field: x.field, op: x.not ? "neq" : "eq", value })); if (J(mine.map(strip).sort()) === J(want.map(strip).sort())) continue; const at = conds.indexOf(mine[0]); const rest = conds.filter((c) => !mine.includes(c)); rest.splice(at < 0 ? rest.length : at, 0, ...want); conds = rest; }
  if (conds.length < 2) return conds.length === (a.conditions ?? []).length ? null : { call: { ...call, arguments: { ...a, conditions: conds } } };
  const units: Unit[] = []; for (const c of conds) { const number = /^(Date|Number|Decimal)$/.test(de.fields.find((f) => f.name.toLowerCase() === c.field.toLowerCase())!.type), other = number && /^[lg]t/.test(c.op) ? units.find((u) => u.field.toLowerCase() === c.field.toLowerCase() && u.conds.length === 1 && /^[lg]t/.test(u.conds[0].op) && u.conds[0].op[0] !== c.op[0] && (u.conds[0].op[0] === "g" ? value(de, u.conds[0]) <= value(de, c) : value(de, c) <= value(de, u.conds[0]))) : undefined; if (other) other.conds.push(c); else units.push({ conds: [c], field: c.field, at: -1, end: -1 }); }
  const build = (groups: Unit[][]): LogicCheck => { // equals on one field can never all be true, so they are alternatives wherever they stand
    const any = groups.filter((g) => g.length > 1), out: Unit[][] = [...any]; for (const u of groups.filter((g) => g.length === 1).map((g) => g[0])) { const x = u.conds[0].op === "eq" && u.conds.length === 1 ? out.find((g) => g.every((y) => y.conds.length === 1 && y.conds[0].op === "eq" && y.field.toLowerCase() === u.field.toLowerCase())) : undefined; if (x) x.push(u); else out.push([u]); }
    const { join: _, ...rest } = a, logic = out.sort((x, y) => conds.indexOf(x[0].conds[0]) - conds.indexOf(y[0].conds[0])).map((g) => g.map((u) => u.conds)), flat = (join?: string) => ({ call: { ...call, arguments: { ...rest, conditions: conds, ...(join && { join }) } } });
    if (logic.every((g) => g.length === 1)) return flat(); if (logic.length === 1 && logic[0].every((x) => x.length === 1)) return flat("or"); return { call: { ...flat().call, logic } }; };
  const all = units.map((u) => [u]), fields = new Set(units.map((u) => u.field.toLowerCase())), said = OR.test(s) || ANY.test(s) || /\beither\b/.test(s);
  if (last) { // A change to an earlier request: what was grouped stays grouped, what is new is added to it.
    const before: Logic | undefined = last.logic ?? (last.arguments.join === "or" ? [(last.arguments.conditions ?? []).map((c: Cond) => [c])] : undefined);
    if (before) { const old = new Set(before.flat(2).map(strip)), kept = conds.filter((c) => old.has(strip(c))); if (!kept.length) return said && fields.size > 1 ? { ask: [] } : build(all); if (kept.length < old.size && last.logic) return { ask: [] }; // part of a group is gone: not clear what is left of it
      const fresh = units.filter((u) => !u.conds.some((c) => old.has(strip(c)))); if (fresh.length && /^\W*or\b|\bor (also|else)\b/.test(s)) return { ask: [] }; const kin = (c: Cond) => units.find((u) => u.conds.some((x) => strip(x) === strip(c)))!; return build([...before.map((g) => [...new Set(g.map((x) => x.map((c) => conds.find((y) => strip(y) === strip(c)) && kin(c)).find(Boolean)).filter(Boolean) as Unit[])]).filter((g) => g.length), ...fresh.map((u) => [u])]); }
    return said && fields.size > 1 && a.join === "or" ? { ask: [] } : build(all); }
  if (!said || fields.size === 1 && units.every((u) => u.conds.length === 1 && u.conds[0].op !== "neq")) return fields.size === 1 && units.every((u) => u.conds[0].op !== "neq") && (said || units.every((u) => u.conds[0].op === "eq")) ? build([units]) : build(all);
  const eqs = (u: Unit) => u.conds.length === 1 && u.conds[0].op === "eq", twins = (x: Unit, y: Unit) => x.field.toLowerCase() === y.field.toLowerCase() && eqs(x) && eqs(y);
  for (const u of units) { const p = place(s, env.now.slice(0, 10), de, u); if (p) [u.at, u.end] = p; } const lost = units.filter((u) => u.at < 0);
  if (ANY.test(s) && !lost.length && units.length === 2) return build([units]);
  if (lost.length) return units.length === 2 && a.join === "or" ? build([units]) : alts.length ? build(all) : { ask: [] };
  const l = [...units].sort((x, y) => x.at - y.at), edges = l.slice(1).map((u, i) => { const t = s.slice(l[i].end, Math.max(l[i].end, u.at)); return { or: OR.test(t), and: /\band\b/.test(t.replace(/and\/or/g, "")), pause: /[,;:(–]/.test(t), comma: /^\s*,\s*[^,]*$/.test(t), t }; });
  if (!edges.some((e) => e.or)) return ANY.test(s) || /\beither\b/.test(s) && units.length === 2 ? build([units]) : build(all); // the "or" was about something else
  if (ANY.test(s) && !edges.some((e) => e.and)) return build([units]);
  const groups: Unit[][] = [[l[0]]]; edges.forEach((e, i) => { if (e.or || twins(l[i], l[i + 1])) groups.at(-1)!.push(l[i + 1]); else groups.push([l[i + 1]]); });
  if (groups.length > 1) for (let g = 0, i = 0; g < groups.length; i += groups[g++].length) { const x = groups[g]; if (x.length < 2 || x.every((u) => twins(u, x[0]) || u === x[0])) continue; // "Oslo or Bergen" is clear. "Oslo or over 300" next to a third filter needs a sign.
    const start = s.slice(i ? l[i - 1].end : 0, x[0].at), before = i ? edges[i - 1] : null, after = edges[i + x.length - 1], signal = /\beither\b|[(:;]/.test(start) || /^\s*\)/.test(s.slice(x.at(-1)!.end));
    if ((before?.and && !signal) || (after?.and && !after.pause && !signal) || (before && before.comma && !signal && x.length === 2 && edges[i].t.trim() === "or" && !isDate(de, l[i - 1].field))) { const show = (u: Unit) => u.conds.map((c) => `${c.field} ${({ eq: "is", neq: "is not", gt: "over", gte: "from", lt: "under", lte: "up to", contains: "contains", like: "like" } as any)[c.op]} ${c.value}`).join(" and "), rest = l.filter((u) => !x.includes(u)); return { ask: [`${rest.map(show).join(" and ")}, and also (${x.map(show).join(" or ")})`, before ? `(${[...rest.filter((u) => u.at < x[0].at), x[0]].map(show).join(" and ")}) or ${x.slice(1).map(show).join(" or ")}` : `${x.slice(0, -1).map(show).join(" or ")} or (${[x.at(-1)!, ...rest].map(show).join(" and ")})`] }; } }
  return build(groups);
}
const value = (de: any, c: Cond) => (de.fields.find((f: any) => f.name.toLowerCase() === c.field.toLowerCase())?.type === "Date" ? Date.parse(c.value) : Number(c.value));
