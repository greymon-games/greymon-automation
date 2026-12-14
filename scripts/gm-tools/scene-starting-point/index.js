// Scene Starting Point (GM): works on the scene being viewed.
//   Save:  records every token on the scene (position, elevation, level, size, rotation, hidden,
//          disposition, and an unlinked token's HP and effects) as the starting point, in a world
//          flag on the scene.
//   Reset: puts the scene back exactly as saved. Tokens added since are deleted, tokens deleted
//          since come back, and every combat on this scene is deleted so Add Squads starts fresh.
//          Linked actors keep their sheet HP and effects: only their tokens are reset.
// Asks before changing anything.

import { escapeHtml } from "../shared.js";
import { diffStartingPoint, introHtml, resetConfirmHtml, resetReportHtml, saveSummary } from "./logic.js";

const FLAG_SCOPE = "world";
const FLAG_KEY = "startingPoint";

const whisperGM = (content) => ChatMessage.create({
  speaker: { alias: "Starting Point" },
  whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id),
  content,
});

/** Save every token on the scene as its starting point, with no dialog (Slice 23: Set up the fight
 * saves one this way when the scene has none). Returns the saveSummary counts. */
export async function saveStartingPoint(scene) {
  const tokens = scene.tokens.map((t) => t.toObject());
  await scene.setFlag(FLAG_SCOPE, FLAG_KEY, { savedAt: Date.now(), tokens });
  return saveSummary(tokens);
}

/** Whether the scene has a saved starting point. */
export const hasStartingPoint = (scene) => !!scene.getFlag(FLAG_SCOPE, FLAG_KEY);

export default async function sceneStartingPoint() {
  const scene = canvas.scene;
  if (!scene) return ui.notifications.error("Scene Starting Point: no scene is being viewed.");

  const saved = scene.getFlag(FLAG_SCOPE, FLAG_KEY) ?? null;
  const savedWhen = saved ? new Date(saved.savedAt).toLocaleString() : null;
  const combats = game.combats.filter((c) => c.scene?.id === scene.id);

  const { DialogV2 } = foundry.applications.api;
  const choice = await DialogV2.wait({
    window: { title: `Starting point — ${scene.name}` },
    content: introHtml({ savedWhen, savedCount: saved?.tokens.length ?? 0, tokenCount: scene.tokens.size, combatCount: combats.length }),
    buttons: [
      ...(saved ? [{ action: "reset", label: "Reset to starting point", icon: "fa-solid fa-rotate-left", default: true }] : []),
      { action: "save", label: saved ? "Save current as starting point" : "Save starting point", icon: "fa-solid fa-floppy-disk", default: !saved },
      { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" },
    ],
    rejectClose: false,
  });
  if (!choice || choice === "cancel") return undefined;

  if (choice === "save") {
    if (saved) {
      const ok = await DialogV2.confirm({
        window: { title: "Replace the starting point?" },
        content: `<p>This replaces the starting point saved ${escapeHtml(savedWhen)} with the scene as it is now.</p>`,
      });
      if (!ok) return undefined;
    }
    if (combats.some((c) => c.started)) ui.notifications.warn("Scene Starting Point: a combat is running on this scene; saving the tokens as they are now.");
    const { count, hidden } = await saveStartingPoint(scene);
    await whisperGM(`<p><strong>Saved the starting point of ${escapeHtml(scene.name)}</strong>: ${count} token(s), ${hidden} hidden.</p>`);
    return ui.notifications.info(`Scene Starting Point: saved ${count} token(s).`);
  }

  const { extra, missing, linkedNames } = diffStartingPoint(saved.tokens, scene.tokens.map((t) => ({ id: t.id, name: t.name })));
  const ok = await DialogV2.confirm({
    window: { title: `Reset ${scene.name}?` },
    content: resetConfirmHtml({ savedWhen, extra, missing, combatCount: combats.length, linkedNames }),
  });
  if (!ok) return undefined;

  // Combats first, so no combatant points at a token being rebuilt.
  for (const c of combats) await c.delete();
  // Rebuild every token from the snapshot: delete what is there, recreate with the saved IDs. This
  // restores an unlinked token's HP and effects exactly, which an update cannot always do.
  const ids = scene.tokens.map((t) => t.id);
  if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids);
  await scene.createEmbeddedDocuments("Token", foundry.utils.deepClone(saved.tokens), { keepId: true });

  await whisperGM(resetReportHtml({ sceneName: scene.name, savedCount: saved.tokens.length, extra, missing, combatCount: combats.length }));
  ui.notifications.info(`Scene Starting Point: ${scene.name} reset.`);
  return undefined;
}
