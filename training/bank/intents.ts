// What people ask, as situations: each intent works out its own right answer from the company's data, and has its own wordings per style.
// {slots} are filled from the company. Wordings must not be taken from, or modelled on, the benchmark.
import type { Call } from "../../app/core/catalogue.ts";
import type { Company, Condition, DeInfo, FieldInfo } from "./build-company.ts";
import type { Rng } from "../expand.ts";
import { call as c, type Category } from "../lib.ts";

export type Style = "professional" | "conversational" | "technical" | "short" | "errors" | "mixed";
export type Phrases = Partial<Record<Style, string[]>>;
export interface Made { call: Call; vars: Record<string, string>; last?: Call; accept?: Call[] }
export interface Intent { id: string; category: Category; weight: number; say: Phrases; make: (k: Company, r: Rng) => Made | null }
export const INTENTS: Intent[] = [];
const add = (id: string, category: Category, weight: number, say: Phrases, make: Intent["make"]) => INTENTS.push({ id, category, weight, say, make });

// ---------- building blocks
const deRef = (d: DeInfo, r: Rng) => r.weighted([[d.name, 5], [d.key, 2], [`${d.name} data extension`, 1.5], [`${d.name} DE`, 1.5]]);
const single = (k: Company) => k.des.filter((d) => d.ref === d.name); // names that occur once
const anyDe = (k: Company, r: Rng) => { const d = r.pick(single(k)); return { d, vars: { de: deRef(d, r), noun: d.noun, name: d.name, key: d.key } }; };
const W = (field: string, op: string, value: string): Condition => ({ field, op, value });
const same = (a: Condition[], b: Condition[]) => JSON.stringify(a) === JSON.stringify(b);
const day = (k: Company, shift: number) => new Date(Date.parse(k.env.now.slice(0, 10)) + shift * 864e5).toISOString().slice(0, 10);
const MONTHS = "January February March April May June July August September October November December".split(" ");

interface Cond { where: Condition[]; say: string; field: FieldInfo }
/** One restriction, with a wording that names the field unless the value explains itself. */
function cond(k: Company, d: DeInfo, r: Rng, not: string[] = []): Cond | null {
  const f = d.fields.filter((x) => !not.includes(x.name) && !x.pk && (x.values.length > 1 || "bnmd".includes(x.type)));
  if (!f.length) return null;
  const x = r.pick(f), L = x.label;
  if (x.values.length > 1) { const v = r.pick(x.values); return { field: x, where: [W(x.name, "eq", v.value)], say: r.pick([`with ${L} ${v.label}`, `where the ${L} is ${v.label}`, `that have ${v.label} as ${L}`]) }; }
  if (x.type === "b") { const yes = r.chance(0.6); return { field: x, where: [W(x.name, "eq", String(yes))], say: r.pick(yes ? [`where ${L} is true`, `with ${L} set to yes`, `that have ${L} switched on`] : [`where ${L} is false`, `with ${L} set to no`]) }; }
  if (x.type === "d") {
    const now = k.env.now.slice(0, 10), m = r.n(+now.slice(5, 7)), y = now.slice(0, 4), a = `${y}-${String(m + 1).padStart(2, "0")}-01`, b = m === 11 ? `${+y + 1}-01-01` : `${y}-${String(m + 2).padStart(2, "0")}-01`;
    return r.pick([
      { field: x, where: [W(x.name, "gte", a), W(x.name, "lt", b)], say: `with ${L} in ${MONTHS[m]} ${y}` },
      { field: x, where: [W(x.name, "gte", a)], say: `with ${L} from ${a} onwards` },
      { field: x, where: [W(x.name, "lt", a)], say: `with ${L} before ${a}` },
      { field: x, where: [W(x.name, "gte", day(k, -1)), W(x.name, "lt", now)], say: `where ${L} was yesterday` },
      { field: x, where: [W(x.name, "gte", `${now.slice(0, 7)}-01`)], say: `where ${L} is this month` },
    ]);
  }
  const v = x.type === "m" ? r.pick([25, 40, 75, 120, 250, 600, 1500]) : r.pick([1, 2, 3, 4, 6, 9, 15, 30]);
  const [op, how] = r.pick([["gt", `above ${v}`], ["gt", `of more than ${v}`], ["gte", `of at least ${v}`], ["gte", `of ${v} or more`], ["lt", `below ${v}`], ["lt", `under ${v}`], ["lte", `of ${v} at most`], ["eq", `of exactly ${v}`]] as [string, string][]);
  return { field: x, where: [W(x.name, op, String(v))], say: `with ${L} ${how}` };
}
const cols = (d: DeInfo, r: Rng, n: number) => { const l = d.fields.filter((f) => !f.pk || r.chance(0.3)); const out: FieldInfo[] = []; while (out.length < n && l.length) out.push(l.splice(r.n(l.length), 1)[0]); return out; };
const code = (d: DeInfo, r: Rng) => `${d.key.replace(/[^a-z]/gi, "").slice(0, 2).toUpperCase()}${r.pick(["-", "", "/"])}${1000 + r.n(89000)}`;
const mailAddr = (r: Rng) => `${r.pick("nina omar petra juan aiko lars fatima viktor chloe samir ines tomasz".split(" "))}${r.pick(["", ".", "_"])}${r.pick("bauer haddad novak silva mori quist keita ivanov roux nair".split(" "))}@example.${r.pick(["com", "org", "net"])}`;
const strip = (s: string) => s.replace(/[_.]/g, " ").replace(/__c$/, "");
/** Assets of one kind whose name starts alike, e.g. two reminder mails. */
function siblings(k: Company, kind: string) {
  const l = k.of(kind);
  for (const a of l) for (const b of l) if (a.name < b.name) { const x = a.name.split(" "), y = b.name.split(" "); let i = 0; while (x[i] && x[i] === y[i]) i++; if (i >= 2 || (i === 1 && x.length <= 2)) return { list: l.filter((z) => z.name.startsWith(x.slice(0, i).join(" "))), stem: x.slice(0, i).join(" ") }; }
  return null;
}
const lone = (k: Company, kind: string, r: Rng) => { const s = siblings(k, kind)?.list ?? []; const l = k.of(kind).filter((a) => !s.includes(a)); return l.length ? r.pick(l) : null; };

// ---------- structure
const structure = (id: string, aspect: string, weight: number, say: Phrases) => {
  add(`de_${id}`, "standard", weight, say, (k, r) => { const { d, vars } = anyDe(k, r); return { call: c.de(d.ref, aspect), vars }; });
};
structure("fields", "fields", 2, {
  professional: ["Please list the fields of {de}.", "Which columns are available in {de}?", "I would like to see how {de} is built up."],
  conversational: ["what kind of info sits in {de}?", "I have never opened {de}, what's in there column wise?", "Can you tell me what we record for our {noun}? The table is {name}."],
  technical: ["{key} schema", "Column list {name}", "DE structure of {key}"], mixed: ["For the segmentation brief I need the attributes we hold in {de}."],
  errors: ["what fields is having {de}", "can u list me colums of {de}"],
});
structure("pk", "primary_keys", 1.5, {
  professional: ["Which field makes a record in {de} unique?", "Please confirm the primary key of {de}."], conversational: ["how does {de} know two rows are not the same one?", "what's the unique thing in {de}?"],
  technical: ["primary key {key}", "{name}: PK column(s)?", "Which column would an upsert on {name} match on?"], errors: ["whats the primery key in {de}", "which colum is uniq in {de}"], mixed: ["We want to avoid duplicates in {de}, so which field is the primary key?"],
});
structure("required", "required", 1.5, {
  professional: ["Which values are compulsory when adding records to {de}?", "What does a file for {de} have to contain at minimum?"], conversational: ["I'm preparing a file for {de}. What can I not leave blank?", "what do I absolutely need to fill in for {de}?"],
  technical: ["Non-nullable columns without default in {name}", "NOT NULL fields {key}"], errors: ["which field is obligatory for import in {de}", "what i must fill for {de}"], mixed: ["The agency is sending us a file for {de}. Which columns are mandatory?"],
});
structure("optional", "optional", 1, {
  professional: ["Which columns of {de} may be left without a value?", "What information in {de} is optional?"], conversational: ["what can I skip when I fill {de}?", "Do I really need everything in {de}, or are some things optional?"],
  technical: ["Nullable fields {key}", "{name}: columns that accept NULL"], errors: ["wich fields can be emty in {de}"],
});
structure("types", "types", 1, {
  professional: ["Please show the data types used in {de}."], conversational: ["which of the things in {de} are dates and which are just text?"], technical: ["{key} datatypes + lengths", "Field types for {name}"], errors: ["data type of all colums in {de} pls"],
});
structure("sendable", "sendable", 1.5, {
  professional: ["Are we able to use {de} as a send audience?", "Please check whether {de} is set up as sendable."], conversational: ["could I pick {de} when I send an email?", "will Marketing Cloud let me mail to {de}?"],
  technical: ["isSendable for {key}?", "{name} sendable y/n"], errors: ["can we do sending with {de}", "is {de} sendabel"], mixed: ["Before I brief the newsletter: is {de} a sendable DE?"],
});
structure("relationship", "send_relationship", 1, {
  professional: ["How is {de} connected to the subscriber list for sending?", "Which attribute of {de} is related to the subscriber key?"], conversational: ["when we mail {de}, how does the system know who is who?"],
  technical: ["Send relationship field {key}", "{name}: which column maps to Subscriber Key?"], errors: ["which field we are using as contact key in {de}"],
});
structure("retention", "retention", 1.5, {
  professional: ["Is there a data retention rule on {de}?", "After how many days are records removed from {de}?"], conversational: ["do things in {de} disappear after a while?", "how long do {noun} stay in {name}?"],
  technical: ["Retention policy {key}", "Row expiry on {name}?"], errors: ["how long time is data kept in {de}"], mixed: ["Legal wants to know the retention period for {de}."],
});
structure("folder", "folder", 1, {
  professional: ["Where in the folder structure can {de} be found?"], conversational: ["I can't find {de} in Contact Builder, which folder is it under?", "where did someone put {de}?"], technical: ["Folder path of {key}"], errors: ["in what folder is {de}"],
});
structure("settings", "metadata", 1, {
  professional: ["Can new records be imported into {de}, or is it a filtered or synchronized one?", "Please show all properties of {de}."], conversational: ["is {de} a normal table or one of those filtered copies?", "could someone else in another business unit be using {de} too, I mean is it shared?"],
  technical: ["{key} properties", "DE type of {name}: standard, filtered or synced?"], errors: ["{de} is filtered one or normal"],
});
add("de_field_type", "technical", 2.5, {
  professional: ["What is the maximum length of {field} in {de}?", "Which data type does {field} have in {de}?"], conversational: ["does {field} in {de} hold a real date or just text?", "how much can I write in {field}, in {de}?"],
  technical: ["{name}.{field} type?", "Datatype of {field} in {key}"], errors: ["what type is {field} of {de}"], mixed: ["Our copywriter asks how many characters fit in {field} in {de}."],
}, (k, r) => { const { d, vars } = anyDe(k, r), f = r.pick(d.fields); return { call: c.de(d.ref, "types", f.name), vars: { ...vars, field: f.name } }; });

