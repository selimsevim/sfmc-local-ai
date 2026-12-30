// Steps and schedules of an automation in words. Salesforce sends ids, numbers and calendar rules, which nobody should have to read.
// The numbers are those of the open-source tool sfmc-devtools (lib/metadataTypes/definitions/Automation.definition.js).
const TYPES: Record<number, [one: string, many: string]> = {
  42: ["email send", "email sends"], 43: ["import", "imports"], 45: ["group refresh", "group refreshes"], 53: ["file transfer", "file transfers"], 73: ["data extract", "data extracts"], 84: ["report", "reports"], 300: ["SQL query", "SQL queries"], 303: ["filter", "filters"], 423: ["script", "scripts"], 425: ["Data Factory Utility", "Data Factory Utilities"],
  467: ["wait", "waits"], 724: ["mobile list refresh", "mobile list refreshes"], 725: ["SMS send", "SMS sends"], 726: ["mobile contact import", "mobile contact imports"], 733: ["journey entry", "journey entries"], 736: ["push send", "push sends"], 749: ["fired event", "fired events"], 952: ["journey entry", "journey entries"], 1000: ["verification", "verifications"], 1010: ["Interaction Studio data", "Interaction Studio data"], 1101: ["interaction", "interactions"],
};
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase()), some = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const type = (n: unknown) => TYPES[Number(n)] ?? [`activity of an unknown type (${n ?? "none"})`, `activities of an unknown type (${n ?? "none"})`];

/** One row per activity, because a step can hold many. Null when the steps are not in the form Salesforce uses. */
export function stepsView(name: string, steps: any[]): { title: string; columns: string[]; rows: string[][] } | null {
  if (!steps.length || !steps.every((s) => s && typeof s === "object" && Array.isArray(s.activities))) return null;
  const sorted = steps.toSorted((a, b) => (a.step ?? 0) - (b.step ?? 0)).map((s) => ({ ...s, activities: s.activities.toSorted((a: any, b: any) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)) })), all = sorted.flatMap((s) => s.activities), kinds = new Map<string, { n: number; t: [string, string] | string[] }>();
  for (const a of all) { const t = type(a.objectTypeId), k = kinds.get(t[0]); if (k) k.n++; else kinds.set(t[0], { n: 1, t }); }
  const list = [...kinds.values()].sort((a, b) => b.n - a.n).map(({ n, t }) => some(n, t[0], t[1])), what = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0], targets = (a: any) => (a.targetDataExtensions ?? []).map((d: any) => d.name).filter(Boolean).join(", "), write = all.some(targets);
  const rows = sorted.flatMap((s, i) => { const step = `${s.step ?? i + 1}${s.name?.trim() ? `: ${s.name.trim()}` : ""}`, l = s.activities; return l.length ? l.map((a: any) => [step, a.name?.trim() || "(no name)", cap(type(a.objectTypeId)[0]), ...(write ? [targets(a)] : [])]) : [[step, "(no activities)", "", ...(write ? [""] : [])]]; });
  return { title: `${name} has ${some(steps.length, "step")}${all.length ? `, with ${what}` : ", without activities"}.`, columns: ["Step", "Activity", "Type", ...(write ? ["Writes to"] : [])], rows };
}

const DAYS: Record<string, string> = { MO: "Monday", TU: "Tuesday", WE: "Wednesday", TH: "Thursday", FR: "Friday", SA: "Saturday", SU: "Sunday" }, UNIT: Record<string, string> = { MINUTELY: "minute", HOURLY: "hour", DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };
const when = (s: unknown) => /^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d)/.exec(String(s ?? "")), day = (m: RegExpExecArray) => `${Number(m[3])} ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][Number(m[2]) - 1]} ${m[1]}`;
/** Null when it is not a schedule object, such as the plain text of the test account. */
export function scheduleView(schedule: any, status: unknown): [string, string][] | null {
  if (schedule && typeof schedule !== "object") return null; const first: [string, string] = ["Status", String(status ?? "")];
  if (!schedule?.icalRecur) return [first, ["Runs", "No schedule"]];
  const r = Object.fromEntries(String(schedule.icalRecur).split(";").map((x) => x.split("="))) as Record<string, string>, unit = UNIT[r.FREQ], n = Number(r.INTERVAL ?? 1), start = when(schedule.startDate), end = when(schedule.endDate); if (!unit) return null;
  const days = r.BYDAY?.split(",").map((d) => DAYS[d.slice(-2)]).filter(Boolean) ?? [], fixed = !["MINUTELY", "HOURLY"].includes(r.FREQ);
  const extra = Object.keys(r).filter((k) => !["FREQ", "INTERVAL", "COUNT", "UNTIL", "WKST"].includes(k) && !(k === "BYDAY" && r.FREQ === "WEEKLY")).map((k) => `${k}=${r[k]}`); // a rule this does not know is shown, not hidden
  const runs = `Every ${n === 1 ? unit : `${n} ${unit}s`}${r.FREQ === "WEEKLY" && days.length ? ` on ${days.length > 1 ? `${days.slice(0, -1).join(", ")} and ${days.at(-1)}` : days[0]}` : ""}${fixed && start ? ` at ${start[4]}` : ""}${extra.length ? ` (${extra.join(", ")})` : ""}`;
  return [first, ["Runs", runs], ...(start ? [["Starts", `${day(start)}, ${start[4]}`] as [string, string]] : []), ["Ends", r.COUNT ? `After ${some(Number(r.COUNT), "run")}` : end && Number(end[1]) < 2079 ? day(end) : "Never"], ...(schedule.timezoneName ? [["Time zone", String(schedule.timezoneName)] as [string, string]] : [])];
}
