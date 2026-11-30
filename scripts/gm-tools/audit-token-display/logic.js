// Audit Token Display: pure parts. Actors come in as
// { id, name, type, folder, displayName, displayBars } (the prototype token's display modes).

import { escapeHtml } from "../shared.js";

/** Actors whose prototype token doesn't show name and bars "Always for Everyone". */
export function auditActors(actors, modes) {
  return actors.filter((a) => a.displayName !== modes.ALWAYS || a.displayBars !== modes.ALWAYS);
}

/** The GM whisper: a heading with the count and one table row per actor. */
export function auditHtml(off, total, modes) {
  const names = Object.fromEntries(Object.entries(modes).map(([k, v]) => [v, k]));
  const rows = off.map((a) => `<tr><td>${escapeHtml(a.name)}</td><td>${escapeHtml(a.type)}</td><td>${escapeHtml(a.folder ?? "")}</td>`
    + `<td>${names[a.displayName]}</td><td>${names[a.displayBars]}</td><td>${escapeHtml(a.id)}</td></tr>`).join("");
  return `<p><strong>Token display audit:</strong> ${off.length} of ${total} actors differ.</p>`
    + `<table><tr><th>Actor</th><th>Type</th><th>Folder</th><th>Name</th><th>Bars</th><th>ID</th></tr>${rows}</table>`;
}