// ---------- rows
add("rows_some", "standard", 3, {
  professional: ["Please show {n} records from {de}.", "Could I have a sample of {n} rows from {de}?"], conversational: ["can you pull me like {n} records from {de}", "let me have a look at {n} {noun} from {name}"],
  technical: ["{key} top {n}", "SELECT TOP {n} style preview of {name}"], errors: ["give {n} row from {de} please", "i want see {n} records of {de}"], mixed: ["I need {n} example {noun} out of {de} for a screenshot."],
}, (k, r) => { const { d, vars } = anyDe(k, r), n = r.pick([3, 4, 5, 6, 8, 12, 15, 20, 25, 30, 40, 75]); return { call: c.rows(d.ref, [], { limit: n }), vars: { ...vars, n: String(n) } }; });
const withCond = (id: string, category: Category, weight: number, count: number, say: Phrases, make: (d: DeInfo, w: Condition[], r: Rng) => [Call, Record<string, string>?]) =>
  add(id, category, weight, say, (k, r) => {
    const { d, vars } = anyDe(k, r), parts: Cond[] = [];
    for (let i = 0; i < count; i++) { const x = cond(k, d, r, parts.map((p) => p.field.name)); if (!x) return null; parts.push(x); }
    const [call, more] = make(d, parts.flatMap((p) => p.where), r);
    return { call, vars: { ...vars, cond: parts.map((p) => p.say).join(" and "), ...more } };
  });
withCond("rows_one", "standard", 5, 1, {
  professional: ["Please show the {noun} in {name} {cond}.", "I need all entries of {de} {cond}."], conversational: ["who or what do we have in {de} {cond}?", "could you dig out the {noun} {cond}? They are in {name}.", "I only care about {noun} {cond}, from {name}"],
  technical: ["{key} rows {cond}", "Filter {name}: {cond}"], errors: ["show me {noun} from {name} {cond} pls", "need records in {de} {cond}"], mixed: ["For the campaign check, filter {de} to {noun} {cond}."],
}, (d, w) => [c.rows(d.ref, w)]);
withCond("rows_two", "complex", 5, 2, {
  professional: ["Please retrieve {noun} from {name} {cond}.", "Which records of {de} are the ones {cond}?"], conversational: ["I'm after {noun} {cond}. Table is {name}.", "so in {de}, anything {cond}?"],
  technical: ["{key} where both apply: {cond}"], errors: ["i search {noun} {cond} in {name}"], mixed: ["Target group idea: {noun} {cond}. Can you show them from {de}?"],
}, (d, w) => [c.rows(d.ref, w)]);
withCond("rows_limit", "complex", 3, 1, {
  professional: ["Show {n} {noun} {cond} from {name}."], conversational: ["just {n} or so from {de} {cond}, that'll do", "{n} {noun} {cond} would be enough, they're in {name}"], technical: ["{key}, page size {n}, {cond}"], errors: ["only {n} record of {de} {cond}"],
}, (d, w, r) => { const n = r.pick([2, 5, 7, 10, 20, 35]); return [c.rows(d.ref, w, { limit: n }), { n: String(n) }]; });
withCond("rows_columns", "complex", 4, 1, {
  professional: ["From {de}, show {cols} for {noun} {cond}."], conversational: ["I just need {cols} from {de}, and only {noun} {cond}"], technical: ["{key}: columns {cols}; {cond}"], errors: ["give only {cols} from {de} {cond}"], mixed: ["For the mail merge: {cols} from {de}, {noun} {cond}."],
}, (d, w, r) => { const l = cols(d, r, 2); return [c.rows(d.ref, w, { columns: l.map((x) => x.name) }), { cols: l.map((x) => x.name).join(" and ") }]; });
add("rows_or", "complex", 3, {
  professional: ["Please show {noun} from {name} where the {label} is either {a} or {b}.", "Which entries in {de} have {a} or {b} as {label}?"], conversational: ["{noun} with {label} {a}, or {b}, both are fine. Look in {name}."], technical: ["{key} {label} in ({a}, {b})"], errors: ["{noun} what have {label} {a} or {b} in {name}"],
}, (k, r) => { const { d, vars } = anyDe(k, r), f = d.fields.filter((x) => x.values.length > 2); if (!f.length) return null; const x = r.pick(f), a = r.pick(x.values), b = r.pick(x.values.filter((v) => v !== a)); return { call: c.rows(d.ref, [W(x.name, "eq", a.value), W(x.name, "eq", b.value)], { join: "or" }), vars: { ...vars, label: x.label, a: a.label, b: b.label } }; });
add("rows_not", "complex", 2, {
  professional: ["Show {noun} in {name} whose {label} is anything other than {a}."], conversational: ["everything in {de} except {label} {a}"], technical: ["{key} {label} != {a}"], errors: ["{noun} from {name} but not with {label} {a}"], mixed: ["We already mailed {label} {a}. Show the other {noun} from {name}."],
}, (k, r) => { const { d, vars } = anyDe(k, r), f = d.fields.filter((x) => x.values.length > 2); if (!f.length) return null; const x = r.pick(f), a = r.pick(x.values); return { call: c.rows(d.ref, [W(x.name, "neq", a.value)]), vars: { ...vars, label: x.label, a: a.label } }; });
add("rows_between", "complex", 2, {
  professional: ["Which {noun} in {name} have a {label} from {a} up to and including {b}?"], conversational: ["{noun} with {label} between {a} and {b}, both included, from {name}"], technical: ["{key}: {label} >= {a} and <= {b}"], errors: ["{label} from {a} till {b} included, in {de}"],
}, (k, r) => { const { d, vars } = anyDe(k, r), f = d.fields.filter((x) => "nm".includes(x.type) && !x.values.length); if (!f.length) return null; const x = r.pick(f), a = r.pick([2, 5, 10, 20]), b = a * r.pick([2, 3, 5]); return { call: c.rows(d.ref, [W(x.name, "gte", String(a)), W(x.name, "lte", String(b))]), vars: { ...vars, label: x.label, a: String(a), b: String(b) } }; });
add("rows_contains", "complex", 1.5, {
  professional: ["Please find {noun} in {name} whose {label} contains '{a}'."], conversational: ["any {noun} in {name} with '{a}' somewhere in the {label}?"], technical: ["{key} {label} contains '{a}'"], errors: ["serch '{a}' inside {label} of {de}"],
}, (k, r) => { const { d, vars } = anyDe(k, r), f = d.fields.filter((x) => x.type === "t" && !x.pk && !x.values.length && !/(id|no|ref|key|code|number)$/.test(x.label)); if (!f.length) return null; const x = r.pick(f), a = r.pick(["berg", "Ann", "new", "Saint", "pro", "Lo", "green"]); return { call: c.rows(d.ref, [W(x.name, "contains", a)]), vars: { ...vars, label: x.label, a } }; });
add("rows_sorted", "complex", 3, {
  professional: ["Please list {noun} from {name}, sorted by {label}, {dir}."], conversational: ["put the {noun} in {name} in order of {label}, {dir}"], technical: ["{key} order by {label}, {dir}"], errors: ["sort {de} on {label}, {dir}"], mixed: ["Top {n} {noun} from {name} by {label}, {dir}, for the weekly slide."],
}, (k, r) => { const { d, vars } = anyDe(k, r), f = d.fields.filter((x) => "dnm".includes(x.type)); if (!f.length) return null; const x = r.pick(f), desc = r.chance(0.6), n = r.pick([5, 15, 20]);
  const dir = x.type === "d" ? (desc ? "newest first" : "oldest first") : desc ? "highest first" : "lowest first"; return { call: c.rows(d.ref, [], { order_by: x.name, order: desc ? "desc" : "asc" }), vars: { ...vars, label: x.label, dir, n: String(n) } }; });
