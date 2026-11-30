// Preload Scenes: pure parts. Scenes come in as { id, name, sort, active, folderPath }.

import { escapeHtml } from "../shared.js";

/** Scenes Claude asked for, by ID or name, in the order asked; and the ones not found. */
export function pickScenes(requested, scenes) {
  const picked = [];
  const missing = [];
  for (const n of requested) {
    const s = scenes.find((x) => x.id === n) ?? scenes.find((x) => x.name === n);
    if (s) picked.push(s);
    else missing.push(n);
  }
  return { picked, missing };
}

/** [[folder path, scenes]], folders by name, scenes by sidebar sort then name. */
export function groupByFolder(scenes) {
  const groups = new Map();
  const sorted = [...scenes].sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
  for (const s of sorted) {
    if (!groups.has(s.folderPath)) groups.set(s.folderPath, []);
    groups.get(s.folderPath).push(s);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** The dialog's scene list: one fieldset per folder, one checkbox per scene. */
export function dialogHtml(groups) {
  return groups.map(([folder, list]) =>
    `<fieldset style="margin-bottom:6px"><legend>${escapeHtml(folder)}</legend>`
    + list.map((s) => `<label style="display:block"><input type="checkbox" name="scene" value="${escapeHtml(s.id)}"> ${escapeHtml(s.name)}${s.active ? " <em>(active)</em>" : ""}</label>`).join("")
    + "</fieldset>").join("");
}

export function startMessage(count, players) {
  return `Preloading ${count} scene(s) for ${players.length ? players.join(", ") : "no other connected users"}…`;
}

/** The closing message and its level. `seconds` is already formatted (one decimal). */
export function preloadSummary(results, seconds) {
  const failed = results.filter((r) => !r.ok);
  const text = `Preload Scenes: ${results.length - failed.length} of ${results.length} done in ${seconds}s on this client`
    + (failed.length ? `; failed: ${failed.map((f) => f.name).join(", ")}` : "") + ".";
  return { level: failed.length ? "warn" : "info", text };
}
