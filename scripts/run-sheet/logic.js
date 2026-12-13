// Run Sheet logic with no Foundry globals, so it can be unit-tested (npm test).
//
// The synced journal pages carry these tags, written by the vault sync, never typed by hand:
//
//   @GoTo[<scene name>]{<label>}            switch scene only
//   @GoTo[<scene name>|<mix>]{<label>}      switch scene, then crossfade ambience to the mix
//   @GoTo[<scene name>|]{<label>}           switch scene, then fade ambience out
//   @Show[<image URL>]{<label>}  or  @Show[<image URL>|<player title>]{<label>}   show an image
//   @Show[<image URL>|<player title>|<vault path>]{<label>}   show an image, then play a sound
//   @Show[<image URL>||<vault path>]{<label>}                 the same, with no player title
//   @Play[<vault path>]{<label>}             play on the right bot (see below)
//   @Stop[<role>]{<label>}                   fade a bot out (see below)
//
// See specs/010-discord-audio-bots/contracts/journal-tags.md in the greymon-platform repository.

import { parsePortraits } from "./portraits.js";

/** Matches a @GoTo tag. Groups: scene, mix (undefined = scene only, "" = silence), label. */
export const GOTO_PATTERN = /@GoTo\[([^\]|]+)(?:\|([^\]|]*))?\]\{([^}]+)\}/g;

/** Matches a @Show tag. Groups: image URL, optional player title, optional sound (a vault path, as
 * @Play takes), label. At most three fields: a player title can't hold "|" (Slice 16). */
export const SHOW_PATTERN = /@Show\[([^\]|]+)(?:\|([^\]|]*)(?:\|([^\]|]*))?)?\]\{([^}]+)\}/g;

const clean = (s) => (s ?? "").trim();

/** Turn a GOTO_PATTERN match into { scene, mix (null = scene only, "" = silence), label }. */
export function parseGoTo(match) {
  const [, scene, mix, label] = match;
  return { scene: clean(scene), mix: mix === undefined ? null : clean(mix), label: clean(label) };
}

/** Turn a SHOW_PATTERN match into { src, title (or null), sound (or null), label }. */
export function parseShow(match) {
  const [, src, title, sound, label] = match;
  return { src: clean(src), title: clean(title) || null, sound: clean(sound) || null, label: clean(label) };
}

/** The file name a sound path ends with, for the GM's tooltip ("Effects/Drone (Loop).ogg" gives
 * "Drone (Loop).ogg"). */
export function soundName(path) {
  const parts = clean(path).split("/").filter(Boolean);
  return parts.length ? parts[parts.length - 1] : "";
}

/** The tooltip on a show link that also plays a sound. */
export function showSoundTooltip(path) {
  return `Shows the image and plays ${soundName(path)}`;
}

/**
 * The payload for core's "shareImage" socket event, which shows an image to every connected
 * player. Sent directly instead of through ImagePopout#shareImage, whose own success toast
 * duplicates the module's message (V14 finding). No title means the title is hidden.
 */
export function shareImagePayload(src, title) {
  return { image: src, title: title ?? "", caption: "", uuid: null, showTitle: Boolean(title) };
}

/** The fetch() arguments for any Greymon Voice POST route. A traceparent (Slice 8) joins the call
 * to the click's trace. */
export function buildRequest(botUrl, token, path, body, traceparent) {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  if (traceparent) headers.traceparent = traceparent;
  return {
    url: `${String(botUrl).replace(/\/+$/, "")}${path}`,
    init: { method: "POST", headers, body: JSON.stringify(body) },
  };
}

/** The fetch() arguments for Greymon Voice's POST /audio/ambience ("" = fade ambience out). */
export function buildAmbienceRequest(botUrl, token, mix, traceparent) {
  return buildRequest(botUrl, token, "/audio/ambience", { mix: mix ?? "" }, traceparent);
}

// ---- Slice 10: play on the right bot, stop a bot -------------------------------------------------
//
//   @Play[<vault path>]{<label>}   play a file (or a Music folder as a playlist) on the bot its
//                                  folder names: Dialogue, Music, Effects or Ambience
//   @Stop[<role>]{<label>}         fade one bot out: ambience, music, effects, dialogue, or all (all quiet)

/** The roles @Stop may name. */
export const STOP_ROLES = ["ambience", "music", "effects", "dialogue", "all"];

/** Matches a stop tag. Groups: role, label. */
export const STOP_PATTERN = /@Stop\[([^\]|]*)\]\{([^}]+)\}/g;

/** Matches a play tag: @Play[<vault path>(|<portrait names>)]{<label>}. Groups: path, names (Slice 21),
 * label. The folder picks the bot. */
export const PLAY_PATTERN = /@Play\[([^\]|]+)(?:\|([^\]|]*))?\]\{([^}]+)\}/g;

/** { path, label }, plus portraits (actor names) when the tag names any (Slice 21). */
export function parsePlay(match) {
  const [, path, names, label] = match;
  return withNames({ path: clean(path), label: clean(label) }, names);
}

/** Add `portraits` to a parsed tag only when its names field holds a name, so old forms parse as before. */
function withNames(tag, field) {
  const portraits = parsePortraits(field);
  return portraits.length ? { ...tag, portraits } : tag;
}

