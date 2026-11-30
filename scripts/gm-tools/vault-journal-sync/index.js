// Vault Journal Sync (GM): copies journal pages pushed from the vault into Foundry in one run.
// Claude uploads <Forge campaign folder>/<Sync folder>/journal-sync.json; this tool finds it on the
// Forge, replaces each page's text (or creates the page when the entry has no page id), rechecks
// each page's fingerprint against `expect` first (skipped if changed since the snapshot, unless
// `overwrite`), and stores flags.world.vaultSync = { fp, src, at } after writing. Results go to the
// GM-only journal "Journal Sync Log".

import { sha256Hex } from "../shared.js";
import { syncFolderPath } from "../vault-journal-snapshot/logic.js";
import { entryPlan, logHtml, pickSyncUrl } from "./logic.js";

const setting = (key) => game.settings.get("greymon-automation", key);

export default async function vaultJournalSync() {
  const folder = syncFolderPath(setting("forgeFolder"), setting("syncFolder"));
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? FilePicker;
  const listing = await FP.browse("forgevtt", folder);
  const url = pickSyncUrl(listing?.files ?? []);
  if (!url) throw new Error(`no journal-sync.json in ${folder} on the Forge.`);

  let list;
  try {
    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    list = await res.json();
  } catch (err) {
    return ui.notifications.error(`Vault Journal Sync: could not read the sync file (${err.message}).`);
  }

  const stamp = (p, e) => sha256Hex(p.text?.content ?? "")
    .then((fp) => p.setFlag("world", "vaultSync", { fp, src: e.src ?? null, at: new Date().toISOString() }));
  const log = [];
  for (const e of list) {
    const j = game.journal.get(e.journal) ?? null;
    const p = j && e.page ? j.pages.get(e.page) ?? null : null;
    const plan = entryPlan(e, j && { name: j.name }, p && {
      id: p.id, name: p.name, fp: await sha256Hex(p.text?.content ?? ""),
      changedBy: game.users.get(p._stats?.lastModifiedBy)?.name ?? null,
      changedAt: p._stats?.modifiedTime ? new Date(p._stats.modifiedTime).toISOString() : null,
    });
    if (plan.skip) { log.push(plan.skip); continue; }
    try {
      if (plan.write) {
        await p.update({ "text.content": e.html });
        await stamp(p, e);
        log.push(`${plan.write}: ${j.name} / ${p.name}`);
      } else {
        const [created] = await j.createEmbeddedDocuments("JournalEntryPage", [{
          name: e.name, type: "text", text: { content: e.html, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML },
          ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }, // new pages are GM-only
        }]);
        await stamp(created, e);
        log.push(`created: ${j.name} / ${created.name} (${created.id})`);
      }
    } catch (err) {
      log.push(`ERROR ${j.name} / ${e.name}: ${err.message}`);
    }
  }

  const html = logHtml(new Date().toISOString(), list.length, log);
  let out = game.journal.getName("Journal Sync Log");
  if (!out) out = await JournalEntry.create({ name: "Journal Sync Log", ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE } });
  const pg = out.pages.getName("Log");
  if (pg) await pg.update({ "text.content": html });
  else await out.createEmbeddedDocuments("JournalEntryPage", [{ name: "Log", type: "text", text: { content: html } }]);
  ui.notifications.info(`Vault Journal Sync: ${log.length} of ${list.length} entries handled. See "Journal Sync Log".`);
  return undefined;
}
