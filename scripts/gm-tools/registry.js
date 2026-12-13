// The GM tools this module ships, one entry per world macro (see the Slice 5 data model).
// A tool's entry is added in the same commit as its code: the check and the restore only ever
// touch macros listed here, so a macro whose tool isn't in the module yet keeps its old code.

/** Foundry's document ownership levels, as numbers (CONST is not available in tests). */
export const OWNERSHIP = Object.freeze({ NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 });

/** The one tool players may run. */
const PLAYER_TOOL = "find-my-token";

const GM = { folder: "GM", ownership: { default: OWNERSHIP.NONE }, gmOnly: true, firstVersion: "1.3.0" };

export const GM_TOOLS = Object.freeze([
  { tool: "preload-scenes", name: "Preload Scenes", macroId: "exyDG2sEJybYqxBP", ...GM },
  { tool: "token-finder", name: "Token finder", macroId: "81oXuUsUiVYMemwN", ...GM },
  { tool: "audit-token-display", name: "Audit Token Display", macroId: "Lk2Fos5G789CUbTd", ...GM },
  { tool: "scene-starting-point", name: "Scene Starting Point", macroId: "rXuuZSsElCUd3EGa", ...GM },
  { tool: "hotbar-manager", name: "Hotbar Manager", macroId: "AtPgi2ZLD38hiwdT", ...GM },
  { tool: "obs-combat-recorder", name: "OBS Combat Recorder", macroId: "sOqVfgNMbqeNgdnH", ...GM },
  { tool: "add-squads", name: "Add Squads to Combat", macroId: "Q1jAxRivOhJHmXKi", ...GM },
  { tool: "player-battle-countdown", name: "Player Battle Countdown", macroId: "nCW9QPKWcn2xiAxI", ...GM },
  { tool: "vault-journal-snapshot", name: "Vault Journal Snapshot", macroId: "chStH3LsroCKN8Qg", ...GM },
  { tool: "vault-journal-sync", name: "Vault Journal Sync", macroId: "GAldGY9d1WhVqH7V", ...GM },
  { tool: "copy-grid-square", name: "Copy Grid Square", macroId: "FtzOA0fOE1YDhA8O", ...GM, firstVersion: "1.9.1" },
  { tool: "find-my-token", name: "Find my token", macroId: "fqiugsfvfqTOLE3M", gmOnly: false, folder: "Party", ownership: { default: OWNERSHIP.OBSERVER }, firstVersion: "1.3.0" },
]);

/** Problems with one entry, as short sentences. Empty when the entry is valid. */
export function validateEntry(e) {
  const problems = [];
  const where = typeof e?.tool === "string" && e.tool ? e.tool : "entry";
  if (typeof e?.tool !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.tool)) problems.push(`${where}: tool must be a kebab-case key`);
  if (typeof e?.name !== "string" || !e.name.trim()) problems.push(`${where}: name is required`);
  if (typeof e?.macroId !== "string" || !/^[A-Za-z0-9]{16}$/.test(e.macroId)) problems.push(`${where}: macroId must be 16 letters and digits`);
  if (typeof e?.gmOnly !== "boolean") problems.push(`${where}: gmOnly must be true or false`);
  else if (!e.gmOnly && e.tool !== PLAYER_TOOL) problems.push(`${where}: gmOnly can be false only for ${PLAYER_TOOL}`);
  if (e?.folder !== null && typeof e?.folder !== "string") problems.push(`${where}: folder must be a folder name or null`);
  const levels = Object.values(OWNERSHIP);
  if (!e?.ownership || typeof e.ownership !== "object" || !levels.includes(e.ownership.default)) {
    problems.push(`${where}: ownership must be an object with a default level`);
  }
  if (typeof e?.firstVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(e.firstVersion)) problems.push(`${where}: firstVersion must be a version like 1.3.0`);
  return problems;
}

/** Problems with a whole list: each entry, plus duplicate tools and macro IDs. */
export function validateRegistry(list) {
  const problems = list.flatMap(validateEntry);
  for (const key of ["tool", "macroId"]) {
    const seen = new Set();
    for (const e of list) {
      if (seen.has(e[key])) problems.push(`duplicate ${key}: ${e[key]}`);
      seen.add(e[key]);
    }
  }
  return problems;
}

export function findTool(list, tool) {
  return list.find((e) => e.tool === tool) ?? null;
}
