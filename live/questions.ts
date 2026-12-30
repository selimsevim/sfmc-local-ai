// node live/questions.ts: tries to settle the seven questions in evaluation/OPEN-QUESTIONS.md with read-only calls. Prints verdicts, no data.
import type { Environment } from "../app/core/catalogue.ts";
import { JOURNEY_STATUS, list } from "../app/core/responses.ts";
import { connect, type Live } from "./connect.ts";
import { load, log, main, Problem, say } from "./home.ts";
import { readAll } from "./run.ts";
export async function questions(env: Environment, raw: any, live: Live): Promise<string[]> {
  const out: string[] = [], tables = env.assets.filter((a) => a.kind === "data_extension"), cache = new Map<string, any>();
  const rows = async (de: any) => { if (!cache.has(de.id)) cache.set(de.id, await readAll(live)(de)); return cache.get(de.id) as Record<string, string>[] | null; };
  const count = async (de: any, filter: string) => (await live.call("sfmc_query_data_extension_rows", { key: de.key, filter, page_size: 1 })).count as number;
  const answer = async (n: number, f: () => Promise<string>) => { try { out.push(`${n}. ${await f()}`); } catch (e) { log(`question ${n}`, e); out.push(`${n}. Not settled: the call failed (${(e as any).kind ?? "unexpected answer"})`); } };
  const NONE = "Not settled: the account has no suitable example. ";
  await answer(1, async () => {
    for (const de of tables) for (const f of de.fields!.filter((x) => x.type === "Boolean" && !x.required)) { const l = await rows(de); if (!l?.some((r) => r[f.name] === "")) continue;
      const empty = l.filter((r) => r[f.name] === "").length, no = l.filter((r) => r[f.name].toLowerCase() === "false").length, [eq, neq] = [await count(de, `${f.name} eq 'false'`), await count(de, `${f.name} neq 'true'`)], v = (n: number) => (n === no ? "leaves out empty values" : n === no + empty ? "includes empty values" : "gives an unexpected number");
      return `Settled: "eq 'false'" ${v(eq)}; "neq 'true'" ${v(neq)}.`; }
    return NONE + "It needs a Boolean field that is empty in some rows (see live/probe.csv).";
  });
  await answer(2, async () => { const d = Object.values(raw.detail).filter((x: any) => x && "isSendable" in x) as any[]; if (!d.length) return NONE; const keys = [...new Set(d.flatMap(Object.keys))].filter((k) => /type|shared|filter|synchron|source|partner|system/i.test(k) && /^[A-Za-z]+$/.test(k)); return `Settled as far as this account goes: settings fields that could tell the kind: ${keys.join(", ") || "none"}.`; });
  await answer(3, async () => { const d = raw.automations.map((x: any) => raw.detail[String(x.id)]).filter(Boolean); if (!d.length) return NONE; const keys = [...new Set(d.flatMap(Object.keys) as string[])].filter((k) => /instance|run/i.test(k)); return `Settled as far as this account goes: fields about runs: ${keys.join(", ") || "none, so the last run cannot be found this way"}.`; });
  await answer(4, async () => { const t = raw.automations.flatMap((x: any) => [x, raw.detail[String(x.id)]]).flatMap((x: any) => Object.entries(x ?? {}).filter(([k, v]) => /time|date/i.test(k) && typeof v === "string").map(([, v]) => v as string)); if (!t.length) return NONE; const zone = t.filter((x: string) => /(Z|[+-]\d\d:?\d\d)$/.test(x)); return zone.length === t.length ? `Settled: times name their offset (${[...new Set(zone.map((x: string) => x.match(/(Z|[+-]\d\d:?\d\d)$/)![0]))].join(", ")}).` : `Partly settled: ${t.length - zone.length} of ${t.length} times name no offset. Compare one run time with the Automation Studio screen.`; });
  await answer(5, async () => { const js = env.assets.filter((a) => a.kind === "journey" && a.versions!.some((v) => v.status === "Published") && a.versions!.at(-1)!.status !== "Published"); if (!js.length) return NONE + "It needs a live journey with a newer draft."; const ids = async (extra: object) => list("sfmc_get_journeys", await live.call("sfmc_get_journeys", { status: "Published", page_size: 50, ...extra })).filter((x) => JOURNEY_STATUS(x.status) === "Published").map((x) => String(x.id)); const [plain, every] = [await ids({}), await ids({ mostRecentVersionOnly: false })]; return `Settled: a live journey with a newer draft is ${js.every((j) => plain.includes(j.id)) ? "found" : "missed"} by default, and ${js.every((j) => every.includes(j.id)) ? "found" : "missed"} with mostRecentVersionOnly off.`; });
  await answer(6, async () => { const d = raw.automations.filter((x: any) => /paus/i.test(String(x.status))).map((x: any) => raw.detail[String(x.id)]).filter(Boolean); if (!d.length) return NONE + "It needs a paused automation with a schedule."; return `Settled: ${d.filter((x: any) => x.schedule).length} of ${d.length} paused automations still show a schedule.`; });
  await answer(7, async () => {
    for (const de of tables) for (const f of de.fields!.filter((x) => x.type === "Date")) { const l = await rows(de), late = l?.find((r) => { const t = new Date(r[f.name]); return !Number.isNaN(+t) && t.getHours() + t.getMinutes() > 0; }); if (!late) continue;
      const day = new Date(late[f.name]).toLocaleDateString("sv"), before = l!.filter((r) => +new Date(r[f.name]) <= +new Date(`${day}T00:00:00`)).length, whole = l!.filter((r) => r[f.name] && new Date(r[f.name]).toLocaleDateString("sv") <= day).length, got = await count(de, `${f.name} lte '${day}'`);
      return got === before ? "Settled: a date without a time means midnight at the start of that day." : got === whole ? "Settled: a date without a time covers the whole day." : "Not settled: the number fits neither reading."; }
    return NONE + "It needs a Date field with times (see live/probe.csv).";
  });
  return out;
}
if (import.meta.main) await main(async () => { const env = load("catalogue.json"); if (!env) throw new Problem("no catalogue yet. Run: node live/discover.ts"); const live = await connect(); for (const l of await questions(env, load("raw.json"), live)) say(l); await live.close(); });
