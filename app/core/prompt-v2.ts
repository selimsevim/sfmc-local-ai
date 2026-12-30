// Prompt 2: prompt 1, plus the folders the request names. Without a folder in the request it is exactly prompt 1, so the older training examples stay valid.
import { norm, type Context } from "./catalogue.ts";
import { renderPrompt } from "./prompt.ts";
export const PROMPT_VERSION_2 = 2;
export interface Place { tree: string; name: string; id: string; parent?: string }
/** Every folder whose name is in the request, and a few others, so that being listed never gives the answer away. */
export function foldersFor(folders: Place[], text: string, least = 3, most = 8): Place[] {
  const said = ` ${norm(text)} `, named = folders.filter((f) => norm(f.name) && said.includes(` ${norm(f.name)} `)); if (!named.length) return [];
  return [...named.slice(0, most), ...folders.filter((f) => !named.includes(f)).slice(0, Math.max(0, least - named.length))].sort((a, b) => a.id.localeCompare(b.id));
}
export const renderPrompt2 = (user: string, c: Context, shown: Place[], all: Place[] = shown): string => withFolders(renderPrompt(user, c), shown, all);
export function withFolders(text: string, shown: Place[], all: Place[] = shown): string {
  if (!shown.length) return text;
  const up = (f: Place) => all.find((x) => x.id === f.parent)?.name, block = ["Folders:", ...shown.map((f) => `- ${f.tree}: ${f.name}${up(f) ? ` in ${up(f)}` : ""}`)].join("\n"), at = text.search(/\n(?:Terms:\n|Previous call: |Request: )/);
  return `${text.slice(0, at)}\n${block}${text.slice(at)}`;
}
