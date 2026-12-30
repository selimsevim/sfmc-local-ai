// The existing app, in a process of its own for one connection. When another connection is opened this process ends, and with it every question that was still running.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { startLocalModel } from "../../app/core/local-model.ts";
import { HOSTS } from "../../live/address.ts";
import { asMode } from "../../live/mode.ts";
import { HOME, Problem, useVault } from "../../live/home.ts";
import { start } from "../../app/chat/server.ts";
import { readFileSync } from "node:fs";
declare const __RELEASE__: boolean; declare const __VERSION__: string;
const port = (process as any).parentPort, tell = (m: object) => port.postMessage(m);

// The app talks to this computer and to Salesforce's MCP server, and to nothing else.
const real = globalThis.fetch, mine = new Set<string>(Object.values(HOSTS));
globalThis.fetch = (async (input: any, init?: any) => { const u = new URL(typeof input === "string" || input instanceof URL ? input : input.url); if (!(u.protocol === "http:" && u.hostname === "127.0.0.1") && !(u.protocol === "https:" && !u.port && mine.has(u.hostname))) throw new Error("refused: an address outside Salesforce's MCP server"); const r = await real(input, { ...init, redirect: "manual" }); if (r.status >= 300 && r.status < 400) throw new Error("refused: a redirect"); return r; }) as typeof fetch;

let app: Awaited<ReturnType<typeof start>> | undefined;
port.on("message", async ({ data: m }: any) => {
  if (m.close) { const end = setTimeout(() => process.exit(0), 2500); await app?.close().catch(() => {}); clearTimeout(end); process.exit(0); }
  if (!m.start || app) return; const { signin, secure, key, mode, name, model } = m.start; let now = signin ?? {};
  useVault({ get: () => now, put: (x) => { if (!secure && Object.keys(x).length) throw new Problem("The secure storage of this computer (Keychain) is not available, so the sign-in cannot be saved safely"); now = x; tell({ signin: x }); } });
  try {
    const root = fileURLToPath(new URL("../../", import.meta.url)), models = JSON.parse(readFileSync(join(root, "app/chat/models.json"), "utf8")), test = __RELEASE__ ? "" : process.env.SFMC_LOCAL_AI_TEST_SERVER;
    app = await start({ port: 0, mode: asMode(mode), name, key, unit: true, version: __VERSION__, exportDir: join(HOME, "feedback"), open: (url) => (test && url.startsWith(test) ? void real(url) : tell({ open: url })),
      ...(models.offered.includes(model) && { modelId: model }), onModel: (id) => tell({ model: id }),
      model: async (_, file) => { const l = await startLocalModel(join(root, models.server), join(root, file), { gpu: true }); tell({ runner: l.pid }); return { ...l, stop: async () => { await l.stop(); tell({ stopped: l.pid }); } }; } });
    tell({ ready: app.url });
  } catch (e) { tell({ failed: e instanceof Problem ? e.message : "The app could not start." }); }
});
tell({ up: true });
