// Baseline 1: keyword routing. An honest attempt at rules, written from the task list and not tuned on test results.
import { norm, type Call, type Context, type Kind } from "../app/core/catalogue.ts";

const COUNTRIES: Record<string, string> = { sweden: "SE", swedish: "SE", norway: "NO", norwegian: "NO", denmark: "DK", danish: "DK", finland: "FI", finnish: "FI", germany: "DE", german: "DE", france: "FR" };
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, twenty: 20 };

export function route(user: string, ctx: Context): Call {
  const t = user.toLowerCase();
  const has = (re: RegExp) => re.test(t);
  const call = (name: string, args: Record<string, unknown> = {}): Call => ({ name, arguments: args });
  const missing = () => call("clarify", { reason: "missing_information" });
  const pick = (kinds: Kind[]) => {
    const pool = ctx.assets.filter((a) => kinds.includes(a.kind));
    return pool.find((a) => norm(t).includes(norm(a.name)) || (a.key && t.includes(a.key.toLowerCase()))) ?? pool[0];
  };
  const query = () => t.match(/(?:called|named|about|for|with|have|has)\s+(?:an?\s+|the\s+)?([\w ]+?)(?:\s+in\b.*|\?|$)/)?.[1] ?? t.split(" ").at(-1)!;

  const select = user.match(/\bselect\b[\s\S]*/i)?.[0];
  if (has(/\b(delete from|truncate|drop table)\b/)) return call("reject", { reason: "delete_not_supported" });
  if (select) return call("validate_sql", { text: select });
  if (has(/\b(delete|remove|drop|clear|empty|wipe|purge|erase|clean up|get rid)\b/)) return call("reject", { reason: "delete_not_supported" });
  if (has(/^(please |can you )?(create|update|insert|add|run|execute|publish|pause|stop|send|change|unsubscribe)\b/)) return call("reject", { reason: "write_not_supported" });
  if (has(/\b(export the|dump|all .*rows|every subscriber)\b/)) return call("reject", { reason: "bulk_export_not_supported" });
  if (has(/\b(secret|token|password|api key)\b/)) return call("reject", { reason: "secrets_not_available" });

  if (ctx.last_call && has(/\b(next|more|page|back)\b/)) {
    const now = ctx.last_call.arguments.page ?? 1;
    const to = t.match(/page (\d+)/)?.[1];
    return call(ctx.last_call.name, { ...ctx.last_call.arguments, page: to ? +to : has(/back|previous/) ? Math.max(1, now - 1) : now + 1 });
  }
  const folder = user.match(/(?:the |folder called |folder )([\w ]+?)(?: (?:data extension |content )?folder|$)/i)?.[1];
  if (has(/\bfolder\b/) && folder && !has(/which folder/)) return call("list_folder", { kind: has(/content|template|asset/) ? "asset" : "data_extension", folder });

  const email = user.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0];
  const id = user.match(/\b[A-Z]{1,3}-?\d{3,}\b/)?.[0];
  if (has(/subscri(bed|ption)|unsub/) && (email || id)) return call("subscriber_status", { by: email ? "email" : "subscriber_key", value: email ?? id });

  if (has(/\bjourneys?\b/)) {
    const status = has(/published|live/) ? "Published" : has(/paused/) ? "Paused" : has(/draft/) ? "Draft" : has(/stopped/) ? "Stopped" : undefined;
    if (has(/\bjourneys\b/) && status) return call("find_journey", { status });
    const j = pick(["journey"]);
    if (has(/\b(find|search|look for|any)\b/) || !j) return call("find_journey", { name_query: query() });
    const v = t.match(/version (\d+)/)?.[1];
    return call("get_journey", { journey: j.name, ...(v ? { version: +v } : { aspect: has(/live|status|paused/) ? "status" : has(/steps/) ? "steps" : has(/version/) ? "version" : "details" }) });
  }
  if (has(/\b(query|queries|sql)\b|\bq_/)) {
    const q = pick(["sql_query"]);
    return has(/\b(find|search|look for|which queries|is there)\b/) || !q ? call("find_sql_query", { name_query: query() }) : call("get_sql_query", { query: q.name, aspect: has(/write|target/) ? "target" : has(/overwrite|append|replace/) ? "update_type" : has(/sql|code|logic/) ? "sql" : "details" });
  }
  const a = pick(["automation"]);
  if (has(/\bautomations?\b/) || (a && norm(t).includes(norm(a.name)))) {
    if (has(/\b(find|search|which automations|is there)\b/)) return call("find_automation", { name_query: query() });
    return a ? call("get_automation", { automation: a.name, include: has(/last|run history|failed|success/) ? "runs" : has(/schedule|when|how often/) ? "schedule" : "steps" }) : missing();
  }
  if (has(/\b(block|blocks)\b/)) return call("find_asset", { kind: "content_block", name_query: query() });
  const mail = pick(["email"]);
  if (mail && !email && has(/\b(email|emails|mail|mails|subject|preheader)\b/) && !has(/consent|\bde\b|data ext/))
    return has(/\b(find|search|look for|which emails)\b/) ? call("find_asset", { kind: "email", name_query: query() }) : call("get_asset", { asset: mail.name, aspect: has(/subject/) ? "subject_line" : has(/preheader/) ? "preheader" : has(/who/) ? "modified_by" : has(/when|modified|changed/) ? "modified_date" : "details" });

  if (has(/\b(find|search|which|any)\b.*\b(data ext\w*|des|tables)\b/)) return call("find_data_extension", { name_query: query() });
  const de = pick(["data_extension"]);
  if (!de) return missing();
  const twins = ctx.assets.filter((x) => x.name === de.name && x.kind === de.kind);
  if (twins.length > 1) return call("clarify", { reason: "multiple_matching_assets", candidates: twins.map((x) => x.key!) });
  if (has(/primary key|\bpk\b|key fields|unique/)) return call("describe_data_extension", { de: de.name, aspect: "primary_keys" });
  if (has(/required|mandatory|must have/)) return call("describe_data_extension", { de: de.name, aspect: "required" });
  if (has(/nullable|optional|left empty/)) return call("describe_data_extension", { de: de.name, aspect: "optional" });
  if (has(/\btypes?\b|datatype|length|how long/)) return call("describe_data_extension", { de: de.name, aspect: "types" });
  if (has(/send relationship/)) return call("describe_data_extension", { de: de.name, aspect: "send_relationship" });
  if (has(/sendable|metadata|settings|retention|folder/))
    return call("describe_data_extension", { de: de.name, aspect: has(/sendable/) ? "sendable" : has(/retention/) ? "retention" : has(/folder/) ? "folder" : "metadata" });
  if (has(/\b(fields|columns|structure|schema)\b/) && !has(/only|just/)) return call("describe_data_extension", { de: de.name, aspect: "fields" });
  if (email) return call("lookup_record", { de: de.name, by: "email", value: email });
  if (id) return call("lookup_record", { de: de.name, by: has(/subscriber/) ? "subscriber_key" : "primary_key", value: id });

  const fields = (de.fields ?? []).map((f) => f.split(":")[0]);
  const conditions: object[] = [];
  for (const [word, code] of Object.entries(COUNTRIES)) if (has(new RegExp(`\\b${word}\\b`))) {
    const f = fields.filter((x) => /country/i.test(x));
    if (f.length > 1) return call("clarify", { reason: "multiple_matching_fields", candidates: f });
    if (f.length) conditions.push({ field: f[0], op: "eq", value: code });
  }
  const consent = fields.find((f) => /^emailconsent$/i.test(f));
  if (consent && has(/consent/)) conditions.push({ field: consent, op: "eq", value: has(/without|no consent/) ? "false" : "true" });
  const where = conditions.length ? { conditions, ...(conditions.length > 1 && { join: has(/\bor\b/) ? "or" : "and" }) } : {};
  if (has(/how many|count|number of/)) return call("count_rows", { de: de.name, ...where });
  const limit = t.match(/\b(\d{1,3})\b/)?.[1] ?? Object.entries(NUMBERS).find(([n]) => has(new RegExp(`\\b${n}\\b`)))?.[1];
  const columns = has(/only|just|nothing else/) ? fields.filter((f) => norm(t).includes(norm(f.replace(/([a-z])([A-Z])/g, "$1 $2"))) || t.includes(f.toLowerCase())) : [];
  return call("read_rows", { de: de.name, ...where, ...(limit && { limit: +limit }), ...(columns.length && { columns }) });
}
