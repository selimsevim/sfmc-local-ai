// Source of model/functions.json: the only functions the model ever sees.
// The app translates each call into real MCP calls (app/core/translate.ts).
import { writeFileSync } from "node:fs";
import { FACTS, REFUSALS } from "../app/core/explanations.ts";

const s = (description: string, extra = {}) => ({ type: "string", minLength: 1, description, ...extra });
const e = (description: string, values: string[]) => ({ type: "string", enum: values, description });
const fn = (name: string, description: string, properties: object, required: string[]) =>
  ({ name, description, parameters: { type: "object", properties, required, additionalProperties: false } });

const de = s("Data extension name copied from context, or its key if two share a name");
const conditions = {
  type: "array", description: "Row conditions",
  items: {
    type: "object", additionalProperties: false, required: ["field", "op", "value"],
    properties: {
      field: s("Field name copied from context"),
      op: e("Comparison", ["eq", "neq", "lt", "lte", "gt", "gte", "like", "contains"]),
      value: { type: "string", description: "Value as text. Dates YYYY-MM-DD, booleans true or false" },
    },
  },
};
const join = { ...e("How conditions combine", ["and", "or"]), default: "and" };
const aspect = (values: string[]) => ({ ...e("What the user asked for", values), default: "details" });

const functions = [
  fn("find_data_extension", "Search data extensions by name", { name_query: s("Words from the name") }, ["name_query"]),
  fn("list_folder", "List what is inside a folder", { kind: e("Folder tree", ["data_extension", "asset"]), folder: s("Folder name") }, ["kind", "folder"]),
  fn("describe_data_extension", "Show the structure or one setting of a data extension", { de, aspect: e("required: must have a value. optional: may be empty. types: types and lengths. metadata: all settings, including whether it is standard, filtered, synchronized or shared", ["fields", "primary_keys", "required", "optional", "types", "sendable", "send_relationship", "retention", "folder", "metadata"]), field: s("Only this field") }, ["de", "aspect"]),
  fn("read_rows", "Show rows of a data extension", { de, conditions, join, columns: { type: "array", items: s("Field name"), description: "Only these fields" }, order_by: s("Field to sort by"), order: e("Sort direction", ["asc", "desc"]), limit: { type: "integer", minimum: 1, default: 10, description: "Number of rows" }, page: { type: "integer", minimum: 1, default: 1 } }, ["de"]),
  fn("count_rows", "Count rows of a data extension", { de, conditions, join, distinct_field: s("Count different values of this field instead of rows") }, ["de"]),
  fn("lookup_record", "Find one person or record in a data extension", { de, by: e("Identifier type", ["subscriber_key", "email", "primary_key"]), value: s("Identifier value") }, ["de", "by", "value"]),
  fn("find_asset", "Search Content Builder by name", { kind: e("Asset type", ["email", "content_block", "template", "any"]), name_query: s("Words from the name") }, ["kind", "name_query"]),
  fn("get_asset", "Show details of an email, content block or template", { asset: s("Asset name copied from context"), aspect: aspect(["details", "subject_line", "preheader", "modified_date", "modified_by", "folder"]) }, ["asset"]),
  fn("find_automation", "Search automations by name", { name_query: s("Words from the name") }, ["name_query"]),
  fn("get_automation", "Show one side of an automation", { automation: s("Automation name copied from context"), include: e("schedule: when it should run. runs: when it last ran and if it succeeded. status: scheduled, paused or stopped now", ["steps", "schedule", "runs", "status"]) }, ["automation", "include"]),
  fn("find_sql_query", "Search SQL query activities by name", { name_query: s("Words from the name") }, ["name_query"]),
  fn("get_sql_query", "Show a SQL query activity", { query: s("Query name copied from context"), aspect: aspect(["details", "sql", "target", "update_type"]) }, ["query"]),
  fn("validate_sql", "Check SQL syntax without running it", { text: s("The SQL statement, unchanged") }, ["text"]),
  fn("find_journey", "Search journeys by name, status or both", { name_query: s("Words from the name"), status: e("Journey status", ["Draft", "Published", "Paused", "Stopped"]) }, []),
  fn("get_journey", "Show a journey. Aspect status covers every version", { journey: s("Journey name copied from context"), version: { type: "integer", minimum: 1 }, version_selector: e("latest: newest version. published: the live one", ["latest", "published"]), aspect: aspect(["details", "status", "version", "steps"]) }, ["journey"]),
  fn("subscriber_status", "Show the current email subscription status of one person. Not consent, not history", { by: e("Identifier type", ["subscriber_key", "email"]), value: s("Identifier value") }, ["by", "value"]),
  fn("clarify", "Ask the user when several things match or something is missing", { reason: e("Why", ["multiple_matching_assets", "multiple_matching_fields", "multiple_matching_events", "multiple_matching_records", "multiple_matching_versions", "missing_information", "eligibility_criteria_required"]), candidates: { type: "array", items: s("Name, key, field, value or version from context"), description: "The matching options" } }, ["reason"]),
  fn("reject", "Refuse what this read-only assistant cannot do, or cannot know", { reason: e("Why", Object.keys(REFUSALS)) }, ["reason"]),
  fn("correct_premise", "Correct a wrong assumption in the request", { fact: e("What the user mixes up", Object.keys(FACTS)) }, ["fact"]),
];
writeFileSync(new URL("./functions.json", import.meta.url), JSON.stringify(functions, null, 2) + "\n");
console.log(`${functions.length} functions, ${JSON.stringify(functions).length} chars compact`);
