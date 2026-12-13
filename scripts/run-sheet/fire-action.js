// What the fire controls do when the GM clicks them (Slice 19). Thin Foundry layer: parsing,
// squares, levels, the fire's documents, the sound decision and the messages are pure functions
// in fire.js.

import {
  FIRE_FLAG, fireDocuments, fireKey, fireLog, fireMessage, fireProblem, firesOnScene, onScene,
  parsePlace, parseSmoke, parseSquare, placement, putOutAllMessage, soundStep, squareCentre,
} from "./fire.js";
import { actionMessage, requestFor } from "./logic.js";
import { enqueueAudio, enqueueFire, post, sendLog } from "./bot.js";
import { newTraceparent } from "./telemetry.js";
import { notify } from "./feedback.js";
import { clearToken, getToken, storedToken } from "./token.js";

const MODULE_ID = "greymon-automation";
const setting = (key) => game.settings.get(MODULE_ID, key);

/** The control's dataset → the fields fire.js works with. */
function fireFrom(data) {
  return {
    scene: data.scene,
    squareText: data.square,
    square: parseSquare(data.square),
    smokeText: data.smoke ?? "",
    smoke: parseSmoke(data.smoke ?? ""),
    place: parsePlace(data.place ?? ""),
    label: data.label,
  };
}

/** The tag's scene when it is active, or a wrong-scene refusal. */
function activeScene(name) {
  const active = game.scenes.active;
  return onScene(name, active?.name) ? { scene: active } : { error: "wrong-scene", scene: name };
}

/** Every marked fire document on a scene, grouped by fire key. */
function fires(scene) {
  const docs = [
    ...scene.tiles.map((d) => ({ id: d.id, type: "Tile", key: d.getFlag(MODULE_ID, FIRE_FLAG) })),
    ...scene.lights.map((d) => ({ id: d.id, type: "AmbientLight", key: d.getFlag(MODULE_ID, FIRE_FLAG) })),
  ];
  return firesOnScene(docs);
}

function gridOf(scene) {
  const d = scene.dimensions;
  return { type: scene.grid.type, size: scene.grid.size, sceneX: d.sceneX, sceneY: d.sceneY, sceneWidth: d.sceneWidth, sceneHeight: d.sceneHeight };
}

function levelsOf(scene) {
  const levels = scene.levels?.contents ?? [];
  return levels.map((l) => ({ id: l.id, name: l.name, bottom: l.elevation?.bottom ?? 0, top: l.elevation?.top ?? null }));
}

/** A template's plain data, or a refusal naming the setting. */
async function template(key, type) {
  const uuid = String(setting(key) ?? "").trim();
  if (!uuid) return { error: "no-template", setting: key };
  const doc = await fromUuid(uuid).catch(() => null);
  if (doc?.documentName !== type) return { error: "bad-template", setting: key, type };
  return { data: doc.toObject() };
}

async function remove(scene, parts) {
  // A part deleted by hand is skipped: only ids still on the scene are deleted.
  const tiles = parts.Tile.filter((id) => scene.tiles.has(id));
  const lights = parts.AmbientLight.filter((id) => scene.lights.has(id));
  if (tiles.length) await scene.deleteEmbeddedDocuments("Tile", tiles);
  if (lights.length) await scene.deleteEmbeddedDocuments("AmbientLight", lights);
}

// ---- Light ------------------------------------------------------------------------------------

async function tryLight(fire) {
  const problem = fireProblem(fire);
  if (problem) return { result: problem };
  const where = activeScene(fire.scene);
  if (where.error) return { result: where };
  const { scene } = where;

  const centre = squareCentre(gridOf(scene), fire.square.col, fire.square.row);
  if (centre.error) return { result: { error: centre.error, square: fire.squareText, scene: scene.name } };
  const place = placement(levelsOf(scene), scene._source.initialLevel, fire.place);
  if (place.error) return { result: { ...place, scene: scene.name } };

  const key = fireKey(fire.square.col, fire.square.row, place.levelId);
  const before = fires(scene);
  if (before.has(key)) return { result: { already: fire.label } };

  const templates = {};
  for (const [name, settingKey, type] of [
    ["fire", "fireTileTemplate", "Tile"],
    ["light", "fireLightTemplate", "AmbientLight"],
    ...(fire.smoke !== "none" ? [["smoke", "smokeTileTemplate", "Tile"]] : []),
  ]) {
    const t = await template(settingKey, type);
    if (t.error) return { result: t };
    templates[name] = t.data;
  }

  const docs = fireDocuments({
    templates, centre, size: scene.grid.size, smoke: fire.smoke, place, key, label: fire.label, moduleId: MODULE_ID,
  });
  await scene.createEmbeddedDocuments("Tile", docs.tiles);
  await scene.createEmbeddedDocuments("AmbientLight", [docs.light]);
  const showLevel = (scene.levels?.size ?? 0) > 1;
  return {
    result: { lit: { label: fire.label, smoke: fire.smoke, levelName: place.levelName, showLevel } },
    sound: soundStep(before.size, before.size + 1),
    key,
  };
}

