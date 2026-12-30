// The only way to the real server. `call` only reads, enforced three times: the package's scopes, the server's own label, and the lists here.
// `change` creates or deletes one asset, and only with a ticket from app/core/approvals.ts.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { redeem, type Ticket } from "../app/core/approvals.ts";
import { ALLOWED, assertAllowed, classify } from "../app/core/safety.ts";
import { NotOffered, unwrap, wire } from "../app/core/wire.ts";
import { config, log, Problem, serverUrl, signedIn } from "./home.ts";
import { assertMode, Blocked, mayChange, type Mode } from "./mode.ts";

const PORT = Number(process.env.SFMC_LOCAL_AI_PORT ?? 53682), REDIRECT = `http://localhost:${PORT}/callback`;
function provider(state: string, open?: (u: URL) => void): OAuthClientProvider {
  const get = () => signedIn.get(), put = (x: object) => signedIn.put({ ...get(), ...x });
  return {
    redirectUrl: REDIRECT, state: () => state,
    clientMetadata: { client_name: "SFMC Local AI", redirect_uris: [REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" },
    clientInformation: () => get().client, saveClientInformation: (client) => put({ client }),
    tokens: () => get().tokens, saveTokens: (tokens) => put({ tokens }),
    codeVerifier: () => get().verifier, saveCodeVerifier: (verifier) => put({ verifier }),
    redirectToAuthorization: (u) => { if (!open) throw new Problem("the sign-in has ended. Sign in again"); open(u); },
    invalidateCredentials: (scope) => signedIn.put(scope === "all" ? {} : { ...get(), ...(scope === "client" && { client: undefined }), ...(scope === "tokens" && { tokens: undefined }) }),
  };
}
const transport = (p: OAuthClientProvider) => new StreamableHTTPClientTransport(serverUrl(config()), { authProvider: p });
const client = () => new Client({ name: "sfmc-local-ai", version: "0.1.0" });

/** Signs in through the browser. The password is typed on Salesforce's page and never reaches this app. */
export async function signIn(open: (u: URL) => void) {
  signedIn.put({}); // always a new sign-in: the old one would keep the old permissions
  const state = randomBytes(24).toString("hex");
  let got: (code: string) => void, fail: (e: Error) => void;
  const code = new Promise<string>((a, b) => { got = a; fail = b; }); code.catch(() => {});
  const http = createServer((q, s) => {
    const u = new URL(q.url!, REDIRECT);
    if (u.pathname !== "/callback") return void s.writeHead(404).end();
    const ok = u.searchParams.get("state") === state && u.searchParams.get("code");
    s.writeHead(ok ? 200 : 400, { "Content-Type": "text/plain" }).end(ok ? "Signed in. You can close this tab." : "Sign-in failed. Go back to the app.");
    if (ok) got(ok); else if (u.searchParams.get("error")) { log("sign-in refused", u.searchParams.get("error_description") ?? u.searchParams.get("error")); fail(new Problem("Salesforce refused the sign-in. Check the redirect URI in the installed package")); }
  });
  await new Promise<void>((a, b) => { http.once("error", () => b(new Problem(`port ${PORT} is in use`))); http.listen(PORT, "localhost", a); });
  try {
    const t = transport(provider(state, open)), c = client();
    try { await c.connect(t); await c.close(); return; } catch (e) { if (!(e instanceof UnauthorizedError)) throw e; }
    const limit = setTimeout(() => fail(new Problem("nobody signed in within 5 minutes")), 300_000);
    try { await t.finishAuth(await code); } finally { clearTimeout(limit); }
    const again = client(); await again.connect(transport(provider(state))); await again.close();
  } finally { http.closeAllConnections(); http.close(); }
}

export type Kind = "permission" | "request" | "service" | "changed schema" | "not offered";
export class CallError extends Error { tool: string; kind: Kind; constructor(tool: string, kind: Kind, detail: string) { super(detail); this.tool = tool; this.kind = kind; } }
const sort = (s: string): Kind => (/\b(401|403)\b|permission|unauthori[sz]ed|forbidden|insufficient|not authorized/i.test(s) ? "permission" : /\b(429|5\d\d)\b|timed? ?out|throttl|unavailable|fetch failed|ECONN|socket/i.test(s) ? "service" : "request");

const GENERIC = new Set("error errors failed failure invalid missing required request response status code message permission denied unauthorized forbidden not found no with the of a an and or is are was to for in on from data extension extensions journey journeys asset assets content folder item items count page pagesize total result results showing success successfully retrieved returned json http get rest api scope token expired id key name description type fields rows next more use query please provide true false null".split(" "));
/** The form of a text: line breaks, punctuation and generic words stay, every other word becomes w, every number 0. */
export const form = (t: string) => t.slice(0, 700).replace(/[\p{L}\p{N}_]+/gu, (w) => (GENERIC.has(w.toLowerCase()) ? w : /^\d+$/.test(w) ? "0" : "w")).slice(0, 400);

/** Reading that only discovery needs: whole lists instead of single answers. */
const DISCOVERY: Record<string, string[]> = { sfmc_get_content_categories: ["query_json", "page", "page_size"], sfmc_get_data_extension_folders: ["type", "query_json"], sfmc_get_activity_folders: ["type", "query_json"], sfmc_get_data_extensions_by_category: ["categoryId", "query_json"], sfmc_get_journeys: [...ALLOWED.sfmc_get_journeys, "page"], sfmc_get_automations: ["query_json"], sfmc_get_sql_queries: ["page", "page_size"], sfmc_get_signed_in_unit: [] };
export interface Live { tools: any[]; call(tool: string, args: Record<string, unknown>, o?: { discovery?: boolean }): Promise<any>; /** never repeated: a second try could create a second asset */ change(ticket: Ticket): Promise<string>; times: { tool: string; ms: number; ok: boolean }[]; close(): Promise<void> }
export async function connect(/** only an explicit "builder" can change something */ mode: Mode = "read"): Promise<Live> {
  const c = client(); await c.connect(transport(provider(randomBytes(24).toString("hex"))));
  const tools: any[] = []; let cursor: string | undefined;
  do { const r = await c.listTools({ cursor }); tools.push(...r.tools); cursor = r.nextCursor; } while (cursor);
  const by = new Map(tools.map((t) => [t.name, t])), times: Live["times"] = [];
  return {
    tools, times, close: () => c.close(),
    async change(ticket) {
      const { tool, args } = redeem(ticket); if (!mayChange(mode)) throw new Blocked(mode, tool); const t = by.get(tool); if (!t) throw new CallError(tool, "not offered", "the server cannot do this");
      const known = t.inputSchema?.properties ?? {}, odd = Object.keys(args).filter((k) => !(k in known)), missing = (t.inputSchema?.required ?? []).filter((k: string) => !(k in args)); if (odd.length || missing.length) throw new CallError(tool, "changed schema", `unknown ${odd.join(",") || "none"}, missing ${missing.join(",") || "none"}`);
      const start = performance.now(); let status: number | undefined, body: string;
      try { const r: any = await c.callTool({ name: tool, arguments: args as any }, undefined, { timeout: 90_000 }), u = unwrap((r.content ?? []).filter((x: any) => x.type === "text").map((x: any) => x.text).join("\n")); status = u.status; body = u.body || JSON.stringify(r.structuredContent ?? ""); if (r.isError && !status) status = 400; }
      catch (e) { times.push({ tool, ms: performance.now() - start, ok: false }); const code = (e as any).code; log(`change failed: ${tool}`, { problem: String((e as Error).message) }); throw new CallError(tool, code === 401 || code === 403 ? "permission" : "service", String((e as Error).message)); }
      // SOAP says "Error" inside an ordinary answer.
      const soap = /(?:<|")(?:OverallStatus|StatusCode)(?:>|"\s*:\s*")\s*(Error|Has ?Errors)/i.test(body), failed = (status ?? 200) >= 400 || soap || /^(Missing|Invalid|Error)\b/i.test(body); times.push({ tool, ms: performance.now() - start, ok: !failed });
      if (failed) { const kind = status === 401 || status === 403 ? "permission" : status && status >= 500 ? "service" : status ? "request" : sort(body.slice(0, 500)); log(`change refused: ${tool}`, { kind: soap ? sort(body.slice(0, 800)) : kind, status, form: form(body) }); throw new CallError(tool, soap ? sort(body.slice(0, 800)) === "permission" ? "permission" : "request" : kind, body.slice(0, 2000)); }
      return body;
    },
    async call(tool, args, { discovery = false } = {}) {
      assertMode(mode, tool);
      if (discovery && DISCOVERY[tool]) { if (classify(tool) !== "read" || Object.keys(args).some((k) => !DISCOVERY[tool].includes(k))) throw new Error(`refused: ${tool}`); } else assertAllowed(tool, args);
      let sent; try { sent = wire(tool, args, (n) => by.has(n)); } catch (e) { if (e instanceof NotOffered) throw new CallError(tool, "not offered", "the server has no way to look this up"); throw e; }
      assertMode(mode, tool, sent);
      const t = by.get(sent.tool);
      if (t.annotations?.readOnlyHint !== true || t.annotations?.destructiveHint === true) throw new Error(`refused: the server does not call ${sent.tool} read-only`);
      const known = t.inputSchema?.properties ?? {}, odd = Object.keys(sent.args).filter((k) => !(k in known)), missing = (t.inputSchema?.required ?? []).filter((k: string) => !(k in sent.args));
      if (odd.length || missing.length) throw new CallError(tool, "changed schema", `unknown ${odd.join(",") || "none"}, missing ${missing.join(",") || "none"}`);
      for (let attempt = 0; ; attempt++) {
        const start = performance.now(); let problem: string, status: number | undefined;
        try {
          const r: any = await c.callTool({ name: sent.tool, arguments: sent.args }, undefined, { timeout: 60_000 }), ms = performance.now() - start;
          const text = (r.content ?? []).filter((x: any) => x.type === "text").map((x: any) => x.text).join("\n"), u = unwrap(text); status = u.status;
          // Salesforce's own errors arrive as ordinary answers, with the HTTP status in the text.
          const failed = r.isError || (status ?? 200) >= 400 || /^(Missing|Invalid) (required )?/.test(u.body); times.push({ tool, ms, ok: !failed });
          if (!failed) { if (r.structuredContent) return r.structuredContent; if (/^\s*</.test(u.body)) return { xml: u.body }; try { return JSON.parse(u.body); } catch { throw new CallError(tool, "changed schema", `the answer is not JSON: ${text.length} characters, form: ${form(text)}`); } }
          problem = `${status ? `HTTP ${status} ` : ""}${u.body}`;
        } catch (e) { if (e instanceof CallError || e instanceof Problem) throw e; problem = String((e as Error).message); const code = (e as any).code; if (code >= 400 && code < 600) status = code; else if (/<html|<!doctype/i.test(problem)) status = 503; /* a web page instead of an answer: the gateway is down */ times.push({ tool, ms: performance.now() - start, ok: false }); }
        const kind = status ? (status === 401 || status === 403 ? "permission" : status === 429 || status >= 500 ? "service" : "request") : sort(problem.slice(0, 500)); log(`call failed: ${tool}`, { kind, problem, args });
        if (kind !== "service" || attempt) throw new CallError(tool, kind, problem);
        await new Promise((r) => setTimeout(r, 1500)); // reading twice is harmless
      }
    },
  };
}

/** The business unit (MID) this sign-in belongs to. Salesforce ties every sign-in to one. */
export async function signedInUnit(live: Live): Promise<string | undefined> { const r = await live.call("sfmc_get_signed_in_unit", {}, { discovery: true }), id = r?.organization?.id; return /^\d{1,15}$/.test(String(id ?? "")) ? String(id) : undefined; }
