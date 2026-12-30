// Function set 3: set 2, and propose_change can say more: rows with a copy, what a query reads and which rows, and steps that build on each other.  node model/build-functions-v3.ts
import { readFileSync, writeFileSync } from "node:fs";
const l: any[] = JSON.parse(readFileSync(new URL("functions-v2.json", import.meta.url), "utf8")), f = l.find((x) => x.name === "propose_change"), p = f.parameters.properties, conditions = structuredClone(l.find((x) => x.name === "read_rows").parameters.properties.conditions);
f.description = "Name the change the user wants, also when the app may not support it. Several things: one call for each, in the order they are made; later calls name earlier ones as step 1, step 2. Nothing is carried out";
p.source.description = "Existing asset or folder it is about, copied from context, or an earlier step"; p.destination.description = "Folder it goes in, or an earlier step"; p.fields.description = "Field names the user gives. With copy: extra fields"; p.queries.description = "Queries an automation runs, in order: names or earlier steps"; p.target.description = "Data extension a query writes to: a name or an earlier step";
p.with_rows = { type: "boolean", description: "True when a copy of a data extension must also have the rows" };
p.reads_from = { type: "string", minLength: 1, description: "Data extension a new query reads: a name or an earlier step" };
p.conditions = { ...conditions, description: "Which rows a new query takes" };
p.update_type = { type: "string", enum: ["overwrite", "append", "update"], description: "What a query does with rows already in the target, when the user says so" };
writeFileSync(new URL("functions-v3.json", import.meta.url), JSON.stringify(l, null, 2) + "\n");
