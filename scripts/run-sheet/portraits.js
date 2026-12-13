// Slice 21: portraits on the Run Sheet's clip and play links, and the Hide Portraits control.
//
//   @Clip[<vault path>|<name>, <name>]{<label>}   show those actors' portraits, then play the clip
//   @Play[<vault path>|<name>]{<label>}            the same for a sound on the bot its folder names
//   @HidePortraits[]{<label>}                       hide every shown portrait
//
// Portraits belong to Ginzzzu's Portraits and NPC Dock (module "ginzzzu-portraits"): a world actor's
// portrait is shown on every client while its flag portraitShown is true. The flag is only ever set
// to the value wanted, never toggled, and only on actors that don't have it already, so a second
// click while a portrait is up changes nothing. Pure logic, no Foundry globals (npm test). See
// greymon-platform specs/021-portrait-controls/contracts/portrait-tags.md.

import { decode } from "./give.js";

export const PORTRAIT_MODULE = "ginzzzu-portraits";
export const PORTRAIT_FLAG = "portraitShown";
/** The update key for the flag, as Actor.updateDocuments takes it. */
export const PORTRAIT_KEY = `flags.${PORTRAIT_MODULE}.${PORTRAIT_FLAG}`;
const MODULE_TITLE = "Portraits and NPC Dock";
const MAX_LOG = 200;

/** A tag's names field → names in order, HTML-decoded and trimmed, without blanks or repeats. */
export function parsePortraits(field) {
  const names = [];
  for (const part of decode(field ?? "").split(",")) {
    const name = part.trim();
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

/** The GM tooltip of a clip or play link that shows portraits. */
export function portraitTooltip(names) {
  return `Shows portraits: ${names.join(", ")}`;
}

/** The outcome when the portrait module is not active: nothing was looked at. */
export function inactiveOutcome() {
  return { inactive: true, shown: [], already: [], missing: [], ambiguous: [], updates: [], error: null };
}

/**
 * What a click does to the portraits. lookup(name) → the world actors with exactly that name, each
 * { id, shown } (shown: the flag is true), in the order Foundry lists them. Only actors not shown
 * yet get an update; a shared name uses the first actor.
 */
export function portraitOutcome(names, lookup) {
  const outcome = { ...inactiveOutcome(), inactive: false };
  for (const name of names) {
    const actors = lookup(name) ?? [];
    if (!actors.length) {
      outcome.missing.push(name);
      continue;
    }
    if (actors.length > 1) outcome.ambiguous.push(name);
    const [actor] = actors;
    if (actor.shown) {
      outcome.already.push(name);
    } else if (!outcome.updates.some((u) => u._id === actor.id)) {
      outcome.shown.push(name);
      outcome.updates.push({ _id: actor.id, [PORTRAIT_KEY]: true });
    }
  }
  return outcome;
}

/** The outcome after the update call failed: nothing was shown. */
export function failedOutcome(outcome, error) {
  return { ...outcome, shown: [], already: [], error: String(error?.message ?? error) };
}

const RANK = { info: 0, warn: 1, error: 2 };
const worst = (...levels) => levels.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), "info");
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** The portrait part of a click's message: { level, text }. */
function portraitPart(outcome, names) {
  if (outcome.inactive) return { level: "warn", text: `Portraits not shown: ${MODULE_TITLE} is not active.` };
  if (outcome.error) return { level: "error", text: `Portraits not shown: ${sentence(outcome.error)}` };
  const up = new Set([...outcome.shown, ...outcome.already]);
  const parts = [];
  const shown = names.filter((n) => up.has(n));
  if (shown.length) parts.push(`Portraits: ${shown.join(", ")}.`);
  for (const name of outcome.missing) parts.push(`No actor named ${name}.`);
  for (const name of outcome.ambiguous) parts.push(`Several actors named ${name}; showed one.`);
  const level = outcome.missing.length || outcome.ambiguous.length ? "warn" : "info";
  return { level, text: parts.join(" ") };
}

/**
 * The one GM message for a clip or play link with portraits. audio is actionMessage(...) for the
 * bot call, or { noToken: true } when the GM gave no token. The audio text comes first, unchanged;
 * the most serious level wins.
 * @returns {{level:"info"|"warn"|"error", text:string, clearToken:boolean}}
 */
export function withPortraits(audio, outcome, names) {
  const sound = audio.noToken
    ? { level: "warn", text: "Not played: no voice bot token.", clearToken: false }
    : { ...audio, text: sentence(audio.text) };
  const portraits = portraitPart(outcome, names);
  return {
    level: worst(sound.level, portraits.level),
    text: portraits.text ? `${sound.text} ${portraits.text}` : sound.text,
    clearToken: !!sound.clearToken,
  };
}

/** What Hide Portraits does. actors: every world actor as { id, shown }. */
export function hideOutcome(actors) {
  const updates = actors.filter((a) => a.shown).map((a) => ({ _id: a.id, [PORTRAIT_KEY]: false }));
  return { inactive: false, hidden: updates.length, updates, error: null };
}

/** The GM message for a Hide Portraits click. */
export function hideMessage(outcome) {
  if (outcome.inactive) return { level: "warn", text: `${MODULE_TITLE} is not active.` };
  if (outcome.error) return { level: "error", text: `Portraits not hidden: ${sentence(outcome.error)}` };
  if (!outcome.hidden) return { level: "info", text: "No portraits were shown." };
  return { level: "info", text: `Portraits hidden (${outcome.hidden}).` };
}

/** The GM message after a scene link's switch hid portraits (Slice 22), or null for none: the
 * module off, nothing shown, or the setting off (no outcome) keep scene links as quiet as before. */
export function sceneHideMessage(outcome) {
  if (!outcome || outcome.inactive) return null;
  if (outcome.error) return { level: "warn", text: `Scene switched; portraits not hidden: ${sentence(outcome.error)}` };
  if (!outcome.hidden) return null;
  return { level: "info", text: `Portraits hidden (${outcome.hidden}).` };
}

/** The click record's portrait attributes for /log (Slice 8): names asked, counts shown and missing. */
export function portraitAttributes(names, outcome) {
  return {
    portraits: names.join(", ").slice(0, MAX_LOG),
    portraitsShown: outcome.shown.length + outcome.already.length,
    portraitsMissing: outcome.missing.length,
  };
}
