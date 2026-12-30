// The list of connections and their folders. No Electron in here, so that it can be tested on its own.
// One connection is one business unit. Each has a folder of its own with its account list, history, feedback and encrypted sign-in; nothing is shared.
import { randomUUID } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addressOf, CLIENT, parseAddress, TENANT, type Address } from "../../live/address.ts";
import { asMode, type Mode } from "../../live/mode.ts";

/** Encrypts with a key from the operating system: the Keychain on a Mac, DPAPI on Windows. */
export interface Crypt { ready(): Promise<boolean>; encrypt(text: string): Promise<Buffer>; decrypt(data: Buffer): Promise<string> }
export interface Connection extends Address { id: string; name: string; mode: Mode; created: string; used?: string }
export interface Shown { id: string; name: string; mode: Mode; region: string; unit: string | null; used?: string; redirect: string }
export class Wrong extends Error {}
const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, json = (p: string) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return undefined; } };
/** Next to the old file and then swapped: a crash never leaves half a file. */
function write(p: string, data: string | Buffer) { writeFileSync(`${p}.part`, data, { mode: 0o600 }); chmodSync(`${p}.part`, 0o600); renameSync(`${p}.part`, p); }
const folder = (p: string) => { mkdirSync(p, { recursive: true, mode: 0o700 }); chmodSync(p, 0o700); return p; };

