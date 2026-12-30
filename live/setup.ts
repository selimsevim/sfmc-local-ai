// Run this in your own terminal, not through an AI assistant: what you type and see here stays with you.
//   node live/setup.ts            asks for the account, then signs in through the browser
//   node live/setup.ts --signin   signs in again
import { execFile } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { signIn } from "./connect.ts";
import { check, config, HOME, main, Problem, save, serverUrl } from "./home.ts";
await main(async () => {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.env.CLAUDECODE) throw new Problem("Run this in your own terminal window, so that an AI assistant does not see the answers.");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  if (!process.argv.includes("--signin")) {
    const q = async (t: string) => (await rl.question(t)).trim();
    const region = (await q("Server region, eu or us: ")).toLowerCase(), tenant_id = (await q("Tenant ID (the part before .auth.marketingcloudapis.com): ")).replace(/^https?:\/\//, "").split(".")[0], client_id = await q("Client ID of the installed package: ");
    const sure = await q("Is this a demo account with only fictional data, and no customer or production data? Type yes: ");
    save("config.json", check({ region, tenant_id, client_id, demo_account_confirmed: sure.toLowerCase() === "yes" })); save("signin.json", {});
    console.log(`\nIn the installed package, set the redirect URI to exactly:\n\n${serverUrl(config())}/oauth/callback\n`);
    await q("Press Enter when it is saved.");
  }
  rl.close();
  await signIn((u) => { console.log(`\nSign in with your browser. If no page opens, go to:\n\n${u}\n`); if (process.platform === "darwin") execFile("open", [u.href], () => {}); });
  console.log(`Signed in. Everything is stored in ${HOME}. Nothing in the repository was changed.`);
});
