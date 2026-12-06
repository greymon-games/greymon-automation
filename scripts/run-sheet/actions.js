// What happens when the GM clicks a Run Sheet control. Shared by the per-control listeners (added
// when Foundry renders each tag, so they work in detached windows too) and the main-window
// fallback listener.

import { actionMessage, requestFor, shareImagePayload } from "./logic.js";
import { enqueueAudio, enqueueScene, enqueueSpeech, post, sendLog, setAmbience } from "./bot.js";
import { clickLog, makeMissedLog, newTraceparent, sceneLog } from "./telemetry.js";
import { clearToken, getToken, storedToken } from "./token.js";

export const MODULE_ID = "greymon-automation";

const label = (el) => el.textContent.trim().replace(/^[▶■]\s*/, "");

/** Control class → what a click does. */
const ACTIONS = {
  "greymon-goto": (el) => goTo(el.dataset, label(el), el),
  "greymon-show": (el) => showImage(el.dataset),
  "greymon-clip": (el) => enqueueSpeech(() => callBot("clip", label(el), { path: el.dataset.path })),
  "greymon-stop-speech": (el) => enqueueSpeech(() => callBot("stop", label(el) || "Stop", {})),
  "greymon-play": (el) => enqueueAudio(() => callBot("play", label(el), { path: el.dataset.path })),
  "greymon-audio-stop": (el) => enqueueAudio(() => callBot("audio-stop", label(el), { role: el.dataset.role })),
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

const botUrl = () => game.settings.get(MODULE_ID, "botUrl");

/** Clicks made while Greymon Voice was down, sent once it answers again (Slice 8). */
const missed = makeMissedLog();

function report(kind, text, result, token, traceparent) {
  const message = actionMessage(kind, text, result);
  if (message.clearToken) clearToken();
  ui.notifications[message.level](message.text);
  logClick(clickLog(kind, text, result, result.durationMs ?? 0, message), result, token, traceparent);
}

/** Report a click to Greymon Voice's /log in the click's trace; never waits, never shows anything. */
function logClick(record, result, token, traceparent) {
  if (result.networkError) return missed.add(record);
  if (result.status === 401) return;                 // the token is wrong: nothing will be taken
  for (const old of missed.drain()) sendLog(botUrl(), token, { ...old, event: "missed-click" }, newTraceparent());
  sendLog(botUrl(), token, record, traceparent);
}

/** Clip, stop speech, play or stop a bot: one bot call and one message. */
async function callBot(kind, text, data) {
  const token = await botToken();
  if (!token) return ui.notifications.warn("Not done: no voice bot token.");
  const { path, body } = requestFor(kind, data);
  const traceparent = newTraceparent();
  const result = await post(botUrl(), token, path, body, traceparent);
  report(kind, text, result, token, traceparent);
}

/** Queue the scene switch on its own queue (never waiting for audio; the last scene clicked wins),
 * then queue the ambience change.
 * No data-mix means the tag names no mix: the scene switches and the ambience is left alone. */
async function goTo({ scene: sceneName, mix }, text, el) {
  const scene = game.scenes.getName(sceneName);
  if (!scene) return ui.notifications.error(`Scene not found: ${sceneName}`);
  const traceparent = newTraceparent();         // the scene switch and its ambience: one trace
  const switched = enqueueScene(() => activate(scene, text, traceparent));
  switched.then(() => preloadNext(el), () => {});
  if (mix === undefined) return switched;

  const audio = enqueueAudio(async () => {
    const token = await botToken();
    if (!token) return ui.notifications.warn("Scene switched; ambience not changed (no token).");
    const result = await setAmbience(botUrl(), token, mix, traceparent);
    report("ambience", text, result, token, traceparent);
  });
  return Promise.all([switched, audio]);
}

/** After a switch, preload the scenes this page's options lead to (Slice 11, #23). Never waits and
 * never throws: Preload Scenes reports its own problems. Off with the "Preload next scenes after a
 * scene button" setting. */
function preloadNext(el) {
  if (!game.settings.get(MODULE_ID, "preloadAfterGoTo")) return;
  const pageId = el?.closest?.("[data-page-id]")?.dataset.pageId;
  const page = pageId && game.journal.find((j) => j.pages.has(pageId))?.pages.get(pageId);
  if (!page) return;
  game.modules.get(MODULE_ID)?.api?.gmTools?.run("preload-scenes", { scope: { page: page.uuid, quiet: true } })
    .catch((err) => console.error(`${MODULE_ID} | preload after scene button`, err));
}

/** Activate a scene and report how long it took to Greymon Voice's /log (when a token is stored:
 * a scene-only button never asks for one). A failed switch is still shown to the GM by Foundry. */
async function activate(scene, text, traceparent) {
  const started = performance.now();
  let error = null;
  try {
    return await scene.activate();
  } catch (err) {
    error = err;
    throw err;
  } finally {
    const token = storedToken();
    if (token) {
      sendLog(botUrl(), token, sceneLog(text, !error, performance.now() - started, error?.message), traceparent);
    }
  }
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
