// The window, the connections and the start and stop of everything else. The page has no rights of its own: it can only ask for the few things in `actions`.
import { nativeTheme, app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, protocol, safeStorage, session, shell, utilityProcess, type UtilityProcess } from "electron";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isSignInPage } from "../../live/address.ts";
import { LINKS } from "../../app/chat/links.ts";
import { asMode, MODE_NAME, type Mode } from "../../live/mode.ts";
import { Connections, Wrong } from "./connections.ts";
declare const __RELEASE__: boolean;
const ROOT = fileURLToPath(new URL("./", import.meta.url)), PAGE = "sfmc-app://app/", at = (p: string) => join(ROOT, p);
if (!__RELEASE__ && process.env.SFMC_LOCAL_AI_DATA) app.setPath("userData", process.env.SFMC_LOCAL_AI_DATA);
const OLD = (!__RELEASE__ && process.env.SFMC_LOCAL_AI_OLD) || join(homedir(), ".sfmc-local-ai");
// Nothing of the browser inside the app may go online by itself.
for (const x of ["disable-background-networking", "disable-component-update", "disable-domain-reliability", "disable-sync", "no-pings", "no-first-run"]) app.commandLine.appendSwitch(x);
protocol.registerSchemesAsPrivileged([{ scheme: "sfmc-app", privileges: { standard: true, secure: true } }]);
app.enableSandbox();

let win: BrowserWindow | undefined, connections: Connections, quitting = false;
interface Running { id: string; process: UtilityProcess; url?: string; key: string; /** one, and a second while two models are compared */ runners: Set<number>; gone: Promise<void> }
let running: Running | undefined, turn = 0, line: Promise<unknown> = Promise.resolve();
// The automatic tests get a stand-in, so that they never touch the Keychain of the person at the computer.
if (!__RELEASE__) app.commandLine.appendSwitch("use-mock-keychain");
const flip = (d: Buffer) => Buffer.from(d.map((x) => x ^ 90)), crypt = !__RELEASE__ ? { ready: async () => true, encrypt: async (t: string) => flip(Buffer.from(t)), decrypt: async (d: Buffer) => flip(d).toString() } : { ready: () => safeStorage.isAsyncEncryptionAvailable().catch(() => false), encrypt: (t: string) => safeStorage.encryptStringAsync(t), decrypt: async (d: Buffer) => (await safeStorage.decryptStringAsync(d)).result };

// ---- the engine: one process for the open connection, and the model runner that belongs to it
const note = () => join(app.getPath("userData"), "runner.json");
/** Only a process that really is our own runner is stopped. */
function stopRunner(pid?: number) { if (!pid || process.platform === "win32") { if (pid) try { if (execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32/tasklist.exe"), ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true }).includes("llama-server.exe")) process.kill(pid); } catch { /* gone */ } return; } try { if (execFileSync("/bin/ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).startsWith(at("runner/"))) process.kill(pid); } catch { /* gone */ } }
/** After a crash the runner can still be there. */
function cleanUp() { try { const { pid, pids = [pid] } = JSON.parse(readFileSync(note(), "utf8")); for (const x of pids) stopRunner(Number(x)); } catch { /* nothing left over */ } rmSync(note(), { force: true }); }
async function stopEngine() { const r = running; running = undefined; if (!r) return; try { r.process.postMessage({ close: true }); } catch { /* already gone */ } const late = setTimeout(() => r.process.kill(), 3500); await r.gone; clearTimeout(late); for (const x of r.runners) stopRunner(x); rmSync(note(), { force: true }); }