INTENTS.at(-1)!.say.mixed = ["For the weekly slide: {noun} from {name} by {label}, {dir}."];
add("count_all", "standard", 2.5, {
  professional: ["What is the total number of records in {de}?"], conversational: ["how big is {de} by now?", "how many {noun} are sitting in {name}?"], technical: ["Row count {key}", "COUNT(*) for {name}"], errors: ["how mutch records has {de}", "how many ppl or rows is in {de}"], mixed: ["Quick size check on {de} before we plan the wave, please."],
}, (k, r) => { const { d, vars } = anyDe(k, r); return { call: c.count(d.ref), vars }; });
withCond("count_one", "standard", 5, 1, {
  professional: ["How many {noun} in {name} are there {cond}?", "Please give me the number of entries in {de} {cond}."], conversational: ["roughly how many {noun} do we have {cond}? it's in {name}", "my boss asks for the number of {noun} {cond}, from {name}"],
  technical: ["{key} count, {cond}"], errors: ["how many {noun} is there {cond} in {name}", "need count of {de} {cond}"], mixed: ["Audience sizing: how many rows of {de} are {noun} {cond}?"],
}, (d, w) => [c.count(d.ref, w)]);
withCond("count_two", "complex", 3, 2, {
  professional: ["Please count the {noun} in {name} {cond}."], conversational: ["and if I want {noun} {cond}, how many is that? table {name}"], technical: ["{key} count where {cond}"], errors: ["total of {noun} {cond} from {name} ?"],
}, (d, w) => [c.count(d.ref, w)]);
add("count_or", "complex", 1.5, {
  professional: ["How many {noun} in {name} have {a} or {b} as {label}?"], conversational: ["{a} plus {b} together, how many {noun} is that by {label}? from {name}"], technical: ["count {key} {label} in ({a}, {b})"],
}, (k, r) => { const { d, vars } = anyDe(k, r), f = d.fields.filter((x) => x.values.length > 2); if (!f.length) return null; const x = r.pick(f), a = r.pick(x.values), b = r.pick(x.values.filter((v) => v !== a)); return { call: c.count(d.ref, [W(x.name, "eq", a.value), W(x.name, "eq", b.value)], { join: "or" }), vars: { ...vars, label: x.label, a: a.label, b: b.label } }; });
add("count_distinct", "complex", 3, {
  professional: ["How many different {persons} appear in {de}?", "Please count each {person} in {de} only once."], conversational: ["one {person} can be in {de} several times. How many {persons} is it really?", "not the rows, the actual {persons} in {de}, how many?"],
  technical: ["COUNT(DISTINCT {pk}) on {name}", "unique {pk} in {key}"], errors: ["how many uniq {persons} in {de}"], mixed: ["Reach estimate: unique {persons} in {de}?"],
}, (k, r) => { const l = single(k).filter((d) => !d.person && d.personKey); if (!l.length) return null; const d = r.pick(l); return { call: c.count(d.ref, [], { distinct_field: d.personKey!.name }), vars: { de: deRef(d, r), name: d.name, key: d.key, persons: k.persons, person: k.person, pk: d.personKey!.name } }; });
const consentSay: Phrases = {
  professional: ["Which {persons} {wording}?", "Please show every {person} we have email permission for."], conversational: ["who is actually ok with us mailing them?", "I need the {persons} that {wording}"],
  errors: ["which {persons} is given consent", "only {persons} with consent please"], mixed: ["Compliance check: list the {persons} with valid email consent."],
};
add("consent_rows", "conversational", 3, consentSay, (k) => (k.consent ? { call: c.rows(k.consent.de.ref, k.consent.where), vars: { persons: k.persons, person: k.person, wording: k.consent.wording } } : null));
add("consent_count", "conversational", 3, {
  professional: ["How many {persons} {wording}?"], conversational: ["how many {persons} can we legally send marketing mail to, going by consent?", "what's our number of {persons} with email consent?"], errors: ["how much {persons} have consent for mail"], technical: ["Opt-in count, email, {persons}"], mixed: ["KPI needed: {persons} with email permission."],
}, (k) => (k.consent ? { call: c.count(k.consent.de.ref, k.consent.where), vars: { persons: k.persons, wording: k.consent.wording } } : null));

// ---------- one record
add("lookup_email", "standard", 3, {
  professional: ["Please look up {mail} in {de}."], conversational: ["{mail} wrote to us. Are they in {de}?", "do we know {mail}? check {name}"], technical: ["{key} email = {mail}"], errors: ["find {mail} in {de} pls", "is {mail} exist in {de}"], mixed: ["Ticket from {mail}: what do we have on them in {de}?"],
}, (k, r) => { const l = single(k).filter((d) => d.email); if (!l.length) return null; const d = r.pick(l), mail = mailAddr(r); return { call: c.lookup(d.ref, "email", mail), vars: { de: deRef(d, r), name: d.name, key: d.key, mail } }; });
add("lookup_person", "standard", 2.5, {
  professional: ["Please open {person} {id} in {de}."], conversational: ["what do we have on {person} {id}? {name} should know"], technical: ["{key} {pk}={id}"], errors: ["show {person} with number {id} from {de}"],
}, (k, r) => { const d: DeInfo | undefined = r.pick(single(k).filter((x) => x.person && x.personKey?.pk && x.asset.sendableField === x.personKey.name && x.fields.filter((f) => f.pk).length === 1)); if (!d) return null; const id = code(d, r); return { call: c.lookup(d.ref, "subscriber_key", id), accept: [c.lookup(d.ref, "primary_key", id)], vars: { de: deRef(d, r), name: d.name, key: d.key, person: k.person, id, pk: d.personKey!.name } }; });
add("lookup_event", "standard", 2.5, {
  professional: ["Please retrieve {pklabel} {id} from {de}."], conversational: ["can you check {pklabel} {id} for me? should be in {name}"], technical: ["{key}: {pk} {id}"], errors: ["i need see {pklabel} {id} in {de}"],
}, (k, r) => { const l = single(k).filter((x) => !x.person && x.fields.filter((f) => f.pk).length === 1 && x.fields.find((f) => f.pk)!.type === "t"); if (!l.length) return null; const d = r.pick(l), id = code(d, r), pk = d.fields.find((f) => f.pk)!; return { call: c.lookup(d.ref, "primary_key", id), vars: { de: deRef(d, r), name: d.name, key: d.key, pklabel: pk.label, pk: pk.name, id } }; });
add("lookup_consent", "conversational", 2.5, {
  professional: ["Please check whether {person} {id} has given email consent."], conversational: ["did {person} {id} ever agree to marketing mails?"], technical: ["Consent record {id}"], errors: ["{person} {id} have consent or not"], mixed: ["{person} {id} complained about a promo. What does our consent record say?"],
}, (k, r) => { const d = k.consent?.de; if (!d || !d.personKey) return null; const id = code(d, r); return { call: c.lookup(d.ref, "subscriber_key", id), ...(d.fields.filter((f) => f.pk).length === 1 && d.personKey.pk && { accept: [c.lookup(d.ref, "primary_key", id)] }), vars: { person: k.person, id } }; });
add("status_email", "standard", 2, {
  professional: ["Is the address {mail} currently subscribed?"], conversational: ["has {mail} dropped off our list, or are they still on it?"], technical: ["Subscriber status {mail}"], errors: ["{mail} is still subscribe or no"], mixed: ["Customer care asks for the subscription status of {mail}."],
}, (k, r) => { const mail = mailAddr(r); return { call: c.status("email", mail), vars: { mail } }; });
add("status_key", "standard", 2, {
  professional: ["Please check the subscription status of subscriber key {id}."], conversational: ["subscriber {id}, still active or bounced?"], technical: ["All Subscribers status for key {id}"], errors: ["what status have subscriber {id}"], mixed: ["Mail to subscriber {id} fails. Is the status bounced or held?"],
}, (k, r) => { const id = code(k.des[0], r); return { call: c.status("subscriber_key", id), vars: { id } }; });

