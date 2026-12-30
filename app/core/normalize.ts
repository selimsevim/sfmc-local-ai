// Harmless type slips from a small model (5 vs "5") are repaired. Meaning is never changed.
import type { Call } from "./catalogue.ts";
function fix(schema: any, v: any): any {
  if (schema?.type === "string" && (typeof v === "number" || typeof v === "boolean")) return String(v);
  if (schema?.type === "integer" && typeof v === "string" && /^\d+$/.test(v)) return Number(v);
  if (schema?.type === "array" && Array.isArray(v)) return v.map((x) => fix(schema.items, x));
  if (schema?.type === "object" && v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, fix(schema.properties?.[k], x)]));
  return v;
}
export const normalizeCall = (functions: any[], call: Call): Call =>
  ({ name: call.name, arguments: fix(functions.find((f) => f.name === call.name)?.parameters, call.arguments ?? {}) });
