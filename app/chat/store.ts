// The private history: one file per conversation in the local data folder, outside the repository, readable only by this user.
// Rows, single records and a person's status are never written. The answer to such a question is kept as "12 rows, 5 columns".
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Call } from "../core/catalogue.ts";
import type { FolderChoice } from "../core/folders.ts";
import type { Shown } from "../core/thread.ts";
import type { Grouped } from "../core/logic.ts";
import type { View } from "./view.ts";

export const RATINGS = ["correct", "partial", "incorrect"] as const;
export const ISSUES: Record<string, string> = {
  asset: "Wrong data extension or asset", field: "Wrong field", filter: "Wrong filter", dates: "Wrong dates", action: "Did something else than I asked", should_ask: "Should have asked me first", needless_question: "Asked me without need",
  should_refuse: "Should have refused", needless_refusal: "Refused without need", followup: "Lost the conversation", display: "Hard to read or incomplete", missing: "Missing function", error: "Error or too slow", other: "Something else",
};
export interface Feedback { rating?: (typeof RATINGS)[number]; issue?: string; notes?: string; expected?: string; feature?: string; fixed?: boolean; updated?: string }
export interface Outcome { type: "answer" | "question" | "refusal" | "explanation" | "not found" | "error" | "not understood" | "change"; reason?: string; rows?: number; total?: number; columns?: number; count?: number }
export interface Turn {
  id: string; at: string; request: string; /** what the model was asked, when an answer to a question was added to the request */ asked?: string; /** with a reference to an earlier answer filled in, such as "its target" */ understood?: string; rerunOf?: string; /** a folder picked from the list the app offered: the model was not asked */ picked?: FolderChoice; /** the next page of an earlier answer: the same lookup, the model was not asked */ paged?: Grouped; /** the page after this one, when there is one */ next?: number;
  context: { previousCall?: Grouped; assets: string[] }; predicted: Call | null; /** when the model named several steps */ steps?: Call[]; final?: Grouped; rule?: string; invalid?: string; error?: string; outcome: Outcome; description?: string;
  /** the second form of a request that needs two */ follows?: string; /** clicks that approved a change, and when */ approvals?: string[];
  /** what the answer listed, so that "the second one" can be understood */ shown?: Shown[];
  salesforce: { tool: string; ms: number; ok: boolean }[]; ms: { model: number; salesforce: number; total: number }; model: { id: string; name: string; file: string; prompt: number }; checks: string; app: string;
  /** null: the answer had customer data in it and was not stored */ view: View | null; feedback: Feedback;
}
export interface Conversation { id: string; title: string; created: string; updated: string; turns: Turn[] }

/** Deletes everything in the folder, also files that could not be read. */
const wipe = (dir: string) => { for (const f of readdirSync(dir)) if (/\.json(?:\.part)?$/.test(f)) rmSync(join(dir, f), { force: true }); };

