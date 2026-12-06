// What happens when the GM clicks a Run Sheet control. Shared by the per-control listeners (added
// when Foundry renders each tag, so they work in detached windows too) and the main-window
// fallback listener.

import { actionMessage, requestFor, shareImagePayload } from "./logic.js";
import { enqueueAudio, enqueueScene, enqueueSpeech, post, setAmbience } from "./bot.js";
import { clearToken, getToken } from "./token.js";

export const MODULE_ID = "greymon-automation";

const label = (el) => el.textContent.trim().replace(/^[▶■]\s*/, "");

/** Control class → what a click does. */
const ACTIONS = {
  "greymon-goto": (el) => goTo(el.dataset, label(el)),
  "greymon-show": (el) => showImage(el.dataset),
  "greymon-clip": (el) => enqueueSpeech(() => callBot("clip", label(el), { path: el.dataset.path })),
  "greymon-stop-speech": (el) => enqueueSpeech(() => callBot("stop", label(el) || "Stop", {})),
  "greymon-play": (el) => enqueueAudio(() => callBot("play", label(el), { path: el.dataset.path })),
  "greymon-audio-stop": (el) => enqueueAudio(() => callBot("audio-stop", label(el), { role: el.dataset.role })),
  "greymon-sound": (el) => enqueueAudio(() => callBot("sound", label(el), {
    soundboard: el.dataset.soundboard, sound: el.dataset.sound, action: el.dataset.action,
  })),
  "greymon-music": (el) => enqueueAudio(() => callBot("music", label(el), { playlist: el.dataset.playlist || null })),
};

const CONTROLS = Object.keys(ACTIONS).map((c) => `.${c}`).join(", ");
const handled = new WeakSet();

/** Click handler for any Run Sheet control. Each click is handled once. */
export function handleControlClick(event) {
  const el = event.target.closest?.(CONTROLS);
  if (!el || handled.has(event) || !game.user.isGM) return;
  handled.add(event);
  event.preventDefault();
  event.stopPropagation();
  const kind = Object.keys(ACTIONS).find((c) => el.classList.contains(c));
  ACTIONS[kind](el);
}

/** Give each control inside a rendered tag its own click listener. */
export function attachControlListeners(root) {
  const controls = root.matches?.(CONTROLS) ? [root] : root.querySelectorAll?.(CONTROLS) ?? [];
  for (const el of controls) el.addEventListener("click", handleControlClick);
}

/** Play one vault sound through Greymon Voice's /audio/play, on the audio queue; the folder picks
 * the bot. Used by Player Battle Countdown (FR-016). */
export function playSound(path, label) {
  return enqueueAudio(() => callBot("play", label, { path }));
}

async function botToken() {
  return getToken();
}

function report(kind, text, result) {
  const { level, text: message, clearToken: clear } = actionMessage(kind, text, result);
  if (clear) clearToken();
  ui.notifications[level](message);
}

/** Clip, stop speech, play, stop a bot, sound or music: one bot call and one message. */
async function callBot(kind, text, data) {
  const token = await botToken();
  if (!token) return ui.notifications.warn("Not done: no voice bot token.");
  const { path, body } = requestFor(kind, data);
  const result = await post(game.settings.get(MODULE_ID, "botUrl"), token, path, body);
  report(kind, text, result);
}

/** Queue the scene switch on its own queue (never waiting for audio; the last scene clicked wins),
 * then queue the ambience change.
 * No data-mix means the tag names no mix: the scene switches and the ambience is left alone. */
async function goTo({ scene: sceneName, mix }, text) {
  const scene = game.scenes.getName(sceneName);
  if (!scene) return ui.notifications.error(`Scene not found: ${sceneName}`);
  const switched = enqueueScene(() => scene.activate());
  if (mix === undefined) return switched;

  const audio = enqueueAudio(async () => {
    const token = await botToken();
    if (!token) return ui.notifications.warn("Scene switched; ambience not changed (no token).");
    const result = await setAmbience(game.settings.get(MODULE_ID, "botUrl"), token, mix);
    report("ambience", text, result);
  });
  return Promise.all([switched, audio]);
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