/** The model chosen in the settings, for every connection. */
const modelFile = () => join(app.getPath("userData"), "model.json"), lastModel = (): string | undefined => { try { const { model } = JSON.parse(readFileSync(modelFile(), "utf8")); return typeof model === "string" ? model : undefined; } catch { return undefined; } };
const show = (where: string) => win && !win.isDestroyed() ? win.loadURL(PAGE + where).catch(() => {}) : undefined;
/** Everything of the connection before is gone before the next one starts. */
function open(id: string): Promise<void> {
  const mine = ++turn, c = connections.get(id); if (running && !running.url) void stopEngine(); return (line = line.catch(() => {}).then(async () => {
    if (mine !== turn) return; await show(`connections.html?opening=${encodeURIComponent(c.name)}`); await stopEngine(); await session.defaultSession.clearStorageData(); await session.defaultSession.clearCache(); if (mine !== turn || quitting) return;
    const secure = await crypt.ready(), signin = await connections.signIn(id), key = randomBytes(32).toString("hex"), home = connections.home(id), env: Record<string, string> = { SFMC_LOCAL_AI_HOME: home }; for (const k of ["PATH", "HOME", "TMPDIR", "LANG", "SystemRoot", "TEMP", "USERPROFILE"]) if (process.env[k]) env[k] = process.env[k]!; if (!__RELEASE__) for (const k of ["SFMC_LOCAL_AI_TEST_SERVER", "SFMC_LOCAL_AI_PORT"]) if (process.env[k]) env[k] = process.env[k]!;
    if (mine !== turn || quitting) return; const p = utilityProcess.fork(at("app/chat/backend.mjs"), [], { env, stdio: "ignore", serviceName: "SFMC Local AI Engine" }); let ended: () => void; const r: Running = { id, process: p, key, runners: new Set(), gone: new Promise((z) => { ended = z; }) }; running = r;
    await new Promise<void>((done) => {
      const slow = setTimeout(() => { if (running === r) void show("connections.html?problem=start"); done(); }, 30_000), finish = () => { clearTimeout(slow); done(); };
      p.once("exit", () => { ended(); for (const x of r.runners) stopRunner(x); finish(); if (running === r) { running = undefined; if (!quitting) void show("connections.html?problem=stopped"); title(); } });
      p.on("message", (m: any) => {
        if (m.signin) return void connections.saveSignIn(id, m.signin).catch(() => { if (running === r) dialog.showErrorBox("The sign-in was not saved", "The secure storage of this computer refused it. You have to sign in again next time."); });
        if (running !== r) return; // a late message of the connection before
        if (m.up) p.postMessage({ start: { signin, secure, key, mode: c.mode, name: c.name, model: lastModel() } });
        if (m.runner || m.stopped) { if (m.runner) r.runners.add(m.runner); else r.runners.delete(m.stopped); writeFileSync(note(), JSON.stringify({ pids: [...r.runners] }), { mode: 0o600 }); }
        if (typeof m.model === "string") writeFileSync(modelFile(), JSON.stringify({ model: m.model }), { mode: 0o600 });
        if (m.open) { if (isSignInPage(m.open, c)) void shell.openExternal(m.open); else dialog.showErrorBox("Sign-in stopped", "The sign-in page is not on Salesforce's own server, so it was not opened."); }
        if (m.failed) { finish(); void show(`connections.html?problem=start`); }
        if (m.ready) { r.url = m.ready; connections.opened(id); title(); finish(); void win?.loadURL(m.ready).catch(() => {}); }
      });
    });
  })) as Promise<void>;
}
const title = () => { const c = running?.url ? connections.get(running.id) : undefined; win?.setTitle(c ? `${c.name} · ${MODE_NAME[c.mode]} · SFMC Local AI` : "SFMC Local AI"); };
/** Leaves the open connection. */
async function manage() { const mine = ++turn; await stopEngine(); title(); if (mine === turn) await show("connections.html"); }

