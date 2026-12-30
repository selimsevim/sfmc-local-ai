// node app/chat/demo.ts : the same app against a made-up account, with its own history. For trying it out and for screenshots. Nothing here touches Salesforce.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const read = (p: string) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), "utf8"));
process.env.SFMC_LOCAL_AI_HOME ??= mkdtempSync(join(tmpdir(), "sfmc-demo-")); process.env.SFMC_LOCAL_AI_PORT ??= "53684";
const { fakeServer } = await import("../../live/fake-server.ts"), fake = await fakeServer(read("fixtures/test-environment.json"), read("fixtures/test-backend.json")); process.env.SFMC_LOCAL_AI_TEST_SERVER = fake.url;
const { save } = await import("../../live/home.ts"), { signIn } = await import("../../live/connect.ts"), { start } = await import("./server.ts");
save("config.json", { region: "eu", tenant_id: "mctenant00000000000000000000", client_id: "client000000000000000000", demo_account_confirmed: true }); await signIn((u) => void fetch(u));
const app = await start({ mode: "builder", port: Number(process.env.PORT ?? 4701), open: (u) => void fetch(u), exportDir: join(process.env.SFMC_LOCAL_AI_HOME!, "export") }); console.log(`Demo with a made-up account: ${app.url}`);
const stop = () => void app.close().finally(() => process.exit(0)); process.once("SIGINT", stop); process.once("SIGTERM", stop);
