// Reads companies.ts and gives every label a physical name in that company's convention.
import type { Asset, Environment } from "../../app/core/catalogue.ts";
import { environment } from "../lib.ts";

export interface FieldInfo { label: string; name: string; type: string; pk: boolean; values: { value: string; label: string }[] }
export interface DeInfo { label: string; name: string; ref: string; key: string; noun: string; person: boolean; bu?: string; filteredFrom?: string; asset: Asset; fields: FieldInfo[]; personKey?: FieldInfo; email?: FieldInfo }
export interface Condition { field: string; op: string; value: string }
export interface Company { env: Environment; person: string; persons: string; des: DeInfo[]; consent?: { de: DeInfo; where: Condition[]; wording: string }; of: (kind: string) => Asset[]; fieldName: (label: string) => string }

const words = (s: string) => s.split(" ");
const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
const pascal = (s: string) => words(s).map(cap).join("");
const camel = (s: string) => { const p = pascal(s); return p[0].toLowerCase() + p.slice(1); };
const snake = (s: string) => words(s).join("_").toLowerCase();
/** [data extension, field, automation or query, key] */
const STYLE: Record<string, [(s: string, y: string) => string, (s: string) => string, (s: string) => string, (s: string, p: string, i: number) => string]> = {
  snake: [snake, snake, snake, (s, p) => `${p}_${snake(s)}`],
  pascal: [(s) => s, pascal, (s) => s, (s, p, i) => `${p}-${String(i + 101)}`],
  upper: [(s) => snake(s).toUpperCase(), (s) => snake(s).toUpperCase(), (s) => snake(s).toUpperCase(), (s, p) => `${p}_${snake(s).toUpperCase()}`],
  camel: [(s) => words(s).map(cap).join(" "), camel, (s) => words(s).map(cap).join(" "), (s, p, i) => `${p}-${(i * 7919 + 40961).toString(16)}`],
  dotted: [(s) => words(s).join("."), snake, (s) => words(s).join("."), (s, p) => `${p}.${words(s).join(".")}`],
  crm: [(s) => words(s).map(cap).join("_"), (s) => `${words(s).map(cap).join("_")}__c`, (s) => words(s).map(cap).join("_"), (s, p, i) => `${p}${String(i + 1).padStart(4, "0")}`],
  dated: [(s, y) => `${y}_${pascal(s)}`, pascal, (s) => words(s).map(cap).join(" "), (s, p, i) => `${p}/${i + 1}`],
};
const under = (s: string) => s.replaceAll(" ", "_");

export function companies(text: string): Company[] {
  return text.trim().split(/^@ /m).filter(Boolean).map((block) => {
    const [head, ...lines] = block.trim().split("\n"), [name, now, style, prefix, person, persons] = head.split(" | ");
    const [deName, fieldName, jobName, keyName] = STYLE[style], out: string[] = [], des: Omit<DeInfo, "asset">[] = [];
    let consentLine: string[] | undefined;
    for (const l of lines) {
      const kind = l[0], x = l.slice(2).split(" | ").map((s) => s.trim());
      if (kind === "k") { consentLine = x; continue; }
      if (kind !== "d") {
        const long = { m: "email", b: "content_block", t: "template", a: "automation", q: "sql_query", j: "journey" }[kind]!;
        out.push([long, "aq".includes(kind) ? jobName(x[0]) : x[0], ...x.slice(1)].join(" | "));
        continue;
      }
      const [label, noun, grain, send, spec, opts = ""] = x, i = des.length;
      const fields = spec.split(";").map((f): FieldInfo & { text: string } => {
        const m = f.match(/^([\w ]+?)([*!]?)(?:=(\w+))?(?::([a-z]))?(?:\{(.+)\})?$/);
        if (!m) throw new Error(`${name}: ${f}`);
        const values = (m[5]?.split(",") ?? []).map((v) => { const [value, wording = value] = v.split("="); return { value, label: wording }; });
        return { label: m[1], name: fieldName(m[1]), type: m[4] ?? "t", pk: m[2] === "*", values,
          text: `${fieldName(m[1])}${m[2]}${m[3] ? `=${m[3]}` : ""}${m[4] ? `:${m[4]}` : ""}${values.length ? `{${values.map((v) => under(v.value)).join("|")}}` : ""}` };
      });
      const physical = deName(label, now.slice(0, 4)), key = keyName(label, prefix, i), bu = opts.match(/bu=([\w ]+)/)?.[1], from = opts.match(/filtered=([\w ]+)/)?.[1]?.trim();
      const folder = ["Core Tables", "Activity", "Reference Data", "Lists"][grain === "P" ? (i === 0 ? 0 : 3) : send === "-" ? 2 : 1];
      out.push(["de", physical, key, `${prefix} ${folder}`, send === "-" ? "-" : fieldName(send), fields.map((f) => f.text).join(" "), [bu && `bu=${bu}`, from && `filtered=${deName(from, now.slice(0, 4))}`].filter(Boolean).join(";")].join(" | "));
      des.push({ label, name: physical, ref: physical, key, noun, person: grain === "P", bu, filteredFrom: from && deName(from, now.slice(0, 4)), fields, personKey: undefined, email: fields.find((f) => f.type === "e") });
    }
    const personKey = des[0].fields.find((f) => f.pk)!.name;
    for (const d of des) { d.personKey = d.fields.find((f) => f.name === personKey); if (des.some((o) => o !== d && o.name === d.name)) d.ref = d.key; }
    let consent: Company["consent"];
    if (consentLine) {
      const de = des.find((d) => d.label === consentLine![0])!;
      const where = consentLine[1].split(" + ").map((c) => { const m = c.match(/^(.+) (eq|neq) (.+)$/)!; return { field: fieldName(m[1]), op: m[2], value: m[3] }; });
      consent = { de: de as DeInfo, where, wording: consentLine[2] };
      out.push(`term | ${persons} who agreed to email, consent, permission | ${de.name}, ${where.map((w) => `${w.field} ${w.op} ${w.value}`).join(" and ")}`);
    }
    const env = environment(snake(name.replace(/[^\w ]/g, "")), `${now}T09:30:00-06:00`, out.join("\n"));
    for (const d of des) (d as DeInfo).asset = env.assets.find((a) => a.key === d.key)!;
    return { env, person, persons, des: des as DeInfo[], consent, of: (k) => env.assets.filter((a) => a.kind === k), fieldName };
  });
}