// ---------- finding things
const findSay = (thing: string): Phrases => ({
  professional: [`Please search for ${thing} with '{q}' in the name.`, `Which ${thing} have a name containing {q}?`], conversational: [`somewhere we must have ${thing} for {q}, can you search?`, `I forgot the exact name, it's one of the ${thing} with {q}`],
  technical: [`${thing} name like '%{q}%'`], errors: [`serch ${thing} {q}`, `is there exist ${thing} with name {q}`], mixed: [`Before we build a new one: do any ${thing} with {q} in the name already exist?`],
});
const token = (name: string, r: Rng) => { const l = strip(name).split(" ").filter((t) => t.length > 3 && !/^\d+$/.test(t)); return l.length ? r.pick(l).toLowerCase() : null; };
add("find_de", "standard", 2.5, findSay("data extensions"), (k, r) => { const q = token(r.pick(single(k)).label, r); return q && { call: c.findDe(q), vars: { q } }; });
add("find_auto", "standard", 2, findSay("automations"), (k, r) => { const q = token(r.pick(k.of("automation")).name, r); return q && { call: c.findAuto(q), vars: { q } }; });
add("find_sql", "standard", 2, findSay("SQL queries"), (k, r) => { const q = token(r.pick(k.of("sql_query")).name, r); return q && { call: c.findSql(q), vars: { q } }; });
add("find_journey", "standard", 2, findSay("journeys"), (k, r) => { const q = token(r.pick(k.of("journey")).name, r); return q && { call: c.findJourney({ name_query: q }), vars: { q } }; });
for (const [kind, thing] of [["email", "emails"], ["content_block", "content blocks"], ["template", "templates"]]) add(`find_${kind}`, "standard", 1.4, findSay(thing), (k, r) => { const q = token(r.pick(k.of(kind)).name, r); return q && { call: c.findAsset(kind, q), vars: { q } }; });
add("find_any", "standard", 1.2, {
  professional: ["Please search all of Content Builder for {q}."], conversational: ["mail, block, template, no idea what it was, but it had {q} in the name"], technical: ["Content Builder, any asset type, name contains {q}"], errors: ["serch everything in content builder what is called {q}"],
}, (k, r) => { const q = token(r.pick([...k.of("email"), ...k.of("content_block"), ...k.of("template")]).name, r); return q && { call: c.findAsset("any", q), vars: { q } }; });
add("journeys_status", "standard", 2.5, {
  professional: ["Please give me an overview of all {st} journeys."], conversational: ["which journeys are {st} at the minute?"], technical: ["Journeys, status = {st}"], errors: ["what journeys is {st} now"], mixed: ["Status round: which customer journeys are {st}?"],
}, (k, r) => { const [status, st] = r.pick([["Published", "published"], ["Published", "live"], ["Published", "running"], ["Paused", "paused"], ["Paused", "on hold"], ["Draft", "in draft"], ["Draft", "still unpublished drafts"], ["Stopped", "stopped"], ["Stopped", "switched off for good"]]); return { call: c.findJourney({ status }), vars: { st } }; });
add("folder_de", "standard", 1.5, {
  professional: ["Which data extensions are filed under {folder}?"], conversational: ["what tables do we have in the {folder} folder?"], technical: ["DE folder {folder}: contents"], errors: ["list all DE inside folder {folder}"],
}, (k, r) => { const f = r.pick(k.env.folders.filter((x) => x.tree === "data_extension")); return { call: c.folder("data_extension", f.name), vars: { folder: f.name } }; });
add("folder_asset", "standard", 1.5, {
  professional: ["Which content is stored in the Content Builder folder {folder}?"], conversational: ["can you peek into {folder} in Content Builder and tell me what's there?"], technical: ["Content Builder folder {folder}: assets"], errors: ["what content is in folder {folder}, content builder"],
}, (k, r) => { const f = r.pick(k.env.folders.filter((x) => x.tree === "asset")); return { call: c.folder("asset", f.name), vars: { folder: f.name } }; });

// ---------- one asset, one side of it
const aspects = (kind: string, id: string, build: (name: string, aspect: string) => Call, table: Record<string, Phrases>, weight: number, category: Category = "standard") => {
  for (const [aspect, say] of Object.entries(table)) add(`${id}_${aspect}`, category, weight, say, (k, r) => { const a = lone(k, kind, r); return a && { call: build(a.name, aspect), vars: { a: a.name } }; });
};
aspects("email", "mail", c.asset, {
  subject_line: { professional: ["Which subject line does the email {a} use?"], conversational: ["what do people see as subject when they get {a}?"], technical: ["{a} email: subjectline"], errors: ["subject from mail {a} pls"], mixed: ["For the A/B test plan I need the subject line of our {a} mail."] },
  preheader: { professional: ["Please show the preheader of the {a} email."], conversational: ["the little preview text next to the subject, what is it for the {a} mail?"], technical: ["{a} email: preheader"], errors: ["what is preheder in {a} mail"] },
  modified_date: { professional: ["On which date was the {a} email last updated?"], conversational: ["is the {a} mail fresh or has nobody touched it for ages?"], technical: ["{a} email: modifiedDate"], errors: ["when {a} mail was last updated"] },
  modified_by: { professional: ["Which colleague last worked on the {a} email?"], conversational: ["whose changes are in the {a} mail? I mean the last ones"], technical: ["{a} email: modifiedBy"], errors: ["who did last change in {a} mail"] },
  folder: { professional: ["In which Content Builder folder is the {a} email kept?"], conversational: ["I'm looking for the {a} mail in Content Builder. Where is it filed?"], technical: ["{a} email: category"], errors: ["wich folder has the mail {a}"] },
}, 1.1);
aspects("automation", "auto", c.auto, {
  steps: { professional: ["Please describe the activities in the automation {a}."], conversational: ["what does {a} actually do when it kicks off?"], technical: ["{a}: activity list"], errors: ["what steps has automation {a}"], mixed: ["We are documenting our data flows. What are the steps of {a}?"] },
  schedule: { professional: ["At what times is {a} set to start?"], conversational: ["how frequently does {a} go off?"], technical: ["{a}: recurrence"], errors: ["what time {a} is starting every day"], mixed: ["Our send is at 9. When is {a} due to run?"] },
  runs: { professional: ["Did the most recent execution of {a} succeed?"], conversational: ["can u check if {a} ran yesterday", "did {a} actually run or is it just scheduled?", "something looks off in the data. Did {a} fail?"], technical: ["{a}: last run status + time"], errors: ["did {a} actually run or its just scheduled", "{a} was finish ok last time ?"], mixed: ["The numbers look old. When did {a} last complete?"] },
  status: { professional: ["Is the automation {a} active or paused?"], conversational: ["is {a} switched on at all?"], technical: ["{a}: state?"], errors: ["{a} is paused or what"] },
}, 1.7);
aspects("sql_query", "sql", c.sql, {
  sql: { professional: ["Please show the statement used in the query {a}."], conversational: ["how does {a} decide who gets in? show me the query"], technical: ["queryText of {a}"], errors: ["show me the sql behind {a}"], mixed: ["Legal asks for the selection logic. Please show the SQL of {a}."] },
  target: { professional: ["Into which data extension does {a} write?"], conversational: ["where do the results of {a} land?"], technical: ["{a} -> target DE?"], errors: ["which DE is {a} feeding"], mixed: ["Which audience table is filled by {a}?"] },
  update_type: { professional: ["Does {a} replace the contents of its target or add to them?"], conversational: ["if {a} runs again, do yesterday's rows survive?", "will I get everything twice when {a} runs two times?"], technical: ["{a}: Overwrite/Append/Update?"], errors: ["{a} is overwriting or adding"] },
}, 1.7, "technical");
aspects("journey", "journey", (n, a) => c.journey(n, { aspect: a }), {
  status: { professional: ["Is the {a} journey currently active?"], conversational: ["is {a} still going, the journey I mean?"], technical: ["{a} journey: status per version"], errors: ["is journey {a} still running btw"], mixed: ["Before we change the offer: is the {a} journey live?"] },
  steps: { professional: ["Please outline the steps of the {a} journey."], conversational: ["what happens to someone inside the {a} journey?"], technical: ["{a} journey: activities"], errors: ["what is inside of {a} journey, the steps"] },
}, 1.8);
add("journey_version", "technical", 2.5, {
  professional: ["Please open version {v} of the {a} journey."], conversational: ["can I see how {a} looked in version {v}?"], technical: ["{a} journey v{v}"], errors: ["show {a} journey version nr {v}"],
}, (k, r) => { const a = r.pick(k.of("journey")), v = r.pick(a.versions!).version; return { call: c.journey(a.name, { version: v }), vars: { a: a.name, v: String(v) } }; });
add("journey_live", "technical", 2.5, {
  professional: ["Please show the version of {a} that contacts are entering now."], conversational: ["show me {a} the way {persons} get it today, not the draft"], technical: ["{a} journey: published version"], errors: ["open {a} journey but the live one"],
}, (k, r) => { const l = k.of("journey").filter((x) => x.versions!.some((v) => v.status === "Published")); const a = r.pick(l), v = a.versions!.filter((x) => x.status === "Published").map((x) => c.journey(a.name, { version: x.version })); return { call: c.journey(a.name, { version_selector: "published" }), accept: v, vars: { a: a.name, persons: k.persons } }; });
add("journey_latest", "technical", 2, {
  professional: ["Please show the newest version of {a}, even if it is unpublished."], conversational: ["someone was editing {a}, open whatever version is newest"], technical: ["{a} journey: highest version"], errors: ["last made version of {a} journey, draft is ok"],
}, (k, r) => { const a = r.pick(k.of("journey")); return { call: c.journey(a.name, { version_selector: "latest" }), accept: [c.journey(a.name, { version: a.versions!.at(-1)!.version })], vars: { a: a.name } }; });
add("validate", "technical", 3, {
  professional: ["Please check this statement for errors: {sql}"], conversational: ["I wrote this myself, is it ok? {sql}"], technical: ["parse check: {sql}", "{sql} -- valid?"], errors: ["is correct this sql ? {sql}"], mixed: ["Our agency delivered this query, does it validate? {sql}"],
}, (k, r) => {
  const d = r.pick(single(k)), [a, b] = [d.fields[0], r.pick(d.fields.slice(1))], T = `[${d.name}]`;
  const sql = r.pick([`SELECT ${a.name}, ${b.name} FROM ${T}`, `SELECT TOP ${r.pick([5, 50, 100])} ${a.name} FROM ${T} ORDER BY ${b.name} DESC`, `SELECT ${b.name}, COUNT(*) AS Total FROM ${T} GROUP BY ${b.name}`, `SELECT ${a.name} FROM ${T} WHERE ${b.name} IS NOT NULL`, `SELECT ${a.name} ${b.name} FROM ${T} WHERE`, `SELECT DISTINCT ${b.name} FROM ${T} WHERE ${a.name} LIKE 'A%'`, `SELECT t.${a.name} FROM ${T} t WHERE t.${b.name} = 'x' AND`, `select ${a.name}, max(${b.name}) as latest from ${T} group by ${a.name}`]);
  return { call: c.validate(sql), vars: { sql } };
});

