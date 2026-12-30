// Function set 2: the lookups of set 1 unchanged, plus one function that names any change the user wants. node model/build-functions-v2.ts
// The model says what is wanted, never whether it is allowed. The app decides what it supports, checks names and asks for approval.
import { readFileSync, writeFileSync } from "node:fs";
const old: any[] = JSON.parse(readFileSync(new URL("functions.json", import.meta.url), "utf8")), s = (description: string) => ({ type: "string", minLength: 1, description }), list = (description: string) => ({ type: "array", items: { type: "string", minLength: 1 }, description });
export const OPERATIONS = ["create", "copy", "delete", "move", "rename", "edit", "change_rows", "run", "activate", "pause", "send"], TYPES = ["data_extension", "filtered_data_extension", "sql_query", "automation", "journey", "email", "content_block", "template", "folder"];
const change = { name: "propose_change", description: "Name the change the user wants, also when the app may not support it. Nothing is carried out", parameters: { type: "object", additionalProperties: false, required: ["operation"], properties: {
  operation: { type: "string", enum: OPERATIONS, description: "copy: a new one like an existing one. delete: the asset itself. change_rows: add, change, remove or empty data inside. edit: fields, settings or content" },
  asset_type: { type: "string", enum: TYPES, description: "What is changed or made" }, source: s("Existing asset or folder it is about, copied from context"), name: s("Complete new name"), destination: s("Folder it goes in"),
  same_folder: { type: "boolean", description: "True when it goes where the existing one is" }, fields: list("Field names the user gives"), queries: list("Queries an automation runs, in order"), target: s("Data extension a query writes to") } } };
const functions = old.map((f) => { if (f.name !== "reject") return f; const g = structuredClone(f); g.description = "Refuse secrets, bulk exports, what the data cannot show, and unrelated requests"; g.parameters.properties.reason.enum = g.parameters.properties.reason.enum.filter((x: string) => !/^(write|delete)_/.test(x)); return g; });
functions.splice(functions.findIndex((f) => f.name === "clarify"), 0, change);
writeFileSync(new URL("functions-v2.json", import.meta.url), JSON.stringify(functions, null, 2) + "\n");
