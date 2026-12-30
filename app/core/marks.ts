// What was just made in this conversation, marked in the list the model reads. Without this "the copy", "the old one" or "that query" mean nothing to it.
import { buildContext, type Asset, type Environment } from "./catalogue.ts";
import { renderPrompt } from "./prompt.ts";
export const MARK = { from: " (the old one, the original)", copy: " (the new one, just created as a copy)", made: " (just created)" };
/** These assets come first, each with its mark. At most 8 assets in all, as without marks. */
export function withMarks(env: Environment, prompt: string, marks: [Asset, string][]): string {
  if (!marks.length) return prompt; const lines = prompt.split("\n"), at = lines.indexOf("Assets:"); if (at < 0) return prompt; const end = lines.findIndex((l, i) => i > at && !l.startsWith("- ")), rest = lines.slice(at + 1, end < 0 ? undefined : end).filter((l) => l !== "- none"), top: string[] = [];
  for (const [a, mark] of marks) { const head = `- ${a.kind}: ${a.name}`, i = rest.findIndex((l) => (l === head || l.startsWith(`${head} [`)) && (!a.key || !l.includes(" [") || l.includes(`[${a.key}]`)));
    const line = i >= 0 ? rest.splice(i, 1)[0] : renderPrompt("", buildContext({ ...env, assets: [a] }, a.name)).split("\n").find((l) => l.startsWith(head)); if (line) top.push(`${head}${mark}${line.slice(head.length)}`); }
  return [...lines.slice(0, at + 1), ...top, ...rest.slice(0, Math.max(0, 8 - top.length)), ...(end < 0 ? [] : lines.slice(end))].join("\n");
}
