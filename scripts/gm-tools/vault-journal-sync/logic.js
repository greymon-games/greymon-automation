// Vault Journal Sync: pure parts. Entries, log lines and flags follow the Slice 3 and Slice 4
// contracts exactly; only where the sync file is found changed in Slice 5.

/** The URL of journal-sync.json among the Forge folder's file URLs, or null. */
export function pickSyncUrl(files) {
  return files.find((url) => String(url).split("?")[0].split("/").pop() === "journal-sync.json") ?? null;
}

/** "<user>, <time>" for a CHANGED SINCE SNAPSHOT line. */
export function whoChanged(userName, isoTime) {
  return `${userName ?? "unknown"}, ${isoTime ?? "?"}`;
}

/**
 * What to do with one sync entry. journal: { name } or null; page: { id, name, fp, changedBy,
 * changedAt } or null (fp = the page's fingerprint now).
 * Returns { skip: <log line> }, { write: "updated" | "overwritten" } or { create: true }.
 */
export function entryPlan(entry, journal, page) {
  if (!journal) return { skip: `MISSING JOURNAL ${entry.journal} (${entry.name})` };
  if (!entry.page) return { create: true };
  if (!page) return { skip: `MISSING PAGE ${entry.page} (${journal.name} / ${entry.name})` };
  if (typeof entry.expect === "string" && !entry.overwrite && page.fp !== entry.expect) {
    return { skip: `CHANGED SINCE SNAPSHOT: ${journal.name} / ${page.name} (by ${whoChanged(page.changedBy, page.changedAt)})` };
  }
  return { write: entry.overwrite ? "overwritten" : "updated" };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The Journal Sync Log page after a run. */
export function logHtml(stamp, entryCount, lines) {
  return `<p>Run ${stamp}: ${entryCount} entries.</p><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
}