export class Store {
  dir: string; all = new Map<string, Conversation>(); /** something still running must not bring them back */ #gone = new Set<string>();
  constructor(home: string) {
    /* the folder had another name in early versions, and stays where it is */ const early = join(home, "testing"); this.dir = existsSync(early) ? early : join(home, "conversations"); mkdirSync(this.dir, { recursive: true, mode: 0o700 }); chmodSync(this.dir, 0o700);
    for (const f of readdirSync(this.dir)) if (f.endsWith(".json")) try { const c = JSON.parse(readFileSync(join(this.dir, f), "utf8")); if (c.id && Array.isArray(c.turns)) this.all.set(c.id, c); } catch { /* a damaged file is left alone, not overwritten */ }
  }
  /** Written next to the old file and then swapped, so a crash never leaves half a file. */
  save(c: Conversation) { if (this.#gone.has(c.id)) return; this.all.set(c.id, c); const p = join(this.dir, `${c.id}.json`); writeFileSync(`${p}.part`, JSON.stringify(c, null, 1), { mode: 0o600 }); renameSync(`${p}.part`, p); }
  find(id: string) { for (const c of this.all.values()) { const turn = c.turns.find((t) => t.id === id); if (turn) return { conversation: c, turn }; } return undefined; }
  /** For good: the file is deleted, with the ratings and notes in it. */
  remove(id: string): Conversation | undefined { const c = this.all.get(id); if (!c) return undefined; rmSync(join(this.dir, `${c.id}.json`), { force: true }); this.#gone.add(id); this.all.delete(id); return c; }
  clear(): Conversation[] { const l = [...this.all.values()]; for (const c of l) this.remove(c.id); wipe(this.dir); return l; }
  list() { return [...this.all.values()].sort((a, b) => b.updated.localeCompare(a.updated)); }
  /** Conversations that hold every one of the words, newest first, each with the place where they were found. Rows were never saved, so they cannot be found either. */
  search(text: string): { id: string; title: string; updated: string; found?: string; turn?: string }[] {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return [];
    return this.list().flatMap((c) => {
      const parts = c.turns.flatMap((t) => said(t).map((text) => ({ turn: t.id, text }))), all = [c.title, ...parts.map((p) => p.text)].join("\n").toLowerCase(); if (!words.every((w) => all.includes(w))) return [];
      const hits = (s: string) => words.filter((w) => s.toLowerCase().includes(w)).length, best = parts.reduce<{ turn: string; text: string; n: number } | undefined>((a, p) => { const n = hits(p.text); return n > (a?.n ?? 0) ? { ...p, n } : a; }, undefined);
      const at = best ? Math.min(...words.map((w) => best.text.toLowerCase().indexOf(w)).filter((i) => i >= 0)) : 0, from = Math.max(0, at - 30);
      return [{ id: c.id, title: c.title, updated: c.updated, ...(best && { turn: best.turn, found: `${from ? "…" : ""}${best.text.slice(from, from + 110).replace(/\s+/g, " ")}${best.text.length > from + 110 ? "…" : ""}` }) }];
    });
  }
  turns() { return this.list().flatMap((c) => c.turns.map((t) => ({ conversation: c.id, ...t }))).sort((a, b) => b.at.localeCompare(a.at)); }
  feedback(id: string, f: Record<string, unknown>) {
    const hit = this.find(id); if (!hit) return undefined; const now = hit.turn.feedback;
    if ("rating" in f) { if (f.rating && !RATINGS.includes(f.rating as any)) throw new Error("unknown rating"); now.rating = (f.rating as any) || undefined; }
    if ("issue" in f) { if (f.issue && !(String(f.issue) in ISSUES)) throw new Error("unknown issue"); now.issue = (f.issue as string) || undefined; }
    for (const k of ["notes", "expected", "feature"] as const) if (k in f) now[k] = String(f[k] ?? "").slice(0, 5000).trim() || undefined;
    if ("fixed" in f) now.fixed = f.fixed === true || undefined;
    now.updated = new Date().toISOString(); this.save(hit.conversation); return hit.turn;
  }
}
/** All that can be read of one question and its answer. */
function said(t: Turn): string[] {
  const v: any = t.view, own = Object.values(t.feedback).filter((x): x is string => typeof x === "string"), d = v?.draft;
  return [t.request, t.description, v?.title, v?.text, v?.value, ...(v?.options ?? []), ...(v?.pairs ?? []).map((p: string[]) => p.join(": ")), ...(v?.facts ?? []).map((p: string[]) => p.join(": ")), ...(v?.rows ?? []).map((r: string[]) => r.join("  ")), d?.name, d?.target, d?.sql, ...own.filter((x) => x !== t.feedback.updated)].filter((x): x is string => typeof x === "string" && !!x);
}
/** One request, read by several models. Nothing of it was carried out. */
export interface Comparison {
  id: string; at: string; request: string; /** the answer it was started from */ turn?: string; conversation?: string; previousCall?: Grouped; app: string;
  answers: { model: Turn["model"]; predicted: Call | null; steps?: Call[]; final?: Grouped; rule?: string; outcome: Outcome; view: View | null; seconds: number }[];
  verdict?: { /** the id of a model, or these */ better?: string; notes?: string; updated: string };
}
export class Comparisons {
  dir: string; all = new Map<string, Comparison>();
  constructor(home: string) {
    this.dir = join(home, "comparisons"); mkdirSync(this.dir, { recursive: true, mode: 0o700 }); chmodSync(this.dir, 0o700);
    for (const f of readdirSync(this.dir)) if (f.endsWith(".json")) try { const c = JSON.parse(readFileSync(join(this.dir, f), "utf8")); if (c.id && Array.isArray(c.answers)) this.all.set(c.id, c); } catch { /* a damaged file is left alone, not overwritten */ }
  }
  save(c: Comparison) { this.all.set(c.id, c); const p = join(this.dir, `${c.id}.json`); writeFileSync(`${p}.part`, JSON.stringify(c, null, 1), { mode: 0o600 }); renameSync(`${p}.part`, p); }
  /** The ones that were started from an answer of this conversation. */
  removeOf(conversation: string) { for (const c of [...this.all.values()]) if (c.conversation === conversation) { rmSync(join(this.dir, `${c.id}.json`), { force: true }); this.all.delete(c.id); } }
  clear() { this.all.clear(); wipe(this.dir); }
  list() { return [...this.all.values()].sort((a, b) => b.at.localeCompare(a.at)); }
  verdict(id: string, v: Record<string, unknown>, models: string[]): Comparison | undefined {
    const c = this.all.get(id); if (!c) return undefined; const now: NonNullable<Comparison["verdict"]> = c.verdict ?? { updated: "" };
    if ("better" in v) { if (v.better && ![...models, "both", "none"].includes(String(v.better))) throw new Error("unknown choice"); now.better = v.better ? String(v.better) : undefined; }
    if ("notes" in v) now.notes = String(v.notes ?? "").slice(0, 5000).trim() || undefined;
    now.updated = new Date().toISOString(); c.verdict = now; this.save(c); return c;
  }
}
/** Something to work on: a wrong or partly right answer, or a wish. */
export const isIssue = (t: Turn) => t.feedback.rating === "incorrect" || t.feedback.rating === "partial" || !!t.feedback.feature;
export function dashboard(store: Store, comparisons?: Comparisons) {
  const l = store.turns(), n = (f: (t: Turn) => boolean) => l.filter(f).length, groups: Record<string, { label: string; open: number; fixed: number; last: string }> = {};
  for (const t of l.filter(isIssue)) { const k = t.feedback.issue ?? (t.feedback.rating && t.feedback.rating !== "correct" ? "unsorted" : "missing"), g = (groups[k] ??= { label: ISSUES[k] ?? "No reason chosen", open: 0, fixed: 0, last: t.at }); t.feedback.fixed ? g.fixed++ : g.open++; }
  const models = Object.entries(Object.groupBy(l, (t) => t.model?.id ?? "unknown")).map(([id, x]) => ({ id, requests: x!.length, ...Object.fromEntries(RATINGS.map((r) => [r, x!.filter((t) => t.feedback.rating === r).length])) })), pairs = comparisons?.list() ?? [], better: Record<string, number> = {}; for (const c of pairs) { const k = c.verdict?.better ?? "open"; better[k] = (better[k] ?? 0) + 1; }
  return { models, comparisons: { total: pairs.length, better }, total: l.length, correct: n((t) => t.feedback.rating === "correct"), incorrect: n((t) => t.feedback.rating === "incorrect"), partial: n((t) => t.feedback.rating === "partial"), unreviewed: n((t) => !t.feedback.rating), features: n((t) => !!t.feedback.feature), outstanding: n((t) => isIssue(t) && !t.feedback.fixed), fixed: n((t) => isIssue(t) && !!t.feedback.fixed),
    recurring: Object.entries(groups).map(([id, g]) => ({ id, ...g })).sort((a, b) => b.open - a.open || b.fixed - a.fixed) };
}
