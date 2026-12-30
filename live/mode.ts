// What a connection may do. Checked where calls leave the app, so neither the model nor the page can get around it.
export const MODES = ["metadata", "read", "builder"] as const;
export type Mode = (typeof MODES)[number];
/** Everything that is not clearly something else is the strictest mode. */
export const asMode = (v: unknown): Mode => (MODES.includes(v as Mode) ? (v as Mode) : "metadata");
export const MODE_NAME: Record<Mode, string> = { metadata: "Metadata only", read: "Read-only", builder: "Builder" };
/** Calls that never bring back a row, a person or a subscriber. A new call is not in here until somebody puts it in. */
const METADATA = new Set(["sfmc_get_data_extensions", "sfmc_get_data_extension", "sfmc_get_data_extension_fields", "sfmc_get_data_extensions_by_category", "sfmc_get_data_extension_folders", "sfmc_search_content_builder_assets", "sfmc_get_content_builder_asset", "sfmc_get_content_categories", "sfmc_get_activity_folders", "sfmc_get_automations", "sfmc_get_automation", "sfmc_get_automation_instance", "sfmc_get_sql_queries", "sfmc_get_sql_query", "sfmc_validate_sql_query", "sfmc_get_journeys", "sfmc_get_journey", "sfmc_get_signed_in_unit"]);
/** The general tools of the server that such a call can turn into: only the plain GET, whose addresses are all written in app/core/wire.ts. */
const SENT = new Set([...METADATA, "sfmc_rest_get"]);
export class Blocked extends Error { readonly mode: Mode; constructor(mode: Mode, what: string) { super(`refused: ${what} in the mode ${mode}`); this.mode = mode; } }
export function assertMode(mode: Mode, tool: string, sent?: { tool: string; args: Record<string, unknown> }): void {
  if (mode !== "metadata") return;
  if (!METADATA.has(tool) || (sent && (!SENT.has(sent.tool) || /rowset|\/rows?\b|customobjectdata/i.test(String(sent.args.path ?? ""))))) throw new Blocked(mode, tool);
}
export const mayChange = (mode: Mode) => mode === "builder";
