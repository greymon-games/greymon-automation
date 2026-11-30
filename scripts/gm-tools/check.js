// Hand-edit check and restore plan for the GM tool macros (FR-015). Pure: macros come in as plain
// { id, name, type, command } objects.

import { escapeHtml } from "./shared.js";
import { stubCommand } from "./stub.js";

const normalize = (text) => String(text ?? "").split("\n").map((l) => l.trimEnd()).join("\n").trim();

/** One row per entry: status ok, changed (with reasons) or missing. */
export function checkMacros(registry, macros) {
  const byId = new Map();
  for (const m of macros) byId.set(m.id, m);
  return registry.map((entry) => {
    const base = { tool: entry.tool, name: entry.name, macroId: entry.macroId };
    const m = byId.get(entry.macroId);
    if (!m) return { ...base, status: "missing", reasons: [], current: null };
    const reasons = [];
    if (m.name !== entry.name) reasons.push("name");
    if (m.type !== "script") reasons.push("type");
    if (normalize(m.command) !== normalize(stubCommand(entry))) reasons.push("command");
    return {
      ...base,
      status: reasons.length ? "changed" : "ok",
      reasons,
      current: { name: m.name, type: m.type, command: m.command },
    };
  });
}

/** The GM's notice on load, or null when every macro is as expected. */
export function noticeText(rows) {
  const bad = rows.filter((r) => r.status !== "ok");
  if (!bad.length) return null;
  const list = bad.map((r) => `${r.name} (${r.status === "missing" ? "missing" : r.reasons.join(", ")})`).join(", ");
  return `Greymon Automation: GM tool macros changed by hand: ${list}. Nothing was changed. `
    + "To put them back, use Configure Settings, Greymon Automation, Restore GM tool macros.";
}

const andList = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** What a restore will do: macros to update, macros to recreate, and the lines to confirm. */
export function restorePlan(rows, registry) {
  const entryFor = (row) => registry.find((e) => e.tool === row.tool);
  const update = [];
  const create = [];
  const lines = [];
  for (const row of rows) {
    const entry = entryFor(row);
    if (row.status === "changed") {
      update.push({ entry, current: row.current, data: { name: entry.name, type: "script", command: stubCommand(entry) } });
      lines.push(`Replace the ${andList(row.reasons)} of ${entry.name} (your version is kept in the Restore Log).`);
    } else if (row.status === "missing") {
      create.push({ entry });
      lines.push(`Recreate ${entry.name} with ID ${entry.macroId}.`);
    }
  }
  if (!lines.length) lines.push("All GM tool macros are as the module expects.");
  return { update, create, lines };
}

/** The Restore Log page for one restore: every old macro kept as it was, and what was recreated. */
export function restoreLogHtml(plan, stamp) {
  const parts = [`<p>Restore ${escapeHtml(stamp)}: ${plan.update.length} replaced, ${plan.create.length} recreated.</p>`];
  for (const u of plan.update) {
    parts.push(`<h3>${escapeHtml(u.entry.name)} (${escapeHtml(u.entry.macroId)})</h3>`
      + `<p>Old name: ${escapeHtml(u.current.name)}; old type: ${escapeHtml(u.current.type)}</p>`
      + `<pre>${escapeHtml(u.current.command)}</pre>`);
  }
  for (const c of plan.create) parts.push(`<p>Recreated: ${escapeHtml(c.entry.name)} (${escapeHtml(c.entry.macroId)})</p>`);
  return parts.join("\n");
}
