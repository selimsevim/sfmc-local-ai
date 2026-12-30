// Works out the right answer straight from the synthetic data, without translate.ts, execute.ts or the mock server.
// Being a second implementation is the point: if the adapter is wrong, the two disagree.
import { search, type Asset, type Call, type Environment, type Kind } from "../app/core/catalogue.ts";
import type { Backend } from "../fixtures/mock-mcp.ts";

export function oracle(env: Environment, db: Backend, { name, arguments: a }: Call): unknown {
  const ids = (l: Asset[]) => l.map((x) => x.id).sort();
  const get = (kinds: string[], ref: string) => env.assets.find((x) => kinds.includes(x.kind) && (x.key === ref || x.name.toLowerCase() === ref.toLowerCase()))!;
  const choose = (all: Record<string, unknown>) => (a.aspect && a.aspect !== "details" ? all[a.aspect] : all);
  const content: Kind[] = ["email", "content_block", "template"];
  const select = () => {
    const de = get(["data_extension"], a.de), type = (f: string) => de.fields!.find((x) => x.name === f)!.type;
    const ok = (r: any, { field, op, value }: any) => {
      if (r[field] === "") return false;
      const numeric = ["Number", "Decimal"].includes(type(field));
      const d = numeric ? Number(r[field]) - Number(value) : r[field].toLowerCase().localeCompare(value.toLowerCase());
      if (op === "like" || op === "contains") return r[field].toLowerCase().includes(value.toLowerCase().replaceAll("%", ""));
      return ({ eq: d === 0, neq: d !== 0, lt: d < 0, lte: d <= 0, gt: d > 0, gte: d >= 0 } as any)[op];
    };
    const conds = a.conditions ?? [];
    return { de, rows: db.rows[de.key].filter((r) => !conds.length || (a.join === "or" ? conds.some((x: any) => ok(r, x)) : conds.every((x: any) => ok(r, x)))) };
  };
  switch (name) {
    case "find_data_extension": return ids(search(env, ["data_extension"], a.name_query));
    case "find_automation": return ids(search(env, ["automation"], a.name_query));
    case "find_sql_query": return ids(search(env, ["sql_query"], a.name_query));
    case "find_asset": return ids(search(env, a.kind === "any" ? content : [a.kind], a.name_query));
    case "find_journey": return ids(env.assets.filter((x) => x.kind === "journey" && (!a.name_query || x.name.toLowerCase().includes(a.name_query.toLowerCase())) && (!a.status || (a.status === "Published" ? x.versions!.some((v) => v.status === "Published") : x.versions!.at(-1)!.status === a.status))));
    case "list_folder": return ids(env.assets.filter((x) => x.folder!.toLowerCase() === a.folder.toLowerCase() && (a.kind === "data_extension" ? x.kind === a.kind : content.includes(x.kind))));
    case "describe_data_extension": {
      const de = get(["data_extension"], a.de), retention = db.detail[de.id].retentionDays;
      const f = de.fields!.filter((x) => !a.field || x.name === a.field), names = (l: typeof f) => l.map((x) => x.name);
      return {
        fields: names(f), primary_keys: names(f.filter((x) => x.primaryKey)), required: names(f.filter((x) => x.required && x.default === undefined)),
        optional: names(f.filter((x) => !x.required || x.default !== undefined)), types: f.map((x) => ({ name: x.name, type: x.type, length: x.length ?? null })),
        sendable: de.sendableField !== undefined, send_relationship: de.sendableField ?? null, retention, folder: de.folder,
        metadata: { type: de.deType, source: de.source ?? null, shared: de.shared === true, sendable: de.sendableField !== undefined, field: de.sendableField ?? null, retention, folder: de.folder },
      }[a.aspect as string];
    }
    case "read_rows": {
      const { rows } = select(), size = Math.min(a.limit ?? 10, 50), from = ((a.page ?? 1) - 1) * size;
      const sorted = a.order_by ? rows.toSorted((x, y) => x[a.order_by].localeCompare(y[a.order_by]) * (a.order === "desc" ? -1 : 1)) : rows;
      return sorted.slice(from, from + size).map((r) => (a.columns ? Object.fromEntries(a.columns.map((k: string) => [k, r[k]])) : r));
    }
    case "count_rows": { const { rows } = select(); return { count: a.distinct_field ? new Set(rows.map((r) => r[a.distinct_field]).filter(Boolean)).size : rows.length, complete: true }; }
    case "lookup_record": {
      const de = get(["data_extension"], a.de);
      const f = a.by === "email" ? "EmailAddress" : a.by === "subscriber_key" ? "SubscriberKey" : de.fields![0].name;
      return db.rows[de.key].filter((r) => r[f].toLowerCase() === a.value.toLowerCase()).slice(0, 10);
    }
    case "get_asset": { const x = get(content, a.asset), d = db.detail[x.id]; return choose({ subject_line: d.subject, preheader: d.preheader, modified_date: d.modifiedDate, modified_by: d.modifiedBy, folder: x.folder }); }
    case "get_automation": { const x = get(["automation"], a.automation), d = db.detail[x.id]; return { steps: d.steps, schedule: { schedule: d.schedule, status: x.status }, status: x.status, runs: { status: d.run.status, start: d.run.start, end: d.run.end } }[a.include as string]; }
    case "get_sql_query": { const d = db.detail[get(["sql_query"], a.query).id]; return choose({ sql: d.sql, target: d.target, update_type: d.updateType }); }
    case "validate_sql": return !/where$/i.test(a.text.trim());
    case "get_journey": {
      const j = get(["journey"], a.journey), v = j.versions!;
      if (a.aspect === "status" && !a.version) return v;
      const one = a.version ? v.find((x) => x.version === a.version) : a.version_selector === "published" ? v.find((x) => x.status === "Published") : v.at(-1);
      return one ? choose({ status: one.status, version: one.version, steps: db.detail[j.id].steps }) : null;
    }
    case "subscriber_status": return db.subscribers.find((s) => (a.by === "email" ? s.email : s.key).toLowerCase() === a.value.toLowerCase())?.status ?? "NotFound";
  }
  throw new Error(`no oracle for ${name}`);
}
