// Run Sheet logic with no Foundry globals, so it can be unit-tested (npm test).
//
// The synced journal pages carry these tags, written by the vault sync, never typed by hand:
//
//   @GoTo[<scene name>]{<label>}            switch scene only
//   @GoTo[<scene name>|<mix>]{<label>}      switch scene, then crossfade ambience to the mix
//   @GoTo[<scene name>|]{<label>}           switch scene, then fade ambience out
//   @Show[<image URL>]{<label>}  or  @Show[<image URL>|<player title>]{<label>}   show an image
//   @Play[<vault path>]{<label>}             play on the right bot (see below)
//   @Stop[<role>]{<label>}                   fade a bot out (see below)
//
// See specs/010-discord-audio-bots/contracts/journal-tags.md in the greymon-platform repository.

/** Matches a @GoTo tag. Groups: scene, mix (undefined = scene only, "" = silence), label. */
export const GOTO_PATTERN = /@GoTo\[([^\]|]+)(?:\|([^\]|]*))?\]\{([^}]+)\}/g;

/** Matches a @Show tag. Groups: image URL, optional player title, label. */
export const SHOW_PATTERN = /@Show\[([^\]|]+)(?:\|([^\]]*))?\]\{([^}]+)\}/g;

const clean = (s) => (s ?? "").trim();

/** Turn a GOTO_PATTERN match into { scene, mix (null = scene only, "" = silence), label }. */
export function parseGoTo(match) {
  const [, scene, mix, label] = match;
  return { scene: clean(scene), mix: mix === undefined ? null : clean(mix), label: clean(label) };
}

/** Turn a SHOW_PATTERN match into { src, title (or null), label }. */
export function parseShow(match) {
  const [, src, title, label] = match;
  return { src: clean(src), title: clean(title) || null, label: clean(label) };
}

/**
 * The payload for core's "shareImage" socket event, which shows an image to every connected
 * player. Sent directly instead of through ImagePopout#shareImage, whose own success toast
 * duplicates the module's message (V14 finding). No title means the title is hidden.
 */
export function shareImagePayload(src, title) {
  return { image: src, title: title ?? "", caption: "", uuid: null, showTitle: Boolean(title) };
}

/** The fetch() arguments for any Greymon Voice POST route. */
export function buildRequest(botUrl, token, path, body) {
  return {
    url: `${String(botUrl).replace(/\/+$/, "")}${path}`,
    init: {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  };
}

/** The fetch() arguments for Greymon Voice's POST /audio/ambience ("" = fade ambience out). */
export function buildAmbienceRequest(botUrl, token, mix) {
  return buildRequest(botUrl, token, "/audio/ambience", { mix: mix ?? "" });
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

/** Matches a play tag: @Play[<vault path>]{<label>}. Groups: path, label. The folder picks the bot. */
export const PLAY_PATTERN = /@Play\[([^\]|]+)\]\{([^}]+)\}/g;

/** { path, label } */
export function parsePlay(match) {
  const [, path, label] = match;
  return { path: clean(path), label: clean(label) };
}

/** { role (lower case), label } */
export function parseStop(match) {
  const [, role, label] = match;
  return { role: clean(role).toLowerCase(), label: clean(label) };
}

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- Slice 2: clips, stop speech, Kenku sounds and music ---------------------------------------
//
//   @Clip[<vault-relative path>]{<label>}     play a recording through the voice bot (▶ label ■)
//   @Clip[]{<label>}                          stop speech
//   @Sound[<soundboard>|<sound>]{<label>}     play a Kenku sound; add |stop to stop it
//   @Music[<playlist>]{<label>}               start Kenku music; @Music[]{<label>} stops it

/** Matches a clip or stop-speech tag. Groups: path (may be empty), label. */
export const CLIP_PATTERN = /@Clip\[([^\]|]*)\]\{([^}]+)\}/g;

/** Matches a sound tag. Groups: soundboard, sound, optional "stop", label. */
export const SOUND_PATTERN = /@Sound\[([^\]|]+)\|([^\]|]+)(?:\|(stop))?\]\{([^}]+)\}/g;

/** Matches a music tag. Groups: playlist (may be empty), label. */
export const MUSIC_PATTERN = /@Music\[([^\]]*)\]\{([^}]+)\}/g;

/** { path (or null for stop speech), label } */
export function parseClip(match) {
  const [, path, label] = match;
  return { path: clean(path) || null, label: clean(label) };
}

/** { soundboard, sound, action: "play" | "stop", label } */
export function parseSound(match) {
  const [, soundboard, sound, stop, label] = match;
  return { soundboard: clean(soundboard), sound: clean(sound), action: stop ? "stop" : "play", label: clean(label) };
}

/** { playlist (or null for stop), label } */
export function parseMusic(match) {
  const [, playlist, label] = match;
  return { playlist: clean(playlist) || null, label: clean(label) };
}

/** The bot route and body for a control. kind: "clip" | "stop" | "sound" | "music". */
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
    case "sound":
      return {
        path: data.action === "stop" ? "/kenku/stop" : "/kenku/play",
        body: { name: data.sound, soundboard: data.soundboard },
      };
    case "music":
      return data.playlist ? { path: "/kenku/music", body: { name: data.playlist } } : { path: "/kenku/music/stop", body: {} };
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
  sound: "Sound not changed",
  music: "Music not changed",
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
    case "sound":
      return body?.playing ? `${label}: playing ${body.playing}` : `${label}: stopped ${body?.stopped ?? ""}`.trim();
    case "music":
      return body?.playing ? `${label}: playing ${body.playing}` : "Music stopped";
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
 * @param {"ambience"|"clip"|"stop"|"play"|"audio-stop"|"sound"|"music"} kind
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
