// Preload Scenes: pure parts. Scenes come in as { id, name, sort, active, folderPath }.

import { escapeHtml } from "../shared.js";

/** Scenes Claude asked for, by ID or name, in the order asked; and the ones not found. */
export function pickScenes(requested, scenes) {
  const picked = [];
  const missing = [];
  for (const n of requested) {
    const s = scenes.find((x) => x.id === n) ?? scenes.find((x) => x.name === n);
    if (s) picked.push(s);
    else missing.push(n);
  }
  return { picked, missing };
}

/** [[folder path, scenes]], folders by name, scenes by sidebar sort then name. */
export function groupByFolder(scenes) {
  const groups = new Map();
  const sorted = [...scenes].sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name));
  for (const s of sorted) {
    if (!groups.has(s.folderPath)) groups.set(s.folderPath, []);
    groups.get(s.folderPath).push(s);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** The dialog's scene list: one fieldset per folder, one checkbox per scene; IDs in `ticked` start ticked. */
export function dialogHtml(groups, ticked = new Set()) {
  return groups.map(([folder, list]) =>
    `<fieldset style="margin-bottom:6px"><legend>${escapeHtml(folder)}</legend>`
    + list.map((s) => `<label style="display:block"><input type="checkbox" name="scene" value="${escapeHtml(s.id)}"${ticked.has(s.id) ? " checked" : ""}> ${escapeHtml(s.name)}${s.active ? " <em>(active)</em>" : ""}</label>`).join("")
    + "</fieldset>").join("");
}

export function startMessage(count, players) {
  return `Preloading ${count} scene(s) for ${players.length ? players.join(", ") : "no other connected users"}…`;
}

/** The closing message and its level. `seconds` is already formatted (one decimal). */
export function preloadSummary(results, seconds) {
  const failed = results.filter((r) => !r.ok);
  const text = `Preload Scenes: ${results.length - failed.length} of ${results.length} done in ${seconds}s on this client`
    + (failed.length ? `; failed: ${failed.map((f) => f.name).join(", ")}` : "") + ".";
  return { level: failed.length ? "warn" : "info", text };
}

// ---- Next scenes (Slice 11, preload next scenes) ---------------------------------------------
// A synced Run Sheet page lists the players' options as @UUID page links, in the "Next" section
// at its end (from the note's `next:` frontmatter) and in option blocks (`<aside
// class="greymon-options">`, from `> [!next]` callouts). Each option page names its Foundry
// scenes in its @GoTo tags. So the scenes the party can go to next come from the pages' own HTML:
// no extra sync data. Rule book: greymon-platform specs/011-preload-next-scenes/contracts.

const PAGE_LINK = /@UUID\[(JournalEntry\.[A-Za-z0-9]{16}\.JournalEntryPage\.[A-Za-z0-9]{16})\]/g;
const NEXT_SECTION = /<h2>Next<\/h2>\s*<ul>([\s\S]*?)<\/ul>/g;
const OPTION_BLOCK = /<aside class="greymon-options">([\s\S]*?)<\/aside>/g;
const GOTO_SCENE = /@GoTo\[([^\]|]+)(?:\|[^\]]*)?\]\{[^}]+\}/g;
// Text shown as code is not a button (the sync leaves `@GoTo[…]` inside backticks as code).
const CODE = /<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>/g;

const unique = (list) => [...new Set(list)];
const withoutCode = (html) => String(html ?? "").replace(CODE, "");

/** Page UUIDs the page's options link to, in page order, each once. */
export function nextPageUuids(html) {
  const text = withoutCode(html);
  const found = [];
  for (const pattern of [OPTION_BLOCK, NEXT_SECTION]) {
    for (const m of text.matchAll(pattern)) {
      const at = m.index;
      for (const link of m[1].matchAll(PAGE_LINK)) found.push({ at: at + link.index, uuid: link[1] });
    }
  }
  return unique(found.sort((a, b) => a.at - b.at).map((f) => f.uuid));
}

/** Foundry scene names in the page's @GoTo buttons, in page order, each once. */
export function goToScenes(html) {
  return unique([...withoutCode(html).matchAll(GOTO_SCENE)].map((m) => m[1].trim()));
}

/** Pages ({ uuid, name, html }) with a @GoTo button for this scene: where the party is now. */
export function pagesForScene(pages, sceneName) {
  return pages.filter((p) => goToScenes(p.html).includes(sceneName));
}

/**
 * The scenes to preload from one or more source pages.
 * sources: [{ uuid, name, html }]; pageOf(uuid): { uuid, name, html } or null; scenes: as in
 * pickScenes; activeId: the scene the players are on now (not preloaded again).
 * Returns { picked, options, noScene, missingPages, missingScenes, skippedActive }.
 */
export function planNext(sources, pageOf, scenes, activeId) {
  const sourceIds = new Set(sources.map((s) => s.uuid));
  const options = [];
  const noScene = [];
  const missingPages = [];
  const names = [];
  for (const uuid of unique(sources.flatMap((s) => nextPageUuids(s.html)))) {
    if (sourceIds.has(uuid)) continue; // a page that links back to itself
    const page = pageOf(uuid);
    if (!page) { missingPages.push(uuid); continue; }
    options.push(page.name);
    const own = goToScenes(page.html);
    if (!own.length) noScene.push(page.name);
    names.push(...own);
  }
  const { picked, missing } = pickScenes(unique(names), scenes);
  const skippedActive = picked.some((s) => s.id === activeId);
  return {
    picked: picked.filter((s) => s.id !== activeId),
    options,
    noScene,
    missingPages,
    missingScenes: missing,
    skippedActive,
  };
}

/** One line on what Preload next found, before it starts. Level "info" or "warn". */
export function nextPlanMessage(sourceNames, plan) {
  const from = sourceNames.join(", ");
  if (!plan.options.length && !plan.missingPages.length) {
    return { level: "warn", text: `Preload Scenes: ${from} has no options to preload.` };
  }
  const parts = [`Preload Scenes: ${plan.options.length} option(s) on ${from}`];
  if (plan.noScene.length) parts.push(`no scene button on ${plan.noScene.join(", ")}`);
  if (plan.missingPages.length) parts.push(`${plan.missingPages.length} option link(s) to a missing page`);
  if (plan.missingScenes.length) parts.push(`scene(s) not in this world: ${plan.missingScenes.join(", ")}`);
  if (plan.skippedActive) parts.push("the current scene is already loaded");
  if (!plan.picked.length) parts.push("nothing new to preload");
  const level = plan.missingPages.length || plan.missingScenes.length ? "warn" : "info";
  return { level, text: `${parts.join("; ")}.` };
}

/** Whether to show the plan message. Quiet (after a scene button): only problems, and nothing for a
 * page without options. */
export function shouldShow(message, plan, quiet) {
  if (!quiet) return true;
  return message.level !== "info" && plan.options.length + plan.missingPages.length > 0;
}