/** Click on a fire's flame. */
export function lightFire(data, label, el) {
  const fire = fireFrom({ ...data, label: data.label || label });
  return run("fire", fire.label, el, () => tryLight(fire), (r, s) => fireMessage(r, s), { action: "light" });
}

// ---- Put out ----------------------------------------------------------------------------------

async function tryPutOut(fire) {
  const problem = fireProblem(fire);
  if (problem) return { result: problem };
  const where = activeScene(fire.scene);
  if (where.error) return { result: where };
  const { scene } = where;
  const place = placement(levelsOf(scene), scene._source.initialLevel, fire.place);
  if (place.error) return { result: { ...place, scene: scene.name } };

  const key = fireKey(fire.square.col, fire.square.row, place.levelId);
  const before = fires(scene);
  if (!before.has(key)) return { result: { notBurning: fire.label } };
  await remove(scene, before.get(key));
  return { result: { out: fire.label }, sound: soundStep(before.size, before.size - 1), key };
}

/** Click on a fire's ✕. */
export function putOutFire(data, label, el) {
  const fire = fireFrom({ ...data, label: data.label || label });
  return run("fire", fire.label, el, () => tryPutOut(fire), (r, s) => fireMessage(r, s), { action: "out" });
}

async function tryPutOutAll(sceneName) {
  const where = activeScene(sceneName);
  if (where.error) return { result: where };
  const { scene } = where;
  const before = fires(scene);
  const tiles = [...before.values()].flatMap((p) => p.Tile);
  const lights = [...before.values()].flatMap((p) => p.AmbientLight);
  await remove(scene, { Tile: tiles, AmbientLight: lights });
  return { result: { count: before.size }, sound: soundStep(before.size, 0) };
}

/** Click on a put-out-all control. */
export function putOutAll(data, label, el) {
  return run("put-out", label, el, () => tryPutOutAll(data.scene), (r, s) => putOutAllMessage(r, s), {});
}

// ---- Shared -----------------------------------------------------------------------------------

/**
 * One fire click: change the scene on the fire queue (so a second quick click sees the first
 * fire), then, when the fire count crossed zero, play or stop the sound on the audio queue, then
 * one message and a /log record. A failed sound never undoes the fire (constitution VIII).
 */
async function run(kind, label, el, change, message, extra) {
  const started = performance.now();
  let outcome;
  try {
    outcome = await enqueueFire(change);
  } catch (err) {
    console.error(`${MODULE_ID} | fire`, err);
    outcome = { result: { error: "failed", message: err.message } };
  }
  const sound = outcome.sound ? await enqueueAudio(() => fireSound(outcome.sound, el)) : null;
  const shown = message(outcome.result, sound);
  notify(shown.level, shown.text, el);
  const token = storedToken();
  if (token) {
    const attrs = { ...extra, ...(outcome.key ? { key: outcome.key } : {}) };
    sendLog(setting("botUrl"), token, fireLog(kind, label, shown, performance.now() - started, attrs), newTraceparent());
  }
}

/** Play the fire sound, or stop the Effects bot. Returns { level, text } or { noToken }; null when
 * there is no fire sound set (fires are then silent, and nothing is stopped either). */
async function fireSound(step, el) {
  const path = String(setting("fireSound") ?? "").trim();
  if (!path) return null;
  const token = await getToken(el);
  if (!token) return { noToken: true };
  const kind = step === "play" ? "play" : "audio-stop";
  const { path: route, body } = requestFor(kind, step === "play" ? { path } : { role: "effects" });
  const result = await post(setting("botUrl"), token, route, body, newTraceparent());
  const shown = actionMessage(kind, "Fire", result);
  if (shown.clearToken) clearToken();
  return shown;
}
