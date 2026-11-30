// Scene Starting Point: pure parts. Saved tokens are token data ({ _id, name, actorLink, hidden, ... });
// current tokens come in as { id, name }.

import { escapeHtml } from "../shared.js";

const list = (names) => names.map((n) => escapeHtml(n)).join(", ");

/** What a reset changes: names of tokens added since, of saved tokens deleted since, and linked actors. */
export function diffStartingPoint(saved, current) {
  const savedIds = new Set(saved.map((t) => t._id));
  const currentIds = new Set(current.map((t) => t.id));
  return {
    extra: current.filter((t) => !savedIds.has(t.id)).map((t) => t.name),
    missing: saved.filter((t) => !currentIds.has(t._id)).map((t) => t.name),
    linkedNames: [...new Set(saved.filter((t) => t.actorLink).map((t) => t.name))],
  };
}

export function saveSummary(tokens) {
  return { count: tokens.length, hidden: tokens.filter((t) => t.hidden).length };
}

/** The first dialog's text. */
export function introHtml({ savedWhen, savedCount, tokenCount, combatCount }) {
  return `<p>${savedWhen
    ? `Starting point saved <strong>${escapeHtml(savedWhen)}</strong> with ${savedCount} token(s).`
    : "No starting point saved for this scene yet."}</p>
    <p>The scene has ${tokenCount} token(s) now${combatCount ? ` and ${combatCount} combat(s)` : ""}.</p>`;
}

/** The reset confirmation: what will be deleted, brought back and kept. */
export function resetConfirmHtml({ savedWhen, extra, missing, combatCount, linkedNames }) {
  return `<p>Puts every token back as saved ${escapeHtml(savedWhen)}.</p><ul>
    ${extra.length ? `<li><strong>Deletes</strong> ${extra.length} token(s) added since: ${list(extra)}.</li>` : ""}
    ${missing.length ? `<li><strong>Brings back</strong> ${missing.length} deleted token(s): ${list(missing)}.</li>` : ""}
    ${combatCount ? `<li><strong>Deletes</strong> ${combatCount} combat(s) on this scene.</li>` : ""}
    ${linkedNames.length ? `<li>Linked actors keep their sheet HP and effects: ${list(linkedNames)}.</li>` : ""}
  </ul>`;
}

/** The GM whisper after a reset. */
export function resetReportHtml({ sceneName, savedCount, extra, missing, combatCount }) {
  const lines = [`${savedCount} token(s) restored.`];
  if (extra.length) lines.push(`Deleted: ${list(extra)}.`);
  if (missing.length) lines.push(`Brought back: ${list(missing)}.`);
  if (combatCount) lines.push(`Deleted ${combatCount} combat(s).`);
  return `<p><strong>Reset ${escapeHtml(sceneName)} to its starting point</strong></p><ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`;
}
