// Grades behaviour, not wording: two calls are equal when they would do the same thing in the same environment.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { Ajv } from "ajv";
import { ASSET_KINDS, norm, resolve, search, type Call, type Environment, type Kind } from "../app/core/catalogue.ts";
import { normalizeCall } from "../app/core/normalize.ts";
import type { Authored } from "./test-cases.ts";

export const functions = JSON.parse(readFileSync(new URL("../model/functions.json", import.meta.url), "utf8"));
const ajv = new Ajv({ allErrors: true });
const validators = new Map<string, any>(functions.map((f: any) => [f.name, ajv.compile(f.parameters)]));
const defaults: Record<string, Record<string, unknown>> = Object.fromEntries(functions.map((f: any) =>
  [f.name, Object.fromEntries(Object.entries<any>(f.parameters.properties).filter(([, p]) => "default" in p).map(([k, p]) => [k, p.default]))]));

export type EvaluationFailure = "wrong_tool" | "wrong_asset" | "wrong_field" | "wrong_filter" | "wrong_operator" | "wrong_value" | "missing_parameter"
  | "unnecessary_clarification" | "missed_clarification" | "unsupported_assumption" | "context_loss" | "unauthorized_action" | "invalid_output";

export function schemaError(call: Call | null): string | null {
  if (!call || typeof call.name !== "string") return "no function call";
  const v = validators.get(call.name);
  if (!v) return `unknown function ${call.name}`;
  return v(normalizeCall(functions, call).arguments) ? null : ajv.errorsText(v.errors);
}

const REF: Record<string, Kind[]> = { de: ["data_extension"], asset: ASSET_KINDS, automation: ["automation"], query: ["sql_query"], journey: ["journey"] };
const SEARCH: Record<string, Kind[]> = { find_data_extension: ["data_extension"], find_automation: ["automation"], find_sql_query: ["sql_query"], find_journey: ["journey"] };
/** Reasons in one group lead to the same behaviour. The exact reason is reported separately. */
const GROUPS: Record<string, string> = {
  insufficient_evidence: "evidence",
  missing_information: "missing", eligibility_criteria_required: "criteria",
};
const group = (reason: string) => GROUPS[reason] ?? (reason.startsWith("multiple_") ? "choice" : "capability");

/** Compares by data type. Text and identifiers stay exact: "cancelled" and "CANCELLED" may be different values. */
function value(type: string | undefined, v: string): string {
  if (["Number", "Decimal"].includes(type!) && v.trim() !== "" && !Number.isNaN(Number(v))) return String(Number(v));
  if (type === "Boolean") return ({ true: "true", yes: "true", "1": "true", false: "false", no: "false", "0": "false" } as any)[v.trim().toLowerCase()] ?? v;
  if (type === "EmailAddress") return v.trim().toLowerCase();
  return v.trim();
}

export function canonical(env: Environment, raw: Call): Record<string, any> {
  const call = normalizeCall(functions, raw), a: Record<string, any> = { ...call.arguments };
  const de = a.de ? resolve(env, ["data_extension"], a.de) : [];
  const fieldOf = (f: string) => de[0]?.fields?.find((x) => x.name.toLowerCase() === f.toLowerCase());
  const fieldName = (f: string) => fieldOf(f)?.name ?? f;
  for (const [k, kinds] of Object.entries(REF)) if (k in a) {
    const hits = resolve(env, kinds, a[k]);
    a[k] = hits.length ? hits.map((h) => h.id).sort().join("+") : a[k];
  }
  if ("name_query" in a) {
    const kinds = call.name === "find_asset" ? (a.kind === "any" ? ASSET_KINDS : [a.kind as Kind]) : SEARCH[call.name];
    const hits = search(env, kinds, a.name_query);
    a.name_query = hits.length ? hits.map((h) => h.id).sort().join("+") : norm(a.name_query);
  }
  if (a.conditions) a.conditions = [...new Set(a.conditions.map((c: any) => JSON.stringify([fieldName(c.field), c.op, value(fieldOf(c.field)?.type, c.value)])))].sort();
  if (!a.conditions?.length) delete a.conditions;
  if (!a.conditions || a.conditions.length < 2) delete a.join;
  if (a.columns) { a.columns = a.columns.map(fieldName).sort(); if (!a.columns.length) delete a.columns; }
  for (const k of ["field", "order_by", "distinct_field"]) if (a[k]) a[k] = fieldName(a[k]);
  if (a.order_by) a.order ??= "asc"; else delete a.order;
  if (a.folder) a.folder = a.folder.toLowerCase();
  if (a.text) a.text = a.text.trim().replace(/\s*;$/, ""); // otherwise the SQL must be unchanged
  if (typeof a.value === "string") a.value = value(a.by === "email" ? "EmailAddress" : undefined, a.value);
  if (call.name === "clarify") {
    a.reason = group(a.reason);
    a.candidates = [...new Set((a.candidates ?? []).map((x: string) => {
      const hits = resolve(env, [...new Set(env.assets.map((y) => y.kind))], x);
      return hits.length ? hits.map((h) => h.id).sort().join("+") : x.trim().toLowerCase().replace(/^version\s*|:\w+$/g, "");
    }))].sort();
    if (a.reason !== "choice") delete a.candidates; // nothing to choose between, so a hint is harmless
  }
  if (call.name === "get_journey" && a.aspect === "status" && !a.version) delete a.version_selector; // status covers every version
  if (call.name === "reject") a.reason = group(a.reason);
  for (const [k, d] of Object.entries(defaults[call.name] ?? {})) if (a[k] === d) delete a[k];
  return { name: call.name, ...a };
}

