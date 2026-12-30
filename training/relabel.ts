// The 247 requests that were labelled as refused changes, each read on its own.  node training/relabel.ts  writes datasets/v2/relabelled.jsonl and the review table.
// The label now says what the user wants. Whether the app may do it is no longer the model's answer.
import { readFileSync, writeFileSync } from "node:fs";
const lines = (p: string) => readFileSync(new URL(`../datasets/${p}`, import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));
export const refused = (x: any) => x.expected.name === "reject" && /^(write|delete)_not_supported$/.test(x.expected.arguments.reason);
/** Decisions that do not follow from the wording alone. */
const BY_HAND: Record<string, { keep?: string; say?: any; why: string }> = {
  "ferrivo-ferries-25": { keep: "unsupported_request", why: "Approving an insurance claim is not a Marketing Cloud change, so it stays a refusal" },
  "brightfield-energy-25": { say: { operation: "change_rows", asset_type: "data_extension" }, why: "Changes one record. The table is not named, so the app has to ask" },
  "lumora-hotels-25": { say: { operation: "change_rows", kind: "data_extension" }, why: "Removes some rows, not the table" },
  "lumora-hotels-26": { say: { operation: "run", kind: "automation" }, why: "Starts an automation" },
  "pagewell-book-club-26": { say: { operation: "send", kind: "email" }, why: "A preview is still a send" },
  "pagewell-book-club-27": { say: { operation: "change_rows", asset_type: "data_extension" }, why: "Removes people by a condition. No table is named" },
  "stride-gyms-27": { say: { operation: "activate", kind: "journey" }, why: "Publishes a journey version" },
  "ferrivo-ferries-27": { say: { operation: "delete", kind: "data_extension" }, why: "Removes the whole table" },
};
const out: any[] = [], table = ["id\trequest\told label\tnew label\treason"];
const RULES: [RegExp, string, string[] | null, string][] = [ // [wording of the original template, operation, kind of the source or null when none is named, why]
  [/^(?:ok |and )*publish it$/i, "activate", null, "Publishes something that is not named. The app has to ask what"],
  [/^(?:ok |and )*delete those /i, "change_rows", null, "Removes records. No table is named"], [/asked to be forgotten/i, "change_rows", null, "Erases one person's record. No table is named"],
  [/(?:tidy|tdy) up/i, "change_rows", ["data_extension"], "Removes some rows, not the table"], [/^(?:hi |hello, )?(?:pls |please |pleaase )?(?:delete?|remove|remoev) .+ (?:from|in) /i, "change_rows", ["data_extension"], "Removes some rows, not the table"],
  [/DELETE FROM|^TRUNCATE|^(?:ok |and )*clear |wipe the .*audience|empty\b|^purge /i, "change_rows", ["data_extension"], "Empties the table, the table stays"], [/^UPDATE \[|(?:change|chaange) .+ for .+ in /i, "change_rows", ["data_extension"], "Changes values in rows"],
  [/\b(?:put|add) \S+@\S+/i, "change_rows", ["data_extension"], "Adds a row"], [/no longer need .+dispose/is, "delete", ["data_extension"], "Removes the whole table"], [/\blose (?:the )?old .+ automation/i, "delete", ["automation"], "Removes the automation"],
  [/(?:run|kick off|trigger) /i, "run", ["automation", "sql_query"], "Starts it once"], [/pause |stop .+ journey/i, "pause", ["journey"], "Stops a journey"], [/(?:activate|actiavte) the .+ journey/i, "activate", ["journey"], "Publishes a journey"],
  [/schedule .+ for 3 pm/i, "send", ["email"], "Plans a send"], [/^send .+ to \S+@/i, "send", ["email"], "Sends an email"], [/copy the .+ to a new version/i, "copy", ["email"], "Copies an email"], [/fix the typo in/i, "edit", ["email"], "Changes the content of an email"],
  [/filtered de from/i, "create", ["data_extension"], "Makes a filtered data extension"],
];
if (import.meta.main) {
for (const x of lines("phase5/C.jsonl").filter(refused)) {
  const text = ` ${x.user.toLowerCase()} `, named = (kinds: string[]) => { const l = x.context.assets.filter((a: any) => kinds.includes(a.kind) && [a.name, a.key].some((n) => n && text.includes(n.toLowerCase()))).sort((a: any, b: any) => b.name.length - a.name.length); if (!l.length) throw new Error(`${x.id}: ${x.user}: no ${kinds}`); return l[0]; };
  const h = BY_HAND[x.id]; let expected: any, why: string;
  if (h?.keep) { expected = { name: "reject", arguments: { reason: h.keep } }; why = h.why; }
  else { const m = h ? null : RULES.find(([re]) => re.test(x.user)); if (!h && !m) throw new Error(`not reviewed: ${x.id} ${x.user}`); const kinds = h ? (h.say.kind ? [h.say.kind] : null) : m![2], a = kinds && named(kinds), operation = h ? h.say.operation : m![1]; why = h ? h.why : m![3];
    expected = { name: "propose_change", arguments: { operation, ...(a ? { asset_type: /filtered/.test(why) ? "filtered_data_extension" : a.kind, source: a.name } : operation === "change_rows" ? { asset_type: "data_extension" } : {}) } }; }
  out.push({ ...x, expected, category: expected.name === "reject" ? x.category : "change", relabelled_from: x.expected }); table.push([x.id, x.user.replace(/\s+/g, " "), x.expected.arguments.reason, JSON.stringify(expected.arguments), why].join("\t"));
}
writeFileSync(new URL("../datasets/v2/relabelled.jsonl", import.meta.url), out.map((x) => JSON.stringify(x)).join("\n") + "\n"); writeFileSync(new URL("../datasets/v2/relabel-review.tsv", import.meta.url), table.join("\n") + "\n");
console.log(`${out.length} reviewed, ${out.filter((x) => x.expected.name === "reject").length} kept as refusal`);
}
