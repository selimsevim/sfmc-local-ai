// Everything from a real account lives here, outside the repository, readable only by this user. Screens get counts, never content.
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { addressOf, CLIENT, TENANT, type Address } from "./address.ts";
export const HOME = process.env.SFMC_LOCAL_AI_HOME ?? join(homedir(), ".sfmc-local-ai");
export function save(name: string, data: unknown) { mkdirSync(HOME, { recursive: true, mode: 0o700 }); chmodSync(HOME, 0o700); const p = join(HOME, name); writeFileSync(p, JSON.stringify(data, null, 1), { mode: 0o600 }); chmodSync(p, 0o600); }
export const load = <T = any>(name: string): T | undefined => (existsSync(join(HOME, name)) ? JSON.parse(readFileSync(join(HOME, name), "utf8")) : undefined);
export function log(what: string, detail: unknown) { mkdirSync(HOME, { recursive: true, mode: 0o700 }); const d = detail instanceof Error ? { message: detail.message, stack: detail.stack, ...detail } : detail; appendFileSync(join(HOME, "private.log"), JSON.stringify({ at: new Date().toISOString(), what, detail: d }) + "\n", { mode: 0o600 }); }

/** Where the sign-in is kept. The desktop app puts the Keychain here before anything else runs, and then no file is ever written or read. */
export interface Vault { get(): any; put(x: object): void }
let vault: Vault = { get: () => load("signin.json") ?? {}, put: (x) => save("signin.json", x) };
export const useVault = (v: Vault) => { vault = v; }, signedIn = { get: () => vault.get(), put: (x: object) => vault.put(x) };

let secret: string[] = [];
/** Second line of defence: names, keys and ids of this account are blanked out of anything printed. */
export function hide(words: unknown[]) { secret = [...new Set([...secret, ...words.filter((w): w is string => typeof w === "string" && w.length >= 4)])].sort((a, b) => b.length - a.length); }
export const clean = (s: string) => secret.reduce((t, w) => t.replaceAll(w, "[hidden]"), s);
export const say = (s: string) => console.log(clean(s));

export interface Config extends Address { /** the business unit this connection belongs to (MID). Found at the first sign-in when it is not given */ mid?: string; /** the user confirmed that this account may be connected */ authorized?: true; demo_account_confirmed?: true }
export function check(c: any): Config {
  if (!["eu", "us"].includes(c?.region)) throw new Problem("region must be eu or us");
  if (!TENANT.test(c.tenant_id ?? "")) throw new Problem("the tenant ID looks wrong. It is the part before .auth.marketingcloudapis.com");
  if (!CLIENT.test(c.client_id ?? "")) throw new Problem("the client ID looks wrong");
  if (c.mid !== undefined && !/^\d{1,15}$/.test(c.mid)) throw new Problem("the business unit ID (MID) must be a number");
  if (c.demo_account_confirmed !== true && c.authorized !== true) throw new Problem("nobody has confirmed that this account may be connected");
  return c;
}
export const config = () => { const c = load("config.json"); if (!c) throw new Problem("not set up yet. Run this in your own terminal: node live/setup.ts"); return check(c); };
declare const __RELEASE__: boolean | undefined; // true only in the installable app: there the test server does not exist
export const serverUrl = (c: Config) => {
  const test = typeof __RELEASE__ !== "undefined" && __RELEASE__ ? undefined : process.env.SFMC_LOCAL_AI_TEST_SERVER; // for the automatic tests, and only on this computer
  if (test && !/^http:\/\/127\.0\.0\.1:\d+$/.test(test)) throw new Problem("the test server must be on 127.0.0.1");
  return new URL(test ? `${test}/t/${c.tenant_id}/c/${c.client_id}/api/mcp` : addressOf(c));
};
/** A message that was written here, so it is safe to print. Every other error is only named. */
export class Problem extends Error {}
export async function main(fn: () => Promise<void>) {
  const stop = (e: unknown) => { log("stopped", e); console.error(e instanceof Problem ? clean(e.message) : `Stopped: ${(e as any)?.constructor?.name ?? "error"}${(e as any)?.tool ? ` in ${(e as any).tool}` : ""}. Details are in private.log in the local data folder.`); process.exit(1); };
  process.on("uncaughtException", stop); process.on("unhandledRejection", stop);
  const c = load("config.json"); if (c) hide([c.tenant_id, c.client_id]);
  const env = load("catalogue.json"); if (env) hideCatalogue(env);
  try { await fn(); process.exit(process.exitCode ?? 0); } catch (e) { stop(e); }
}
export const hideCatalogue = (env: any) => hide([...env.assets.flatMap((a: any) => [a.name, a.key, a.id, a.sendableField]), ...env.folders.flatMap((f: any) => [f.name, f.id])]);
