// What happens when the GM clicks a Run Sheet control. Shared by the per-control listeners (added
// when Foundry renders each tag, so they work in detached windows too) and the main-window
// fallback listener.

import { actionMessage, requestFor, shareImagePayload, showSoundMessage } from "./logic.js";
import { enqueueAudio, enqueueScene, enqueueSpeech, post, sendLog, setAmbience } from "./bot.js";
import { clickLog, makeMissedLog, newTraceparent, sceneLog } from "./telemetry.js";
import { notify } from "./feedback.js";
import { clearToken, getToken, storedToken } from "./token.js";
import { giveItem } from "./give-action.js";
import { lightFire, putOutAll, putOutFire } from "./fire-action.js";
import { markUnheard, pickRumor, rollRumor } from "./rumor-action.js";
import { portraitAttributes, sceneHideMessage, withPortraits } from "./portraits.js";
import { hideShownPortraits, hidePortraits, showPortraits } from "./portrait-action.js";
import { setUpFight, startFight } from "./fight-action.js";

export const MODULE_ID = "greymon-automation";

const label = (el) => el.textContent.trim().replace(/^[▶■]\s*/, "");

/** Control class → what a click does. */
const ACTIONS = {
  "greymon-goto": (el) => goTo(el.dataset, label(el), el),
  "greymon-show": (el) => showImage(el.dataset, label(el), el),
  "greymon-clip": (el) => playWithPortraits("clip", enqueueSpeech, el),
  "greymon-stop-speech": (el) => enqueueSpeech(() => callBot("stop", label(el) || "Stop", {}, el)),
  "greymon-play": (el) => playWithPortraits("play", enqueueAudio, el),
  "greymon-hide-portraits": (el) => hidePortraits(label(el), el),
  "greymon-audio-stop": (el) => enqueueAudio(() => callBot("audio-stop", label(el), { role: el.dataset.role }, el)),
  "greymon-give": (el) => giveItem(el.dataset, label(el), el),
  "greymon-fire": (el) => lightFire(el.dataset, label(el), el),
  "greymon-fire-out": (el) => putOutFire(el.dataset, label(el), el),
  "greymon-putout": (el) => putOutAll(el.dataset, label(el), el),
  "greymon-rumors-roll": (el) => rollRumor(el),
  "greymon-rumor": (el) => pickRumor(el),
  "greymon-rumor-unheard": (el) => markUnheard(el),
  "greymon-squads": (el) => setUpFight(el.dataset, label(el), el),
  "greymon-start-combat": (el) => startTheFight(el.dataset, label(el), el),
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

async function botToken(el) {
  return getToken(el);
}

const botUrl = () => game.settings.get(MODULE_ID, "botUrl");

/** Clicks made while Greymon Voice was down, sent once it answers again (Slice 8). */
const missed = makeMissedLog();

function report(kind, text, result, token, traceparent, el, portraits) {
  let message = actionMessage(kind, text, result);
  let extra = {};
  if (portraits) {
    message = withPortraits(message, portraits.outcome, portraits.names);
    extra = portraitAttributes(portraits.names, portraits.outcome);
  }
  if (message.clearToken) clearToken();
  notify(message.level, message.text, el);
  logClick(clickLog(kind, text, result, result.durationMs ?? 0, message, extra), result, token, traceparent);
}

/** Report a click to Greymon Voice's /log in the click's trace; never waits, never shows anything. */
function logClick(record, result, token, traceparent) {
  if (result.networkError) return missed.add(record);
  if (result.status === 401) return;                 // the token is wrong: nothing will be taken
  for (const old of missed.drain()) sendLog(botUrl(), token, { ...old, event: "missed-click" }, newTraceparent());
  sendLog(botUrl(), token, record, traceparent);
}

/** Clip, stop speech, play or stop a bot: one bot call and one message, shown in the window of the
 * clicked control (el; none for a sound a GM tool plays). */
async function callBot(kind, text, data, el, portraits) {
  const token = await botToken(el);
  if (!token) {
    if (!portraits) return notify("warn", "Not done: no voice bot token.", el);
    const message = withPortraits({ noToken: true }, await portraits.outcome, portraits.names);
    return notify(message.level, message.text, el);
  }
  const { path, body } = requestFor(kind, data);
  const traceparent = newTraceparent();
  const result = await post(botUrl(), token, path, body, traceparent);
  const shown = portraits && { names: portraits.names, outcome: await portraits.outcome };
  report(kind, text, result, token, traceparent, el, shown);
}

/** A clip or play link (Slice 21): its portraits, if it names any, start showing at the click, while
 * the audio waits its turn on its queue exactly as before; one message covers both (research R5).
 * Names never hold a comma, so the control keeps them joined by commas. */
function playWithPortraits(kind, enqueue, el) {
  const names = el.dataset.portraits ? el.dataset.portraits.split(",") : [];
  const portraits = names.length ? { names, outcome: showPortraits(names) } : undefined;
  return enqueue(() => callBot(kind, label(el), { path: el.dataset.path }, el, portraits));
}

/** Queue the scene switch on its own queue (never waiting for audio; the last scene clicked wins),
 * then queue the ambience change.
 * No data-mix means the tag names no mix: the scene switches and the ambience is left alone. */
async function goTo({ scene: sceneName, mix }, text, el) {
  const scene = game.scenes.getName(sceneName);
  if (!scene) return notify("error", `Scene not found: ${sceneName}`, el);
  const traceparent = newTraceparent();         // the scene switch and its ambience: one trace
  const switched = enqueueScene(() => activate(scene, text, traceparent, el));
  switched.then(() => preloadNext(el), () => {});
  if (mix === undefined) return switched;

  const audio = enqueueAudio(async () => {
    const token = await botToken(el);
    if (!token) return notify("warn", "Scene switched; ambience not changed (no token).", el);
    const result = await setAmbience(botUrl(), token, mix, traceparent);
    report("ambience", text, result, token, traceparent, el);
  });
  return Promise.all([switched, audio]);
}

/** Start the fight (Slice 23), then, if the link names a mix and the fight started, crossfade the
 * Ambience bot to it exactly as a scene link does (research R9). A down bot never stops the fight. */
async function startTheFight(data, text, el) {
  const started = await startFight(data, text, el);
  if (!started || !data.mix) return;
  const traceparent = newTraceparent();
  await enqueueAudio(async () => {
    const token = await botToken(el);
    if (!token) return notify("warn", "Fight started; ambience not changed (no token).", el);
    const result = await setAmbience(botUrl(), token, data.mix, traceparent);
    report("ambience", text, result, token, traceparent, el);
  });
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
 * a scene-only button never asks for one). A failed switch is still shown to the GM by Foundry.
 * After a switch that worked, hide every shown portrait (Slice 22, setting "Hide portraits on scene
 * links"), still on the scene queue so a second scene click hides after its own switch. The hide
 * never throws, and it speaks only when it hid something or failed. */
async function activate(scene, text, traceparent, el) {
  const started = performance.now();
  let error = null;
  let hidden;
  try {
    const result = await scene.activate();
    if (game.settings.get(MODULE_ID, "hidePortraitsOnGoTo")) {
      const outcome = await hideShownPortraits();
      if (!outcome.inactive) hidden = outcome.hidden;
      const message = sceneHideMessage(outcome);
      if (message) notify(message.level, message.text, el);
    }
    return result;
  } catch (err) {
    error = err;
    throw err;
  } finally {
    const token = storedToken();
    if (token) {
      sendLog(botUrl(), token, sceneLog(text, !error, performance.now() - started, error?.message, hidden), traceparent);
    }
  }
}

// Core's "shareImage" socket event (the one "Show Players" sends; confirmed on V14, task T006).
// Sent directly so the GM sees one message, not core's toast as well (task T050).
// With a sound (Slice 16): the image goes first, then the sound is queued exactly as a @Play click
// (same queue, the folder picks the bot), and the GM gets one message for both.
async function showImage({ src, title, sound }, text, el) {
  try {
    game.socket.emit("shareImage", shareImagePayload(src, title || null));
  } catch (err) {
    const also = sound ? "; the sound was not played" : "";
    return notify("error", `Could not show the image: ${err.message}${also}`, el);
  }
  if (!sound) return notify("info", "Shown to players", el);
  return enqueueAudio(() => playWithImage(sound, text, el));
}

/** The sound of a show link: one bot call, one trace, one message that says the image was shown. */
async function playWithImage(path, text, el) {
  const token = await botToken(el);
  if (!token) return notify("warn", showSoundMessage({ noToken: true }).text, el);
  const { path: route, body } = requestFor("play", { path });
  const traceparent = newTraceparent();
  const result = await post(botUrl(), token, route, body, traceparent);
  const message = showSoundMessage(actionMessage("play", text, result));
  if (message.clearToken) clearToken();
  notify(message.level, message.text, el);
  logClick(clickLog("show", text, result, result.durationMs ?? 0, message), result, token, traceparent);
}