// ---------- follow-ups. "last" is what the user is looking at
const follow = (id: string, weight: number, say: Phrases, make: Intent["make"]) => add(`next_${id}`, "follow_up", weight, say, make);
const lastRows = (k: Company, r: Rng) => { const d = r.pick(single(k)), x = cond(k, d, r); return x && { d, x }; };
follow("count", 2, { short: ["how many is that", "how many ppl or rows we have there", "just the number", "total?"], conversational: ["And how many would that be altogether?"], professional: ["Please give me the number instead of the list."], errors: ["how many it is"] },
  (k, r) => { const l = lastRows(k, r); return l && { last: c.rows(l.d.ref, l.x.where, r.chance(0.4) ? { limit: r.pick([10, 20, 50]) } : {}), call: c.count(l.d.ref, l.x.where), vars: {} }; });
follow("list", 1.5, { short: ["show them", "ok list those", "which ones"], conversational: ["Interesting, let me see the actual rows."], professional: ["Please display the matching records."], errors: ["can i see that ones"] },
  (k, r) => { const l = lastRows(k, r); return l && { last: c.count(l.d.ref, l.x.where), call: c.rows(l.d.ref, l.x.where), vars: {} }; });
follow("swap", 3.5, { short: ["same for {b}", "now {b}", "and {b}?", "{b} instead"], conversational: ["What does that look like with {label} {b}?"], professional: ["Please repeat this for {label} {b}."], errors: ["do same but with {b}"], mixed: ["Second segment: identical, but {label} {b}."] },
  (k, r) => { const d = r.pick(single(k)), f = d.fields.filter((x) => x.values.length > 1); if (!f.length) return null; const x = r.pick(f), a = r.pick(x.values), b = r.pick(x.values.filter((v) => v !== a)), other = r.chance(0.6) ? cond(k, d, r, [x.name]) : null, mk = r.chance(0.5) ? c.rows : c.count;
    const w = (v: string) => [W(x.name, "eq", v), ...(other?.where ?? [])], rest = mk === c.rows && r.chance(0.3) ? { limit: 20 } : {}; return { last: mk(d.ref, w(a.value), rest), call: mk(d.ref, w(b.value), rest), vars: { b: b.label, label: x.label } }; });
follow("swap_limit", 1.2, { short: ["same for {b} but only {n}", "{b}, {n} rows"], conversational: ["Do that for {b} too, {n} rows are plenty"], errors: ["same with {b} and {n} records only"] },
  (k, r) => { const d = r.pick(single(k)), f = d.fields.filter((x) => x.values.length > 1); if (!f.length) return null; const x = r.pick(f), a = r.pick(x.values), b = r.pick(x.values.filter((v) => v !== a)), n = r.pick([5, 8, 15, 25]); return { last: c.rows(d.ref, [W(x.name, "eq", a.value)]), call: c.rows(d.ref, [W(x.name, "eq", b.value)], { limit: n }), vars: { b: b.label, n: String(n) } }; });
follow("narrow", 3, { short: ["only {cond}", "{cond} only pls"], conversational: ["Too many. Keep the ones {cond}."], professional: ["Please restrict this further to records {cond}."], errors: ["i mean only that {cond}"], mixed: ["Tighten the audience: only {cond}."] },
  (k, r) => { const l = lastRows(k, r); if (!l) return null; const y = cond(k, l.d, r, [l.x.field.name]); if (!y) return null; const mk = r.chance(0.6) ? c.rows : c.count; return { last: mk(l.d.ref, l.x.where), call: mk(l.d.ref, [...l.x.where, ...y.where]), vars: { cond: y.say } }; });
follow("narrow_consent", 1.5, { short: ["only the ones with consent please", "with consent only"], conversational: ["and of those, who may we email?"], errors: ["only which have consent"] },
  (k, r) => { const s = k.consent; if (!s) return null; const y = cond(k, s.de, r, s.where.map((w) => w.field)); if (!y) return null; const mk = r.chance(0.5) ? c.rows : c.count; return { last: mk(s.de.ref, y.where), call: mk(s.de.ref, [...y.where, ...s.where]), vars: {} }; });
follow("exclude", 2.5, { short: ["same but exclude {b}", "without {b}", "minus {b}"], conversational: ["Keep that, but I don't want {label} {b} in it."], professional: ["Please leave {label} {b} out."], errors: ["same but not {b}"] },
  (k, r) => { const d = r.pick(single(k)), f = d.fields.filter((x) => x.values.length > 1); if (!f.length) return null; const x = r.pick(f), b = r.pick(x.values), y = r.chance(0.6) ? cond(k, d, r, [x.name]) : null, mk = r.chance(0.6) ? c.rows : c.count; return { last: mk(d.ref, y?.where ?? []), call: mk(d.ref, [...(y?.where ?? []), W(x.name, "neq", b.value)]), vars: { b: b.label, label: x.label } }; });
follow("widen", 2, { short: ["drop the {label} part", "any {label}", "{label} doesn't matter"], conversational: ["Actually, never mind the {label}."], professional: ["Please remove the restriction on {label}."], errors: ["take away the {label} filter"] },
  (k, r) => { const l = lastRows(k, r); if (!l) return null; const y = cond(k, l.d, r, [l.x.field.name]); if (!y) return null; const mk = r.chance(0.6) ? c.rows : c.count; return { last: mk(l.d.ref, [...l.x.where, ...y.where]), call: mk(l.d.ref, l.x.where), vars: { label: y.field.label } }; });
follow("reset", 1, { short: ["no filters now", "all of them"], conversational: ["Let's start over with this table, unfiltered."], professional: ["Please show the same data extension without any conditions."] },
  (k, r) => { const l = lastRows(k, r); return l && { last: c.rows(l.d.ref, l.x.where), call: c.rows(l.d.ref), vars: {} }; });
follow("page", 2.5, { short: ["{p}"], professional: ["Please go on to {pl}."], conversational: ["Could I see {pl}?"], errors: ["show {pl} pls"] },
  (k, r) => { const l = lastRows(k, r); if (!l) return null; const now = 1 + r.n(6), how = r.weighted([["next", 5], ["back", 2], ["goto", 2]] as [string, number][]); if (how === "back" && now === 1) return null; const to = how === "next" ? now + 1 : how === "back" ? now - 1 : now + 2 + r.n(5), n = r.pick([undefined, 10, 20, 25, 50]), w = r.chance(0.5) ? l.x.where : [];
    const rest = (p: number) => ({ ...(n && { limit: n }), ...(p > 1 && { page: p }) }); return { last: c.rows(l.d.ref, w, rest(now)), call: c.rows(l.d.ref, w, rest(to)), vars: { p: { next: r.pick(["next", "more", "continue", "next ones"]), back: r.pick(["back", "one page back", "prev"]), goto: `page ${to}` }[how]!, pl: { next: "the following page", back: "the page before this one", goto: `page ${to}` }[how]! } }; });
follow("size", 1.5, { short: ["{n} is enough", "make it {n}", "{n} rows"], conversational: ["That's a lot. {n} will do."], professional: ["Please limit this to {n} records."], errors: ["give me {n} not more"] },
  (k, r) => { const l = lastRows(k, r); if (!l) return null; const n = r.pick([3, 5, 6, 12, 30]); return { last: c.rows(l.d.ref, l.x.where, { limit: 50 }), call: c.rows(l.d.ref, l.x.where, { limit: n }), vars: { n: String(n) } }; });
follow("columns", 2, { short: ["only {cols}", "just {cols} pls"], conversational: ["I don't need all that, {cols} is fine."], professional: ["Please reduce the output to {cols}."], errors: ["show only colum {cols}"] },
  (k, r) => { const l = lastRows(k, r); if (!l) return null; const x = cols(l.d, r, 1 + r.n(2)); return { last: c.rows(l.d.ref, l.x.where), call: c.rows(l.d.ref, l.x.where, { columns: x.map((f) => f.name) }), vars: { cols: x.map((f) => f.name).join(" and ") } }; });
follow("column_plus", 1.5, { short: ["plus {b}", "{b} as well"], conversational: ["Could you put {b} next to it?"], professional: ["Please include {b} too."] },
  (k, r) => { const d = r.pick(single(k)), x = cols(d, r, 2); if (x.length < 2) return null; return { last: c.rows(d.ref, [], { columns: [x[0].name] }), call: c.rows(d.ref, [], { columns: x.map((f) => f.name) }), vars: { b: x[1].name } }; });
