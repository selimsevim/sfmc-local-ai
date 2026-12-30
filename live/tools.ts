// node live/tools.ts: explains a poor discovery. Prints Salesforce's tool and parameter names, and the FORM of three answers, never their content.
import { ALLOWED } from "../app/core/safety.ts";
import { CallError, connect } from "./connect.ts";
import { main, say } from "./home.ts";
await main(async () => {
  const live = await connect(), read = live.tools.filter((t) => t.annotations?.readOnlyHint === true);
  say("Read-only tools offered:");
  for (const t of read) { const p = Object.keys(t.inputSchema?.properties ?? {}), must = t.inputSchema?.required ?? []; say(`  ${ALLOWED[t.name] ? "used " : "     "}${t.name}(${p.map((k) => (must.includes(k) ? `${k}*` : k)).join(", ")})`); }
  say(`Other tools offered (never called): ${live.tools.filter((t) => !read.includes(t)).map((t) => t.name).join(", ")}`);
  const page = JSON.stringify({ $page: 1, $pagesize: 5 });
  for (const [tool, args] of [["sfmc_get_data_extensions", { query_json: page }], ["sfmc_get_journeys", { page_size: 5, mostRecentVersionOnly: false }], ["sfmc_search_content_builder_assets", { body_json: JSON.stringify({ page: { page: 1, pageSize: 5 } }) }]] as const)
    try { const r = await live.call(tool, args, { discovery: true }); say(`${tool}: answered, top level ${Array.isArray(r) ? "list" : Object.keys(r).filter((k) => /^[$a-zA-Z]{1,30}$/.test(k)).join(", ")}`); }
    catch (e) { say(`${tool}: ${e instanceof CallError ? `${e.kind}${e.kind === "changed schema" ? `: ${e.message}` : ""}` : "refused by this app"}`); }
  await live.close();
});
