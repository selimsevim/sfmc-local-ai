// The only way to a change. One approval to create, two to delete. The model has no part in this: it never sees a plan and cannot approve one.
// An approval is a click on a button of the app. It gives a ticket for exactly one call, and the connection accepts a ticket once.
import { randomUUID } from "node:crypto";
import { checkSql } from "./safety.ts";
export interface ChangeCall { tool: string; args: Record<string, unknown> }
export interface Ticket { readonly approvals: number; readonly call: ChangeCall }
const only = (o: any, keys: string[]) => o && typeof o === "object" && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k)), id = (v: unknown) => /^[A-Za-z0-9-]{1,64}$/.test(String(v ?? "")), text = (v: unknown, max = 254) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const json = (v: unknown) => { try { return JSON.parse(String(v)); } catch { return null; } };
/** Every change the app can make, and the exact form it must have. The server's general delete tools could remove anything, so only these addresses are open. */
const CHANGES: Record<string, { approvals: 1 | 2; ok: (a: any) => boolean }> = {
  sfmc_create_folder: { approvals: 1, ok: (a) => only(a, ["content_type", "name", "parent_folder_id"]) && ["dataextension", "queryactivity", "automations"].includes(a.content_type) && text(a.name, 100) && id(a.parent_folder_id) },
  sfmc_create_content_folder: { approvals: 1, ok: (a) => only(a, ["name", "parent_id"]) && text(a.name, 100) && Number.isInteger(a.parent_id) },
  sfmc_create_data_extension: { approvals: 1, ok: (a) => { const b = json(a.body_json); return only(a, ["body_json"]) && only(b, ["name", "key", "categoryId", "description", "fields", "isSendable", "sendableCustomObjectField", "sendableSubscriberField"]) && text(b.name, 100) && text(b.key, 36) && Array.isArray(b.fields) && b.fields.length > 0; } },
  sfmc_create_sql_query: { approvals: 1, ok: (a) => { const b = json(a.body_json); return only(a, ["body_json"]) && only(b, ["name", "key", "queryText", "targetName", "targetKey", "targetUpdateTypeId", "categoryId"]) && text(b.name, 100) && text(b.targetKey) && [0, 1, 2].includes(b.targetUpdateTypeId) && checkSql(String(b.queryText ?? "")) === null; } },
  // Only SQL queries as activities, and no start source: an automation made here has no schedule and cannot start by itself.
  sfmc_rest_create: { approvals: 1, ok: (a) => only(a, ["path", "body"]) && a.path === "/automation/v1/automations" && only(a.body, ["name", "key", "categoryId", "steps"]) && text(a.body.name, 100) && text(a.body.key, 36) && Number.isInteger(a.body.categoryId) && Array.isArray(a.body.steps) && a.body.steps.length > 0
    && a.body.steps.every((s: any) => only(s, ["annotation", "stepNumber", "activities"]) && Array.isArray(s.activities) && s.activities.length === 1 && s.activities.every((x: any) => only(x, ["name", "activityObjectId", "objectTypeId", "displayOrder"]) && x.objectTypeId === 300 && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(x.activityObjectId)))) },
  sfmc_delete_folder: { approvals: 2, ok: (a) => only(a, ["folder_id"]) && id(a.folder_id) },
  sfmc_delete_content_folder: { approvals: 2, ok: (a) => only(a, ["id"]) && id(a.id) }, // never "force": that would delete what is inside
  sfmc_rest_delete: { approvals: 2, ok: (a) => only(a, ["path"]) && /^\/automation\/v1\/queries\/[A-Za-z0-9-]{8,64}$/.test(String(a.path)) },
  sfmc_soap_delete: { approvals: 2, ok: (a) => only(a, ["object_type", "keys"]) && ["DataExtension", "Automation"].includes(a.object_type) && only(a.keys, ["CustomerKey"]) && text(a.keys.CustomerKey) },
};
export function assertChange({ tool, args }: ChangeCall): 1 | 2 { const c = Object.hasOwn(CHANGES, tool) ? CHANGES[tool] : undefined; if (!c) throw new Error(`refused: ${tool} is not a change this app can make`); if (!c.ok(args)) throw new Error(`refused: ${tool} in this form`); return c.approvals; }

const valid = new WeakSet<Ticket>();
/** Called by the connection, right before a change is sent. A ticket works once, also when the call fails. */
export function redeem(t: Ticket): ChangeCall { if (!valid.delete(t)) throw new Error("refused: this change was not approved"); if (t.approvals < assertChange(t.call)) throw new Error("refused: this change needs one more approval"); return t.call; }

const MINUTES = 15;
interface Pending<P> { plan: P; needs: 1 | 2; got: number; until: number; busy: boolean }
/** Only in memory: after a restart nothing is waiting for approval any more. */
export class Approvals<P> {
  #all = new Map<string, Pending<P>>(); #now: () => number; constructor(now: () => number = Date.now) { this.#now = now; }
  propose(plan: P, needs: 1 | 2): string { const k = randomUUID(); this.#all.set(k, { plan, needs, got: 0, until: this.#now() + MINUTES * 60_000, busy: false }); return k; }
  get(k: string): Pending<P> | undefined { const p = this.#all.get(k); if (p && !p.busy && p.until < this.#now()) { this.#all.delete(k); return undefined; } return p; }
  cancel(k: string) { const p = this.get(k); if (p?.busy) return false; return this.#all.delete(k); }
  finish(k: string) { this.#all.delete(k); }
  /** Keeps two clicks from running the same step twice. */
  async step<T>(k: string, step: number, f: (p: Pending<P>) => Promise<T>): Promise<T> {
    const p = this.get(k); if (!p) throw new Expired(); if (p.busy || step !== p.got + 1) throw new Error("refused: this step was already done"); p.busy = true; try { return await f(p); } finally { p.busy = false; }
  }
  /** Counts one approval. Gives a ticket only when it was the last one needed. */
  approve(k: string, call: ChangeCall): Ticket | null {
    const p = this.#all.get(k); if (!p?.busy) throw new Error("refused: nothing to approve"); if (assertChange(call) !== p.needs) throw new Error("refused: wrong number of approvals"); p.got++; if (p.got < p.needs) return null;
    this.#all.delete(k); const t: Ticket = Object.freeze({ approvals: p.got, call: Object.freeze({ tool: call.tool, args: Object.freeze(structuredClone(call.args)) }) }); valid.add(t); return t;
  }
}
export class Expired extends Error { constructor() { super("This is no longer waiting for approval. Nothing was changed. Ask again to get a new one."); } }
