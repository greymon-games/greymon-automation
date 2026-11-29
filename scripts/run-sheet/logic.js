// Run Sheet logic with no Foundry globals, so it can be unit-tested (npm test).
//
// The synced journal pages carry two tags, written by the vault sync, never typed by hand:
//
//   @GoTo[<scene name>|<soundboard>|<sound 1>;<sound 2>…]{<label>}   switch scene and ambience
//   @Show[<image URL>]{<label>}  or  @Show[<image URL>|<player title>]{<label>}   show an image
//
// See specs/001-run-sheet-buttons/contracts/ in the greymon-platform repository.

/** Matches an expanded @GoTo tag. Groups: scene, soundboard, sounds, label. */
export const GOTO_PATTERN = /@GoTo\[([^\]|]+)\|([^\]|]+)\|([^\]]*)\]\{([^}]+)\}/g;

/** Matches a @Show tag. Groups: image URL, optional player title, label. */
export const SHOW_PATTERN = /@Show\[([^\]|]+)(?:\|([^\]]*))?\]\{([^}]+)\}/g;

const clean = (s) => (s ?? "").trim();

/** Turn a GOTO_PATTERN match into { scene, soundboard, sounds[], label }. */
export function parseGoTo(match) {
  const [, scene, soundboard, sounds, label] = match;
  return {
    scene: clean(scene),
    soundboard: clean(soundboard),
    sounds: (sounds ?? "").split(";").map(clean).filter(Boolean),
    label: clean(label),
  };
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

/** The fetch() arguments for Green Circle Voice's POST /kenku/ambience. */
export function buildAmbienceRequest(botUrl, token, { soundboard, sounds }) {
  return {
    url: `${String(botUrl).replace(/\/+$/, "")}/kenku/ambience`,
    init: {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ soundboard, sounds }),
    },
  };
}

/**
 * The GM message for an ambience call.
 * @param {string} label  the button's label
 * @param {{status:number, body:object|null}|{networkError:true}} result
 * @returns {{level:"info"|"error", text:string, clearToken:boolean}}
 */
export function ambienceMessage(label, result) {
  if (result.networkError) return { level: "error", text: "Voice bot not running", clearToken: false };

  const { status, body } = result;
  if (status === 200) {
    const started = body?.started ?? [];
    const stopped = body?.stopped ?? [];
    const kept = body?.kept ?? [];
    const parts = [];
    if (!started.length && !kept.length) parts.push("ambience silent");
    if (started.length) parts.push(`started ${started.join(", ")}`);
    if (stopped.length) parts.push(`stopped ${stopped.join(", ")}`);
    if (kept.length) parts.push(`kept ${kept.join(", ")}`);
    return { level: "info", text: `${label}: ${parts.join("; ")}`, clearToken: false };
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
  return { level: "error", text: `Ambience not changed: ${reason}`, clearToken: false };
}