// ---- what the page may ask for. More rights are only given by a window of the operating system, which the page cannot click.
/** The automatic tests cannot click a window of the operating system. This does not exist in the real app. */
const TEST_YES = !__RELEASE__ && process.env.SFMC_LOCAL_AI_DIALOG === "yes";
const sure = async (message: string, detail: string, yes: string) => TEST_YES || (await dialog.showMessageBox(win!, { type: "warning", message, detail, buttons: ["Cancel", yes], defaultId: 0, cancelId: 0 })).response === 1;
const MORE: Record<Mode, string> = { metadata: "", read: "Rows, row counts and single people can then be read and shown. They are not saved, and they do not leave this computer.", builder: "Rows can be read, and data extensions, SQL queries, folders and automations can be created and deleted in this account. Creating needs one approval and deleting needs two, every time." };
const RANK: Record<Mode, number> = { metadata: 0, read: 1, builder: 2 };
/** Deletes a connection after a question by the operating system. An open one is closed first. */
async function forget(id: string): Promise<boolean> {
  const c = connections.get(id), bin = process.platform === "win32" ? "Recycle Bin" : "Trash"; if (!(await sure(`Delete “${c.name}”?`, `Its sign-in is deleted. Its account list, conversations and feedback go to the ${bin}. Nothing changes in Salesforce.`, "Delete"))) return false;
  connections.get(id); if (running?.id === id) await manage(); const folder = connections.remove(id);
  try { if (TEST_YES) rmSync(folder, { recursive: true, force: true }); else await shell.trashItem(folder); } catch { throw new Wrong(`The connection is deleted, but its folder could not be moved to the ${bin}. You can delete it yourself: ${folder}`); }
  if (win && !win.isDestroyed() && win.webContents.getURL().startsWith(PAGE)) void show("connections.html"); return true;
}
const actions: Record<string, (x: any) => unknown> = {
  list: () => ({ connections: connections.shown(), open: running?.url ? running.id : null, version: app.getVersion() }), look: (x) => { look(x === "dark"); }, open: (id) => { void open(connections.get(id).id).catch(() => {}); }, manage,
  /* the chat can only name the connection that is open */ leave: () => running && forget(running.id).catch((e) => { dialog.showErrorBox("Not everything was deleted", e instanceof Wrong ? e.message : "Something went wrong."); }),
  link: async (x) => { if (typeof x === "string" && Object.hasOwn(LINKS, x)) await shell.openExternal(LINKS[x]); }, reveal: (x) => { if (running && /^(?:all|\d{4}-\d\d-\d\d)$/.test(String(x))) shell.showItemInFolder(join(connections.home(running.id), "feedback", `feedback-${x}.json`)); },
};
const manager: Record<string, (x: any) => unknown> = {
  add: (x) => { const c = connections.add(x ?? {}); return connections.shown().find((s) => s.id === c.id); }, rename: (x) => connections.rename(connections.get(x?.id).id, x?.name), copy: (x) => { const c = connections.shown().find((s) => s.id === x); if (c) clipboard.writeText(c.redirect); },
  mode: async (x) => { const c = connections.get(x?.id), m = asMode(x?.mode); if (RANK[m] > RANK[c.mode] && !(await sure(`Change “${c.name}” to ${MODE_NAME[m]}?`, MORE[m], `Change to ${MODE_NAME[m]}`))) return false; connections.setMode(c.id, m); return true; },
  remove: (x) => forget(connections.get(x).id),
};
ipcMain.handle("app", async (e, what: unknown, x: unknown) => {
  const from = e.senderFrame?.url ?? "", own = from.startsWith(PAGE), chat = !!running?.url && from.startsWith(`${running.url}/`); if (e.sender !== win?.webContents || e.senderFrame !== win.webContents.mainFrame || !(own || chat)) return { error: "refused" };
  const f = typeof what === "string" ? (Object.hasOwn(actions, what) ? actions[what] : own && Object.hasOwn(manager, what) ? manager[what] : undefined) : undefined; if (!f) return { error: "refused" };
  try { return { value: await f(x) }; } catch (y) { return { error: y instanceof Wrong ? y.message : "Something went wrong. Nothing was changed." }; }
});

