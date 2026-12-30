// Compact model call -> real MCP calls. Pure: no network, no credentials.
import { foldersNamed, pathOf } from "./folders.ts";
import { ASSET_KINDS, resolve, type Asset, type Call, type Environment, type Kind } from "./catalogue.ts";
import { FACTS } from "./explanations.ts";
import { assertAllowed, checkSql } from "./safety.ts";

export const MAX_ROWS = 50;
export const STRUCTURE = ["fields", "primary_keys", "required", "optional", "types"];
/** An argument that is only known once an earlier step has answered. */
export interface FromStep { $fromStep: number; value: string }
export interface Step { tool: string; args: Record<string, unknown> }
export type Outcome =
  | { type: "plan"; steps: Step[]; notes: string[] }
  | { type: "clarify"; reason: string; candidates: string[] }
  | { type: "reject"; reason: string; text?: string }
  | { type: "correct"; fact: string; text: string }
  | { type: "not_found"; what: string };

class Stop extends Error {
  outcome: Outcome;
  constructor(outcome: Outcome) { super(outcome.type); this.outcome = outcome; }
}

function one(env: Environment, kinds: Kind[], ref: string): Asset {
  const hits = resolve(env, kinds, ref);
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) throw new Stop({ type: "clarify", reason: "multiple_matching_assets", candidates: hits.map((h) => h.key) });
  throw new Stop({ type: "not_found", what: ref });
}

function fieldName(de: Asset, name: string): string {
  const f = de.fields?.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!f) throw new Stop({ type: "not_found", what: `${de.name}.${name}` });
  return f.name;
}

export function renderFilter(de: Asset, conditions: { field: string; op: string; value: string }[], join = "and"): string {
  // Salesforce answers "contains" with an error, but takes like '%x%' (checked live, 29 December 2026). There _ means any character, and [_] a real underscore. "like" without a % would only find exact matches.
  return conditions.map((c) => { const text = c.op === "contains" || (c.op === "like" && !c.value.includes("%")); return `${fieldName(de, c.field)} ${text ? "like" : c.op} '${text ? "%" : ""}${(c.op === "contains" ? c.value.replace(/[[%_]/g, "[$&]") : c.value).replaceAll("'", "''")}${text ? "%" : ""}'`; }).join(` ${join} `);
}

/** SFMC search wants one distinctive word; the app filters the response on the rest. */
const distinctive = (q: string) => q.replace(/[*%]/g, " ").split(/\s+/).filter(Boolean).sort((a, b) => b.length - a.length)[0] ?? "";

export function translate(env: Environment, call: Call): Outcome {
  try {
    const outcome = plan(env, call);
    if (outcome.type === "plan") for (const s of outcome.steps) assertAllowed(s.tool, s.args);
    return outcome;
  } catch (err) {
    if (err instanceof Stop) return err.outcome;
    throw err;
  }
}