export class Connections {
  #root: string; #crypt: Crypt; #all: Connection[] = []; #line: Promise<unknown> = Promise.resolve();
  constructor(root: string, crypt: Crypt) {
    this.#root = folder(root); this.#crypt = crypt; const file = join(root, "connections.json"), l = json(file)?.connections; if (existsSync(file) && !Array.isArray(l)) throw new Wrong("The list of connections is damaged. It was left as it is.");
    for (const c of l ?? []) if (ID.test(c?.id) && ["eu", "us"].includes(c.region) && TENANT.test(c.tenant_id) && CLIENT.test(c.client_id)) this.#all.push({ id: c.id, name: String(c.name).slice(0, 60), region: c.region, tenant_id: c.tenant_id, client_id: c.client_id, mode: asMode(c.mode), created: String(c.created), ...(c.used && { used: String(c.used) }) });
  }
  #save() { write(join(this.#root, "connections.json"), JSON.stringify({ version: 1, connections: this.#all }, null, 1)); }
  get size() { return this.#all.length; }
  get(id: unknown): Connection { const c = this.#all.find((x) => x.id === id); if (!c) throw new Wrong("This connection does not exist any more."); return c; }
  home(id: string) { this.get(id); return join(this.#root, "connections", id); }
  unit(id: string): string | null { return json(join(this.home(id), "config.json"))?.mid ?? null; }
  shown(): Shown[] { return this.#all.map((c) => ({ id: c.id, name: c.name, mode: c.mode, region: c.region.toUpperCase(), unit: this.unit(c.id), ...(c.used && { used: c.used }), redirect: `${addressOf(c)}/oauth/callback` })); }
  latest(): Connection | undefined { return this.#all.filter((c) => c.used).sort((a, b) => b.used!.localeCompare(a.used!))[0]; }
  #name(v: unknown, self?: string) { const n = String(v ?? "").replace(/\s+/g, " ").trim(); if (!n || n.length > 60) throw new Wrong("Give the connection a name of at most 60 characters."); if (this.#all.some((c) => c.id !== self && c.name.toLowerCase() === n.toLowerCase())) throw new Wrong("Another connection already has this name."); return n; }
  /** A new connection always starts in the strictest mode. */
  add(b: { name?: unknown; address?: unknown; mid?: unknown; authorized?: unknown }): Connection {
    const name = this.#name(b.name), a = parseAddress(String(b.address ?? "")), mid = String(b.mid ?? "").trim(); if (!a) throw new Wrong("This is not an address of Salesforce's MCP server for Marketing Cloud Engagement. It looks like https://mai-mce-mcp-….sfdcfc.net/t/…/c/…/api/mcp");
    if (mid && !/^\d{1,15}$/.test(mid)) throw new Wrong("The business unit ID (MID) is a number."); if (b.authorized !== true) throw new Wrong("Please confirm that you may connect this account.");
    if (this.#all.some((c) => c.tenant_id === a.tenant_id && c.client_id === a.client_id && (this.unit(c.id) ?? "") === mid)) throw new Wrong(mid ? "There is already a connection for this address and business unit." : "There is already a connection for this address. For another business unit, enter its MID.");
    return this.#create({ ...a, name, mode: "metadata" }, mid || undefined);
  }
  #create(c: Omit<Connection, "id" | "created">, mid?: string): Connection {
    const n: Connection = { ...c, id: randomUUID(), created: new Date().toISOString() }, home = join(folder(join(this.#root, "connections")), n.id); folder(home);
    write(join(home, "config.json"), JSON.stringify({ region: n.region, tenant_id: n.tenant_id, client_id: n.client_id, authorized: true, ...(mid && { mid }) }, null, 1)); this.#all.push(n); this.#save(); return n;
  }
  rename(id: string, name: unknown) { const c = this.get(id); c.name = this.#name(name, id); this.#save(); }
  setMode(id: string, mode: Mode) { this.get(id).mode = asMode(mode); this.#save(); }
  opened(id: string) { this.get(id).used = new Date().toISOString(); this.#save(); }
  /** Takes it out of the list and deletes the sign-in. The caller decides what happens to the folder. */
  remove(id: string): string { const home = this.home(id); rmSync(join(home, "signin.enc"), { force: true }); this.#all = this.#all.filter((c) => c.id !== id); this.#save(); return home; }

  /** Never written in any other form: without the operating system's key there is no saved sign-in. */
  async signIn(id: string): Promise<object> { const p = join(this.home(id), "signin.enc"); if (!existsSync(p) || !(await this.#crypt.ready())) return {}; try { return JSON.parse(await this.#crypt.decrypt(readFileSync(p))); } catch { return {}; } }
  /** One after the other, so that an older sign-in cannot overwrite a newer one. */
  saveSignIn(id: string, x: object): Promise<void> { const text = JSON.stringify(x), r = this.#line.then(async () => { if (!this.#all.some((c) => c.id === id)) return; if (!(await this.#crypt.ready())) throw new Wrong("The secure storage of this computer is not available."); const data = await this.#crypt.encrypt(text); if (this.#all.some((c) => c.id === id)) write(join(this.home(id), "signin.enc"), data); }); this.#line = r.catch(() => {}); return r; }

  /** The setup of the earlier version, from before there was an installable app. It is copied; the old folder is not changed. */
  async takeOver(old: string): Promise<{ connection: Connection; conversations: number; signIn: boolean }> {
    const c = json(join(old, "config.json")), a = c && ["eu", "us"].includes(c.region) && TENANT.test(c.tenant_id) && CLIENT.test(c.client_id) ? { region: c.region, tenant_id: c.tenant_id, client_id: c.client_id } as Address : null; if (!a) throw new Wrong("The earlier setup could not be read.");
    const n = this.#create({ ...a, name: this.#all.length ? `Earlier setup ${this.#all.length + 1}` : "My account", mode: "builder" }), home = this.home(n.id); let conversations = 0, signIn = false;
    for (const f of ["catalogue.json", "folders.json", "terms.json"]) if (existsSync(join(old, f))) { copyFileSync(join(old, f), join(home, f)); chmodSync(join(home, f), 0o600); }
    if (existsSync(join(old, "testing"))) { const to = folder(join(home, "conversations")); for (const f of readdirSync(join(old, "testing"))) if (/^[\w-]+\.json$/.test(f)) { copyFileSync(join(old, "testing", f), join(to, f)); chmodSync(join(to, f), 0o600); conversations++; } }
    const s = json(join(old, "signin.json")); if (s?.tokens) try { await this.saveSignIn(n.id, s); signIn = true; } catch { /* then the user signs in again */ } return { connection: n, conversations, signIn };
  }
}
