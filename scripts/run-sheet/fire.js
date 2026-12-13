// Scene fires (Slice 19): pure logic for the fire tags, with no Foundry globals (npm test).
//
// The synced journal pages carry these tags, written by the vault sync (it puts the note's
// foundry_scene first), never typed by hand:
//
//   @Fire[<scene>|<col>,<row>]{<label>}                       a fire on that grid square
//   @Fire[<scene>|<col>,<row>|<smoke>]{<label>}               smoke: none, light or heavy
//   @Fire[<scene>|<col>,<row>|<smoke>|<level or feet>]{<label>}   on a level, or at an elevation
//   @PutOut[<scene>]{<label>}                                 put out every fire on the scene
//
// See specs/019-scene-fires/contracts/fire-tags.md in the greymon-platform repository.

import { decode } from "./give.js";

/** Matches a journal fire tag. Groups: scene, square, smoke, place, label. */
export const FIRE_PATTERN = /@Fire\[([^\]|]+)\|([^\]|]*)(?:\|([^\]|]*)(?:\|([^\]|]*))?)?\]\{([^}]+)\}/g;

/** Matches a journal put-out-all tag. Groups: scene, label. */
export const PUTOUT_PATTERN = /@PutOut\[([^\]|]*)\]\{([^}]+)\}/g;

/** The flag key (under the module's scope) that marks a document as part of a fire. */
export const FIRE_FLAG = "fire";

/** Smoke opacity by smoke value. */
export const SMOKE_ALPHA = Object.freeze({ light: 0.5, heavy: 0.9 });

/** Foundry's square grid type (CONST.GRID_TYPES.SQUARE; CONST is not available in tests). */
export const SQUARE_GRID = 1;

const clean = (s) => decode(s).trim();
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

/** "14,9" → { col: 14, row: 9 }; anything else (zero, negative, decimals, words) → null. */
export function parseSquare(text) {
  const m = /^(\d+)\s*,\s*(\d+)$/.exec(clean(text));
  if (!m) return null;
  const col = Number(m[1]);
  const row = Number(m[2]);
  return col >= 1 && row >= 1 ? { col, row } : null;
}

/** Blank or none → "none"; light, heavy (any case) → itself; anything else → null. */
export function parseSmoke(text) {
  const t = clean(text).toLowerCase();
  if (!t || t === "none") return "none";
  return t === "light" || t === "heavy" ? t : null;
}

/** Blank → null; a number → { elevation } in feet; anything else → { level } by name. */
export function parsePlace(text) {
  const t = clean(text);
  if (!t) return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? { elevation: Number(t) } : { level: t };
}

/** A FIRE_PATTERN match → { scene, squareText, square, smokeText, smoke, place, label }.
 * square and smoke are null when their text is not valid (fireProblem names it). */
export function parseFire(match) {
  const [, scene, squareText, smokeText, placeText, label] = match;
  return {
    scene: clean(scene),
    squareText: clean(squareText),
    square: parseSquare(squareText),
    smokeText: clean(smokeText),
    smoke: parseSmoke(smokeText),
    place: parsePlace(placeText),
    label: clean(label),
  };
}

/** A PUTOUT_PATTERN match → { scene, label }. */
export function parsePutOut(match) {
  const [, scene, label] = match;
  return { scene: clean(scene), label: clean(label) };
}

/** The refusal for a tag's own fields, before anything is looked up in Foundry, or null. */
export function fireProblem(fire) {
  if (!fire.square) return { error: "bad-square", squareText: fire.squareText };
  if (!fire.smoke) return { error: "bad-smoke", smokeText: fire.smokeText };
  return null;
}

/** Is the scene the tag names the active scene? Names are compared without case or entities. */
export function onScene(tagScene, activeSceneName) {
  return !!activeSceneName && same(tagScene, activeSceneName);
}

// ---- Squares ----------------------------------------------------------------------------------
//
// grid: { type, size, sceneX, sceneY, sceneWidth, sceneHeight } in pixels, from the scene's grid
// and dimensions. Squares are counted from 1 at the map's top-left square (not the padding).

const squaresAcross = (grid) => Math.ceil(grid.sceneWidth / grid.size);
const squaresDown = (grid) => Math.ceil(grid.sceneHeight / grid.size);

