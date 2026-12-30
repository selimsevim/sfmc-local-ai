// Builds the larger training sets. Every request is composed from what a company's data can actually answer, then checked like the hand-written ones.
// Independence: no imports from evaluation/ or fixtures/. The leakage check runs afterwards and can only remove examples.
import { mkdirSync, writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { COMPANIES, HELD_OUT } from "./bank/companies.ts";
import { companies, type Company, type Condition, type DeInfo, type FieldInfo } from "./bank/build-company.ts";
import { INTENTS, type Made, type Phrases, type Style } from "./bank/intents.ts";
import { build } from "./generate.ts";
import type { Category } from "./lib.ts";

export type Rng = { n: (k: number) => number; pick: <T>(l: T[]) => T; chance: (p: number) => boolean; weighted: <T>(l: [T, number][]) => T };
export function rng(seed: number): Rng {
  const next = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r: Rng = {
    n: (k) => Math.floor(next() * k), pick: (l) => l[Math.floor(next() * l.length)], chance: (p) => next() < p,
    weighted: (l) => { let x = next() * l.reduce((s, [, w]) => s + w, 0); for (const [v, w] of l) if ((x -= w) < 0) return v; return l.at(-1)![0]; },
  };
  return r;
}
const STYLES: [Style, number][] = [["professional", 30], ["conversational", 25], ["technical", 15], ["short", 19], ["errors", 10], ["mixed", 5]];

/** Slips on the wording only: names, values and numbers sit in {slots} and stay as they are. */
function slips(t: string, r: Rng): string {
  const swaps: [RegExp, string][] = [[/\byou\b/g, "u"], [/\bplease\b/g, "pls"], [/\bpeople\b/g, "ppl"], [/\bare\b/g, "r"], [/\bwhat is\b/gi, "whats"], [/\bdoes\b/g, "do"], [/\bthe /g, ""], [/\bwhich\b/gi, "wich"], [/\bdid\b/g, "has"], [/'/g, ""], [/\bfor me\b/g, "me"]];
  let done = 0;
  for (const [re, to] of swaps) if (r.chance(0.35)) { const u = t.replace(re, to); if (u !== t) { t = u; done++; } }
  const parts = t.split(/(\{\w+\}|\s+)/);
  const long = parts.map((p, i) => [p, i] as const).filter(([p]) => /^[a-z]{4,}[?.,]?$/i.test(p) && !p.startsWith("{"));
  for (let k = done ? 1 : 2; k > 0 && long.length; k--) {
    const [w, i] = long.splice(r.n(long.length), 1)[0], at = 1 + r.n(w.length - 2);
    parts[i] = r.pick([w.slice(0, at) + w.slice(at + 1), w.slice(0, at) + w[at] + w.slice(at), w.slice(0, at) + (w[at + 1] ?? "") + w[at] + w.slice(at + 2)]);
  }
  return parts.join("");
}
const OPEN: Record<Style, string[]> = {
  professional: ["", "", "", "", "", "For the monthly report: ", "For tomorrow's meeting: "], conversational: ["", "", "", "hey, ", "Hi, ", "quick one: ", "sorry, one more thing. ", "My colleague asks: "],
  technical: [""], short: ["", "", "", "ok ", "and "], errors: ["", "", "hi ", "hello, "], mixed: ["", "", "for the campaign team: "],
};
const lower = (s: string) => (/^[A-Z][a-z' ]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

export interface Generated { company: Company; intent: string; style: Style; category: Category; template: string; user: string; made: Made }
export function one(all: Company[], r: Rng, only?: (i: (typeof INTENTS)[number]) => boolean): Generated | null {
  const style = r.weighted(STYLES), company = r.pick(all);
  const usable = INTENTS.filter((i) => (!only || only(i)) && (style in i.say || (style === "errors" && ("conversational" in i.say || "professional" in i.say))));
  if (!usable.length) return null;
  const intent = r.weighted(usable.map((i) => [i, i.weight] as [typeof i, number]));
  const made = intent.make(company, r);
  if (!made) return null;
  const say: Phrases = intent.say, own = say[style] ?? [], borrowed = style === "errors" ? [...(say.conversational ?? []), ...(say.professional ?? [])] : [];
  const usesOwn = own.length > 0 && (!borrowed.length || r.chance(0.5)), template = r.pick(usesOwn ? own : borrowed);
  let t = style === "errors" && !usesOwn ? slips(template, r) : template;
  if (["short", "errors", "technical"].includes(style) || (style === "conversational" && r.chance(0.3))) { if (r.chance(0.7)) t = lower(t); if (r.chance(0.6)) t = t.replace(/[?.]$/, ""); }
  const fits = !["follow_up", "correction", "refusal"].includes(intent.category) && !/^(ambiguous)$/.test(intent.category);
  const open = fits || ["short", "errors"].includes(style) ? r.pick(OPEN[style]) : ""; if (open) t = open + (/[:.] $/.test(open) ? t : lower(t));
  let missing = false;
  const user = t.replace(/\{(\w+)\}/g, (_, k) => { const v = made.vars[k]; if (v === undefined) missing = true; return v ?? ""; }).replace(/\s+/g, " ").trim();
  return missing ? null : { company, intent: intent.id, style, category: intent.category, template: `${intent.id}/${template}`, user, made };
}

export function generate(text: string, size: number, seed: number, reuse: number) {
  const all = companies(text), r = rng(seed), seen = new Set<string>(), used = new Map<string, number>(), out: any[] = [];
  const bad = new Map<string, string>();
  let tries = 0, unseen = 0;
  while (out.length < size) {
    if (++tries > size * 60) throw new Error(`stuck at ${out.length} of ${size}: too few phrasings for a limit of ${reuse}`);
    const g = one(all, r);
    if (!g || (used.get(g.template) ?? 0) >= reuse) continue;
    const id = `${g.user.toLowerCase()}|${JSON.stringify(g.made.last ?? "")}`;
    if (seen.has(id)) continue;
    const [row] = build({ env: g.company.env, examples: [[g.category, g.user, g.made.call, { last: g.made.last, accept: g.made.accept }]] }, (why) => { if (!why.includes("not visible")) bad.set(g.intent, why); });
    if (!row) { unseen++; continue; } // the app would not have shown the model what it needs
    seen.add(id); used.set(g.template, (used.get(g.template) ?? 0) + 1);
    out.push({ ...row, id: `${g.company.env.name}-x${out.length + 1}`, style: g.style, intent: g.intent, template: g.template });
  }
  return { out, unseen, bad: [...bad.values()] };
}

/** Spreads the work over CPU cores. Each part has its own seed, so the result does not depend on timing. */
export async function parallel(text: string, size: number, seed: number, reuse: number, parts = 10) {
  const done = await Promise.all(Array.from({ length: parts }, (_, i) => new Promise<ReturnType<typeof generate>>((ok, no) => {
    new Worker(new URL(import.meta.url), { workerData: { text, size: Math.ceil(size / parts), seed: seed + i * 1000, reuse } }).once("message", ok).once("error", no);
  })));
  const seen = new Set<string>(), used = new Map<string, number>(), out: any[] = [];
  for (let i = 0; i < Math.ceil(size / parts); i++) for (const part of done) {
    const x = part.out[i], id = `${x.user.toLowerCase()}|${JSON.stringify(x.context.last_call ?? "")}`, n = used.get(x.template) ?? 0;
    if (seen.has(id) || n >= reuse) continue;
    seen.add(id); used.set(x.template, n + 1); out.push({ ...x, id: `${x.id.replace(/-x\d+$/, "")}-x${out.length + 1}` });
  }
  const bad = [...new Set(done.flatMap((d) => d.bad))];
  if (bad.length) throw new Error(`${bad.length} kinds of invalid label:\n${bad.join("\n")}`);
  return { out, unseen: done.reduce((s, d) => s + d.unseen, 0) };
}

if (!isMainThread && workerData?.text) parentPort!.postMessage(generate(workerData.text, workerData.size, workerData.seed, workerData.reuse));
else if (import.meta.main) {
  const write = (p: string, l: object[]) => { const u = new URL(`../datasets/${p}`, import.meta.url); mkdirSync(new URL(".", u), { recursive: true }); writeFileSync(u, l.map((x) => JSON.stringify(x)).join("\n") + "\n"); };
  const [train, held] = await Promise.all([parallel(COMPANIES, 3900, 20261228, 14), parallel(HELD_OUT, 420, 77, 3, 2)]);
  write("candidates/train.jsonl", train.out); write("candidates/validation.jsonl", held.out);
  writeFileSync(new URL("../datasets/validation/environments.json", import.meta.url), JSON.stringify(companies(HELD_OUT).map((k) => k.env)) + "\n");
  console.log(`candidates: ${train.out.length} training (${train.unseen} dropped: needed asset not in context), ${held.out.length} validation (${held.unseen} dropped)`);
}
export type { Company, Condition, DeInfo, FieldInfo };
