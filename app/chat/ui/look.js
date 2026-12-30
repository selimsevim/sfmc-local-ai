"use strict";
// What both pages share of the look: icons, the label of a status, and light or dark.
const SHAPE = {
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4", moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z",
  lock: "M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2ZM8 11V7a4 4 0 0 1 8 0v4", eye: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6", tool: "M4 20l4.5-1L20 7.5 16.5 4 5 15.500ZM14 6.500l3.500 3.500",
  send: "M12 19V5M6 11l6-6 6 6", plus: "M12 5v14M5 12h14", chart: "M5 20V11M12 20V4M19 20v-6", good: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12.300l2.700 2.700L16 9.500", bad: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 9l6 6M15 9l-6 6", part: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M8 12h8",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100", sides: "M4 5h6v14H4ZM14 5h6v14h-6Z", info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5M12 7.500v.1", mail: "M4 6h16v12H4ZM4 7l8 6 8-6",
  bin: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5", paused: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M10 9v6M14 9v6", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2", idea: "M9 18h6M10 21h4M8.500 15a6 6 0 1 1 7 0v0H8.500Z",
};
function icon(name) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "icon"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", SHAPE[name]); s.append(p); return s; }
const logo = () => { const i = document.createElement("img"); i.src = "/logo.svg"; i.alt = ""; i.className = "logo"; return i; };

/** Only words Marketing Cloud uses for a state get a colour. The word itself always stays. */
const STATE = { success: ["good", ["completed", "complete", "published", "active", "running", "finished", "success"]], info: ["clock", ["scheduled", "ready", "building", "finishing", "initializing", "awaiting trigger"]], warning: ["paused", ["paused", "pausedschedule", "paused schedule", "stopped", "stopping", "skipped", "inactive", "draft", "inactivetrigger"]], danger: ["bad", ["error", "failed", "fatal", "build error", "builderror"]] };
function pill(text) { const w = String(text).trim().toLowerCase(), hit = Object.entries(STATE).find(([, [, l]]) => l.includes(w)); if (!hit) return text; const e = document.createElement("span"); e.className = `pill ${hit[0]}`; e.append(icon(hit[1][0]), text); return e; }

/** The app remembers the choice itself. In the browser it is kept by the browser. Choosing what the computer uses anyway means: follow the computer again. */
const night = matchMedia("(prefers-color-scheme: dark)"), root = document.documentElement, isDark = () => (root.dataset.theme ? root.dataset.theme === "dark" : night.matches);
if (!window.desktop) try { const t = localStorage.getItem("theme"); if (t === "dark" || t === "light") root.dataset.theme = t; } catch { /* not kept */ }
function themeButton() {
  const b = document.createElement("button"); b.type = "button"; b.className = "plain round"; const draw = () => { const t = isDark() ? "Use the light look" : "Use the dark look"; b.replaceChildren(icon(isDark() ? "moon" : "sun")); b.title = t; b.setAttribute("aria-label", t); };
  b.onclick = async () => { const next = isDark() ? "light" : "dark"; if (window.desktop) await window.desktop.look(next).catch(() => {}); else { if ((next === "dark") === night.matches) delete root.dataset.theme; else root.dataset.theme = next; try { if (root.dataset.theme) localStorage.setItem("theme", next); else localStorage.removeItem("theme"); } catch { /* not kept */ } } draw(); };
  night.addEventListener("change", draw); draw(); return b;
}
