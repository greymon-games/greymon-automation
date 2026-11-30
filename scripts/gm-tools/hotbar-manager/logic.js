// Hotbar Manager: pure parts. A hotbar is { slot: macroId }; `exists(id)` says whether that macro
// still exists (a slot pointing at a deleted macro shows as empty in Foundry, so it is empty here).

import { escapeHtml } from "../shared.js";

/** First empty slot at or after `from`, or null. */
export function firstEmpty(bar, from, exists, count) {
  for (let s = from; s <= count; s++) if (!bar[s] || !exists(bar[s])) return s;
  return null;
}

/** The hotbar update: slots slot..gap-1 move down one, then the new macro goes in `slot`. */
export function shiftUpdate(bar, slot, gap, macroId) {
  const update = {};
  for (let s = gap; s > slot; s--) update[s] = bar[s - 1];
  update[slot] = macroId;
  return update;
}

/** An error line, or null when the slot is a whole number from 1 to count. */
export function validateSlot(slot, count) {
  return Number.isInteger(slot) && slot >= 1 && slot <= count ? null : `<b>Slot must be a whole number from 1 to ${count}.</b>`;
}

/**
 * The command of the small macro made for a player. `kind`: item, activity, journal (journal or
 * page) or table. The text matches what the vault macro wrote, so existing player macros are alike.
 */
export function actionMacroFor(kind, uuid, name) {
  const head = `const doc = await fromUuid(${JSON.stringify(uuid)});\nif (!doc) return ui.notifications.warn("${escapeHtml(name)} no longer exists.");\n`;
  switch (kind) {
    case "item":
    case "activity":
      return `${head}await doc.use();`;
    case "journal":
      return `${head}doc.sheet.render(true);`;
    case "table":
      return `${head}await doc.draw();`;
    default:
      throw new Error(`unsupported kind ${kind}`);
  }
}

/** The hotbar table. `macroFor(id)` returns { name, img, uuid } or null. */
export function hotbarRows(bar, macroFor, count) {
  const rows = [];
  for (let s = 1; s <= count; s++) {
    const m = bar[s] ? macroFor(bar[s]) : null;
    rows.push(m
      ? `<tr><td>${s}</td><td><img src="${escapeHtml(m.img)}" width="20" height="20" style="vertical-align:middle;border:none"> ${escapeHtml(m.name)}</td><td><code>${escapeHtml(m.uuid)}</code></td></tr>`
      : `<tr><td>${s}</td><td><i>empty</i></td><td></td></tr>`);
  }
  return `<table><thead><tr><th>Slot</th><th>Action</th><th>UUID</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}