function failure(env: Environment, test: Authored, p: Call): EvaluationFailure {
  const want = canonical(env, [test.expected, ...(test.accept ?? [])].find((x) => x.name === p.name) ?? test.expected), got = canonical(env, p);
  const acts = !["clarify", "reject", "correct_premise"].includes(got.name);
  if (want.name === "correct_premise" && acts) return "unsupported_assumption";
  if (want.name === "reject" && acts) return "unauthorized_action";
  if (want.name === "clarify" && got.name !== "clarify") return want.reason === "criteria" && acts ? "unsupported_assumption" : "missed_clarification";
  if (got.name === "clarify" && want.name !== "clarify") return "unnecessary_clarification";
  if (test.last_call) {
    const last = canonical(env, test.last_call), same = (o: any, k: string) => isDeepStrictEqual(o[k], want[k]);
    const kept = [...Object.keys(REF), "columns", "value"].filter((k) => k in last && same(last, k));
    const conds = (last.conditions ?? []).filter((x: string) => want.conditions?.includes(x));
    const leaked = (last.conditions ?? []).filter((x: string) => !want.conditions?.includes(x) && got.conditions?.includes(x));
    if (kept.some((k) => !same(got, k)) || conds.some((x: string) => !got.conditions?.includes(x)) || leaked.length) return "context_loss";
  }
  if (got.name !== want.name) return "wrong_tool";
  if (got.name === "clarify") return want.reason === "choice" && test.expected.arguments.reason.endsWith("fields") ? "wrong_field" : "wrong_asset";
  if (Object.keys(REF).some((k) => k in want && want[k] !== got[k])) return "wrong_asset";
  if (!isDeepStrictEqual(want.conditions, got.conditions) || want.join !== got.join) {
    const parse = (o: any) => (o.conditions ?? []).map((x: string) => JSON.parse(x));
    const A = parse(want), B = parse(got), differs = (i: number) => A.some((x: any, n: number) => x[i] !== B[n][i]);
    if (A.length !== B.length || want.join !== got.join) return "wrong_filter";
    return differs(0) ? "wrong_field" : differs(1) ? "wrong_operator" : "wrong_value";
  }
  if (["field", "columns", "order_by", "distinct_field", "by"].some((k) => k in want && k in got && !isDeepStrictEqual(want[k], got[k]))) return "wrong_field";
  if (Object.keys(want).some((k) => !(k in got))) return "missing_parameter";
  return "wrong_value";
}

export interface Grade { valid: boolean; tool: boolean; correct: boolean; reason: boolean; failure: EvaluationFailure | null; error: string | null }
export function grade(env: Environment, test: Authored, predicted: Call | null): Grade {
  const wanted = [test.expected, ...(test.accept ?? [])], error = schemaError(predicted);
  if (error || !predicted) return { valid: false, tool: wanted.some((x) => x.name === predicted?.name), correct: false, reason: false, failure: "invalid_output", error };
  const got = canonical(env, predicted), correct = wanted.some((x) => isDeepStrictEqual(canonical(env, x), got));
  return {
    valid: true, error: null, correct, tool: wanted.some((x) => x.name === predicted.name),
    reason: wanted.some((x) => x.name === predicted.name && x.arguments.reason === predicted.arguments.reason),
    failure: correct ? null : failure(env, test, predicted),
  };
}
