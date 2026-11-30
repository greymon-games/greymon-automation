// Token finder (GM): lists every token on the scene you're viewing, grouped as Party / Friendly,
// Neutral, Hostile and Secret, with HP, elevation and a hidden marker. Click a name to pan to that
// token and select it. The list stays open.

import { finderHtml, groupTokens } from "./logic.js";

export default async function tokenFinder() {
  const scene = canvas.scene;
  if (!scene) return ui.notifications.warn("Token Finder: no scene is being viewed.");

  const tokens = canvas.tokens.placeables.map((t) => ({
    id: t.id,
    name: t.name,
    disposition: t.document.disposition,
    hp: t.actor?.system?.attributes?.hp ?? null,
    elevation: t.document.elevation,
    hidden: t.document.hidden,
  }));
  if (!tokens.length) return ui.notifications.info("Token Finder: no tokens on this scene.");

  const panTo = async (id) => {
    const t = canvas.tokens.get(id);
    if (!t) return ui.notifications.warn("Token Finder: that token is no longer on the scene.");
    t.control({ releaseOthers: true });
    await canvas.animatePan({ x: t.center.x, y: t.center.y, scale: Math.max(canvas.stage.scale.x, 1) });
    return undefined;
  };

  const app = await new foundry.applications.api.DialogV2({
    window: { title: `Token Finder — ${scene.name}` },
    position: { width: 340 },
    content: `<div class="token-finder" style="max-height:60vh;overflow-y:auto">${finderHtml(groupTokens(tokens))}</div>`,
    buttons: [{ action: "close", label: "Close", default: true }],
  }).render({ force: true });
  app.element.querySelectorAll("a[data-token-id]").forEach((a) =>
    a.addEventListener("click", (ev) => { ev.preventDefault(); panTo(a.dataset.tokenId); }));
  return undefined;
}
