// Model output is checked against the function schema before anything else happens.
import { readFileSync } from "node:fs";
import { Ajv } from "ajv";
import type { Call } from "./catalogue.ts";
import { normalizeCall } from "./normalize.ts";
export const functions: any[] = JSON.parse(readFileSync(new URL("../../model/functions.json", import.meta.url), "utf8"));
const ajv = new Ajv({ allErrors: true }), checks = new Map(functions.map((f) => [f.name, ajv.compile(f.parameters)]));
export function validate(raw: Call | null): { call: Call } | { error: string } {
  if (!raw || typeof raw.name !== "string") return { error: "no function call" };
  const check = checks.get(raw.name);
  if (!check) return { error: "unknown function" };
  const call = normalizeCall(functions, raw);
  return check(call.arguments) ? { call } : { error: ajv.errorsText(check.errors) };
}
