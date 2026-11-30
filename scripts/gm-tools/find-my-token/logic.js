// Find my token: pure parts. Tokens come in as { id, actorId }.

/** The assigned character's tokens first, then anything else the user owns, in scene order. */
export function orderTokens(tokens, characterId) {
  const isCharacter = (t) => !!characterId && t.actorId === characterId;
  return [...tokens.filter(isCharacter), ...tokens.filter((t) => !isCharacter(t))];
}

/** Index of the token to go to on this click: the next one after last time, wrapping round. */
export function nextIndex(previous, count) {
  return ((previous ?? -1) + 1) % count;
}

/** The warning to show instead of panning, or null. */
export function findMessage({ hasScene, isGM, hasCharacter, count }) {
  if (!hasScene) return "Find My Token: no scene is being viewed.";
  if (isGM && !hasCharacter) return "Find My Token: the GM has no assigned character. Use the Token Finder macro instead.";
  if (!count) return "Find My Token: none of your tokens are on this scene.";
  return null;
}
