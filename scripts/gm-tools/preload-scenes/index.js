// Preload Scenes (GM): downloads scene art (background, tiles, token images, video) into every
// connected player's browser ahead of time, so a later scene switch is quick. Nobody is moved.
//
// By hand: tick the scenes to preload, click Preload. From Claude:
//   game.macros.get("<id>").execute({ scenes: ["Scene name", ...] })  skips the dialog.
// Only players connected right now receive the preload; audio is not included (it plays in Discord).

import { dialogHtml, groupByFolder, pickScenes, preloadSummary, startMessage } from "./logic.js";

const folderPath = (f) => (f ? [...(f.ancestors ?? []).reverse().map((a) => a.name), f.name].join(" / ") : "(No folder)");

const plainScene = (s) => ({ id: s.id, name: s.name, sort: s.sort, active: s.active, folderPath: folderPath(s.folder) });

export default async function preloadScenes({ scope }) {
  const all = game.scenes.contents.map(plainScene);
  let picked;

  if (Array.isArray(scope?.scenes) && scope.scenes.length) {
    const found = pickScenes(scope.scenes, all);
    if (found.missing.length) ui.notifications.warn(`Preload Scenes: not found: ${found.missing.join(", ")}`);
    picked = found.picked;
  } else {
    const ids = await foundry.applications.api.DialogV2.prompt({
      window: { title: "Preload Scenes" },
      position: { width: 460, height: 640 },
      content: `<p>Tick the scenes to preload for everyone connected.</p><div style="max-height:500px;overflow-y:auto">${dialogHtml(groupByFolder(all))}</div>`,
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
  ui.notifications.info(startMessage(picked.length, players));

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
  ui.notifications[level](text);
  return { results, seconds: Number(secs), players };
}
