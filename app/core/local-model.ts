// The only model the app can use: llama.cpp on this computer. There is no cloud model to fall back to.
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import type { Call } from "./catalogue.ts";
import { functions } from "./validate.ts";

export interface LocalModel { ask(prompt: string, /** other functions than those for lookups */ tools?: object[], /** longest answer; several steps need more */ most?: number): Promise<{ call: Call | null; ms: number; /** more than one was named at once: then `call` is null */ calls?: Call[] }>; stop(): Promise<void>; pid: number }
/** The request does not fit into what the model can read at once. */
export class TooLong extends Error { constructor() { super("the request is too long for the local model"); } }
const freePort = () => new Promise<number>((done) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address() as any; s.close(() => done(port)); }); });

export async function startLocalModel(server: string, model: string, { gpu = false, threads = 4 } = {}): Promise<LocalModel> {
  const key = randomBytes(24).toString("hex"), /* other programs on this computer cannot use the model */ port = await freePort(), url = `http://127.0.0.1:${port}`;
  const child = spawn(server, ["-m", model, "--host", "127.0.0.1", "--port", String(port), "-c", "16384", "-np", "1", "-t", String(threads), "--jinja", "--no-webui", "--cache-ram", "0", ...(gpu ? ["-ngl", "99"] : ["-ngl", "0", "--device", "none"])], { stdio: "ignore", windowsHide: true, env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", TMPDIR: process.env.TMPDIR ?? "", ...(process.env.SystemRoot && { SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP ?? "" }), LLAMA_API_KEY: key } });
  let gone = false; const ended = new Promise<void>((done) => { child.once("exit", () => { gone = true; done(); }); child.once("error", () => { gone = true; done(); }); });
  const kill = () => void child.kill(); process.once("exit", kill);
  for (const end = Date.now() + 120_000; ; ) {
    if (gone) throw new Error("the local model did not start");
    if (Date.now() > end) { child.kill(); throw new Error("the local model did not start in time"); }
    if (await fetch(`${url}/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  return {
    pid: child.pid!,
    async ask(prompt, tools, most = 220) {
      const t = performance.now();
      const send = () => fetch(`${url}/v1/chat/completions`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(120_000),
        body: JSON.stringify({ messages: [{ role: "user", content: prompt }], ...(tools && { tool_choice: "required" }), ...(most > 220 && { parallel_tool_calls: true }), tools: (tools ?? functions).map((f) => ({ type: "function", function: f })), temperature: 0, max_tokens: most, chat_template_kwargs: { enable_thinking: false } }) });
      // After the computer slept, the old connection is dead although the model is fine: ask once more on a new one.
      const r = await send().catch((e) => { if (gone || !["ECONNRESET", "EPIPE", "UND_ERR_SOCKET"].includes(e?.cause?.code)) throw e; return send(); });
      if (r.status === 400 && /exceed_context_size/.test(await r.clone().text())) throw new TooLong();
      if (!r.ok) throw new Error(`local model: status ${r.status}`);
      const calls = ((await r.json()) as any).choices[0].message.tool_calls ?? [], ms = performance.now() - t;
      try { const l: Call[] = calls.map((c: any) => ({ name: c.function.name, arguments: JSON.parse(c.function.arguments) })); return { call: l.length === 1 ? l[0] : null, ms, ...(l.length > 1 && { calls: l }) }; } catch { return { call: null, ms }; }
    },
    async stop() { process.removeListener("exit", kill); child.kill(); await ended; },
  };
}
