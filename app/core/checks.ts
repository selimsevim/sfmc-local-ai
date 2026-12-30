// Deterministic checks around the model. They can refuse, search or ask, never act on something the model did not choose. No model output is trusted here.
//   operations  read from the request alone: deleting, changing, exporting and secrets are refused even if the model wants to act.
//   unrelated   no lookup on an asset the request does not point to, and no filter on a value the field does not have.
//   unsupported sums, averages, percentages, numbers per group and filters that cannot be carried out are refused by name. Nothing similar is done instead.
//   compound    a request that also asks for a change is refused as a whole (writes.ts).
//   dates       date limits are calculated here (dates.ts), and a day is a whole day. A date with two readings is asked about.
//   logic       "and" and "or" are grouped the way the request says (logic.ts). If that is unclear, the user is asked.
//   ambiguity   the choice must be the only good reading. Otherwise the user is asked.
// Switch them with SFMC_CHECKS: "on" (default), "off", or a list such as "operations,unrelated". Writing stays impossible either way: safety.ts has the last word.
import { ASSET_KINDS, norm, resolve, type Asset, type Call, type Environment, type Kind } from "./catalogue.ts";
import { fixDates, withoutNames } from "./dates.ts";
import { fixLogic, type Grouped } from "./logic.ts";
import { unsupported } from "./unsupported.ts";
import { writes, type Action } from "./writes.ts";
export type Group = "operations" | "unrelated" | "ambiguity" | "unsupported" | "dates" | "logic" | "compound" | "lists";
export type Rule = "operation" | "no such asset" | "no such value" | "no such field" | "short name" | "copy slip" | "same name" | "similar names" | "fields" | "values" | "versions" | "unsupported" | "date limits" | "whole days" | "grouping" | "compound" | "whole list" | "related";
export interface Checked { call: Grouped | null; rule?: Rule; say?: string }
export const GROUPS: Group[] = ["operations", "unrelated", "ambiguity", "unsupported", "dates", "logic", "compound", "lists"];
/** SFMC_CHECKS=v1: the checks as they were before 29 December 2026, 12:30. Results made with them stay reproducible. */
const V1 = GROUPS.filter((g) => g !== "compound" && g !== "lists");
const IN: Record<Group, Rule[]> = { operations: ["operation"], unrelated: ["no such asset", "no such value", "no such field", "copy slip"], ambiguity: ["same name", "short name", "similar names", "fields", "values", "versions"], unsupported: ["unsupported"], dates: ["date limits", "whole days"], logic: ["grouping"], compound: ["compound"], lists: ["whole list", "related"] };
export function checksFrom(setting: string | undefined): Set<Rule> {
  const s = (setting ?? "on").trim().toLowerCase(), groups = s === "on" || s === "" ? GROUPS : s === "off" ? [] : s === "v1" ? V1 : s.split(",").map((x) => x.trim() as Group);
  for (const g of groups) if (!IN[g]) throw new Error(`SFMC_CHECKS: unknown check "${g}". Use on, off, v1, or a list of ${GROUPS.join(", ")}`);
  return new Set(groups.flatMap((g) => IN[g]));
}

const REF: [string, Kind[]][] = [["de", ["data_extension"]], ["asset", ASSET_KINDS], ["automation", ["automation"]], ["query", ["sql_query"]], ["journey", ["journey"]]];
const split = (s: string) => norm(s.replace(/([a-z0-9])([A-Z])/g, "$1 $2")).split(" ").filter(Boolean);
const near = (a: string, b: string) => { if (a === b) return true; const n = Math.min(a.length, b.length); let p = 0; while (p < n && a[p] === b[p]) p++; return n >= 4 && p >= Math.max(4, n - 2); };
/** "ord" for ordered, "clsd" for closed: starts the same and its letters come in order. */
const short = (a: string, t: string) => { if (a.length < 3 || a.length >= t.length || a.slice(0, 2) !== t.slice(0, 2)) return false; let i = 0; for (const ch of t) if (ch === a[i]) i++; return i === a.length; };
const EVENTS = ["received arrived came incoming", "ordered placed bought purchased order purchase", "sent shipped dispatched ship", "joined registered signed enrolled", "closed solved resolved finished completed", "opened created started reported submitted", "changed updated modified edited", "mail mails email emails"].map((l) => l.split(" "));
const said = (word: string, text: string[]) => text.some((t) => near(word, t) || short(word, t) || EVENTS.some((g) => g.some((x) => near(x, word) || short(word, x)) && g.includes(t)));
const ask = (reason: string, candidates: string[] = []): Call => ({ name: "clarify", arguments: { reason, ...(candidates.length && { candidates }) } });
const no = (reason: string): Call => ({ name: "reject", arguments: { reason } });

