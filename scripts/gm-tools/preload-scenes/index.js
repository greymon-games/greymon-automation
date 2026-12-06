// Preload Scenes (GM): downloads scene art (background, tiles, token images, video) into every
// connected player's browser ahead of time, so a later scene switch is quick. Nobody is moved.
//
// By hand: tick the scenes to preload, click Preload. The scenes the players' options lead to
// (from the Run Sheet pages on screen, else the pages with a button for the current scene) start ticked.
// From Claude, each skips the dialog:
//   game.macros.get("<id>").execute({ scenes: ["Scene name", ...] })   these scenes
//   game.macros.get("<id>").execute({ next: true })                     the next scenes, as ticked
//   game.macros.get("<id>").execute({ page: "JournalEntry.….JournalEntryPage.…" })  that page's next scenes
// With quiet: true (the Run Sheet's scene buttons, after a switch) only problems are shown.
// Only players connected right now receive the preload; audio is not included (it plays in Discord).

import { escapeHtml } from "../shared.js";
import {
  dialogHtml, groupByFolder, nextPageUuids, nextPlanMessage, pagesForScene, pickScenes, planNext, preloadSummary, shouldShow, startMessage,
} from "./logic.js";

const folderPath = (f) => (f ? [...(f.ancestors ?? []).reverse().map((a) => a.name), f.name].join(" / ") : "(No folder)");

const plainScene = (s) => ({ id: s.id, name: s.name, sort: s.sort, active: s.active, folderPath: folderPath(s.folder) });

const plainPage = (p) => (p?.documentName === "JournalEntryPage" && p.type === "text"
  ? { uuid: p.uuid, name: p.name, html: p.text?.content ?? "" } : null);

const pageOf = (uuid) => plainPage((foundry.utils.fromUuidSync ?? globalThis.fromUuidSync)(uuid, { strict: false }));

// Run Sheet pages actually on screen, found the way Add Squads finds combat pages (V14 keeps stale
// page sheet instances, so a journal counts only the pages it shows, and a page sheet only as its
// own visible window). Only pages with option links count.
function optionPagesOnScreen() {
  const apps = new Set([...(foundry.applications?.instances?.values?.() ?? []), ...Object.values(ui.windows ?? {})]);
  const elementOf = (app) => (app.element instanceof HTMLElement ? app.element : app.element?.[0]) ?? null;
  const isShown = (app) => {
    const el = elementOf(app);
    if (!app.rendered || !el || !el.isConnected) return false;
    if (app.minimized || el.classList.contains("minimized")) return false;
    return el.getClientRects().length > 0;
  };
  const found = new Map();
  const keep = (doc) => {
    const page = plainPage(doc);
    if (page && nextPageUuids(page.html).length) found.set(page.uuid, page);
  };
  for (const app of apps) {
    const doc = app.document ?? app.object;
    if (!doc || !isShown(app)) continue;
    const el = elementOf(app);
    if (doc.documentName === "JournalEntryPage") {
      if (el.parentElement?.closest?.(".journal-entry, .journal-sheet, [data-application-part='pages']")) continue;
      keep(doc);
      continue;
    }
    if (doc.documentName !== "JournalEntry") continue;
    const ids = new Set();
    for (const art of el.querySelectorAll("article[data-page-id], .journal-entry-page[data-page-id]")) {
      if (art.tagName === "LI" || !art.getClientRects().length) continue;
      ids.add(art.dataset.pageId);
    }
    const current = app.pageId ?? app._pageId ?? app.options?.pageId ?? null;
    if (!ids.size && current) ids.add(current);
    for (const id of ids) keep(doc.pages.get(id));
  }
  return [...found.values()];
}

/** Where the party is: the given page, else the option pages on screen, else the current scene's pages. */
function sourcePages(pageUuid) {
  if (typeof pageUuid === "string" && pageUuid) {
    const page = pageOf(pageUuid);
    if (!page) throw new Error(`no text page ${pageUuid}.`);
    return [page];
  }
  const open = optionPagesOnScreen();
  if (open.length) return open;
  const scene = game.scenes.active;
  if (!scene) return [];
  const pages = game.journal.contents.flatMap((j) => j.pages.contents.map(plainPage).filter(Boolean));
  return pagesForScene(pages, scene.name).filter((p) => nextPageUuids(p.html).length);
}

/** The next scenes from those pages, with one message on what was found. Null without a source page. */
function nextScenes(all, pageUuid) {
  const sources = sourcePages(pageUuid);
  if (!sources.length) return null;
  const plan = planNext(sources, pageOf, all, game.scenes.active?.id);
  return { sources, plan, message: nextPlanMessage(sources.map((p) => p.name), plan) };
}

export default async function preloadScenes({ scope }) {
  const all = game.scenes.contents.map(plainScene);
  let picked;
  let next = null;

  if (Array.isArray(scope?.scenes) && scope.scenes.length) {
    const found = pickScenes(scope.scenes, all);
    if (found.missing.length) ui.notifications.warn(`Preload Scenes: not found: ${found.missing.join(", ")}`);
    picked = found.picked;
  } else if (scope?.next || scope?.page) {
    next = nextScenes(all, scope.page);
    if (!next) return ui.notifications.warn("Preload Scenes: open the Run Sheet page the party is on, then try again.");
    if (shouldShow(next.message, next.plan, scope.quiet)) ui.notifications[next.message.level](next.message.text);
    picked = next.plan.picked;
    if (!picked.length) return { results: [], seconds: 0, players: [], next: next.plan };
  } else {
    next = nextScenes(all);
    const ticked = new Set(next?.plan.picked.map((s) => s.id) ?? []);
    const intro = ticked.size
      ? `<p>Ticked: the scenes the options on <strong>${escapeHtml(next.sources.map((p) => p.name).join(", "))}</strong> lead to.</p>`
      : "";
    const ids = await foundry.applications.api.DialogV2.prompt({
      window: { title: "Preload Scenes" },
      position: { width: 460, height: 640 },
      content: `<p>Tick the scenes to preload for everyone connected.</p>${intro}<div style="max-height:480px;overflow-y:auto">${dialogHtml(groupByFolder(all), ticked)}</div>`,
      ok: {
        label: "Preload",
        icon: "fa-solid fa-download",
        callback: (_event, button) => [...button.form.querySelectorAll('input[name="scene"]:checked')].map((i) => i.value),
      },
      rejectClose: false,
    });
    if (!ids?.length) return undefined;
    picked = pickScenes(ids, all).picked;
  }

  if (!picked.length) return ui.notifications.warn("Preload Scenes: no scenes to preload.");

  const players = game.users.filter((u) => u.active && u.id !== game.user.id).map((u) => u.name);
  if (!scope?.quiet) ui.notifications.info(startMessage(picked.length, players));

  const started = Date.now();
  const results = [];
  for (const s of picked) {
    try {
      await game.scenes.preload(s.id, true); // true = push to every connected client
      results.push({ name: s.name, ok: true });
    } catch (err) {
      console.error("Preload Scenes:", s.name, err);
      results.push({ name: s.name, ok: false, error: err.message });
    }
  }
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  const { level, text } = preloadSummary(results, secs);
  if (!scope?.quiet || level !== "info") ui.notifications[level](text);
  return { results, seconds: Number(secs), players, ...(next ? { next: next.plan } : {}) };
}
