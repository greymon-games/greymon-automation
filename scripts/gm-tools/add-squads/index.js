// Add Squads to Combat (GM): Squad Combat Initiative squads from combat journal pages.
//
// The macro's own rules; the build and the dialog are shared with the Run Sheet fight links in
// ./build.js (Slice 23).
// FIRST RUN of a page in a combat (from its link, or with that page on screen):
//   - Uses the combat shown in the tracker (or an empty one made with +); starts one if none.
//   - Then builds from the page (see build.js).
// LATER RUNS (the page on screen is already used by this combat, or no page is on screen):
//   - Opens the mid-combat dialog.
// Whispers the GM a report. Validates before changing anything.

import { combatPages, fightSession, isCombatPage, MODULE } from "./build.js";

function pageFromEvent(ev) {
  const el = ev?.target?.closest?.("[data-page-id]");
  if (!el) return null;
  const pageId = el.dataset.pageId;
  for (const entry of game.journal) {
    const p = entry.pages.get(pageId);
    if (p) return p;
  }
  return null;
}

// Only pages actually on screen. Foundry V14 keeps page sheet instances after the GM switches pages,
// so stale page instances are ignored: a journal counts only the page it is showing, and a page sheet
// counts only as its own open, visible window.
function pagesOnScreen() {
  const apps = new Set([
    ...(foundry.applications?.instances?.values?.() ?? []),
    ...Object.values(ui.windows ?? {}),
  ]);
  const elementOf = (app) => (app.element instanceof HTMLElement ? app.element : app.element?.[0]) ?? null;
  const isShown = (app) => {
    const el = elementOf(app);
    if (!app.rendered || !el || !el.isConnected) return false;
    if (app.minimized || el.classList.contains("minimized")) return false;
    return el.getClientRects().length > 0;
  };
  const found = new Map();
  for (const app of apps) {
    const doc = app.document ?? app.object;
    if (!doc || !isShown(app)) continue;
    const el = elementOf(app);
    if (doc.documentName === "JournalEntryPage") {
      // A page sheet drawn inside a journal window is covered by that journal below.
      if (el.parentElement?.closest?.(".journal-entry, .journal-sheet, [data-application-part='pages']")) continue;
      if (isCombatPage(doc)) found.set(doc.uuid, doc);
      continue;
    }
    if (doc.documentName !== "JournalEntry") continue;
    const ids = new Set();
    const current = app.pageId ?? app._pageId ?? app.options?.pageId ?? null;
    // Single-page view: the current page. Scroll view: every page article that is visible.
    for (const art of el.querySelectorAll("article[data-page-id], .journal-entry-page[data-page-id]")) {
      if (art.tagName === "LI") continue;
      if (!art.getClientRects().length) continue;
      ids.add(art.dataset.pageId);
    }
    if (!ids.size && current) ids.add(current);
    for (const id of ids) {
      const p = doc.pages.get(id);
      if (isCombatPage(p)) found.set(p.uuid, p);
    }
  }
  return [...found.values()];
}

export default async function addSquads({ scope, event }) {
  const api = game.modules.get(MODULE)?.api;
  if (!api) return ui.notifications.error("Add Squads: Squad Combat Initiative is not active.");
  const scene = canvas.scene;
  if (!scene) return ui.notifications.error("Add Squads: no scene is being viewed.");

  // 1. The combat page on screen (optional)
  let page = pageFromEvent(scope?.event ?? event);
  if (!isCombatPage(page)) page = null;
  if (!page) {
    const open = pagesOnScreen();
    if (open.length === 1) page = open[0];
    else if (open.length > 1) {
      return ui.notifications.error(`Add Squads: ${open.length} combat pages are on screen (${open.map((p) => p.name).join(", ")}). Close all but one and try again.`);
    }
  }

  // 2. Combat: the one shown in the tracker if it is on this scene or an empty unlinked one, else any
  // on this scene, else an empty unlinked one.
  const isEmptyUnlinked = (c) => c && !c.scene && c.combatants.size === 0;
  function findCombat() {
    const viewed = game.combats.viewed ?? game.combat;
    if (viewed && (viewed.scene?.id === scene.id || isEmptyUnlinked(viewed))) return viewed;
    return game.combats.find((c) => c.scene?.id === scene.id && c.active)
      ?? game.combats.find((c) => c.scene?.id === scene.id)
      ?? game.combats.find(isEmptyUnlinked)
      ?? null;
  }
  const combat = findCombat();
  const session = fightSession({ scene, api, combat });

  // 3. First run of this page, or the mid-combat dialog
  const firstRun = page && !combatPages(combat).includes(page.uuid);
  if (firstRun) {
    await session.build(page);
    return undefined;
  }
  if (!page && (!combat || !session.usedPages().length)) {
    return ui.notifications.error("Add Squads: open a combat page (one with a Squads section) and run this from its link.");
  }
  return session.dialog(page);
}