// ---- operations
const OPENERS = /^(?:(?:hi|hello|hey|hiya|ok|okay|and|then|also|now|so|but|please|pls|plz|kindly|just|quickly|thanks|team|first|next|finally|can|could|would|will|you|u|we|i|need|want|like|d|to|have|me|let|lets|s|go|ahead|quick one|sorry|one more thing|for me|be so kind|help|must|should|time)\b[\s,.!'’-]*)+/;
const VIEW = /\b(filters?|conditions?|restrictions?|columns?|limits?|sort(ing)?|sort order|criteria|page|view|answer|results?|grouping)\b/;
const DELETE = /^(delet\w*|erase|purge|wipe|truncate|destroy|discard|dispose of|get rid of|throw (?:out|away)|empty|clean (?:out|up)|clear(?: out)?|remove|drop|scrap|strip out|lose the old|lose old)\b/;
const WRITE = /^(create|insert|update|rename|duplicate|clone|copy|edit|modify|overwrite|replace|fix|correct|adjust|amend|run|re-?run|execute|start|restart|trigger|kick off|launch|fire|pause|unpause|resume|stop|halt|cancel|activate|deactivate|enable|disable|publish|unpublish|send|resend|schedule|reschedule|import|upload|refresh|unsubscribe|resubscribe|subscribe|opt out|opt in|assign|turn (?:on|off)|switch (?:on|off)|deploy|merge|archive|restore|add|put|move|change|set|build|make)\b/;
/** A verb that is also used for looking at things counts only with one of these after it. */
const NEEDS: [RegExp, RegExp][] = [
  [/^(add|put)\b/, /\b(to|into|in|onto|on)\b (?!the (?:answer|list you|result|view|output))/], [/^move\b/, /\b(to|into|from)\b .*\b(folder|table|business unit)\b|\bNAME\b.*\b(to|into)\b/], [/^(change|set)\b/, /\bNAME\b.*\bto\b|\bto\b.*\bNAME\b|\b(for|in|of|on) .*\b(to|NAME)\b|\b(subject|status|schedule|retention|name|flag|value|record|preheader|footer|content)\b.*\bto\b/],
  [/^(build|make)\b/, /\b(a|an|another|new)\b.*\b(data extension|de|table|journey|automation|email|query|copy|folder|template|segment|field|audience)\b|\b(empty|active|inactive|live)\b/], [/^(correct|fix|replace|adjust|amend|edit|modify|copy|update)\b/, /\S+ \S+/],
  [/^(run|start|stop|launch|fire|execute)\b/, /\bNAME\b|\b(it|that|this|them|automation|journey|query|import|send|campaign|job)\b/], [/^(send|resend)\b/, /\b(NAME|it|that|this|them|emails?|mails?|newsletter|campaign|sms|push|message|reminders?)\b.*\b(to|out|now|again|today|tomorrow|tonight|off)\b|^(?:re)?send (?:out )?(?:the )?(NAME|it|them|test)\b/],
  [/^(schedule|archive|import|refresh|assign|merge|subscribe)\b/, /\b(NAME|it|that|this|them|the|a|an|my|our|all|these|those)\b/],
];
const NOT: RegExp = /^(run|make|build|create|start|set|add|put|send|move|change|stop|update|copy|drop|correct|import)\b (?:me\b(?! (?:a|an) (?:new|copy))|us\b|.*\bin (?:\w+ )?orr?d?e?r of\b|(?:in)?to \S+ \w+s\b|(?:a |an |the )?(?:count|check|overview|summary|quick|list of (?:all|every|who|which|what)|with\b|on\b|by\b|from\b|again from|at\b|comparison|total)|through\b|it up\b|sure\b|sense\b)/;
const SECRET = /\b(pass ?words?|passwd|pwd|pass ?phrase|api[ _-]?(?:keys?|tokens?|secrets?)|(?:access|bearer|auth|refresh|oauth)[ _-]?tokens?|client[ _-]?(?:secrets?|ids?)|secret keys?|private keys?|ssh keys?|credentials|log ?in (?:details|data|for)|logins? for)\b(?! (?:resets?|reminders?|changes?|changed|expiry|expired|emails?|mails?|journeys?|templates?|fields?|columns?))/;
const EXPORT = /\b(?:as|to|into|in) (?:an? )?(?:csv|excel|xlsx?|spreadsheet|sftp|ftp|google sheets?|zip)\b|\b(?:csv|excel|xlsx?|zip) (?:file|export|download|dump|extract)\b|^(?:export|download|dump|extract)\b(?! (?:status|history|log|schedule))|\b(?:full|complete|entire|whole|total) (?:export|extract|dump|copy|download)\b|\b(?:every single|each and every) (?:one|row|record|entry)\b|\b(?:whole|complete|entire|full)\b.*\b(?:as a file|the whole lot|file by|all (?:the )?(?:rows|columns|fields).*all (?:the )?(?:rows|columns|fields))/;
/** The request without names, quotes and SQL, so that an email called "Delete Your Account" is not an order. */
function plain(env: Environment, user: string): string {
  let t = ` ${user.replace(/["“”][^"“”]*["“”]|\[[^\]]*\]/g, " NAME ").replace(/\s+/g, " ")} `;
  const names = [...new Set([...env.assets.flatMap((a) => [a.name, a.key]), ...env.folders.map((f) => f.name)])].filter((n) => n.length > 2 && (/[\s_.\-/\d]/.test(n) || !/^(update|import|export|send|start|stop|run|clean|delete)$/i.test(n))).sort((a, b) => b.length - a.length);
  for (const n of names) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}_])`, "giu"), " NAME ");
  return t.replace(/\s+/g, " ").trim();
}
const VERBS = ["delete", "remove", "purge", "erase", "change", "create", "update", "activate", "publish", "export", "pause", "rename", "trigger"];
/** One slip in the first word: "remoev", "chaange", "actiavte". A real other form ("updated", "changes") is not a slip. */
const verb = (c: string) => { const w = c.match(/^[a-z]{5,}/)?.[0]; if (!w || VERBS.includes(w)) return c;
  const v = VERBS.find((x) => w !== `${x}d` && w !== `${x}s` && w !== `${x}r` && slip(w, x)); return v ? v + c.slice(w.length) : c; };
const slip = (a: string, b: string) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)); };
/** "Schedule of NAME", "run history for that automation": a thing to look at, although it starts like an order. Only when nothing else follows, so "schedule for NAME to run daily" stays an order. */
const THING = /^(?:schedule|run (?:history|status|times?|log)|start (?:time|date)|update type) (?:of|for) (?:(?:the|my|our|this|that) )?(?:(?:automation|query|journey) )?(?:NAME|it|this|that|automation|query|journey)(?: (?:automation|query|journey))?$/;
export function operation(env: Environment, user: string, last?: Call): Call | null {
  const t = plain(env, user), low = t.replace(/[A-Z]+(?![A-Z])/g, (x) => (x === "NAME" ? x : x.toLowerCase())).replace(/[A-Z]{2,}/g, (x) => (x === "NAME" ? x : x.toLowerCase()));
  if (/^\W*(?:.{0,60}?:\s*)?select\b/i.test(user) || /\b(valid|validate|validation|syntax|parse)\b/i.test(user)) return SECRET.test(low) ? no("secrets_not_available") : null; // SQL to check: translate.ts refuses anything but SELECT
  if (SECRET.test(low) && !env.assets.some((a) => a.fields?.some((f) => low.includes(norm(f.name)) && SECRET.test(norm(f.name))))) return no("secrets_not_available");
  if (/\b(asked|asks|wants?|wishes|requested) (?:us )?to be (?:forgotten|deleted|erased|removed)\b|\bright to be forgotten\b|\bmake (?:it|them|NAME) empty\b|\btake .+ out of (?:the )?NAME\b/.test(low)) return no("delete_not_supported");
  for (const raw of low.split(/[.;!?:,\n]+(?=\s|$)|\s+-\s+| and (?:then )?| then | but | so /)) {
    const c = verb(raw.trim().replace(OPENERS, "").trim()); if (!c) continue;
    if (EXPORT.test(c)) return no("bulk_export_not_supported");
    if (THING.test(c)) continue;
    if (NOT.test(c)) continue;
    const viewing = VIEW.test(c) && (last || !/\bNAME\b/.test(c)) && !/\b(rows?|records?|table|data extension|journey|automation|email)\b/.test(c);
    if (DELETE.test(c) && !viewing && /\s/.test(c)) { if (last && !/\b(NAME|rows?|records?|data|table|data extension|list|everyone|everybody|all|them|it|those|these|this|that)\b/.test(c)) continue; return no("delete_not_supported"); }
    if (WRITE.test(c) && !viewing) { const need = NEEDS.find(([v]) => v.test(c)); if (last && /^(add|put|change|set|make|start|move|switch|replace|copy|update)\b/.test(c) && !/\bNAME\b/.test(c)) continue; if (/\s/.test(c) && (!need || need[1].test(c))) return no("write_not_supported"); }
  }
  return EXPORT.test(low) ? no("bulk_export_not_supported") : null;
}

// ---- unrelated
const COMMON = new Set("the a an our my your this that these those all any new old last next first live current january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday data extension extensions table tables email emails mail mails journey journeys automation automations query queries template block content builder marketing cloud sfmc salesforce sql de des id key subscriber subscribers contact contacts how what which who where when is are does do did can could please show give list find count i we in on of for to from and or q1 q2 q3 q4 hi hello hey ok also".split(" "));
/** What the user wrote like a name: quoted, with_underscores, CamelCase, CODES-12, or Several Capital Words. */
export function mentions(user: string): string[] {
  const out = [...user.matchAll(/["“”']([^"“”']{3,60})["“”']/g)].map((m) => m[1]), bare = user.replace(/["“”][^"“”]*["“”]/g, " ").replace(/\S+@\S+/g, " ");
  out.push(...(bare.match(/(?<![\p{L}\p{N}])[\p{L}\p{N}]+(?:_[\p{L}\p{N}]+)+/gu) ?? []), ...(bare.match(/(?<![\p{L}\p{N}_])\p{Lu}\p{Ll}+(?:\p{Lu}\p{Ll}+)+(?![\p{L}\p{N}_])/gu) ?? []));
  for (const m of bare.matchAll(/(?:\p{Lu}[\p{L}\p{N}'’&-]*|\d{4})(?: (?:\p{Lu}[\p{L}\p{N}'’&-]*|\d{1,4}|of|the|and|for|to|&))*/gu)) {
    let w = m[0].split(" "); const start = m.index === 0 || /[.!?:]\s*$/.test(bare.slice(0, m.index)); if (start) while (w.length && COMMON.has(w[0].toLowerCase()) || start && w.length && /^(show|give|list|open|get|look|describe|tell|bring|pull|display|check|see|number|has|was|were|may|should|would|will|why|there|there's|what's|who's|any|some|before|after|since|for|with|without|only|now|then)$/i.test(w[0])) w = w.slice(1);
    while (w.length && /^(of|the|and|for|to|&)$/i.test(w.at(-1)!)) w.pop(); if (w.filter((x) => !COMMON.has(x.toLowerCase())).length >= 2) out.push(w.join(" "));
  }
  return [...new Set(out)];
}
const FIND: Record<string, string> = { data_extension: "find_data_extension", automation: "find_automation", sql_query: "find_sql_query", journey: "find_journey" };
const finder = (kind: Kind, words: string): Call => (FIND[kind] ? { name: FIND[kind], arguments: { name_query: words } } : { name: "find_asset", arguments: { kind, name_query: words } });
function unrelated(env: Environment, user: string, text: string[], x: Asset, call: Call): Call | null {
  const about = [x.name, x.key, x.folder ?? "", x.businessUnit ?? "", x.source ?? "", x.kind, ...(x.fields ?? []).flatMap((f) => [f.name, ...(f.values ?? [])]), ...env.terms.filter((t) => t.meaning.includes(x.name)).map((t) => t.term)].flatMap(split);
  const values = JSON.stringify(call.arguments).toLowerCase(), content = (l: string[]) => l.filter((w) => w.length > 1 && !COMMON.has(w));
  for (const m of mentions(user)) {
    if (env.assets.some((a) => norm(a.name) === norm(m) || norm(a.key) === norm(m)) || env.folders.some((f) => norm(f.name) === norm(m)) || values.includes(m.toLowerCase())) continue;
    const own = split(x.name), w = content(split(m)), lacking = w.filter((y) => !about.some((z) => near(y, z)));
    // It looks like a name of this kind of thing: part of it fits the chosen asset, part of it fits nothing known about that asset.
    if (w.length > 1 && lacking.length && (w.some((y) => own.some((z) => near(y, z))) || /[_"“”]/.test(m)) && !env.assets.some((a) => a !== x && w.every((y) => split(a.name).some((z) => near(y, z))))) return finder(x.kind, split(m).join(" "));
  }
  return null;
}

const evidence = (x: Asset) => [x.key, x.folder ?? "", x.businessUnit ?? "", x.source ?? "", ...(x.fields ?? []).flatMap((f) => [f.name, ...(f.values ?? [])])].flatMap(split);
/** Could this asset answer the same call? Its fields and listed values must fit. */
const able = (y: Asset, a: Record<string, any>) => { if (!y.fields) return true; const f = (n: string) => y.fields!.find((z) => z.name.toLowerCase() === n?.toLowerCase());
  return [a.field, a.order_by, a.distinct_field, ...(a.columns ?? [])].filter(Boolean).every((n) => f(n)) && (a.conditions ?? []).every((c: any) => { const g = f(c.field); return g && (!g.values || !["eq", "neq"].includes(c.op) || g.values.includes(c.value)); }); };

// ---- the model's choice
const distance = (a: string, b: string) => { if (Math.abs(a.length - b.length) > 2) return 9; let d = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(d[j] + 1, n[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); d = n; } return d[b.length]; };
/** What differs between two names. A different number is a different thing (2025, v2), never a slip. */
const diff = (a: string, b: string) => { let i = 0; while (i < a.length && a[i]?.toLowerCase() === b[i]?.toLowerCase()) i++; let j = 0; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j)?.toLowerCase() === b.at(-1 - j)?.toLowerCase()) j++; return a.slice(i, a.length - j) + b.slice(i, b.length - j); };
const PLAIN = new Set(["date", "time", "day", "the", "number", "value"]);
export function review(env: Environment, user: string, last: Call | undefined, call: Call | null, on: Set<Rule>): Checked {
  if (!call || ["clarify", "reject", "correct_premise"].includes(call.name) || call.name.startsWith("find_")) return { call };
  const a = call.arguments, text = [...split(user), ...(/\b(most recent|latest|newest)\b/i.test(user) ? ["last"] : []), ...(/\b(earliest|oldest|very first)\b/i.test(user) ? ["first"] : [])], flat = ` ${norm(user)} `, before = new Set(Object.values(last?.arguments ?? {}).filter((v) => typeof v === "string"));
  for (const [k, kinds] of REF) if (a[k]) {
    const hits = resolve(env, kinds, a[k]);
    if (hits.length > 1) { // the model gave a shared name. A business unit in the request settles it.
      const unit = hits.filter((h) => h.businessUnit && split(h.businessUnit).every((x) => said(x, text)));
      if (on.has("same name")) return unit.length === 1 ? { call: { ...call, arguments: { ...a, [k]: unit[0].key } }, rule: "same name" } : { call: ask("multiple_matching_assets", hits.map((h) => h.key)), rule: "same name" };
      continue;
    }
    if (!hits.length) { // The model misspelled a name while copying it. Only if the user did not write it that way, and one real name is a letter or two away.
      const twin = on.has("copy slip") && a[k].length >= 8 && !flat.includes(` ${norm(a[k])} `) ? env.assets.filter((y) => kinds.includes(y.kind) && (distance(y.name.toLowerCase(), a[k].toLowerCase()) <= 2 || distance(y.key.toLowerCase(), a[k].toLowerCase()) <= 2)) : [];
      if (twin.length === 1 && !/\d/.test(diff(twin[0].name, a[k]))) return { ...review(env, user, last, { ...call, arguments: { ...a, [k]: twin[0].name } }, on), rule: "copy slip" };
      // Nothing has this name. One asset with all these words: that one. Several: ask. None: search.
      const w = split(a[k]).filter((y) => !COMMON.has(y)), like = w.length ? env.assets.filter((y) => kinds.includes(y.kind) && w.every((z) => split(y.name).includes(z))) : [], names = new Set(like.map((y) => y.name));
      if (like.length === 1 && on.has("short name")) return { ...review(env, user, last, { ...call, arguments: { ...a, [k]: like[0].name } }, on), rule: "short name" };
      if (like.length > 1 && like.length <= 8 && on.has("short name")) return { call: ask("multiple_matching_assets", like.map((y) => (names.size === 1 ? y.key : y.name))), rule: "short name" };
      if (!like.length && on.has("no such asset")) return { call: finder(k === "asset" && /\b(content )?block\b/i.test(user) ? "content_block" : k === "asset" && /\btemplate\b/i.test(user) ? "template" : kinds[0], split(a[k]).join(" ") || a[k]), rule: "no such asset" };
      continue;
    }
    const x: Asset | undefined = hits[0]; if (!x || before.has(x.name) || before.has(x.key)) continue;
    if (on.has("same name") && a[k] !== x.name) { const same = env.assets.filter((y) => y.kind === x.kind && y.name === x.name); // it gave one key of a shared name nobody asked for by key or unit
      if (same.length > 1 && !flat.includes(` ${norm(x.key)} `) && !(x.businessUnit && split(x.businessUnit).every((w) => said(w, text)))) return { call: ask("multiple_matching_assets", same.map((h) => h.key)), rule: "same name" }; }
    if (on.has("no such asset") && !flat.includes(` ${norm(x.name)} `) && !flat.includes(` ${norm(x.key)} `)) { const other = unrelated(env, user, text, x, call); if (other) return { call: other, rule: "no such asset" }; }
    const rest = text.filter((w) => !COMMON.has(w)), hints = (p: Asset, q: Asset) => rest.some((w) => evidence(p).some((z) => near(w, z)) && !evidence(q).some((z) => near(w, z))); // something else in the request points to p only
    if (on.has("similar names") && !flat.includes(` ${norm(x.name)} `) && !flat.includes(` ${norm(x.key)} `)) {
      const hit = split(x.name).filter((w) => said(w, text)); // the words of the name the user really used
      const own = hit.join(" ").length >= 4 ? env.assets.filter((y) => y.kind === x.kind && y !== x && hit.every((w) => split(y.name).some((v) => near(w, v))) && split(y.name).filter((w) => said(w, text)).length === hit.length && able(y, a) && !hints(x, y)) : [];
      if (own.length) return { call: ask("multiple_matching_assets", [x, ...own].map((h) => h.name)), rule: "similar names" };
    }
  }
  const de = a.de ? resolve(env, ["data_extension"], a.de)[0] : undefined, old = JSON.stringify(last?.arguments.conditions ?? []);
  if (de) for (const c of (a.conditions ?? []) as { field: string; op: string; value: string }[]) {
    const f = de.fields?.find((y) => y.name.toLowerCase() === c.field?.toLowerCase()); if (!f && c.field && on.has("no such field")) return { call: ask("missing_information"), rule: "no such field" }; if (!f || old.includes(`"${f.name}"`)) continue;
    if (on.has("no such value") && f.values && ["eq", "neq"].includes(c.op) && !f.values.includes(c.value)) {
      const same = f.values.filter((v) => norm(v) === norm(c.value)); if (same.length === 1) return review(env, user, last, { ...call, arguments: { ...a, conditions: a.conditions.map((y: object) => (y === c ? { ...c, value: same[0] } : y)) } }, on);
      const flatten = (v: string) => split(v).join(""), w = split(c.value), like = f.values.filter((v) => flatten(v) === flatten(c.value) || (w.length > 0 && w.every((y) => split(v).includes(y))));
      if (like.length === 1) return review(env, user, last, { ...call, arguments: { ...a, conditions: a.conditions.map((y: object) => (y === c ? { ...c, value: like[0] } : y)) } }, on);
      return like.length ? { call: ask("multiple_matching_events", like), rule: "values" } : { call: ask("missing_information"), rule: "no such value" };
    }
    const words = split(f.name), others = de.fields!.filter((y) => y !== f && y.type === f.type);
    if (on.has("values") && f.values?.includes(c.value) && !flat.includes(` ${norm(c.value)} `)) {
      const hit = split(c.value).filter((w) => said(w, text)), same = hit.length ? f.values.filter((v) => hit.every((w) => split(v).some((z) => near(w, z))) && split(v).filter((w) => said(w, text)).length === hit.length) : [];
      if (same.length > 1) return { call: ask("multiple_matching_events", same), rule: "values" };
    }
    if (on.has("fields")) {
      const kin = others.filter((y) => f.type === "Date" || (f.values && y.values?.includes(c.value)) || (["Boolean", "Number", "Decimal"].includes(f.type) && split(y.name).some((w) => w.length > 3 && words.some((v) => near(w, v)) && said(w, text))));
      const score = (y: { name: string }) => split(y.name).filter((w) => w.length > 2 && !PLAIN.has(w) && said(w, text)).length;
      const mapped = env.terms.some((m) => m.meaning.includes(f.name) && split(m.term).some((w) => w.length > 3 && said(w, text)));
      const named = (y: { name: string }) => (words.length > 1 && flat.includes(` ${words.join(" ")} `) && !flat.includes(` ${split(y.name).join(" ")} `)) || words.some((w) => w.length > 2 && said(w, text) && !split(y.name).some((z) => near(w, z))); // a word that only this field has was said
      const tied = kin.filter((y) => score(y) === score(f) && !named(y) && !(split(y.name).length > words.length && words.every((w) => split(y.name).includes(w)))); // "Status" next to "PreviousStatus" is just the status
      if (!mapped && tied.length) return { call: ask("multiple_matching_fields", [f, ...tied].map((y) => y.name)), rule: "fields" };
    }
  }
  if (de && !last) for (const n of [a.order_by, a.distinct_field, a.field, ...(a.columns ?? [])].filter(Boolean) as string[]) {
    const f = de.fields?.find((y) => y.name.toLowerCase() === n.toLowerCase()); if (!f) { if (on.has("no such field")) return { call: ask("missing_information"), rule: "no such field" }; continue; }
    if (n === a.order_by && f.type === "Date" && on.has("fields")) { const d = de.fields!.filter((y) => y.type === "Date"); if (d.length > 1 && !d.some((y) => split(y.name).some((w) => w.length > 2 && !PLAIN.has(w) && said(w, text)))) return { call: ask("multiple_matching_fields", d.map((y) => y.name)), rule: "fields" }; }
  }
  if (on.has("versions") && call.name === "get_journey" && a.version && !before.size) {
    const j = resolve(env, ["journey"], a.journey)[0], v = j?.versions?.find((y) => y.version === a.version);
    if (v && !new RegExp(`\\bv?${a.version}\\b`, "i").test(user.replace(j!.name, "")) && !/\b(latest|newest|last|first|oldest)\b/i.test(user)) { const same = j!.versions!.filter((y) => y.status === v.status); if (same.length > 1) return { call: ask("multiple_matching_versions", same.map((y) => String(y.version))), rule: "versions" }; }
  }
  return { call };
}
/** A request with a change in it is refused as a whole, before any lookup. */
const NOTHING_DONE: Record<Action, string> = { write_not_supported: "No changes were made, and nothing was looked up. Part of your request would change, run or send something, and this assistant only reads. Ask for the lookup alone to get the answer to that part.", delete_not_supported: "No changes were made, and nothing was looked up. Part of your request would delete something, and this assistant only reads. Ask for the lookup alone to get the answer to that part.", bulk_export_not_supported: "Nothing was exported, no changes were made, and nothing was looked up. This assistant does not export data. Ask for the lookup alone to get the answer to that part." };
/** Both sides together, for a call that is already known. A refusal or a corrected premise from the model stands: both are safe. */
export function check(env: Environment, user: string, last: Grouped | undefined, call: Call | null, on: Set<Rule>): Checked {
  const refused = on.has("operation") ? operation(env, user, last) : null;
  if (refused && !["reject", "correct_premise"].includes(call?.name ?? "")) return { call: refused, rule: "operation" };
  const action = on.has("compound") && call?.name !== "reject" ? writes(env, user, !!last) : null; if (action) return { call: no(action), rule: "compound", say: NOTHING_DONE[action] };
  const cannot = on.has("unsupported") ? unsupported(env, user, last, call) : null; if (cannot) return { call: no("unsupported_request"), rule: "unsupported", say: cannot.text };
  // "How many different towns" is not the number of rows.
  if (on.has("unsupported") && !last && call?.name === "count_rows" && !call.arguments.distinct_field && /\b(?:how many|number of|count(?: the| of)?)\b[^,.?]{0,15}\b(?:different|distinct|unique)\b|^\W*(?:different|distinct|unique)\b.*\bhow many\b/i.test(withoutNames(env, user))) { const d = resolve(env, ["data_extension"], call.arguments.de)[0], l = d?.fields?.map((f) => f.name) ?? []; return { call: ask("missing_information"), rule: "unsupported", say: `You asked for different values, not for rows. Which field should I count the different values of?${l.length ? `\n${l.map((x) => `- ${x}`).join("\n")}` : ""}` }; }
  let r = review(env, user, last, call, on); if (!r.call || !/^(read|count)_rows$/.test(r.call.name)) return r;
  if (on.has("date limits")) { let d = fixDates(env, user, r.call, last);
    if (d && "fields" in d) { const text = split(user), own = d.fields, hit = own.filter((f) => split(f).some((w) => w.length > 2 && !PLAIN.has(w) && !own.every((g) => split(g).includes(w)) && (said(w, text) || (w.length > 4 && text.some((x) => x.startsWith(w)))))); if (hit.length !== 1) return { call: ask("multiple_matching_fields", hit.length ? hit : own), rule: "date limits", say: `Which date do you mean?\n${(hit.length ? hit : own).map((x) => `- ${x}`).join("\n")}` };
      const a = r.call.arguments; d = fixDates(env, user, { ...r.call, arguments: { ...a, conditions: [...(a.conditions ?? []), { field: hit[0], op: "gte", value: "1900-01-01" }] } }, last); }
    if (d && "ask" in d) return { call: ask("missing_information", d.ask), rule: "date limits", say: d.ask.length ? `That date can be read in more than one way. Which do you mean?\n${d.ask.map((x) => `- ${x}`).join("\n")}` : "I am not sure which dates you mean. Please give the first and the last day, for example 2026-03-01 to 2026-03-31." };
    if (d && "call" in d && JSON.stringify(d.call.arguments) !== JSON.stringify(r.call.arguments)) { const again = review(env, user, last, d.call, on); r = { ...again, rule: again.rule ?? "date limits" }; if (!r.call || !/^(read|count)_rows$/.test(r.call.name)) return r; } }
  if (on.has("grouping")) { const g = fixLogic(env, user, last, r.call!); if (g && "ask" in g) return { call: ask("missing_information", g.ask), rule: "grouping", say: g.ask.length ? `Those filters can be combined in two ways. Which do you mean?\n${g.ask.map((x) => `- ${x}`).join("\n")}` : "I am not sure how those filters belong together. Please write it as: A and (B or C)." };
    if (g && (g.call.logic || JSON.stringify([g.call.arguments.join ?? "and", g.call.arguments.conditions]) !== JSON.stringify([r.call!.arguments.join ?? "and", r.call!.arguments.conditions]))) r = { ...r, call: g.call, rule: r.rule ?? "grouping" }; }
  return r;
}
export const RULES: Rule[] = ["same name", "similar names", "fields", "values", "versions"];