/** The centre of a square: { x, y }, or { error: "no-grid" | "off-map" }. */
export function squareCentre(grid, col, row) {
  if (grid?.type !== SQUARE_GRID || !(grid.size > 0)) return { error: "no-grid" };
  if (col < 1 || row < 1 || col > squaresAcross(grid) || row > squaresDown(grid)) return { error: "off-map" };
  return { x: grid.sceneX + (col - 0.5) * grid.size, y: grid.sceneY + (row - 0.5) * grid.size };
}

/** The square under a canvas point: { col, row }, or { error: "no-grid" | "off-map" }. */
export function squareAt(grid, x, y) {
  if (grid?.type !== SQUARE_GRID || !(grid.size > 0)) return { error: "no-grid" };
  const col = Math.floor((x - grid.sceneX) / grid.size) + 1;
  const row = Math.floor((y - grid.sceneY) / grid.size) + 1;
  if (col < 1 || row < 1 || col > squaresAcross(grid) || row > squaresDown(grid)) return { error: "off-map" };
  return { col, row };
}

// ---- Levels -----------------------------------------------------------------------------------

/**
 * Where a fire goes. levels: [{ id, name, bottom, top }] (top null = no top); initialId: the
 * scene's initial level. place: parsePlace's result.
 * - none: the initial level, at its bottom
 * - { level }: that level by name (any case), at its bottom
 * - { elevation }: that elevation, on the level whose range holds it, else the initial level
 * Returns { levelId, levelName, elevation } (levelId null on a scene without levels), or
 * { error: "no-level", level }.
 */
export function placement(levels, initialId, place) {
  const list = levels ?? [];
  const initial = list.find((l) => l.id === initialId) ?? list[0] ?? null;
  const at = (level, elevation) => ({ levelId: level?.id ?? null, levelName: level?.name ?? null, elevation });
  if (!place) return at(initial, initial?.bottom ?? 0);
  if (place.level !== undefined) {
    const level = list.find((l) => same(l.name, place.level));
    return level ? at(level, level.bottom ?? 0) : { error: "no-level", level: place.level };
  }
  const e = place.elevation;
  const holds = list.find((l) => (l.bottom ?? -Infinity) <= e && (l.top === null || l.top === undefined || e < l.top));
  return at(holds ?? initial, e);
}

// ---- Fires ------------------------------------------------------------------------------------

/** The key that marks one fire: its square and level. The same square on two levels is two fires. */
export function fireKey(col, row, levelId) {
  return `${col},${row}@${levelId ?? "-"}`;
}

/** Group marked documents by fire. docs: [{ id, type: "Tile" | "AmbientLight", key }].
 * Returns Map key → { Tile: [ids], AmbientLight: [ids] }. Unmarked documents are skipped. */
export function firesOnScene(docs) {
  const fires = new Map();
  for (const d of docs) {
    if (!d.key) continue;
    if (!fires.has(d.key)) fires.set(d.key, { Tile: [], AmbientLight: [] });
    fires.get(d.key)[d.type]?.push(d.id);
  }
  return fires;
}

const withoutId = (obj) => {
  const copy = structuredClone(obj);
  delete copy._id;
  return copy;
};

const marked = (obj, moduleId, key) => ({
  ...obj,
  flags: { ...(obj.flags ?? {}), [moduleId]: { ...(obj.flags?.[moduleId] ?? {}), [FIRE_FLAG]: key } },
});

/**
 * The documents for one fire, from the templates' plain data (toObject()).
 * templates: { fire, light, smoke? }; centre: { x, y }; size: one square in pixels;
 * smoke: "none" | "light" | "heavy"; place: placement()'s result.
 * A tile's x, y is its top-left corner (checked on the live template, research R3); a light's is
 * its centre. Returns { tiles: [fire, smoke?], light }.
 */
export function fireDocuments({ templates, centre, size, smoke, place, key, label, moduleId }) {
  const common = (obj) => {
    const out = marked(withoutId(obj), moduleId, key);
    out.name = label;
    out.hidden = false;
    out.elevation = place.elevation;
    if (place.levelId) out.levels = [place.levelId];
    return out;
  };
  const fire = { ...common(templates.fire), x: centre.x - size / 2, y: centre.y - size / 2, width: size, height: size };
  const tiles = [fire];
  if (smoke !== "none") {
    const t = templates.smoke;
    tiles.push({
      ...common(t),
      x: centre.x - t.width / 2,
      y: centre.y - t.height / 2,
      alpha: SMOKE_ALPHA[smoke],
      sort: (fire.sort ?? 0) + 1,
    });
  }
  const light = { ...common(templates.light), x: centre.x, y: centre.y };
  return { tiles, light };
}

