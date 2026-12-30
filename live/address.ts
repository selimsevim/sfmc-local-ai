// The address of Salesforce's own MCP server for Marketing Cloud Engagement. Nothing else can be connected: the app would send a sign-in there.
/** Hosts of Salesforce, one for each region. Compared as a whole, never by their ending. */
export const HOSTS = { us: "mai-mce-mcp-cdp1.sfdc-yfeipo.svc.sfdcfc.net", eu: "mai-mce-mcp-cdp1.sfdc-yzvdd4.svc.sfdcfc.net" } as const;
export type Region = keyof typeof HOSTS;
export interface Address { region: Region; tenant_id: string; client_id: string }
export const TENANT = /^[A-Za-z0-9-]{20,40}$/, CLIENT = /^[A-Za-z0-9]{20,40}$/;
export const addressOf = (a: Address) => `https://${HOSTS[a.region]}/t/${a.tenant_id}/c/${a.client_id}/api/mcp`;
/** Reads a pasted address. Only the parts are kept, and the address is always put together again from the list above. Null when it is not Salesforce's. */
export function parseAddress(text: string): Address | null {
  const s = String(text ?? "").trim().replace(/^["'<]+|["'>]+$/g, ""); let u: URL; try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.search || u.hash) return null;
  const region = (Object.keys(HOSTS) as Region[]).find((r) => HOSTS[r] === u.hostname), m = /^\/t\/([^/]+)\/c\/([^/]+)\/api\/mcp(?:\/oauth\/callback)?\/?$/.exec(u.pathname);
  return region && m && TENANT.test(m[1]) && CLIENT.test(m[2]) ? { region, tenant_id: m[1], client_id: m[2] } : null;
}
/** The page for the sign-in has to be on the same server, for the same package. */
export function isSignInPage(url: string, a: Address): boolean { let u: URL; try { u = new URL(url); } catch { return false; } return u.protocol === "https:" && !u.port && !u.username && !u.password && u.hostname === HOSTS[a.region] && u.pathname === `${new URL(addressOf(a)).pathname}/authorize`; }