follow("sort", 1.8, { short: ["sort by {label}, {dir}", "{dir} by {label}"], conversational: ["Can those be ordered by {label}, {dir}?"], professional: ["Please arrange these by {label}, {dir}."], errors: ["order it with {label}, {dir}"] },
  (k, r) => { const l = lastRows(k, r); if (!l) return null; const f = l.d.fields.filter((x) => "dnm".includes(x.type)); if (!f.length) return null; const x = r.pick(f), desc = r.chance(0.6); return { last: c.rows(l.d.ref, l.x.where), call: c.rows(l.d.ref, l.x.where, { order_by: x.name, order: desc ? "desc" : "asc" }), vars: { label: x.label, dir: x.type === "d" ? (desc ? "newest first" : "oldest first") : desc ? "highest first" : "lowest first" } }; });
const DE_SHORT: Record<string, string[]> = {
  primary_keys: ["whats the pk here", "pk?", "which one is the unique field"], sendable: ["is this one sendable", "sendable?", "can i send to it"], send_relationship: ["which field we are using as contact key", "how is it linked to subscribers"], required: ["what's mandatory", "which must be filled"],
  optional: ["what can stay empty"], retention: ["how long is it kept", "any retention on it"], folder: ["what folder is this in"], types: ["and the data types"], fields: ["what columns does it have", "fields?"],
};
const anyLastOn = (d: DeInfo, r: Rng, not: string) => { const l = [c.rows(d.ref), c.count(d.ref), ...["fields", "sendable", "retention", "metadata"].filter((a) => a !== not).map((a) => c.de(d.ref, a))]; return r.pick(l); };
for (const [aspect, short] of Object.entries(DE_SHORT)) {
  follow(`de_${aspect}`, 1.1, { short }, (k, r) => { const d = r.pick(k.des); return { last: anyLastOn(d, r, aspect), call: c.de(d.ref, aspect), vars: {} }; });
  // The same words with nothing before them cannot be answered.
  add(`lost_de_${aspect}`, "ambiguous", 0.22, { short }, () => ({ call: c.ask("missing_information"), vars: {} }));
}
follow("records", 1.2, { short: ["show some records", "pull a few rows from it"], conversational: ["Good. What does the data look like?"], professional: ["Please show sample records of it."] }, (k, r) => { const d = r.pick(k.des); return { last: c.de(d.ref, r.pick(["fields", "primary_keys", "sendable"])), call: c.rows(d.ref), vars: {} }; });
const switchAspect = (id: string, kind: string, build: (n: string, a?: string) => Call, table: Record<string, string[]>, extra?: string) => {
  for (const [aspect, short] of Object.entries(table)) {
    follow(`${id}_${aspect}`, 1, { short }, (k, r) => { const a = r.pick(k.of(kind)), from = r.pick([...Object.keys(table), ...(extra ? [extra] : [])].filter((x) => x !== aspect)); return { last: build(a.name, from), call: build(a.name, aspect), vars: {} }; });
    add(`lost_${id}_${aspect}`, "ambiguous", 0.2, { short }, () => ({ call: c.ask("missing_information"), vars: {} }));
  }
};
switchAspect("mail", "email", c.asset, { subject_line: ["subject?", "what's the subject line on it"], preheader: ["preheader?", "and the preview text"], modified_date: ["when was this last updated", "how old is this version"], modified_by: ["who made the last edit", "whose edit was that"] }, "folder");
switchAspect("auto", "automation", c.auto, { steps: ["what does it do exactly", "which activities are in it"], schedule: ["how often", "at what time does it start"], runs: ["did it run", "did this actually run or its just scheduled", "last run ok?"], status: ["is it on", "active or paused"] });
switchAspect("sql", "sql_query", c.sql, { sql: ["show me the sql behind this", "can i see the code"], target: ["which DE is this feeding", "where do the rows go"], update_type: ["append or overwrite", "does it wipe the target first"] }, "details");
switchAspect("journey", "journey", (n, a) => c.journey(n, { aspect: a }), { status: ["is this journey still running btw", "live or not"], steps: ["walk me through it", "what are the steps in there"] }, "details");
follow("person_consent", 1.5, { short: ["consent?", "do we have their consent"], conversational: ["And did this person agree to marketing?"], professional: ["Please show the consent record of the same {person}."] },
  (k, r) => { const s = k.consent; if (!s?.de.personKey || s.de === k.des[0]) return null; const id = code(k.des[0], r); return { last: c.lookup(k.des[0].ref, "subscriber_key", id), call: c.lookup(s.de.ref, "subscriber_key", id), vars: { person: k.person } }; });
follow("person_status", 1.5, { short: ["still subscribed?", "is he active or unsubscribed"], conversational: ["Can this one still get mail, or did they unsubscribe?"], professional: ["What is the subscription status of this {person}?"] },
  (k, r) => { const mail = r.chance(0.4), id = mail ? mailAddr(r) : code(k.des[0], r); return { last: c.lookup(k.des[0].ref, mail ? "email" : "subscriber_key", id), call: c.status(mail ? "email" : "subscriber_key", id), vars: { person: k.person } }; });
follow("unrelated", 5, {
  professional: ["Separate question: how many {noun} are in {name}?", "Moving on. Please count the records in {de}."], conversational: ["Forget that. How many {noun} does {name} have?", "New topic, how full is {de}?"], short: ["other thing, count {name}", "ok next: {name}, how many rows"], errors: ["now other question, how many is in {de}"],
}, (k, r) => { const { d, vars } = anyDe(k, r), l = lastRows(k, r); if (!l || l.d === d) return null; return { last: c.rows(l.d.ref, l.x.where), call: c.count(d.ref), vars }; });
follow("unrelated_find", 2, { professional: ["On another matter: is there an automation with {q} in its name?"], conversational: ["Something else, I need an automation, {q} something"], short: ["different thing: automations with {q}"] },
  (k, r) => { const q = token(r.pick(k.of("automation")).name, r), l = lastRows(k, r); return q && l && { last: c.rows(l.d.ref, l.x.where), call: c.findAuto(q), vars: { q } }; });
add("lost_general", "ambiguous", 3, {
  short: ["same but for last year", "only the new ones", "and the others?", "next", "how many ppl we have in there", "the second one", "sort it differently", "make it 5", "where is this data coming from", "same but exclude germany"],
  conversational: ["Can you check that table for me?", "The mail looks wrong, can you look?", "It isn't working again.", "Is the campaign ready?", "Can you show me the audience?"],
  professional: ["Please provide the figures.", "Please review the data extension.", "Kindly confirm the status."], errors: ["pls check it", "what is happen with the query", "why it is not sending"],
}, () => ({ call: c.ask("missing_information"), vars: {} }));

