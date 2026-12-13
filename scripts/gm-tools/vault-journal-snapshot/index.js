// Vault Journal Snapshot (GM): exports page data for the Vault Journal Sync converter: every text
// page's fingerprint, sync flag and last change, and raw HTML only for player journals. Uploads
// <Forge campaign folder>/<Sync folder>/journal-pages-<random>.json to the Forge and names the file in
// the Journal Sync Log. Claude deletes the file after use, because Forge asset URLs are public.

import { sha256Hex } from "../shared.js";
import {
  buildSnapshot, isPlayerJournal, parsePlayerJournals, snapshotFileName, snapshotLogLine, snapshotRow, syncFolderPath,
} from "./logic.js";

const setting = (key) => game.settings.get("greymon-automation", key);

export default async function vaultJournalSnapshot() {
  // All settings first: a missing one stops the tool before anything is uploaded or written.
  const folder = syncFolderPath(setting("forgeFolder"), setting("syncFolder"));
  const rules = parsePlayerJournals(setting("playerJournals"));

  const journals = [];
  let pages = 0;
  for (const j of game.journal.contents) {
    const player = isPlayerJournal(rules, j.name);
    const entry = { id: j.id, name: j.name, player, pages: [] };
    for (const p of j.pages.contents) {
      if (p.type !== "text") continue;
      const text = p.text?.content ?? "";
      const by = game.users.get(p._stats?.lastModifiedBy);
      entry.pages.push(snapshotRow(
        { id: p.id, name: p.name, fp: await sha256Hex(text), flag: p.getFlag("world", "vaultSync"), modifiedTime: p._stats?.modifiedTime },
        by ? { name: by.name, isGM: by.isGM } : null,
        player,
        text,
      ));
      pages++;
    }
    journals.push(entry);
  }

  const snap = buildSnapshot({ made: new Date().toISOString(), rules, journals, scenes: game.scenes.contents.map((s) => s.name),
    actors: game.actors.contents.map((a) => a.name) });
  const name = snapshotFileName(foundry.utils.randomID(16));
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;
  const res = await FP.upload("forgevtt", folder, new File([JSON.stringify(snap)], name, { type: "application/json" }), {}, { notify: false });
  if (!res || res.status === "error") return ui.notifications.error("Vault Journal Snapshot: upload to the Forge failed.");

  const line = snapshotLogLine(snap.made, name, journals.length, pages);
  let log = game.journal.getName("Journal Sync Log");
  if (!log) log = await JournalEntry.create({ name: "Journal Sync Log", ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE } });
  const pg = log.pages.getName("Log");
  if (pg) await pg.update({ "text.content": `<p>${line}</p>` });
  else await log.createEmbeddedDocuments("JournalEntryPage", [{ name: "Log", type: "text", text: { content: `<p>${line}</p>` } }]);
  ui.notifications.info(`Vault Journal Snapshot: ${name}`);
  return undefined;
}
