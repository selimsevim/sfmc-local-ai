// Real Marketing Cloud responses -> the shapes execute.ts reads. Written from Salesforce's public REST documentation and
// checked against one demo account in December 2026, except Content Builder, which that account refused. Anything that does not fit throws ShapeError: a wrong shape must never look like "no results".
import type { Environment } from "./catalogue.ts";
export class ShapeError extends Error { tool: string; constructor(tool: string, what: string) { super(`${tool}: ${what}`); this.tool = tool; } }

const first = (o: any, ...keys: string[]) => { for (const k of keys) if (o?.[k] !== undefined && o[k] !== null) return o[k]; return undefined; };
export const list = (tool: string, r: any): any[] => {
  const l = Array.isArray(r) ? r : first(r, "items", "entry", "fields", "results", "value");
  if (Array.isArray(l)) return l;
  if (first(r, "count", "totalResults") === 0) return [];
  throw new ShapeError(tool, "no list in the response");
};
const need = (tool: string, o: any, ...keys: string[]) => { const v = first(o, ...keys); if (v === undefined) throw new ShapeError(tool, `no ${keys[0]}`); return v; };

export function assetKind(t: any): string {
  const name = String(t?.name ?? "").toLowerCase(), id = Number(t?.id);
  if ([207, 208, 209].includes(id) || /email$/.test(name) && !/block/.test(name)) return "email";
  if (id === 4 || name === "template") return "template";
  return /block/.test(name) || (id >= 195 && id <= 230) ? "content_block" : name || "unknown";
}
/** Rows of a SOAP retrieve. An answer without an overall status is not understood, so it is an error and not "nothing found". */
function soap(tool: string, xml: string): Record<string, string>[] {
  const plain = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const overall = xml.match(/<(?:\w+:)?OverallStatus>([^<]*)</)?.[1]; if (overall === undefined || !/^(OK|MoreDataAvailable)/.test(overall)) throw new ShapeError(tool, "no successful overall status");
  return [...xml.matchAll(/<(?:\w+:)?Results\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Results>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/<(?:\w+:)?(\w+)>([^<]*)<\//g)].map((f) => [f[1], plain(f[2])])));
}
const DAYS: Record<string, number> = { 3: 1, 4: 7, 5: 30, 6: 365, days: 1, weeks: 7, months: 30, years: 365 };
export const JOURNEY_STATUS = (s: unknown) => { const x = String(s ?? ""); return ({ running: "Published", finishing: "Published" } as any)[x.toLowerCase()] ?? (x ? x[0].toUpperCase() + x.slice(1) : x); };
const text = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function normalizeResponse(env: Environment, tool: string, args: Record<string, any>, r: any): any {
  const paged = (items: any[]) => ({ items, count: first(r, "count", "totalResults") ?? items.length });
  const brief = (x: any) => ({ id: String(need(tool, x, "id", "queryDefinitionId")), name: need(tool, x, "name") });
  switch (tool) {
    case "sfmc_get_data_extensions": case "sfmc_get_data_extensions_by_category": case "sfmc_get_automations": case "sfmc_get_sql_queries":
      return paged(list(tool, r).map((x) => ({ ...brief(x), ...(tool === "sfmc_get_automations" && typeof x.status === "string" && { status: x.status }) })));
    case "sfmc_get_data_extension": {
      const keep = r.dataRetentionProperties, n = Number(first(keep, "dataRetentionPeriodLength") ?? 0), unit = String(first(keep, "dataRetentionPeriodUnitOfMeasure", "dataRetentionPeriod") ?? "").toLowerCase();
      // deType, source and shared stay undefined unless the server says so: the app must not claim to know them.
      return { ...brief(r), deType: r.deType, source: r.source, shared: r.shared, isSendable: need(tool, r, "isSendable"), sendableField: first(r, "sendableField", "sendableCustomObjectField", "sendableDataExtensionField")?.name ?? first(r, "sendableField", "sendableCustomObjectField"), retentionDays: n && DAYS[unit] ? n * DAYS[unit] : null, categoryId: text(need(tool, r, "categoryId")) };
    }
    case "sfmc_get_data_extension_fields":
      return { fields: list(tool, r).toSorted((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0)).map((f) => ({ name: need(tool, f, "name"), type: need(tool, f, "type"), length: f.length || undefined, isPrimaryKey: need(tool, f, "isPrimaryKey"), isNullable: need(tool, f, "isNullable"), defaultValue: f.defaultValue || undefined })) };
    case "sfmc_query_data_extension_rows": case "sfmc_retrieve_data_extension_record": {
      // The server returns field names in lower case. Give them back their real spelling.
      const real = new Map((env.assets.find((x) => x.kind === "data_extension" && x.key === args.key)?.fields ?? []).map((f) => [f.name.toLowerCase(), f.name]));
      const fix = (o: any) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [real.get(k.toLowerCase()) ?? k, text(v)]));
      const rows = r && !Array.isArray(r) && (r.values || r.keys) ? [r] : list(tool, r), items = rows.map((x) => (x.values || x.keys ? { keys: fix(x.keys), values: fix(x.values) } : { keys: {}, values: fix(x) }));
      if (tool === "sfmc_query_data_extension_rows") need(tool, r, "count"); // counting depends on it
      return { count: r.count ?? items.length, items };
    }
    case "sfmc_search_content_builder_assets": return paged(list(tool, r).map((x) => ({ ...brief(x), assetType: { name: assetKind(x.assetType) } })));
    case "sfmc_get_content_builder_asset": return { ...brief(r), views: r.views, modifiedDate: need(tool, r, "modifiedDate"), modifiedBy: { name: r.modifiedBy?.name ?? null }, category: { id: r.category?.id, name: r.category?.name ?? null } };
    case "sfmc_get_automation": return { ...brief(r), status: need(tool, r, "status", "statusId"), schedule: r.schedule ?? null, steps: r.steps, lastRunInstanceId: first(r, "lastRunInstanceId", "lastInstanceId", "automationInstanceId") };
    case "sfmc_get_automation_instance": return { status: need(tool, r, "status", "statusId"), startTime: first(r, "startTime", "startDate"), endTime: first(r, "endTime", "completedTime", "endDate") };
    case "sfmc_get_sql_query": return { ...brief(r), queryText: need(tool, r, "queryText"), targetName: first(r, "targetName", "targetKey"), queryUpdateTypeName: first(r, "queryUpdateTypeName", "targetUpdateTypeName") };
    case "sfmc_validate_sql_query": return { queryValid: need(tool, r, "queryValid") };
    case "sfmc_get_journey": case "sfmc_get_journeys": {
      const one = (x: any) => ({ ...brief(x), version: need(tool, x, "version"), status: JOURNEY_STATUS(need(tool, x, "status")), activities: (x.activities ?? []).map((y: any) => ({ name: first(y, "name", "key", "type") })) });
      return tool === "sfmc_get_journey" ? one(r) : paged(list(tool, r).map(one));
    }
    case "sfmc_get_contact_key_by_email_address": {
      if (r?.xml) return { keys: [...new Set(soap(tool, r.xml).map((x) => need(tool, x, "SubscriberKey")))] };
      const l = Array.isArray(r?.keys) ? r.keys : list(tool, r?.channelAddressResponseEntities ?? r).flatMap((x) => (x.contactKeyDetails ?? [x]).map((y: any) => y.contactKey));
      return { keys: [...new Set(l.filter(Boolean))] };
    }
    case "sfmc_get_email_subscription_status": {
      if (r?.xml) { const l = soap(tool, r.xml); return { status: l.length ? need(tool, l[0], "Status") : "NotFound" }; }
      const x = Array.isArray(r) ? r[0] : first(r, "items", "results", "Results")?.[0] ?? r; return { status: x === undefined ? "NotFound" : need(tool, x, "status", "Status", "subscriptionStatus") }; }
  }
  throw new ShapeError(tool, "no reader for this tool");
}
