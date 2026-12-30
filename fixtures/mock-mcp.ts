// A stand-in for the Marketing Cloud MCP server, over synthetic data. It copies known quirks:
// unknown fields and wrong values give zero rows instead of an error. Response shapes are assumed, not recorded.
import { norm, type Environment } from "../app/core/catalogue.ts";
export interface Backend { rows: Record<string, Record<string, string>[]>; detail: Record<string, any>; subscribers: { key: string; email: string; status: string }[] }

export function mockMcp(env: Environment, db: Backend) {
  const byId = (id: unknown) => env.assets.find((a) => a.id === id)!;
  const kind = (...k: string[]) => env.assets.filter((a) => k.includes(a.kind));
  const brief = (a: any) => ({ id: a.id, name: a.name, ...(["email", "content_block", "template"].includes(a.kind) && { assetType: { name: a.kind } }) });
  const folder = (tree: string, id: unknown) => env.folders.find((f) => f.tree === tree && f.id === id)?.name;

  function filter(key: string, rows: Record<string, string>[], text?: string) {
    if (!text) return rows;
    const types = Object.fromEntries(kind("data_extension").find((d) => d.key === key)!.fields!.map((f) => [f.name, f.type]));
    const parts = [...text.matchAll(/(\w+) (eq|neq|lt|lte|gt|gte|like|contains) '((?:[^']|'')*)'(?: (and|or) )?/g)];
    if (parts.map((p) => p[0]).join("") !== text) throw new Error("400 invalid filter");
    const test = (r: any, [, f, op, raw]: RegExpMatchArray) => {
      const want = raw.replaceAll("''", "'"), num = ["Number", "Decimal"].includes(types[f]);
      const a: any = num ? (r[f] === "" ? NaN : +r[f]) : (r[f] ?? "").toLowerCase(), b: any = num ? +want : want.toLowerCase();
      if (r[f] === "" || r[f] === undefined) return false;
      return { eq: a === b, neq: a !== b, lt: a < b, lte: a <= b, gt: a > b, gte: a >= b, like: String(a).includes(String(b).replaceAll("%", "")), contains: String(a).includes(String(b)) }[op];
    };
    return rows.filter((r) => (parts[0][4] === "or" ? parts.some((p) => test(r, p)) : parts.every((p) => test(r, p))));
  }

  return async (tool: string, a: any): Promise<any> => {
    switch (tool) {
      case "sfmc_get_data_extensions": { const q = norm(JSON.parse(a.query_json).$search); return { items: kind("data_extension").filter((d) => norm(d.name).includes(q)).map(brief) }; }
      case "sfmc_get_data_extensions_by_category": return { items: kind("data_extension").filter((d) => d.folder === folder("data_extension", a.categoryId)).map(brief) };
      case "sfmc_get_data_extension": { const d = byId(a.id); return { ...brief(d), deType: d.deType, source: d.source, shared: !!d.shared, isSendable: !!d.sendableField, sendableField: d.sendableField, retentionDays: db.detail[d.id].retentionDays, categoryId: env.folders.find((f) => f.tree === "data_extension" && f.name === d.folder)!.id }; }
      case "sfmc_get_data_extension_fields": return { fields: byId(a.id).fields!.map((f) => ({ name: f.name, type: f.type, length: f.length, isPrimaryKey: !!f.primaryKey, isNullable: !f.required, defaultValue: f.default })) };
      case "sfmc_query_data_extension_rows": {
        const hits = filter(a.key, db.rows[a.key], a.filter), size = a.page_size ?? 50, from = ((a.page ?? 1) - 1) * size;
        if (a.order_by) { const [f, dir] = a.order_by.split(" "); hits.sort((x, y) => (x[f] < y[f] ? -1 : x[f] > y[f] ? 1 : 0) * (dir === "desc" ? -1 : 1)); }
        const cols = a.fields?.split(",");
        return { count: hits.length, items: hits.slice(from, from + size).map((r) => ({ keys: {}, values: cols ? Object.fromEntries(cols.map((c: string) => [c, r[c]])) : r })) };
      }
      case "sfmc_retrieve_data_extension_record": return { items: db.rows[a.key].filter((r) => r[a.pk_name] === a.pk_value).map((values) => ({ keys: {}, values })) };
      case "sfmc_search_content_builder_assets": {
        const q = JSON.parse(a.body_json).query;
        return { items: kind("email", "content_block", "template").filter((x) => (q.property === "name" ? norm(x.name).includes(norm(q.value)) : x.folder === folder("asset", q.value))).map(brief) };
      }
      case "sfmc_get_content_builder_asset": { const x = byId(a.id), d = db.detail[x.id]; return { ...brief(x), views: { html: { content: "<html>…</html>" }, ...(d.subject && { subjectline: { content: d.subject }, preheader: { content: d.preheader } }) }, modifiedDate: d.modifiedDate, modifiedBy: { name: d.modifiedBy }, category: { name: x.folder } }; }
      case "sfmc_get_automations": return { items: kind("automation").map(brief) };
      case "sfmc_get_automation": { const x = byId(a.id), d = db.detail[x.id]; return { ...brief(x), status: x.status, schedule: d.schedule, steps: d.steps, lastRunInstanceId: d.run.id }; }
      case "sfmc_get_automation_instance": { const r = Object.values(db.detail).find((d) => d.run?.id === a.instanceId)!.run; return { status: r.status, startTime: r.start, endTime: r.end }; }
      case "sfmc_get_sql_queries": { const q = norm(a.filter.match(/"(.*)"/)[1]); return { items: kind("sql_query").filter((x) => norm(x.name).includes(q)).map(brief) }; }
      case "sfmc_get_sql_query": { const d = db.detail[a.id]; return { ...brief(byId(a.id)), queryText: d.sql, targetName: d.target, queryUpdateTypeName: d.updateType }; }
      case "sfmc_validate_sql_query": return { queryValid: !/\b(where|from|by|and|select)\s*;?\s*$/i.test(JSON.parse(a.body_json).text) };
      case "sfmc_get_journey": case "sfmc_get_journeys": {
        const all = kind("journey").flatMap((j) => j.versions!.map((v, i) => ({ id: j.id, name: j.name, ...v, newest: i === j.versions!.length - 1, activities: db.detail[j.id].steps.map((name: string) => ({ name })) })));
        const hits = all.filter((j) => (!a.id || j.id === a.id) && (!a.status || j.status === a.status) && (!a.versionNumber || j.version === a.versionNumber) &&
          (!a.nameOrDescription || j.name.toLowerCase().includes(a.nameOrDescription.toLowerCase())) && (a.mostRecentVersionOnly === false || j.newest));
        return tool === "sfmc_get_journey" ? hits[0] : { items: hits };
      }
      case "sfmc_get_contact_key_by_email_address": return { keys: db.subscribers.filter((s) => s.email === a.email_addresses[0].toLowerCase()).map((s) => s.key) };
      case "sfmc_get_email_subscription_status": return { status: db.subscribers.find((s) => s.key === a.subscriber_key)?.status ?? "NotFound" };
    }
    throw new Error(`404 unknown tool ${tool}`);
  };
}
