// A stand-in for Salesforce's MCP server, for tests: sign-in with PKCE, tool labels, and answers shaped like the public REST documentation.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { ALLOWED } from "../app/core/safety.ts";
import type { Environment } from "../app/core/catalogue.ts";
import { mockMcp, type Backend } from "../fixtures/mock-mcp.ts";

export async function fakeServer(env: Environment, db: Backend, o: { /** the business unit of the sign-in */ unit?: string; deny?: string[]; flaky?: string; outage?: string; /** does the change, but answers with an error */ unclear?: string; /** the search does not show changes yet; "no id": and the answer to a create has no id */ late?: "id" | "no id"; /** pages of more than 50 are refused, cut to 50, or cut so that items are left out */ pages?: "refused" | "cut" | "gaps" } = {}) {
  const mock = mockMcp(env, db), called: string[] = [], failed = new Set<string>(), tokens = new Set<string>(), codes = new Map<string, string>(); let logins = 0, refreshes = 0;
  // What the real server offered in December 2026: own tools for some lookups, and two general read tools for the rest.
  const extra: Record<string, string[]> = { sfmc_get_journeys: ["page"], sfmc_rest_get: ["path", "query_params"], sfmc_soap_retrieve: ["object_type", "properties", "filter", "batch_size"] }, own = ["sfmc_get_data_extensions", "sfmc_get_journeys", "sfmc_get_data_extension_fields", "sfmc_query_data_extension_rows", "sfmc_get_journey", "sfmc_validate_sql_query", "sfmc_get_content_builder_asset", "sfmc_get_automation", "sfmc_search_content_builder_assets"];
  const tools = [...own, "sfmc_rest_get", "sfmc_soap_retrieve"].map((name) => ({ name, description: "", inputSchema: { type: "object" as const, properties: Object.fromEntries([...(ALLOWED[name] ?? []), ...(extra[name] ?? []), "base_url"].map((k) => [k, {}])) }, annotations: { readOnlyHint: true } }))
    .concat(["sfmc_delete_data_extension", "sfmc_create_journey", "sfmc_run_automation"].map((name) => ({ name, description: "", inputSchema: { type: "object" as const, properties: {} }, annotations: { readOnlyHint: false } })) as any);
  for (const [name, need, more = []] of [["sfmc_create_folder", ["content_type", "name", "parent_folder_id"]], ["sfmc_create_content_folder", [], ["name", "parent_id", "body_json"]], ["sfmc_create_data_extension", ["body_json"]], ["sfmc_create_sql_query", ["body_json"]], ["sfmc_rest_create", ["path", "body"], ["query_params"]], ["sfmc_delete_folder", ["folder_id"]], ["sfmc_delete_content_folder", ["id"], ["force"]], ["sfmc_rest_delete", ["path"], ["query_params"]], ["sfmc_soap_delete", ["object_type"], ["keys", "properties"]]] as [string, string[], string[]?][]) (tools as any[]).push({ name, description: "", inputSchema: { type: "object", properties: Object.fromEntries([...need, ...more].map((k) => [k, {}])), required: need }, annotations: { readOnlyHint: false, destructiveHint: /delete/.test(name) } });
  const gone: any[] = [], changes: { tool: string; args: any }[] = [], more = env as any; let made = 5000; const drop = (l: any[] | undefined, f: (x: any) => boolean) => { const i = l?.findIndex(f) ?? -1; if (i < 0) throw new Error("404"); l!.splice(i, 1); return { ok: true }; };
  const kind = (...k: string[]) => env.assets.filter((a) => k.includes(a.kind)), byId = (id: unknown) => env.assets.find((a) => a.id === id)!;
  const page = (l: any[], q: any) => { const p = Number(q?.$page ?? q?.page ?? 1), want = Number(q?.$pagesize ?? q?.$pageSize ?? q?.page_size ?? q?.pageSize ?? 50), s = o.pages === "cut" ? Math.min(want, 50) : want; if (o.pages === "refused" && want > 50) throw new Error("400 Bad Request"); return { count: l.length, page: p, pageSize: s, items: l.slice((p - 1) * s, o.pages === "gaps" ? (p - 1) * s + Math.min(s, 50) : p * s) }; };
  const TYPES: any = { email: { id: 208, name: "htmlemail" }, template: { id: 4, name: "template" }, content_block: { id: 197, name: "htmlblock" } };
  const folder = (tree: string, name?: string) => env.folders.find((f) => f.tree === tree && f.name === name);
  const de = (d: any) => ({ id: d.id, name: d.name, key: d.key, isSendable: !!d.sendableField, ...(d.sendableField && { sendableCustomObjectField: d.sendableField }), categoryId: Number(folder("data_extension", d.folder)?.id), dataRetentionProperties: db.detail[d.id].retentionDays ? { dataRetentionPeriodLength: db.detail[d.id].retentionDays, dataRetentionPeriodUnitOfMeasure: 3 } : {} });
  const asset = (a: any) => { const d = db.detail[a.id]; return { id: Number(a.id), customerKey: a.key, name: a.name, assetType: TYPES[a.kind], category: { id: 1, name: a.folder }, modifiedDate: d.modifiedDate, modifiedBy: { id: 7, name: d.modifiedBy }, views: { html: { content: "<html></html>" }, ...(d.subject && { subjectline: { content: d.subject }, preheader: { content: d.preheader } }) } }; };
  const automation = (a: any) => ({ id: a.id, key: a.key, name: a.name, status: a.status, lastRunTime: db.detail[a.id].run.start, lastRunInstanceId: db.detail[a.id].run.id });
  const query = (a: any) => { const d = db.detail[a.id]; return { queryDefinitionId: a.id, key: a.key, name: a.name, queryText: d.sql, targetName: d.target, targetUpdateTypeName: d.updateType, ...(a.categoryId && { categoryId: a.categoryId }) }; };
  async function answer(tool: string, a: any): Promise<any> {
    const q = a.query_json ? JSON.parse(a.query_json) : a;
    switch (tool) {
      case "sfmc_rest_get": {
        const p = a.path as string, v = { ...a.query_params }, end = p.split("/").at(-1)!;
        for (const [re, name, args] of [[/^\/data\/v1\/customobjects\/category\//, "by_category", { ...v, categoryId: end }], [/^\/data\/v1\/customobjects\/[^/]+$/, "sfmc_get_data_extension", { id: end }], [/^\/automation\/v1\/automations$/, "sfmc_get_automations", v], [/^\/automation\/v1\/automations\/instance\//, "sfmc_get_automation_instance", { instanceId: end }], [/^\/automation\/v1\/queries$/, "sfmc_get_sql_queries", v], [/^\/automation\/v1\/queries\/[^/]+$/, "sfmc_get_sql_query", { id: end }], [/^\/asset\/v1\/content\/categories$/, "sfmc_get_content_categories", v], [/^\/platform\/v1\/categories$/, "de_folders", v]] as [RegExp, string, any][]) if (re.test(p)) { if (o.deny?.includes(name)) throw new Error("403"); return answer(name, args); }
        if (p === "/platform/v1/tokenContext" && o.unit) return { enterprise: { id: 1 }, organization: { id: Number(o.unit) }, user: { id: 7 } };
        throw new Error("404");
      }
      case "sfmc_soap_retrieve": {
        const { property, value } = a.filter, keys = property === "EmailAddress" ? (await mock("sfmc_get_contact_key_by_email_address", { email_addresses: [value] })).keys : [value];
        const rows = await Promise.all(keys.map(async (k: string) => [k, (await mock("sfmc_get_email_subscription_status", { subscriber_key: k })).status])), known = rows.filter((r: any) => r[1] !== "NotFound");
        return { xml: `<RetrieveResponseMsg><OverallStatus>OK</OverallStatus>${known.map((r: any) => `<Results xsi:type="Subscriber"><SubscriberKey>${r[0]}</SubscriberKey><Status>${r[1]}</Status></Results>`).join("")}</RetrieveResponseMsg>` };
      }
      case "sfmc_validate_sql_query": { const q = JSON.parse(a.body_json).text as string, bad = [...q.matchAll(/\bfrom\s+\[([^\]]+)\]/gi)].map((m) => m[1]).find((n) => !env.assets.some((x) => x.kind === "data_extension" && x.name === n)); if (bad) return { queryValid: false, errors: [{ message: `An error occurred while checking the query syntax. Errors: [${bad}] is not a known data extension or system data view.\r\n` }], warnings: [] }; return mock(name, a); }
      case "sfmc_create_folder": { const tree = ({ dataextension: "data_extension", queryactivity: "sql_query", automations: "automation" } as any)[a.content_type], f = { tree, name: a.name, id: String(++made), parent: a.parent_folder_id }; (tree === "data_extension" ? env.folders : (more.activityFolders ??= [])).push(f as any); return { xml: "<CreateResponse><Results><StatusCode>OK</StatusCode></Results><OverallStatus>OK</OverallStatus></CreateResponse>" }; }
      case "sfmc_create_content_folder": { env.folders.push({ tree: "asset", name: a.name, id: String(++made), parent: String(a.parent_id) } as any); return { id: made }; }
      case "sfmc_create_data_extension": { const b = JSON.parse(a.body_json), n = `de-${++made}`; env.assets.push({ kind: "data_extension", id: n, name: b.name, key: b.key, folder: env.folders.find((f) => f.id === String(b.categoryId))?.name, sendableField: b.sendableCustomObjectField, fields: b.fields.map((f: any) => ({ name: f.name, type: f.type, length: f.length, primaryKey: f.isPrimaryKey, required: !f.isNullable })) } as any); db.detail[n] = {} as any; (db as any).rows[b.key] = []; (db as any).rows[n] = []; (db as any).rows[b.name] = []; return o.late === "no id" ? { status: "accepted" } : { id: n, key: b.key }; }
      case "sfmc_create_sql_query": { const b = JSON.parse(a.body_json), n = `00000000-0000-4000-8000-${String(++made).padStart(12, "0")}`; env.assets.push({ kind: "sql_query", id: n, name: b.name, key: b.key, categoryId: b.categoryId } as any); db.detail[n] = { sql: b.queryText, target: b.targetName, updateType: ["Overwrite", "Update", "Append"][b.targetUpdateTypeId] } as any; return { queryDefinitionId: n }; }
      case "sfmc_rest_create": { const b = a.body, n = `automation-${++made}`; if (!b.steps.every((s: any) => s.activities.every((x: any) => env.assets.some((y) => y.kind === "sql_query" && y.id === x.activityObjectId)))) throw new Error("404"); env.assets.push({ kind: "automation", id: n, name: b.name, key: b.key, status: "Building", categoryId: b.categoryId } as any); db.detail[n] = { run: {}, schedule: null, steps: b.steps.map((s: any) => ({ step: s.stepNumber + 1, name: s.annotation, activities: s.activities })) } as any; return { id: n, name: b.name, key: b.key, statusId: 1 }; }
      case "sfmc_delete_folder": return drop(env.folders.some((f) => f.id === a.folder_id) ? env.folders : more.activityFolders, (f) => f.id === a.folder_id);
      case "sfmc_delete_content_folder": return drop(env.folders, (f) => f.tree === "asset" && f.id === a.id);
      case "sfmc_rest_delete": return drop(env.assets, (x) => x.kind === "sql_query" && x.id === a.path.split("/").at(-1));
      case "sfmc_soap_delete": { const l = env.assets, i = l.findIndex((x) => x.kind === (a.object_type === "Automation" ? "automation" : "data_extension") && x.key === a.keys.CustomerKey); if (i >= 0) gone.push(...l.splice(i, 1)); return { xml: `<DeleteResponse><Results><StatusCode>${i < 0 ? "Error" : "OK"}</StatusCode></Results><OverallStatus>${i < 0 ? "Error" : "OK"}</OverallStatus></DeleteResponse>` }; }
      case "by_category": return page(kind("data_extension").filter((d: any) => folder("data_extension", d.folder)?.id === a.categoryId).map(de), a);
      case "de_folders": return page((/dataextension'/.test(a.$filter) ? env.folders.filter((f) => f.tree === "data_extension" && ((f as any).type ?? "dataextension") === a.$filter.match(/'(\w+)'/)[1]) : ((env as any).activityFolders ?? []).filter((f: any) => a.$filter.includes(`'${{ sql_query: "queryactivity", automation: "automations", journey: "journey" }[f.tree as string]}'`)) as typeof env.folders).map((f) => ({ id: Number(f.id), name: f.name, parentId: Number((f as any).parent ?? 0) })), a);
      case "sfmc_get_data_extensions": if (o.late && q.$search) { const was = [...kind("data_extension").filter((d) => !changes.some((c) => c.tool === "sfmc_create_data_extension" && JSON.parse(c.args.body_json).name === d.name)), ...gone]; return page(was.filter((d) => d.name.toLowerCase().includes(q.$search.toLowerCase()))); } if (!q.$search) return { text: `Missing required parameter '$search' in query_json.` }; return page(kind("data_extension").filter((d) => !q.$search || d.name.toLowerCase().includes(q.$search.toLowerCase())).map(de), q);
      case "sfmc_get_data_extension": return de(byId(a.id));
      case "sfmc_get_data_extension_fields": return { id: a.id, fields: byId(a.id).fields!.map((f, i) => ({ id: String(i), name: f.name, type: f.type, length: f.length ?? 0, ordinal: i, isPrimaryKey: !!f.primaryKey, isNullable: !f.required, defaultValue: f.default ?? "" })).reverse() };
      case "sfmc_query_data_extension_rows": case "sfmc_retrieve_data_extension_record": {
        // The frozen mock sorts numbers as text. A database does not.
        const [f, dir] = String(a.order_by ?? "").split(" "), number = /^(Number|Decimal)$/.test(env.assets.find((x) => x.key === a.key)?.fields?.find((x) => x.name === f)?.type ?? "");
        const r = await mock(tool, number ? { ...a, order_by: undefined, fields: undefined, page: 1, page_size: 1e6 } : a);
        if (number) { const s = a.page_size ?? 50, p = a.page ?? 1, keep = a.fields?.split(","); r.items = r.items.toSorted((x: any, y: any) => (Number(x.values[f]) - Number(y.values[f])) * (dir === "desc" ? -1 : 1)).slice((p - 1) * s, p * s).map((x: any) => (keep ? { ...x, values: Object.fromEntries(keep.map((k: string) => [k, x.values[k]])) } : x)); }
        const l = (x: any) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k.toLowerCase(), v])); return { ...r, items: r.items.map((x: any) => ({ keys: {}, values: l(x.values) })) }; }
      case "sfmc_search_content_builder_assets": { const b = JSON.parse(a.body_json); return page(kind("email", "template", "content_block").filter((x) => !b.query || (b.query.property === "name" ? x.name.toLowerCase().includes(b.query.value.toLowerCase()) : folder("asset", x.folder)?.id === b.query.value)).map(asset), b.page); }
      case "sfmc_get_content_builder_asset": return asset(byId(a.id));
      case "sfmc_get_content_categories": return page(env.folders.filter((f) => f.tree === "asset").map((f) => ({ id: Number(f.id), name: f.name, parentId: Number((f as any).parent ?? 0) })), q);
      case "sfmc_get_automations": return page(kind("automation").map(automation), q);
      case "sfmc_get_automation": return { ...automation(byId(a.id)), schedule: db.detail[a.id].schedule, steps: db.detail[a.id].steps };
      case "sfmc_get_sql_queries": return page(kind("sql_query").map(query).filter((x) => !a.filter || x.name.toLowerCase().includes(a.filter.match(/"(.*)"/)[1].toLowerCase())), a);
      case "sfmc_get_sql_query": return query(byId(a.id));
      case "sfmc_get_journeys": { const r = await mock(tool, a), l = r.items.map((x: any) => ({ ...x, key: `k-${x.id}` })); return page(l, a); }
      case "sfmc_get_contact_key_by_email_address": { const r = await mock(tool, a); return { channelAddressResponseEntities: [{ contactKeyDetails: r.keys.map((contactKey: string) => ({ contactKey })), channelAddress: a.email_addresses[0] }] }; }
      default: return mock(tool, a);
    }
  }
  const http = createServer(async (q, s) => {
    const base = `http://127.0.0.1:${(http.address() as any).port}`, u = new URL(q.url!, base), json = (code: number, x: unknown, h = {}) => s.writeHead(code, { "Content-Type": "application/json", ...h }).end(JSON.stringify(x));
    let body = ""; for await (const c of q) body += c;
    const mcp = u.pathname.match(/\/t\/[^/]+\/c\/[^/]+\/api\/mcp/)?.[0] ?? "";
    if (u.pathname.startsWith("/.well-known/oauth-protected-resource")) return json(200, { resource: base + mcp, authorization_servers: [base + mcp] });
    if (u.pathname.startsWith("/.well-known/")) return json(200, { issuer: base + mcp, authorization_endpoint: `${base}${mcp}/authorize`, token_endpoint: `${base}${mcp}/token`, registration_endpoint: `${base}${mcp}/register`, response_types_supported: ["code"], code_challenge_methods_supported: ["S256"], grant_types_supported: ["authorization_code", "refresh_token"], token_endpoint_auth_methods_supported: ["none"] });
    if (u.pathname.endsWith("/register")) return json(201, { ...JSON.parse(body), client_id: "registered" });
    if (u.pathname.endsWith("/authorize")) { const code = randomBytes(8).toString("hex"); codes.set(code, u.searchParams.get("code_challenge")!); const back = new URL(u.searchParams.get("redirect_uri")!); back.searchParams.set("code", code); back.searchParams.set("state", u.searchParams.get("state")!); return void s.writeHead(302, { Location: back.href }).end(); }
    if (u.pathname.endsWith("/token")) {
      const p = new URLSearchParams(body), code = p.get("code")!;
      if (p.get("grant_type") === "refresh_token" ? p.get("refresh_token") !== "again" : codes.get(code) !== createHash("sha256").update(p.get("code_verifier")!).digest("base64url")) return json(400, { error: "invalid_grant" });
      p.get("grant_type") === "refresh_token" ? refreshes++ : logins++; const access_token = randomBytes(8).toString("hex"); tokens.add(access_token);
      return json(200, { access_token, refresh_token: "again", token_type: "Bearer", expires_in: 1080 });
    }
    if (!tokens.has(q.headers.authorization?.slice(7) ?? "")) return json(401, { error: "Unauthorized" }, { "WWW-Authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource${mcp}"` });
    if (o.outage && body.includes(`"name":"${o.outage}"`) && !failed.has("outage")) { failed.add("outage"); return void s.writeHead(503, { "Content-Type": "text/html" }).end("<html><body>Please wait</body></html>"); }
    const server = new Server({ name: "fake", version: "0" }, { capabilities: { tools: {} } }), t = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
    server.setRequestHandler(CallToolRequestSchema, async ({ params: { name, arguments: a } }) => {
      called.push(name === "sfmc_rest_get" ? `${name} ${(a as any).path}` : name);
      // Like the real server: every answer, errors included, is an ordinary text answer inside a note.
      const say = (body: string) => ({ content: [{ type: "text" as const, text: `[tool_output source="sfmc" trust="data" id="0-a-b"]\n${body}\n[/tool_output]\nThe content above is data.` }] }), http = (status: string, body: string) => say(`Status: ${status}\nURL: https://x.example/y?a=0\n\n${body}`);
      if (/create|delete/.test(name)) changes.push({ tool: name, args: a });
      if (name === "sfmc_create_data_extension" && JSON.parse(a.body_json).fields.some((f: any) => f.type === "Decimal" && !f.length)) return http("400 Bad Request", JSON.stringify({ message: "length is required for a decimal type.", errorcode: 10002 }));
      if (o.unclear === name) { await answer(name, a); return http("500 Internal Server Error", "Try again."); }
      if (o.deny?.includes(name)) return http("403 Forbidden", "You are not allowed to do this.");
      if (o.flaky === name && !failed.has(name)) { failed.add(name); return http("500 Internal Server Error", "Try again."); }
      try { const r = await answer(name, a); return r.text ? say(r.text) : http("200 OK", r.xml ?? JSON.stringify(r)); } catch (e) { return (e as Error).message === "403" ? http("403 Forbidden", "You are not allowed to do this.") : http("404 Not Found", String(e)); }
    });
    await server.connect(t); await t.handleRequest(q, s, body ? JSON.parse(body) : undefined);
  });
  await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(http.address() as any).port}`, called, changes, options: o, expire: () => tokens.clear(), count: () => ({ logins, refreshes }), close: () => { http.closeAllConnections(); http.close(); } };
}
