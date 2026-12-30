// The app's lookups -> what the server really offers. In December 2026 Salesforce's server has no named tool for some of them, only a
// general GET and a general SOAP retrieve. Those two are never open to the model or the caller: every address is written here.
import { classify } from "./safety.ts";
export interface Wire { tool: string; args: Record<string, unknown> }
export class NotOffered extends Error {}
const id = (v: unknown) => { const s = String(v ?? ""); if (!/^[A-Za-z0-9-]{1,64}$/.test(s)) throw new Error("refused: not an id"); return s; };
const get = (path: string, query_params: Record<string, unknown> = {}): Wire => ({ tool: "sfmc_rest_get", args: { path, ...(Object.keys(query_params).length && { query_params }) } });
const odata = (a: any) => { const q = a.query_json ? JSON.parse(a.query_json) : {}; return { $page: Number(q.$page ?? a.page ?? 1), $pageSize: Number(q.$pagesize ?? a.page_size ?? 500) }; };
const subscriber = (property: string, value: unknown): Wire => ({ tool: "sfmc_soap_retrieve", args: { object_type: "Subscriber", properties: ["SubscriberKey", "EmailAddress", "Status"], filter: { property, operator: "equals", value: String(value) } } });
/** Folder types that may be asked for. Nothing else from the caller ends up in the address. */
const FOLDER_TYPES = ["queryactivity", "automations", "journey"], folderType = (v: unknown) => { const s = String(v); if (!FOLDER_TYPES.includes(s)) throw new Error("refused: not a folder type"); return s; };
/** Data extensions of another place have their own folder types: shared by the parent account, synchronized from a CRM, made by Salesforce. */
const TABLE_FOLDERS = ["dataextension", "shared_dataextension", "synchronizeddataextension", "salesforcedataextension"], tableFolders = (v: unknown) => { const s = String(v ?? "dataextension"); if (!TABLE_FOLDERS.includes(s)) throw new Error("refused: not a folder type"); return s; };
const quote = (v: unknown) => `'${String(v).replaceAll("'", "''")}'`;

const REPLACED: Record<string, (a: any) => Wire> = {
  sfmc_get_data_extension: (a) => get(`/data/v1/customobjects/${id(a.id)}`),
  sfmc_get_data_extensions_by_category: (a) => get(`/data/v1/customobjects/category/${id(a.categoryId)}`, odata(a)),
  sfmc_get_automations: (a) => get("/automation/v1/automations", (({ $page, $pageSize }) => ({ $page, $pagesize: $pageSize }))(odata(a))),
  sfmc_get_automation_instance: (a) => get(`/automation/v1/automations/instance/${id(a.instanceId)}`),
  sfmc_get_sql_queries: (a) => get("/automation/v1/queries", { $page: Number(a.page ?? 1), $pageSize: 500 }), // no name filter: the app filters the answer
  sfmc_get_sql_query: (a) => get(`/automation/v1/queries/${id(a.id)}`),
  sfmc_get_content_categories: (a) => get("/asset/v1/content/categories", odata(a)),
  sfmc_get_data_extension_folders: (a) => get("/platform/v1/categories", { $filter: `categoryType eq '${tableFolders(a.type)}'`, ...odata(a) }),
  sfmc_get_signed_in_unit: () => get("/platform/v1/tokenContext"),
  sfmc_get_activity_folders: (a) => get("/platform/v1/categories", { $filter: `categoryType eq '${folderType(a.type)}'`, ...odata(a) }),
  sfmc_retrieve_data_extension_record: (a) => { if (!/^[\w .-]+$/.test(a.pk_name)) throw new Error("refused: not a field name"); return { tool: "sfmc_query_data_extension_rows", args: { key: a.key, filter: `${a.pk_name} eq ${quote(a.pk_value)}`, page_size: 10 } }; },
  sfmc_get_contact_key_by_email_address: (a) => subscriber("EmailAddress", a.email_addresses[0]),
  sfmc_get_email_subscription_status: (a) => subscriber("SubscriberKey", a.subscriber_key),
};
export function wire(tool: string, args: Record<string, unknown>, offered: (tool: string) => boolean): Wire {
  if (offered(tool)) return { tool, args };
  const w = REPLACED[tool]?.(args);
  if (!w || !offered(w.tool)) throw new NotOffered(tool);
  if (classify(w.tool) !== "read") throw new Error(`refused: ${w.tool}`);
  return w;
}
/** The server puts a note around every answer: [tag …] Status, URL, the answer, [/tag], and a warning that the content is data. */
export function unwrap(text: string): { status?: number; body: string } {
  const m = text.match(/^\s*\[([\w-]+)[^\]\n]*\]\r?\n([\s\S]*)\r?\n\[\/\1\]/); let body = m ? m[2] : text;
  const status = body.match(/^Status: (\d{3})\b[^\n]*\n/); if (!status) return { body };
  body = body.slice(status[0].length).replace(/^(?:[A-Za-z-]+: [^\n]*(?:\n|$))*\n?/, ""); return { status: Number(status[1]), body };
}
