// Restore GM tool macros (FR-015): thin Foundry layer over check.js. Runs only when a GM asks for it
// (the settings menu, or api.gmTools.restore from the console for live check L2).

import { checkMacros, restoreLogHtml, restorePlan } from "./check.js";
import { GM_TOOLS, OWNERSHIP, validateRegistry } from "./registry.js";
import { stubCommand } from "./stub.js";

const LOG_JOURNAL = "Greymon Automation Restore Log";
const RECREATED_ICON = "icons/svg/dice-target.svg";

/** The world's macros as plain data for check.js. */
export function worldMacros() {
  return game.macros.contents.map((m) => ({ id: m.id, name: m.name, type: m.type, command: m.command }));
}

/** The plan a restore of these entries would carry out (default: every GM tool). */
export function planFor(entries = GM_TOOLS) {
  return restorePlan(checkMacros(entries, worldMacros()), entries);
}

async function writeLog(plan, stamp) {
  let journal = game.journal.getName(LOG_JOURNAL);
  if (!journal) {
    journal = await JournalEntry.create({ name: LOG_JOURNAL, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE } });
  }
  const [page] = await journal.createEmbeddedDocuments("JournalEntryPage", [{
    name: `Restore ${stamp}`,
    type: "text",
    text: { content: restoreLogHtml(plan, stamp), format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML },
  }]);
  return page;
}

/**
 * Put back each changed or missing macro. Old versions go to the Restore Log first, so a hand edit
 * is never lost. A failure on one macro is reported and the others go ahead.
 * `entries` may be any valid registry-shaped entries (live check L2 uses a throwaway one).
 */
export async function restore({ entries } = {}) {
  if (!game.user.isGM) throw new Error("GM only.");
  const list = entries ?? GM_TOOLS;
  const problems = validateRegistry(list);
  if (problems.length) throw new Error(`invalid GM tool entries: ${problems.join("; ")}`);

  const plan = planFor(list);
  const result = { changed: [], recreated: [], failed: [], logPage: null };
  if (!plan.update.length && !plan.create.length) return result;

  const stamp = new Date().toISOString();
  result.logPage = await writeLog(plan, stamp);

  for (const u of plan.update) {
    try {
      await game.macros.get(u.entry.macroId).update(u.data);
      result.changed.push(u.entry.name);
    } catch (err) {
      console.error(`greymon-automation | restore ${u.entry.name}`, err);
      result.failed.push(`${u.entry.name}: ${err.message}`);
    }
  }
  for (const { entry } of plan.create) {
    try {
      const folder = entry.folder ? game.folders.find((f) => f.type === "Macro" && f.name === entry.folder) : null;
      await Macro.create({
        _id: entry.macroId,
        name: entry.name,
        type: "script",
        command: stubCommand(entry),
        img: RECREATED_ICON,
        folder: folder?.id ?? null,
        ownership: { ...entry.ownership, [game.user.id]: OWNERSHIP.OWNER },
      }, { keepId: true });
      result.recreated.push(entry.name);
    } catch (err) {
      console.error(`greymon-automation | recreate ${entry.name}`, err);
      result.failed.push(`${entry.name}: ${err.message}`);
    }
  }
  return result;
}

/** One line for the GM after a restore. */
export function restoreReport(result) {
  const done = result.changed.length + result.recreated.length;
  let text = `Restored ${done} macro${done === 1 ? "" : "s"}.`;
  if (result.logPage) text += ` Old versions: ${LOG_JOURNAL}, page ${result.logPage.name}.`;
  if (result.failed.length) text += ` Failed: ${result.failed.join("; ")}.`;
  return text;
}
