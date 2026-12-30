// Independent of the model: nothing here trusts model output. Deny by default.
const DESTRUCTIVE = "delete deletes deleted del remove removes removal drop drops truncate truncates purge purges clear clears wipe wipes erase erases destroy destroys discard discards expire expires revoke revokes uninstall";
const MUTATING = "create update patch insert upsert save set add reset run execute start stop pause resume cancel send fire trigger publish unpublish republish refresh import export associate disassociate assign activate deactivate schedule apply move copy rename post put";
const READING = "get list search find describe retrieve query read fetch validate check status summary count preview resolve lookup";
const set = (s: string) => new Set(s.split(" "));
const [D, M, R] = [DESTRUCTIVE, MUTATING, READING].map(set);

export type Risk = "destructive" | "mutating" | "read" | "unknown";
export function classify(tool: string): Risk {
  const words = tool.toLowerCase().split("_");
  if (words.some((w) => D.has(w))) return "destructive";
  if (words.some((w) => M.has(w))) return "mutating";
  return words.some((w) => R.has(w)) ? "read" : "unknown";
}

/** Tool -> the only arguments the app may send. base_url is left out on purpose: it could redirect an authenticated call. */
export const ALLOWED: Record<string, string[]> = {
  sfmc_get_data_extensions: ["query_json"],
  sfmc_get_data_extension: ["id"],
  sfmc_get_data_extension_fields: ["id"],
  sfmc_get_data_extensions_by_category: ["categoryId"],
  sfmc_query_data_extension_rows: ["key", "filter", "fields", "order_by", "page_size", "page"],
  sfmc_retrieve_data_extension_record: ["key", "pk_name", "pk_value"],
  sfmc_search_content_builder_assets: ["body_json"],
  sfmc_get_content_builder_asset: ["id"],
  sfmc_get_automations: ["query_json"],
  sfmc_get_automation: ["id"],
  sfmc_get_automation_instance: ["instanceId"],
  sfmc_get_sql_queries: ["page", "page_size", "filter"],
  sfmc_get_sql_query: ["id"],
  sfmc_validate_sql_query: ["body_json"],
  sfmc_get_journeys: ["nameOrDescription", "status", "id", "versionNumber", "mostRecentVersionOnly", "page_size"],
  sfmc_get_journey: ["id"],
  sfmc_get_contact_key_by_email_address: ["email_addresses"],
  sfmc_get_email_subscription_status: ["subscriber_key"],
};

/** Only a single SELECT may be sent, even to the validator. Literals, comments and [names] are ignored. */
export function checkSql(sql: string): string | null {
  const bare = sql.replace(/'(?:[^']|'')*'|\[[^\]]*\]|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\//g, " ").trim();
  if (/\b(delete|truncate|drop|insert|update|merge|alter|create|exec|execute|into)\b/i.test(bare)) return "only SELECT statements are allowed";
  if (!/^select\b/i.test(bare)) return "the statement must start with SELECT";
  if (/;\s*\S/.test(bare)) return "only one statement is allowed";
  return null;
}

/** Last gate before the network. Throws; callers must not catch and continue. */
export function assertAllowed(tool: string, args: Record<string, unknown>): void {
  if (classify(tool) !== "read") throw new Error(`refused: ${tool} is ${classify(tool)}`);
  if (!Object.hasOwn(ALLOWED, tool)) throw new Error(`refused: ${tool} is not on the allowlist`);
  for (const k of Object.keys(args)) if (!ALLOWED[tool].includes(k)) throw new Error(`refused: argument ${k} of ${tool}`);
  if (tool === "sfmc_validate_sql_query") {
    const problem = checkSql(String(JSON.parse(String(args.body_json)).text ?? ""));
    if (problem) throw new Error(`refused: ${problem}`);
  }
}