/** { role (lower case), label } */
export function parseStop(match) {
  const [, role, label] = match;
  return { role: clean(role).toLowerCase(), label: clean(label) };
}

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- Slice 2: clips and stop speech -------------------------------------------------------------
//
//   @Clip[<vault-relative path>]{<label>}     play a recording through the voice bot (▶ label ■)
//   @Clip[]{<label>}                          stop speech
//   @Clip[<path>|<name>, <name>]{<label>}     show those actors' portraits too (Slice 21)

/** Matches a clip or stop-speech tag. Groups: path (may be empty), portrait names (Slice 21), label. */
export const CLIP_PATTERN = /@Clip\[([^\]|]*)(?:\|([^\]|]*))?\]\{([^}]+)\}/g;

/** { path (or null for stop speech), label }, plus portraits when the tag names any. A stop-speech tag
 * with names is not a form: null (not rendered). */
export function parseClip(match) {
  const [, path, names, label] = match;
  const tag = withNames({ path: clean(path) || null, label: clean(label) }, names);
  return !tag.path && tag.portraits ? null : tag;
}

// ---- Slice 21: hide every shown portrait ----------------------------------------------------------
//
//   @HidePortraits[]{<label>}   (also @HidePortraits{<label>})

/** Matches a Hide Portraits tag. Groups: label. */
export const HIDE_PORTRAITS_PATTERN = /@HidePortraits(?:\[\])?\{([^}]+)\}/g;

/** { label } */
export function parseHidePortraits(match) {
  return { label: clean(match[1]) };
}

/** The bot route and body for a control. kind: "clip" | "stop" | "audio-stop" | "play". */
export function requestFor(kind, data) {
  switch (kind) {
    case "clip":
      return { path: "/clip", body: { path: data.path } };
    case "stop":
      return { path: "/stop", body: {} };
    case "audio-stop":
      return { path: "/audio/stop", body: { role: data.role } };
    case "play":
      return { path: "/audio/play", body: { path: data.path } };
    default:
      throw new Error(`Unknown control: ${kind}`);
  }
}

const ERROR_PREFIX = {
  ambience: "Ambience not changed",
  clip: "Clip not played",
  stop: "Speech not stopped",
  "audio-stop": "Not stopped",
  play: "Not played",
};

function successText(kind, label, body) {
  switch (kind) {
    case "ambience":
      if (!body?.mix) return "Ambience off";
      return body.unchanged ? `Ambience unchanged: ${body.mix}` : `Ambience: ${body.mix}`;
    case "clip":
      return `${label}: playing`;
    case "stop":
      return body?.result === "Nothing is playing." ? "Nothing was playing" : "Speech stopped";
    case "play":
      return `▶ ${body?.playing ?? label} (${capital(body?.type ?? "audio")})`;
    case "audio-stop":
      return body?.role === "all" ? "■ All quiet" : `■ ${capital(body?.role ?? label)} stopped`;
    default:
      return label;
  }
}

/** A sentence ends with one full stop. */
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** The first audio bot that did not answer "ok" in a Greymon Voice /audio reply, or null. */
function botProblem(body) {
  const bots = body?.bots ?? {};
  const bad = Object.values(bots).find((state) => state && state !== "ok");
  return bad ?? null;
}

/**
 * The GM message for any bot call.
 * @param {"ambience"|"clip"|"stop"|"play"|"audio-stop"} kind
 * @param {string} label  the control's label
 * @param {{status:number, body:object|null}|{networkError:true}} result
 * @returns {{level:"info"|"warn"|"error", text:string, clearToken:boolean}}
 */
export function actionMessage(kind, label, result) {
  if (result.networkError) return { level: "error", text: "Voice bot not running", clearToken: false };
  const { status, body } = result;
  if (status === 200) {
    const problem = botProblem(body);
    if (problem && kind === "ambience") {
      return { level: "warn", text: `Scene switched. ${sentence(problem)}`, clearToken: false };
    }
    if (problem) return { level: "warn", text: sentence(problem), clearToken: false };
    return { level: "info", text: successText(kind, label, body), clearToken: false };
  }
  if (status === 401) {
    return {
      level: "error",
      text: "Token rejected. You will be asked for it again on the next click.",
      clearToken: true,
    };
  }
  const reason = body?.error || `HTTP ${status}`;
  if (status >= 500) return { level: "error", text: `Voice bot error: ${reason}`, clearToken: false };
  return { level: "error", text: `${ERROR_PREFIX[kind] ?? "Not done"}: ${reason}`, clearToken: false };
}

/** The GM message for an ambience call (after the scene switch). */
export function ambienceMessage(label, result) {
  return actionMessage("ambience", label, result);
}

// ---- Slice 16: a show link with a sound -----------------------------------------------------------

/** Text after a known prefix, so the combined message doesn't repeat "Not played". */
const withoutPrefix = (text) => text.replace(/^Not played:\s*/, "");

/**
 * The one GM message for a show link with a sound, after the image was shown and the sound's call
 * came back. sound is actionMessage("play", ...) for that call, or { noToken: true } when the GM
 * gave no token. The image is always reported as shown; a sound problem keeps its level.
 * @returns {{level:"info"|"warn"|"error", text:string, clearToken:boolean}}
 */
export function showSoundMessage(sound) {
  if (sound.noToken) {
    return { level: "warn", text: "Shown to players. Sound not played: no voice bot token.", clearToken: false };
  }
  if (sound.level === "info") {
    return { level: "info", text: `Shown to players. ${sound.text}`, clearToken: false };
  }
  return {
    level: sound.level,
    text: `Shown to players. Sound not played: ${sentence(withoutPrefix(sound.text))}`,
    clearToken: sound.clearToken,
  };
}
