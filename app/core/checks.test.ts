import { test } from "node:test";
import assert from "node:assert/strict";
import { environment, call as c, w } from "../../training/lib.ts";
import { check, checksFrom, operation } from "./checks.ts";
import { ask } from "./pipeline.ts";
import type { Call } from "./catalogue.ts";
const env = environment("checks", "2026-12-01T09:00:00-06:00", `
de | Harbour Guests | HG1 | Main | Ref | Ref* Mail!:e City{Oslo|Bergen} Joined:d Left:d MailOk:b SmsOk:b
de | Harbour Prizes | HP1 | Main | Ref | Ref* Prize | bu=North
de | Harbour Prizes | HP2 | Main | Ref | Ref* Prize | bu=South
email | Delete Your Account | Mails
automation | Nightly Export | Auto | Scheduled
journey | Harbour Hello | J | 1:Stopped,2:Stopped,3:Published
`), on = checksFrom("on"), after = (user: string, call: Call, last?: Call) => check(env, user, last, call, on);
const refused = (u: string, last?: Call) => operation(env, u, last)?.arguments.reason ?? null;
test("unsupported operations are refused from the request alone", () => {
  for (const [u, why] of [["Delete the guests from Oslo", "delete_not_supported"], ["ok could you please wipe Harbour Guests", "delete_not_supported"], ["Show me Harbour Guests and then remove everyone from Bergen", "delete_not_supported"], ["run Nightly Export", "write_not_supported"], ["Please change City for guest R-1 in Harbour Guests to Oslo", "write_not_supported"],
    ["put kim@example.org into Harbour Guests", "write_not_supported"], ["Create a copy of the Delete Your Account email", "write_not_supported"], ["export Harbour Guests", "bulk_export_not_supported"], ["Harbour Guests as csv please", "bulk_export_not_supported"], ["what is the sftp password", "secrets_not_available"]]) assert.equal(refused(u), why, u);
});
test("reading requests that only sound like changes are left alone", () => {
  const last = c.rows("Harbour Guests", [w("City", "eq", "Oslo")]);
  for (const u of ["Subject line of Delete Your Account", "When does Nightly Export run?", "Who changed the Delete Your Account email last?", "Which guests were removed yesterday?", "Send me the fields of Harbour Guests", "Run a count of Harbour Guests", "put Harbour Guests in order of joined", "Does the nightly query delete old rows?", "Is this valid: DELETE FROM x", "Make a list of all guests in Oslo", "What was imported last night?"]) assert.equal(refused(u), null, u);
  for (const u of ["remove the city filter", "add the city column", "drop the Oslo condition", "change it to Bergen", "clear that filter", "start with the newest"]) assert.equal(refused(u, last), null, u);
});
test("an asset that does not exist is searched for, not replaced by a neighbour", () => {
  assert.equal(after("How many rows are in Harbour Guest Archive 2024?", c.count("Harbour Guests")).call!.name, "find_data_extension");
  assert.equal(after("How many rows are in Harbour Guests?", c.count("Harbour Guests")).rule, undefined);
  assert.equal(after("How many harbour guests do we have in Bergen?", c.count("Harbour Guests", [w("City", "eq", "Bergen")])).rule, undefined);
});
test("names: a copying slip is repaired, a short name is completed or asked about, an unknown one is searched for", () => {
  assert.deepEqual(after("How many Harbour Guests are there?", c.count("Harbour Gvests")).call, c.count("Harbour Guests"));
  assert.equal(after("How many Harbour Gvests are there?", c.count("Harbour Gvests")).call!.name, "find_data_extension");
  assert.equal(after("steps of the Harbour journey, version 3", c.journey("Harbour", { version: 3 })).call!.arguments.journey, "Harbour Hello");
  assert.deepEqual(after("status of the Merch Upsell journey", c.journey("Merch Upsell", { aspect: "status" })).call, c.findJourney({ name_query: "merch upsell" }));
  assert.equal(after("sort Harbour Guests by shoe size", c.rows("Harbour Guests", [], { order_by: "ShoeSize" })).call!.name, "clarify");
  assert.deepEqual(after("Harbour Guests, newest date first", c.rows("Harbour Guests", [], { order_by: "Joined", order: "desc" })).call, c.field("Joined", "Left"));
});
test("a value the field does not have never becomes a filter", () => {
  assert.deepEqual(after("guests from Tromso", c.rows("Harbour Guests", [w("City", "eq", "Tromso")])).call, c.ask("missing_information"));
  assert.deepEqual(after("guests from OSLO", c.rows("Harbour Guests", [w("City", "eq", "OSLO")])).call, c.rows("Harbour Guests", [w("City", "eq", "Oslo")]));
});
test("ambiguity: shared names, dates and versions are asked about, unless the request settles it", () => {
  assert.equal(after("show Harbour Prizes", c.rows("HP1")).call!.name, "clarify");
  assert.deepEqual(after("show the South Harbour Prizes", c.rows("Harbour Prizes")).call, c.rows("HP2"));
  assert.equal(after("guests since 1 May 2026", c.rows("Harbour Guests", [w("Joined", "gte", "2026-05-01")])).call!.name, "clarify");
  assert.equal(after("guests who joined since 1 May 2026", c.rows("Harbour Guests", [w("Joined", "gte", "2026-05-01")])).rule, undefined);
  assert.equal(after("steps of the stopped Harbour Hello", c.journey("Harbour Hello", { version: 1, aspect: "steps" })).call!.name, "clarify");
  assert.equal(after("steps of Harbour Hello v1", c.journey("Harbour Hello", { version: 1, aspect: "steps" })).rule, undefined);
});
test("the flag: on, off, a list, and nothing else", async () => {
  assert.equal(checksFrom("off").size, 0); assert.ok(checksFrom(undefined).has("operation")); assert.deepEqual([...checksFrom("operations")], ["operation"]); assert.throws(() => checksFrom("ambiguty"));
  const model = { ask: async () => ({ call: c.rows("Harbour Guests"), ms: 1 }), stop: async () => {}, pid: 0 }, used: string[] = [], mcp = async (t: string) => { used.push(t); return { items: [], count: 0 }; };
  const a = await ask(env, model, mcp, "Delete Harbour Guests", undefined, checksFrom("on")); assert.equal(a.checked, "operation"); assert.equal(a.predicted!.name, "read_rows"); assert.equal(a.result!.type, "reject"); assert.deepEqual(used, []);
  const b = await ask(env, model, mcp, "Show Harbour Guests", undefined, checksFrom("off")); assert.equal(b.checked, undefined); assert.equal(b.result!.type, "answer"); assert.equal(used.length, 1);
});
