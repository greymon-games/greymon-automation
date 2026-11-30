// Find my token (players and the GM; on each player's hotbar): pans to and selects your character's
// token on the scene you're viewing. If you own several tokens there (for example a character and a
// companion), each click moves to the next one.

import { findMessage, nextIndex, orderTokens } from "./logic.js";

export default async function findMyToken() {
  const scene = canvas.scene;
  const character = game.user.character;
  const mine = scene
    ? canvas.tokens.placeables.filter((t) => t.document.isOwner && t.actor?.type !== "group")
    : [];
  const ordered = orderTokens(mine.map((t) => ({ id: t.id, actorId: t.actor?.id ?? null, token: t })), character?.id ?? null);

  const problem = findMessage({ hasScene: !!scene, isGM: game.user.isGM, hasCharacter: !!character, count: ordered.length });
  if (problem) return ui.notifications.warn(problem);

  const key = `findMyToken.${scene.id}`;
  const i = nextIndex(globalThis[key], ordered.length);
  globalThis[key] = i;

  const { token } = ordered[i];
  token.control({ releaseOthers: true });
  await canvas.animatePan({ x: token.center.x, y: token.center.y, scale: Math.max(canvas.stage.scale.x, 1) });
  if (ordered.length > 1) ui.notifications.info(`Find My Token: ${token.name} (${i + 1} of ${ordered.length}).`);
  return undefined;
}
