// npm start                       the first connection, as before
// npm start -- --model v3         this model for this time only. The choice in the settings is kept for all connections
// npm start -- --account NAME     another one, with its own sign-in, history and feedback. A new name asks for the MCP address first.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
const flag = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] ?? "" : undefined; }, account = flag("--account"), base = join(homedir(), ".sfmc-local-ai", "accounts");
/** What was chosen in the settings, for every connection. */
const SETTINGS = join(homedir(), ".sfmc-local-ai", "settings.json"), known = (id: unknown) => { const m = JSON.parse(readFileSync(new URL("./models.json", import.meta.url), "utf8")); return typeof id === "string" && m.offered.includes(id) ? id : undefined; }, chosenModel = () => { try { return known(JSON.parse(readFileSync(SETTINGS, "utf8")).model); } catch { return undefined; } };
const stopWith = (m: string): never => { console.error(m); process.exit(1); };
if (account !== undefined) { if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(account)) stopWith("Give the connection a short name of letters, digits, - or _. For example: npm start -- --account nordic"); process.env.SFMC_LOCAL_AI_HOME = join(base, account.toLowerCase()); }
// Only now: where everything is kept is decided when this is loaded.
const { load, Problem, save, serverUrl, config, HOME } = await import("../../live/home.ts"), { parseAddress } = await import("../../live/address.ts"), { asMode } = await import("../../live/mode.ts"), { start } = await import("./server.ts");

async function firstTime() {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CLAUDECODE) throw new Problem("This connection is new. Start it in your own terminal window, so that an AI assistant does not see the address.");
  const others = existsSync(base) ? readdirSync(base) : [], rl = createInterface({ input: process.stdin, output: process.stdout }), q = async (t: string) => (await rl.question(t)).trim();
  console.log(`\n"${account}" is a new connection.${others.length ? ` You already have: ${others.join(", ")}.` : ""}\n`);
  let a = parseAddress(await q("MCP address from the installed package (https://...sfdcfc.net/t/.../c/.../api/mcp): ")); while (!a) a = parseAddress(await q("That is not an address of Salesforce's MCP server. Try again, or press Ctrl+C: "));
  const mid = await q("Business unit ID (MID), or Enter to use the one you sign in to: "); if (mid && !/^\d{1,15}$/.test(mid)) throw new Problem("The business unit ID must be a number. Nothing was saved.");
  const mode = asMode((await q("Mode: metadata (names and settings only), read (rows too) or builder (create and delete with your approval). Enter for metadata: ")).toLowerCase());
  if ((await q("Are you allowed to connect this account? Type yes: ")).toLowerCase() !== "yes") throw new Problem("Nothing was saved."); rl.close();
  save("config.json", { ...a, ...(mid && { mid }), mode, authorized: true }); console.log(`\nMode: ${mode}. In the installed package, the redirect address must be exactly:\n\n${serverUrl(config())}/oauth/callback\n\nThen press "Sign in to Salesforce" on the page that opens.`);
}
try {
  if (account !== undefined && !load("config.json")) await firstTime();
  const wanted = flag("--mode"); if (wanted !== undefined) { if (!["metadata", "read", "builder"].includes(wanted)) throw new Problem("The mode is metadata, read or builder."); if (account !== undefined) save("config.json", { ...load("config.json"), mode: wanted }); }
  const mode = asMode(account === undefined ? wanted ?? "builder" : load("config.json").mode), app = await start({ port: Number(process.env.PORT ?? 4700), modelId: flag("--model") ?? chosenModel(), onModel: (id) => { mkdirSync(join(homedir(), ".sfmc-local-ai"), { recursive: true, mode: 0o700 }); writeFileSync(SETTINGS, JSON.stringify({ model: id }), { mode: 0o600 }); }, mode, ...(account !== undefined && { name: account, unit: true, exportDir: join(HOME, "feedback") }) });
  console.log(`\nSFMC Local AI is running${account ? ` with "${account}" (${mode})` : ""}: ${app.url}\nLeave this window open. Press Ctrl+C to stop.\n`); if (process.platform === "darwin" && !process.argv.includes("--no-open")) execFile("open", [app.url], () => {});
  const stop = () => void app.close().finally(() => process.exit(0)); process.once("SIGINT", stop); process.once("SIGTERM", stop);
} catch (e) { stopWith(e instanceof Problem ? e.message : `Could not start: ${(e as Error).message}`); }