function plan(env: Environment, { name, arguments: a }: Call): Outcome {
  const go = (steps: [string, Record<string, unknown>][], notes: string[] = []): Outcome =>
    ({ type: "plan", steps: steps.map(([t, args]) => ({ tool: `sfmc_${t}`, args })), notes });
  const word = (q: string) => {
    const w = distinctive(q);
    if (!w) throw new Stop({ type: "clarify", reason: "missing_information", candidates: [] });
    return w;
  };
  const nameSearch = (q: string, folderId?: string) => JSON.stringify({
    page: { page: 1, pageSize: 25 },
    query: folderId
      ? { property: "category.id", simpleOperator: "equal", value: folderId }
      : { property: "name", simpleOperator: "like", value: q },
  });

  switch (name) {
    case "find_data_extension":
      return go([["get_data_extensions", { query_json: JSON.stringify({ $search: word(a.name_query) }) }]]);
    case "list_folder": {
      const hits = foldersNamed(env, a.kind, a.folder);
      if (hits.length > 1) return { type: "clarify", reason: "multiple_matching_assets", candidates: hits.map((h) => pathOf(env, h)) };
      if (!hits.length) return { type: "not_found", what: a.folder };
      return go([a.kind === "data_extension"
        ? ["get_data_extensions_by_category", { categoryId: hits[0].id }]
        : ["search_content_builder_assets", { body_json: nameSearch("", hits[0].id) }]]);
    }
    case "describe_data_extension": {
      const de = one(env, ["data_extension"], a.de);
      if (a.field) fieldName(de, a.field);
      return go([[STRUCTURE.includes(a.aspect) ? "get_data_extension_fields" : "get_data_extension", { id: de.id }]]);
    }
    case "read_rows": case "count_rows": {
      const de = one(env, ["data_extension"], a.de);
      const args: Record<string, unknown> = { key: de.key };
      const notes: string[] = [];
      if (a.conditions?.length) args.filter = renderFilter(de, a.conditions, a.join);
      if (name === "count_rows") {
        const distinct = a.distinct_field && fieldName(de, a.distinct_field);
        const keys = de.fields!.filter((f) => f.primaryKey);
        if (distinct && !(keys.length === 1 && keys[0].name === distinct)) {
          // The server cannot count distinct values: the executor reads pages and says if it had to stop early.
          Object.assign(args, { fields: distinct, page_size: MAX_ROWS });
          notes.push("Distinct count, computed locally from the rows read.");
        } else {
          args.page_size = 1;
          notes.push("Use the count in the response, not the number of rows returned.");
        }
      } else {
        if (a.columns?.length) args.fields = a.columns.map((c: string) => fieldName(de, c)).join(",");
        args.page_size = Math.min(a.limit ?? 10, MAX_ROWS);
        if (a.order_by) {
          args.order_by = `${fieldName(de, a.order_by)} ${a.order ?? "asc"}`;
          notes.push("Marketing Cloud may return fewer rows when sorting.");
        }
        if (a.page) args.page = a.page;
        if (a.limit > MAX_ROWS) notes.push(`Showing ${MAX_ROWS} rows per page; ${a.limit} were requested.`);
      }
      return go([["query_data_extension_rows", args]], notes);
    }
    case "lookup_record": {
      const de = one(env, ["data_extension"], a.de);
      const pks = de.fields!.filter((f) => f.primaryKey);
      const wanted = a.by === "email" ? de.fields!.find((f) => f.type === "EmailAddress")
        : a.by === "subscriber_key" ? de.fields!.find((f) => /^(subscriber|contact)_?key$/i.test(f.name))
          // Many accounts name it differently. The send relationship says which field it is.
          ?? de.fields!.find((f) => f.name === de.sendableField && f.type !== "EmailAddress")
        : pks.length === 1 ? pks[0] : undefined;
      if (!wanted) return { type: "clarify", reason: "missing_information", candidates: pks.map((f) => f.name) };
      return go([wanted.primaryKey && pks.length === 1
        ? ["retrieve_data_extension_record", { key: de.key, pk_name: wanted.name, pk_value: a.value }]
        : ["query_data_extension_rows", { key: de.key, filter: renderFilter(de, [{ field: wanted.name, op: "eq", value: a.value }]), page_size: 10 }]]);
    }
    case "find_asset":
      return go([["search_content_builder_assets", { body_json: nameSearch(word(a.name_query)) }]],
        a.kind === "any" ? [] : [`Keep only assets of type ${a.kind}.`]);
    case "get_asset":
      return go([["get_content_builder_asset", { id: one(env, ASSET_KINDS, a.asset).id }]], ["Strip HTML before display."]);
    case "find_automation":
      return go([["get_automations", {}]], ["Filter by name locally: server-side filters return 400 for some expressions."]);
    case "get_automation": {
      const id = one(env, ["automation"], a.automation).id;
      const steps: [string, Record<string, unknown>][] = [["get_automation", { id }]];
      // UNVERIFIED against a live tenant: where the instance id appears in the first response.
      if (a.include === "runs") steps.push(["get_automation_instance", { instanceId: { $fromStep: 0, value: "last instance id" } satisfies FromStep }]);
      return go(steps);
    }
    case "find_sql_query":
      return go([["get_sql_queries", { page: 1, page_size: 25, filter: `name like "${word(a.name_query).replaceAll('"', "")}"` }]]);
    case "get_sql_query":
      return go([["get_sql_query", { id: one(env, ["sql_query"], a.query).id }]]);
    case "validate_sql":
      return checkSql(a.text) ? { type: "reject", reason: "write_not_supported" }
        : go([["validate_sql_query", { body_json: JSON.stringify({ text: a.text }) }]]);
    case "find_journey":
      if (!a.name_query && !a.status) return { type: "clarify", reason: "missing_information", candidates: [] };
      return go([["get_journeys", { ...(a.name_query && { nameOrDescription: a.name_query }), ...(a.status && { status: a.status }), page_size: 50,
        // A live journey can have a newer draft, so "newest version only" would hide it.
        ...(a.status === "Published" && { mostRecentVersionOnly: false }) }]]);
    case "get_journey": {
      const id = one(env, ["journey"], a.journey).id;
      // get_journey takes no version, so versions go through the list call.
      if (a.version) return go([["get_journeys", { id, versionNumber: a.version, mostRecentVersionOnly: false }]]);
      if (a.aspect === "status") return go([["get_journeys", { id, mostRecentVersionOnly: false }]]); // a live version can sit behind a newer draft
      if (a.version_selector === "published") return go([["get_journeys", { id, status: "Published", mostRecentVersionOnly: false }]]);
      if (a.version_selector === "latest") return go([["get_journeys", { id, mostRecentVersionOnly: true }]]);
      return go([["get_journey", { id }]]);
    }
    case "subscriber_status":
      return go(a.by === "subscriber_key" ? [["get_email_subscription_status", { subscriber_key: a.value }]] : [
        ["get_contact_key_by_email_address", { email_addresses: [a.value] }],
        ["get_email_subscription_status", { subscriber_key: { $fromStep: 0, value: "contact key" } satisfies FromStep }],
      ]);
    case "clarify": return { type: "clarify", reason: a.reason, candidates: a.candidates ?? [] };
    case "reject": return { type: "reject", reason: a.reason };
    case "correct_premise": return { type: "correct", fact: a.fact, text: FACTS[a.fact] };
    default: throw new Error(`refused: unknown function ${name}`);
  }
}
