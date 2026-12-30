// npm run models : downloads the models the app offers from Hugging Face into runs/deploy/gguf, and checks that they are the tested ones.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url)), { offered, models } = JSON.parse(readFileSync(at("app/chat/models.json"), "utf8")), SOURCE = "https://huggingface.co/SelimSevim/sfmc-local-ai/resolve/main/";
const sum = async (p: string) => { const h = createHash("sha256"); for await (const x of createReadStream(p)) h.update(x); return h.digest("hex"); };
for (const id of offered as string[]) {
  const { file, sha256, label } = models[id], to = at(file); if (existsSync(to) && (await sum(to)) === sha256) { console.log(`${label}: already here`); continue; }
  console.log(`${label}: downloading 535 MB`); mkdirSync(dirname(to), { recursive: true }); const r = await fetch(SOURCE + file.split("/").at(-1)); if (!r.ok || !r.body) throw new Error(`${label}: the download failed (${r.status})`);
  await pipeline(Readable.fromWeb(r.body as any), createWriteStream(`${to}.part`)); if ((await sum(`${to}.part`)) !== sha256) { rmSync(`${to}.part`); throw new Error(`${label}: this is not the tested file. It was deleted.`); } renameSync(`${to}.part`, to); console.log(`${label}: ready`);
}
