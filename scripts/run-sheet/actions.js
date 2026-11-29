// What happens when the GM clicks a Run Sheet control. Shared by the per-button listeners (added
// when Foundry renders each tag, so they work in detached windows too) and the main-window
// fallback listener.

import { ambienceMessage, shareImagePayload } from "./logic.js";
import { enqueue, setAmbience } from "./bot.js";
import { clearToken, getToken } from "./token.js";

export const MODULE_ID = "greymon-automation";
const CONTROLS = ".greymon-goto, .greymon-show";
const handled = new WeakSet();

/** Click handler for a scene button or show link. Each click is handled once. */
export function handleControlClick(event) {
  const el = event.target.closest?.(CONTROLS);
  if (!el || handled.has(event) || !game.user.isGM) return;
  handled.add(event);
  event.preventDefault();
  event.stopPropagation();
  if (el.classList.contains("greymon-goto")) enqueue(() => goTo(el.dataset, el.textContent.trim()));
  else showImage(el.dataset);
}

/** Give each control inside a rendered tag its own click listener. */
export function attachControlListeners(root) {
  const controls = root.matches?.(CONTROLS) ? [root] : root.querySelectorAll?.(CONTROLS) ?? [];
  for (const el of controls) el.addEventListener("click", handleControlClick);
}

async function goTo({ scene: sceneName, soundboard, sounds }, label) {
  const scene = game.scenes.getName(sceneName);
  if (!scene) return ui.notifications.error(`Scene not found: ${sceneName}`);
  await scene.activate();

  const token = await getToken();
  if (!token) return ui.notifications.warn("Scene switched; ambience not changed (no token).");

  const botUrl = game.settings.get(MODULE_ID, "botUrl");
  const result = await setAmbience(botUrl, token, { soundboard, sounds: JSON.parse(sounds || "[]") });
  const { level, text, clearToken: clear } = ambienceMessage(label, result);
  if (clear) clearToken();
  ui.notifications[level](text);
}

// Core's "shareImage" socket event (the one "Show Players" sends; confirmed on V14, task T006).
// Sent directly so the GM sees one message, not core's toast as well (task T050).
async function showImage({ src, title }) {
  try {
    game.socket.emit("shareImage", shareImagePayload(src, title || null));
    ui.notifications.info("Shown to players");
  } catch (err) {
    ui.notifications.error(`Could not show the image: ${err.message}`);
  }
}