// ---- the window
/** Light or dark, for the whole app. Choosing what the computer uses anyway means: follow the computer again. */
const lookFile = () => join(app.getPath("userData"), "look.json");
function look(dark: boolean) { nativeTheme.themeSource = "system"; if (nativeTheme.shouldUseDarkColors !== dark) nativeTheme.themeSource = dark ? "dark" : "light"; writeFileSync(lookFile(), JSON.stringify({ look: nativeTheme.themeSource }), { mode: 0o600 }); win?.setBackgroundColor(dark ? "#202023" : "#ffffff"); }
function lastLook() { try { const { look } = JSON.parse(readFileSync(lookFile(), "utf8")); if (look === "dark" || look === "light") nativeTheme.themeSource = look; } catch { /* follows the computer */ } }
const FILES: Record<string, string> = { "/connections.html": "ui/connections.html", "/connections.js": "ui/connections.js", "/connections.css": "ui/connections.css", ...Object.fromEntries(["style.css", "theme.css", "look.js", "logo.svg", "inter-tight.woff2", "inter-tight-ext.woff2"].map((f) => [`/${f}`, `app/chat/ui/${f}`])) };
function guard() {
  const s = session.defaultSession; s.setPermissionRequestHandler((_, __, answer) => answer(false)); s.setPermissionCheckHandler(() => false); s.setSpellCheckerEnabled(false); s.on("will-download", (e) => e.preventDefault());
  protocol.handle("sfmc-app", (q) => { const u = new URL(q.url), f = u.host === "app" ? FILES[u.pathname] : undefined; if (!f) return new Response("Not found", { status: 404 }); return net.fetch(pathToFileURL(at(f)).href).then((r) => new Response(r.body, { headers: { "Content-Type": `${{ html: "text/html", js: "text/javascript", css: "text/css", svg: "image/svg+xml", woff2: "font/woff2" }[f.split(".").at(-1)!]}; charset=utf-8`, "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", "X-Content-Type-Options": "nosniff" } })); });
  s.webRequest.onBeforeRequest((d, answer) => answer({ cancel: !(d.url.startsWith(PAGE) || d.url.startsWith("data:") || d.url.startsWith("file:") && !d.webContentsId || (!!running?.url && d.url.startsWith(`${running.url}/`)) || (!__RELEASE__ && d.url.startsWith("devtools:"))) }));
  s.webRequest.onBeforeSendHeaders((d, answer) => answer({ requestHeaders: running?.url && d.url.startsWith(`${running.url}/`) ? { ...d.requestHeaders, "x-sfmc-local-ai-key": running.key } : d.requestHeaders }));
}
function windowed() {
  win = new BrowserWindow({ width: 1280, height: 860, minWidth: 820, minHeight: 560, show: false, title: "SFMC Local AI", backgroundColor: nativeTheme.shouldUseDarkColors ? "#202023" : "#ffffff", webPreferences: { preload: at("preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, webviewTag: false, spellcheck: false, devTools: !__RELEASE__, backgroundThrottling: false } });
  if (__RELEASE__ || !process.env.SFMC_LOCAL_AI_HIDDEN) win.once("ready-to-show", () => win?.show()); win.on("page-title-updated", (e) => e.preventDefault()); win.on("closed", () => { win = undefined; });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" })); win.webContents.on("will-navigate", (e) => e.preventDefault()); win.webContents.on("will-attach-webview", (e) => e.preventDefault());
}
const settings = () => { if (running?.url) win?.webContents.send("settings"); }, about = () => { if (running?.url) win?.webContents.send("about"); else app.showAboutPanel(); };
const menu = () => Menu.setApplicationMenu(Menu.buildFromTemplate([
  ...(process.platform === "darwin" ? [{ label: app.name, submenu: [{ label: `About ${app.name}`, click: about }, { type: "separator" }, { label: "Settings…", accelerator: "Cmd+,", click: settings }, { label: "Connections…", click: () => void manage() }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, { role: "quit" }] }] : []) as any,
  { label: "File", submenu: [{ label: "New Conversation", accelerator: "CmdOrCtrl+N", click: () => { if (running?.url) win?.webContents.send("new"); } }, ...(process.platform === "darwin" ? [{ role: "close" }] : [{ label: "Settings…", accelerator: "Ctrl+,", click: settings }, { label: "Connections…", click: () => void manage() }, { role: "quit" }]) as any] },
  { role: "editMenu" }, { label: "Find", submenu: [{ label: "Search Conversations", accelerator: "CmdOrCtrl+F", click: () => { if (running?.url) win?.webContents.send("search"); } }] }, { label: "View", submenu: [{ role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }, ...(!__RELEASE__ ? [{ role: "toggleDevTools" }] : []) as any] }, { role: "windowMenu" }]));

async function begin() {
  windowed(); const last = connections.latest();
  if (!connections.size && existsSync(join(OLD, "config.json"))) {
    await show("connections.html"); const yes = TEST_YES || (await dialog.showMessageBox(win!, { type: "question", message: "Use your earlier setup?", detail: "There is a setup of SFMC Local AI from before this app on this computer. Its account list, conversations, feedback and sign-in can be copied into this app. It keeps the mode Builder, which it had before. The old files are not changed.", buttons: ["Not now", "Copy it"], defaultId: 1, cancelId: 0 })).response === 1;
    if (yes) try { const r = await connections.takeOver(OLD); return void open(r.connection.id).catch(() => {}); } catch (e) { dialog.showErrorBox("The earlier setup was not copied", e instanceof Wrong ? e.message : "Something went wrong. The old files are unchanged."); }
  }
  if (last) void open(last.id).catch(() => {}); else await show("connections.html");
}
// Nobody may look into the window from outside.
if (__RELEASE__ && ["remote-debugging-port", "remote-debugging-pipe", "inspect", "inspect-brk", "load-extension"].some((x) => app.commandLine.hasSwitch(x))) app.exit(1);
else if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
  app.on("activate", () => { if (!win && app.isReady()) { windowed(); if (running?.url) void win!.loadURL(running.url); else void show("connections.html"); title(); } });
  app.on("before-quit", (e) => { if (quitting) return; e.preventDefault(); quitting = true; turn++; void stopEngine().finally(() => setTimeout(() => app.quit(), 0)); });
  app.whenReady().then(async () => { /* macOS sometimes keeps an empty icon for an app that was replaced */ if (process.platform === "darwin") app.dock?.setIcon(at("icon.png")); app.setAboutPanelOptions({ applicationName: app.name, applicationVersion: app.getVersion(), copyright: "Apache-2.0. An independent open-source project.\nSalesforce and Marketing Cloud are trademarks of Salesforce, Inc." }); lastLook(); menu(); guard(); cleanUp(); connections = new Connections(app.getPath("userData"), crypt); await begin(); }).catch((e) => { dialog.showErrorBox("SFMC Local AI could not start", e instanceof Wrong ? e.message : "Please start it again."); app.exit(1); });
}