/** What the fire sound does after a click: "play" on the first fire, "stop" when none are left. */
export function soundStep(before, after) {
  if (before === 0 && after > 0) return "play";
  if (before > 0 && after === 0) return "stop";
  return null;
}

// ---- Messages ---------------------------------------------------------------------------------

const SETTING_NAMES = Object.freeze({
  fireTileTemplate: "Fire tile template",
  fireLightTemplate: "Fire light template",
  smokeTileTemplate: "Smoke tile template",
});

/** The setting's name as the GM sees it in Configure Settings. */
export const settingName = (key) => SETTING_NAMES[key] ?? key;

const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

function litText({ label, smoke, levelName, showLevel }) {
  const extras = [];
  if (smoke === "light") extras.push("smoke");
  if (smoke === "heavy") extras.push("heavy smoke");
  let text = `🔥 ${label} lit`;
  if (extras.length) text += `, ${extras.join(", ")}`;
  if (showLevel && levelName) text += ` on ${levelName}`;
  return text;
}

/**
 * The GM message for a fire click.
 * result: { lit: { label, smoke, levelName, showLevel } } | { already: label } | { out: label }
 *   | { notBurning: label } | { error, ... }. sound (optional): { level, text } of the sound call,
 *   or { noToken: true }.
 * @returns {{level:"info"|"warn"|"error", text:string}}
 */
export function fireMessage(result, sound = null) {
  if (result.lit) {
    const text = litText(result.lit);
    if (!sound || sound.level === "info") return { level: "info", text };
    const reason = sound.noToken ? "no voice bot token" : sound.text.replace(/^Not played:\s*/, "");
    return { level: "warn", text: `${text}. Sound not played: ${sentence(reason)}` };
  }
  if (result.already) return { level: "info", text: `Already burning: ${result.already}` };
  if (result.out) return withSound({ level: "info", text: `${result.out} put out` }, sound);
  if (result.notBurning) return { level: "info", text: `Not burning: ${result.notBurning}` };
  return { level: result.error === "wrong-scene" ? "warn" : "error", text: problemText(result) };
}

function withSound(message, sound) {
  if (!sound || sound.level === "info") return message;
  const reason = sound.noToken ? "no voice bot token" : sound.text.replace(/^Not stopped:\s*/, "");
  return { level: "warn", text: `${message.text}. Effects bot not stopped: ${sentence(reason)}` };
}

/** The text of a refusal. */
export function problemText(result) {
  switch (result.error) {
    case "wrong-scene":
      return `Not on ${result.scene}`;
    case "bad-square":
      return `Not lit: "${result.squareText}" is not a square (column,row)`;
    case "bad-smoke":
      return `Not lit: smoke "${result.smokeText}" is not none, light or heavy`;
    case "off-map":
      return `Not lit: square ${result.square} is off the map`;
    case "no-grid":
      return `Not lit: ${result.scene} has no square grid`;
    case "no-level":
      return `Not lit: no level ${result.level} on ${result.scene}`;
    case "no-template":
      return `Not lit: set ${settingName(result.setting)} in Greymon Automation's settings`;
    case "bad-template":
      return `Not lit: ${settingName(result.setting)} names no ${result.type === "AmbientLight" ? "light" : "tile"}`;
    case "failed":
      return `Fire not changed: ${result.message}`;
    default:
      return "Fire not changed";
  }
}

/** The GM message for put out all. count: fires removed. */
export function putOutAllMessage(result, sound = null) {
  if (result.error) return { level: result.error === "wrong-scene" ? "warn" : "error", text: problemText(result) };
  if (!result.count) return { level: "info", text: "No fires burning" };
  const text = result.count === 1 ? "1 fire put out" : `${result.count} fires put out`;
  return withSound({ level: "info", text }, sound);
}

const MAX_LABEL = 200;

/** The POST /log body for a fire or put-out-all click (no bot call of its own, like give). */
export function fireLog(kind, label, message, durationMs, extra = {}) {
  return {
    event: kind,
    level: message.level === "info" ? "info" : message.level === "warn" ? "warning" : "error",
    message: message.text,
    attributes: {
      kind,
      label: String(label ?? "").slice(0, MAX_LABEL),
      outcome: message.level === "info" ? "ok" : "problem",
      durationMs: Math.round(durationMs),
      ...extra,
    },
  };
}