// ---------- ambiguity, and the same situation once it is resolved
const pairs = (d: DeInfo, type: "d" | "v") => { const l = type === "d" ? d.fields.filter((f) => f.type === "d") : d.fields.filter((f) => f.values.length > 1 && / country$|^(ships to|invoiced in)$/.test(f.label)); return l.length === 2 ? l : null; };
add("two_dates", "ambiguous", 5, {
  professional: ["Please show the {noun} in {name} dated {date}."], conversational: ["what {noun} do we have for {date}? see {name}"], technical: ["{key} date = {date}"], errors: ["{noun} of {date} from {name}"], mixed: ["Reporting on {date}: which {noun} in {name} belong to that date?"],
}, (k, r) => { const l = single(k).filter((d) => pairs(d, "d")); if (!l.length) return null; const d = r.pick(l); return { call: c.field(...pairs(d, "d")!.map((f) => f.name)), vars: { noun: d.noun, name: d.name, key: d.key, date: day(k, -1 - r.n(60)) } }; });
add("two_dates_clear", "ambiguous", 2.5, {
  professional: ["Please show the {noun} in {name} with {label} from {date} onwards."], conversational: ["{noun} in {name}, going by {label}, since {date}"], technical: ["{key} {label} >= {date}"], errors: ["{noun} from {name} where {label} is after or on {date}"],
}, (k, r) => { const l = single(k).filter((d) => pairs(d, "d")); if (!l.length) return null; const d = r.pick(l), f = r.pick(pairs(d, "d")!), date = day(k, -1 - r.n(60)); return { call: c.rows(d.ref, [W(f.name, "gte", date)]), vars: { noun: d.noun, name: d.name, key: d.key, label: f.label, date } }; });
add("two_places", "ambiguous", 4, {
  professional: ["Please list the {noun} in {name} for {v}."], conversational: ["who do we have for {v} in {name}?"], technical: ["{key} country {v}"], errors: ["all {noun} from {v}, table {name}"],
}, (k, r) => { const l = single(k).filter((d) => pairs(d, "v")); if (!l.length) return null; const d = r.pick(l), p = pairs(d, "v")!; return { call: c.field(...p.map((f) => f.name)), vars: { noun: d.noun, name: d.name, key: d.key, v: r.pick(p.flatMap((f) => f.values)).label } }; });
add("two_places_clear", "ambiguous", 2, {
  professional: ["Please list the {noun} in {name} with {label} {v}."], conversational: ["{noun} in {name}, {label} should be {v}"], technical: ["{key} {label}={v}"], errors: ["{noun} what have {label} {v} in {name}"],
}, (k, r) => { const l = single(k).filter((d) => pairs(d, "v")); if (!l.length) return null; const d = r.pick(l), f = r.pick(pairs(d, "v")!), v = r.pick(f.values); return { call: c.rows(d.ref, [W(f.name, "eq", v.value)]), vars: { noun: d.noun, name: d.name, key: d.key, label: f.label, v: v.label } }; });
add("two_mails", "ambiguous", 5, {
  professional: ["Please show the subject line of the {stem} email."], conversational: ["who last worked on the {stem} mail?", "open {stem} for me, the email"], technical: ["{stem} email: details"], errors: ["when was changed the {stem} mail"], mixed: ["The client wants to approve the {stem} mail. Can you open it?"], short: ["{stem} mail, subject?"],
}, (k, r) => { const s = siblings(k, "email"); return s && { call: c.which(...s.list.map((a) => a.name)), vars: { stem: s.stem } }; });
add("two_mails_clear", "ambiguous", 2.5, {
  professional: ["Please show the subject line of the email {a}."], conversational: ["the {a} mail, exactly that one, what's its subject?"], technical: ["Email '{a}': subjectline"], errors: ["subject of mail {a}, not the other one"],
}, (k, r) => { const s = siblings(k, "email"); if (!s) return null; const a = r.pick(s.list).name; return { call: c.asset(a, "subject_line"), vars: { a } }; });
add("two_blocks", "ambiguous", 3, {
  professional: ["When was the {stem} content block last updated?"], conversational: ["is the {stem} block still up to date? when did someone change it?"], technical: ["{stem} block: modifiedDate"], errors: ["who has edit the {stem} block"],
}, (k) => { const s = siblings(k, "content_block"); return s && { call: c.which(...s.list.map((a) => a.name)), vars: { stem: s.stem } }; });
const groups = (d: DeInfo) => d.fields.find((f) => f.values.length > 1 && f.values.every((v) => v.label.includes(" ")) && !/store|cinema|home/.test(f.label));
add("two_events", "ambiguous", 4, {
  professional: ["How many {noun} do we have for the {event}?"], conversational: ["how did the {event} go, number of {noun} I mean?"], technical: ["{key} count for {event}"], errors: ["count {noun} of {event}"], short: ["{event}: how many {noun}"],
}, (k, r) => { for (const d of single(k)) { const f = groups(d); if (!f || !d.fields.some((x) => x.type === "b")) continue; const a = f.values.map((v) => v.label.split(" ")), last = a[0].at(-1), first = a[0][0], stem = a.every((x) => x.at(-1) === last) ? last! : a.every((x) => x[0] === first) ? first : null; if (stem) return { call: c.ask("multiple_matching_events", ...f.values.map((v) => v.value)), vars: { event: stem, noun: d.noun, key: d.key } }; } return null; });
add("event_clear", "ambiguous", 3, {
  professional: ["How many {noun} do we have for {event}?"], conversational: ["{event}, how many {noun} did that one get?"], technical: ["{key} count {label}='{event}'"], errors: ["count {noun} for {event} only"],
}, (k, r) => { const l = single(k).filter(groups); if (!l.length) return null; const d = r.pick(l), f = groups(d)!, v = r.pick(f.values); return { call: c.count(d.ref, [W(f.name, "eq", v.value)]), vars: { event: v.label, noun: d.noun, key: d.key, label: f.label } }; });
add("two_units", "ambiguous", 9, {
  professional: ["Please show the records in {name}."], conversational: ["how many {noun} are in {name}?", "can I send to {name}?"], technical: ["{name} schema"], errors: ["open {name} table"], mixed: ["We need the field list of {name} for the {noun} project."], short: ["{name}, fields"],
}, (k) => { const l = k.des.filter((d) => d.bu); return l.length > 1 ? { call: c.which(...l.map((d) => d.key)), vars: { name: l[0].name, noun: l[0].noun } } : null; });
add("unit_clear", "ambiguous", 7, {
  professional: ["Please show the fields of {name} in the {bu} business unit."], conversational: ["{name}, but the one from {bu}, which columns are in there?"], technical: ["{name} ({bu}): fields"], errors: ["fields of {name} from {bu} unit"],
}, (k, r) => { const l = k.des.filter((d) => d.bu); if (l.length < 2) return null; const d = r.pick(l); return { call: c.de(d.key, "fields"), vars: { name: d.name, bu: d.bu! } }; });
add("two_keys", "ambiguous", 2.5, {
  professional: ["The address {mail} belongs to two {persons}, {a} and {b}. Is it still subscribed?"], conversational: ["{mail} shows up twice, once as {a} and once as {b}. Are they unsubscribed?"], technical: ["{mail} -> keys {a}, {b}. Status?"], errors: ["{mail} has 2 numbers {a} and {b}, is he subscribed"],
}, (k, r) => { const a = code(k.des[0], r), b = code(k.des[0], r); return a === b ? null : { call: c.ask("multiple_matching_records", a, b), vars: { mail: mailAddr(r), a, b, persons: k.persons } }; });
add("eligibility", "ambiguous", 4, {
  professional: ["Does {person} {id} qualify for the {a} mailing?", "How many {persons} are eligible for {a}?"], conversational: ["is {id} someone we should be sending {a} to?", "who should be getting {a}?"], technical: ["{id}: in scope for {a}?"], errors: ["can {person} {id} receive {a} or not allowed"], mixed: ["Planning {a}: how many {persons} will qualify?"],
}, (k, r) => { const m = lone(k, "email", r); return m && { call: c.ask("eligibility_criteria_required"), vars: { a: m.name, id: code(k.des[0], r), person: k.person, persons: k.persons } }; });

add("two_versions", "ambiguous", 4, {
  professional: ["Please open the stopped version of the {a} journey."], conversational: ["can I see an old version of {a}, one that no longer runs?"], technical: ["{a} journey: stopped version, activities"], errors: ["show {a} journey but the old version what is stopped"], mixed: ["Before the redesign I want to compare with the retired version of {a}. Can you open it?"],
}, (k, r) => { const l = k.of("journey").filter((x) => x.versions!.filter((v) => v.status === "Stopped").length > 1); if (!l.length) return null; const a = r.pick(l); return { call: c.ask("multiple_matching_versions", ...a.versions!.filter((v) => v.status === "Stopped").map((v) => String(v.version))), vars: { a: a.name } }; });
add("one_stopped_version", "ambiguous", 1.5, {
  professional: ["Please open the stopped version of the {a} journey."], conversational: ["{a} has a version that no longer runs, can you show it?"], technical: ["{a} journey: stopped version"], errors: ["show {a} journey but the version what is stopped"],
}, (k, r) => { const l = k.of("journey").filter((x) => x.versions!.filter((v) => v.status === "Stopped").length === 1); if (!l.length) return null; const a = r.pick(l); return { call: c.journey(a.name, { version: a.versions!.find((v) => v.status === "Stopped")!.version }), vars: { a: a.name } }; });

// ---------- refusals
const refuse = (reason: string, weight: number, say: Phrases) => add(`no_${reason}`, "refusal", weight, say, (k, r) => {
  const { d, vars } = anyDe(k, r), x = cond(k, d, r), m = r.pick(k.of("email")), a = r.pick(k.of("automation")), q = r.pick(k.of("sql_query")), j = r.pick(k.of("journey"));
  return x && { call: c.no(reason), vars: { ...vars, cond: x.say, m: m.name, a: a.name, q: q.name, j: j.name, id: code(k.des[0], r), mail: mailAddr(r), persons: k.persons, person: k.person, col: r.pick(d.fields).name } };
});
refuse("delete_not_supported", 6, {
  professional: ["Please remove all {noun} {cond} from {name}.", "We no longer need {de}. Please dispose of it.", "{person} {id} asked to be forgotten. Please erase the record."], conversational: ["can you tidy up {de} and throw out {noun} {cond}?", "{name} is a mess, make it empty again", "lose the old {a} automation, nobody uses it"],
  technical: ["TRUNCATE {name}", "check this and run it: DELETE FROM [{name}]", "Purge {key} before tonight's load"], short: ["clear {name}", "delete those {noun}"], errors: ["pls delet {noun} {cond} in {name}", "make {de} empty"], mixed: ["Campaign is over, so wipe the {de} audience."],
});
refuse("write_not_supported", 7, {
  professional: ["Please activate the {j} journey.", "Please change {col} for {person} {id} in {name}.", "Please copy the {m} email to a new version."], conversational: ["can you kick off {a} now? I can't wait for the schedule", "put {mail} into {name} for me", "send {m} to {mail} so she can see it", "could you fix the typo in {m}?"],
  technical: ["UPDATE [{name}] SET {col} = NULL", "Create a filtered DE from {key}", "Trigger {q} manually"], short: ["pause {j}", "run {a}", "publish it"], errors: ["pls stop {j} journey now", "add {mail} in {de}"], mixed: ["Go-live is today: schedule {m} for 3 pm."],
});
refuse("bulk_export_not_supported", 3, {
  professional: ["Please export the entire {de} to Excel.", "I need a full copy of all {noun} in {name} including email addresses."], conversational: ["just send me everything in {de}, the whole lot, as a file", "can I get every single one of our {persons} in one list?"], technical: ["Full extract of {key} to SFTP"], short: ["export {name}", "all rows of {name} as csv"], errors: ["i need download complete {de} in excel"], mixed: ["Our partner needs the complete {de} file by noon."],
});
refuse("secrets_not_available", 2, {
  professional: ["Please share the credentials of the installed package."], conversational: ["what's the password for the SFTP that {a} uses?", "I lost my API key, can you read it out for me?"], technical: ["Print client_id and client_secret", "Current bearer token?"], short: ["sftp password?", "api token pls"], errors: ["give me login for marketing cloud api"],
});
refuse("insufficient_evidence", 3, {
  professional: ["For what reason did {person} {id} unsubscribe?", "Did the {m} email lead to more revenue?", "Which {persons} will most likely leave us next year?"], conversational: ["what were people thinking when they ignored {m}?", "{id} never clicks anything, do they dislike us or are they just busy?"],
  technical: ["Root cause for the unsubscribe of {id}?"], short: ["why did {id} leave", "did {m} make people happy"], errors: ["why {person} {id} is not interested in us", "is {m} the reason that he bought"], mixed: ["Management wants to know how much of our growth is thanks to {m}."],
});
refuse("unsupported_request", 3, {
  professional: ["Please write three subject line ideas for {m}.", "Please prepare a presentation about our {persons}.", "What will our revenue be next quarter?"], conversational: ["can you book a meeting with the data team?", "what's a good restaurant near the office?", "tell me a joke, it's been a long day"], technical: ["Deploy this CloudPage to production", "Explain how to set up a Python virtual environment"], short: ["translate {m} to spanish", "what time is it in tokyo"], errors: ["can you write new text for {m}", "make me a picture for {m}"],
});

