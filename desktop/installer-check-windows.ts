// Checks the finished Windows installer the way a new user gets it: node desktop/installer-check-windows.ts
// It is installed into an empty folder, started, closed and removed again. Only for a computer where the app is not installed yet.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const OUT = fileURLToPath(new URL("./out/", import.meta.url)), setup = join(OUT, readdirSync(OUT).filter((f) => f.endsWith(".exe")).sort().at(-1)!), base = realpathSync.native(mkdtempSync(join(tmpdir(), "sfmc-install-"))), APP = join(base, "app"), EXE = join(APP, "SFMC Local AI.exe");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), step = (s: string) => console.log(`ok  ${s}`), files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
const mine = () => Number(execFileSync("powershell.exe", ["-NoProfile", "-Command", `@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith("${APP}") }).Count`], { encoding: "utf8" }).trim());
assert.equal(spawnSync(setup, ["/S", `/D=${APP}`], { timeout: 300_000, windowsVerbatimArguments: true }).status, 0); assert.ok(existsSync(EXE)); step("the installer puts the app in place");
const all = files(APP); assert.deepEqual(all.filter((f) => readFileSync(f).includes(homedir())), []); assert.ok(!all.some((f) => /catalogue\.json|signin|private\.log|config\.json|testing\\|\.env|fixtures|test\.ts|fake-server/.test(f.slice(APP.length)))); assert.equal(all.filter((f) => f.endsWith(".gguf")).length, 2); step(`${all.length} files with both models, none with a path or data of this computer`);
const v = spawnSync(join(APP, "resources/app/runner/llama-server.exe"), ["--version"], { env: { SystemRoot: process.env.SystemRoot, PATH: join(process.env.SystemRoot!, "System32") }, encoding: "utf8", timeout: 30_000 }); assert.equal(v.status, 0, v.stderr); step("the model runner starts with nothing but Windows");
const data = `--user-data-dir=${join(base, "data")}`, spied = spawn(EXE, [data, "--remote-debugging-port=9478"], { stdio: "ignore" }), code = await Promise.race([new Promise((r) => spied.once("exit", r)), wait(20_000).then(() => "still open")]); assert.equal(code, 1); step("the app does not start when somebody asks to look into its window");
const app = spawn(EXE, [data], { stdio: "ignore" }); let n = 0; for (let i = 0; i < 20 && n < 3; i++) { await wait(1000); n = mine(); } assert.ok(n > 2, "the window did not open"); await wait(3000); assert.equal(app.exitCode, null);
execFileSync("taskkill.exe", ["/PID", String(app.pid)]); await Promise.race([new Promise((r) => app.once("exit", r)), wait(10_000)]); await wait(1000); assert.equal(mine(), 0, "something keeps running"); step(`the app starts (${n} processes) and closes completely`);
const remove = files(APP).find((f) => /Uninstall.*\.exe$/.test(f))!; spawnSync(remove, ["/S", `_?=${APP}`], { timeout: 120_000, windowsVerbatimArguments: true }); assert.ok(!existsSync(EXE)); step("it can be removed"); console.log("The installer is fine.");
