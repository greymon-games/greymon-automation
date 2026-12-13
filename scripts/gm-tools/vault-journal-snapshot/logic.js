// Vault Journal Snapshot: pure parts. The snapshot file follows the Slice 4 contract exactly
// (greymon-platform specs/004-foundry-edit-guard/contracts/snapshot.md); only where its settings come
// from changed in Slice 5.

import { requireSetting } from "../shared.js";

/** The "Player journals" setting → the list of rules, in order (the converter compares the list). */
export function parsePlayerJournals(setting) {
  const rules = String(setting ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  requireSetting(rules.length ? "ok" : "", "Player journals");
  return rules;
}

/** One rule as a whole-name pattern: "*" matches any text, everything else is literal. */
export function ruleToRegExp(rule) {
  return new RegExp("^" + rule.split("*").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
}

export function isPlayerJournal(rules, name) {
  return rules.some((rule) => ruleToRegExp(rule).test(name));
}

/** "<Forge campaign folder>/<Sync folder>", each required, without stray slashes. */
export function syncFolderPath(forgeFolder, syncFolder) {
  const clean = (s) => String(s ?? "").trim().replace(/^\/+|\/+$/g, "");
  return `${requireSetting(clean(forgeFolder), "Forge campaign folder")}/${requireSetting(clean(syncFolder), "Sync folder")}`;
}

/**
 * One page row. page: { id, name, fp, flag, modifiedTime }; user: { name, isGM } or null; `html` is
 * added only for player journals.
 */
export function snapshotRow(page, user, player, html) {
  const row = {
    id: page.id, name: page.name, fp_now: page.fp, flag: page.flag ?? null,
    changed_by: user?.name ?? "unknown", changed_by_gm: !!user?.isGM,
    changed_at: page.modifiedTime ? new Date(page.modifiedTime).toISOString() : null,
  };
  if (player) row.html = html;
  return row;
}

/** The snapshot. actors (Slice 21): every world actor's name, repeats kept, so the sync can check the
 * Run Sheet's portrait names and find a shared name. */
export function buildSnapshot({ made, rules, journals, scenes, actors }) {
  return { made, player_rule: rules, journals, scenes, actors };
}

export function snapshotFileName(randomId) {
  return `journal-pages-${randomId}.json`;
}

export function snapshotLogLine(made, name, journalCount, pageCount) {
  return `Snapshot ${made}: ${name} (${journalCount} journals, ${pageCount} pages)`;
}