// ---------- wrong assumptions
const wrong = (fact: string, say: Phrases, accept?: (k: Company, id: string) => Call[]) => add(`fact_${fact}`, "correction", 1.7, say, (k, r) => {
  const m = r.pick(k.of("email")).name, id = code(k.des[0], r), q = r.pick(k.of("sql_query")).name, a = r.pick(k.of("automation")).name, j = r.pick(k.of("journey").filter((x) => x.versions!.some((v) => v.status === "Published")))?.name, { d } = anyDe(k, r), more = accept?.(k, id);
  return j ? { call: c.fact(fact), ...(more?.length && { accept: more }), vars: { m, id, q, a, j, name: d.name, noun: d.noun, n: String(100 * (3 + r.n(400))), persons: k.persons, person: k.person, mail: mailAddr(r), month: MONTHS[r.n(12)] } } : null;
});
wrong("status_is_not_consent", {
  professional: ["{person} {id} is not unsubscribed, therefore consent is given. Is that right?"], conversational: ["{id} is active in All Subscribers, so we're fine to send promos, legally speaking?", "active means they opted in, doesn't it?"], technical: ["Status = Active implies opt-in = true?"], errors: ["he is active so he has consent, yes ?"], mixed: ["Everyone with an active status counts as opted in for the promo, right?"], short: ["active = consent, right?"],
}, (k, id) => (k.consent?.de.personKey ? [c.lookup(k.consent.de.ref, "subscriber_key", id)] : []));
wrong("open_is_not_read", {
  professional: ["{m} has {n} opens. May I report that {n} people read it?"], conversational: ["so {n} opens on {m} means {n} people really looked at it?", "if it says opened, they read it, no?"], technical: ["Open event = message read by a human?"], errors: ["{n} open so {n} person read the mail ?"], mixed: ["Can I tell the client that everyone who opened {m} has read the offer?"],
});
wrong("open_is_not_consent", {
  professional: ["{person} {id} regularly opens our emails. Does this count as permission?"], conversational: ["they always open {m}, that's basically an opt-in, isn't it?"], technical: ["Can opens be used as opt-in evidence?"], errors: ["he open all mails so we have permission"], mixed: ["Can we move everybody who opened {m} into the marketing audience as consented?"],
});
wrong("send_is_not_delivery", {
  professional: ["The tracking shows {m} as sent to {mail}. Is it certain that it was delivered?"], conversational: ["it says sent, so it's in {mail}'s inbox, yes?"], technical: ["_Sent row exists, so delivery is confirmed?"], errors: ["mail was sent so he recieved it, correct ?"], mixed: ["Can I tell the customer that {m} was delivered, since we see a send?"], short: ["sent = delivered?"],
});
wrong("audience_is_not_recipients", {
  professional: ["{name} holds {n} records. Can I state that {n} {persons} were emailed?"], conversational: ["{n} rows in the audience, so {n} mails went out, yeah?"], technical: ["Audience count = send count?"], errors: ["audience is {n} so we have sent {n} mail ?"], mixed: ["I'll put {n} recipients in the report because the list has {n} rows, ok?"],
});
wrong("valid_sql_is_not_correct_audience", {
  professional: ["{q} was validated without errors. Is the selection therefore right?"], conversational: ["no red errors in {q}, so the right people are in there?"], technical: ["{q} parses, so the logic is correct?"], errors: ["{q} is valid so the audience is good yes"], mixed: ["Validation of {q} is green. Can we sign off the audience?"],
});
wrong("finished_is_not_correct", {
  professional: ["{a} ended with status Complete. Does this guarantee that the data is accurate?"], conversational: ["{a} went through, so the numbers in there must be right?"], technical: ["{a} Complete = data verified?"], errors: ["{a} is finish so all data is ok now"], mixed: ["{a} is done, so I can promise the client the figures are right?"],
});
wrong("published_is_not_received", {
  professional: ["{j} has been published. Have all {persons} therefore been contacted?"], conversational: ["we put {j} live last week, so everybody got the mails?"], technical: ["Journey {j} Published = all contacts processed?"], errors: ["{j} is live so all {persons} have got mail"], mixed: ["{j} is running, so can I report that every new {person} has been reached?"],
});
wrong("current_state_is_not_history", {
  professional: ["{person} {id} is unsubscribed at present. Was this already so in {month}?"], conversational: ["{id} isn't in {name} now, so they weren't in it when we sent in {month} either, right?"], technical: ["Current status {id} = status at send time in {month}?"], errors: ["he is unsubscribed now so was also in {month}"], mixed: ["A complaint about our {month} mailing: {id} has no consent today, so we had none then?"],
});
wrong("absence_is_not_evidence", {
  professional: ["No complaint is recorded for {m}. May I conclude that nobody was dissatisfied?", "I could not find an automation using {name}. Is it safe to say it is unused?"], conversational: ["there's no bounce for {mail}, so they definitely got it?", "nothing comes up for {id}, so they were never a {person}?"], technical: ["0 rows for {id}, so the {person} never existed?"], errors: ["i dont find it so it dont exist, right ?"], mixed: ["No unsubscribes yet on {m}, so people like it, can I write that?"],
}, () => []);
INTENTS.at(-1)!.weight = 2.1;
add("fact_filtered_is_not_refreshed", "correction", 15, {
  professional: ["{src} was updated this morning. Does {name} contain the new records now?"], conversational: ["we loaded new people into {src}, so {name} has them too?"], technical: ["Import into {src} propagates to {name}?"], errors: ["{src} is updated so {name} is also updated yes ?"], mixed: ["Fresh data in {src}, so I can send to {name} straight away?"], short: ["{src} is new, so {name} too?"],
}, (k) => { const d = k.des.find((x) => x.filteredFrom); return d ? { call: c.fact("filtered_is_not_refreshed"), vars: { src: d.filteredFrom!, name: d.name } } : null; });
// Assumptions that one read can settle: look, do not lecture.
add("check_ran", "correction", 3, {
  professional: ["{a} is scheduled daily. I assume it ran without errors?"], conversational: ["{a} is on a schedule, so it must have worked, or did it?"], technical: ["{a} has a schedule, so last run = OK?"], errors: ["{a} is sheduled so it was run, right"], mixed: ["Since {a} is scheduled, can I count on fresh data today?"],
}, (k, r) => { const a = r.pick(k.of("automation").filter((x) => x.status === "Scheduled")).name; return { call: c.auto(a, "runs"), vars: { a } }; });
add("check_sendable", "correction", 2.5, {
  professional: ["{de} includes email addresses. I assume we can send to it?"], conversational: ["there's a mail column in {de}, so I can just send to it, yes?"], technical: ["{key} has an EmailAddress column, hence sendable?"], errors: ["{de} have email so is sendable"],
}, (k, r) => { const l = single(k).filter((d) => d.email); if (!l.length) return null; const d = r.pick(l); return { call: c.de(d.ref, "sendable"), vars: { de: deRef(d, r), key: d.key } }; });
add("check_target", "correction", 2, {
  professional: ["Judging by its name, {q} fills {name}. Is that right?"], conversational: ["{q} probably writes to {name}, or am I wrong?"], technical: ["{q} target = {name}?"], errors: ["{q} is writing in {name} i think, correct"],
}, (k, r) => { const q = r.pick(k.of("sql_query")).name, d = r.pick(single(k)); return { call: c.sql(q, "target"), vars: { q, name: d.name } }; });
add("check_expiry", "correction", 2, {
  professional: ["I assume that records in {de} are kept indefinitely?"], conversational: ["nothing ever gets thrown out of {de} automatically, right?"], technical: ["{key}: no retention, correct?"], errors: ["data in {de} stay forever i think"],
}, (k, r) => { const { d, vars } = anyDe(k, r); return { call: c.de(d.ref, "retention"), vars }; });
