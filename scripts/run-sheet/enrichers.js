// Text enrichers for the Run Sheet tags. GM users get a control; everyone else gets an empty
// span, as a safeguard in case a page is ever shared with players by mistake.
//
// onRender runs when the tag is placed in a page, in whichever window shows it (including a
// detached window), and gives the control its own click listener.

import {
  CLIP_PATTERN, GOTO_PATTERN, HIDE_PORTRAITS_PATTERN, PLAY_PATTERN, SHOW_PATTERN, STOP_PATTERN,
  parseClip, parseGoTo, parseHidePortraits, parsePlay, parseShow, parseStop, showSoundTooltip, soundName,
} from "./logic.js";
import { portraitTooltip } from "./portraits.js";
import { GIVE_PATTERN, giveTooltip, isUuid, parseGive } from "./give.js";
import { FIRE_PATTERN, PUTOUT_PATTERN, parseFire, parsePutOut } from "./fire.js";
import { RUMORS_PATTERN, RUMOR_PATTERN, parseRumor, parseRumors } from "./rumor.js";
import { markHeardRow } from "./rumor-action.js";
import { START_COMBAT_PATTERN, SQUADS_PATTERN, fightTooltip, parseFightTag } from "./fight.js";
import { attachControlListeners } from "./actions.js";

function control(className, icon, label, data) {
  const a = document.createElement("a");
  a.classList.add(className);
  for (const [key, value] of Object.entries(data)) a.dataset[key] = value;
  const i = document.createElement("i");
  i.className = `fa-solid ${icon}`;
  i.setAttribute("inert", "");
  a.append(i, document.createTextNode(` ${label}`));
  return a;
}

const nothing = () => document.createElement("span");

/** Slice 21: a clip or play control that shows portraits carries the names, a portrait icon after its
 * label and a tooltip naming the actors. */
function withPortraitMark(a, portraits) {
  if (!portraits) return a;
  a.dataset.portraits = portraits.join(",");
  a.title = portraitTooltip(portraits);
  const icon = document.createElement("i");
  icon.className = "fa-solid fa-user greymon-portrait-mark";
  icon.setAttribute("inert", "");
  a.append(document.createTextNode(" "), icon);
  return a;
}

/** The small stop-speech control. Icon only after a clip; with a label when written on its own. */
function stopSpeech(label = "") {
  const a = control("greymon-stop-speech", "fa-stop", label, {});
  a.title = "Stop speech";
  if (!label) a.lastChild.remove();
  return a;
}

/** A fight link (Slice 23), or null (text left as written) when the tag names no page UUID. */
function fightControl(kind, match) {
  if (!game.user?.isGM) return nothing();
  const tag = parseFightTag(kind, match);
  if (!tag) return null;
  const data = { scene: tag.scene, page: tag.page };
  if (kind === "setup") data.variant = tag.variant; else data.mix = tag.mix;
  const a = control(kind === "setup" ? "greymon-squads" : "greymon-start-combat",
    kind === "setup" ? "fa-people-group" : "fa-flag-checkered", tag.label, data);
  let pageName = null;
  try { pageName = fromUuidSync(tag.page, { strict: false })?.name ?? null; } catch { pageName = null; }
  a.title = fightTooltip(tag, pageName);
  return a;
}

export function registerEnrichers() {
  CONFIG.TextEditor.enrichers.push(
    {
      id: "greymon-goto",
      pattern: GOTO_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { scene, mix, label } = parseGoTo(match);
        return control("greymon-goto", "fa-map", label, mix === null ? { scene } : { scene, mix });
      },
      onRender: attachControlListeners,
    },
    {
      id: "greymon-show",
      pattern: SHOW_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { src, title, sound, label } = parseShow(match);
        if (!sound) return control("greymon-show", "fa-eye", label, { src, title: title ?? "" });
        // With a sound (Slice 16): a speaker icon after the label, and the file name as a tooltip.
        const a = control("greymon-show", "fa-eye", label, { src, title: title ?? "", sound });
        a.classList.add("greymon-show-sound");
        a.title = showSoundTooltip(sound);
        const speaker = document.createElement("i");
        speaker.className = "fa-solid fa-volume-high greymon-show-speaker";
        speaker.setAttribute("inert", "");
        a.append(document.createTextNode(" "), speaker);
        return a;
      },
      onRender: attachControlListeners,
    },
    {
      // ▶ label ■ : play the recording, then a stop-speech control right after it (FR-005a).
      // @Clip[]{label} draws only a stop-speech control.
      id: "greymon-clip",
      pattern: CLIP_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const tag = parseClip(match);
        if (!tag) return null;                        // @Clip[|<names>] is not a form (Slice 21)
        const { path, label, portraits } = tag;
        if (!path) return stopSpeech(label);
        const group = document.createElement("span");
        group.classList.add("greymon-clip-group");
        group.append(withPortraitMark(control("greymon-clip", "fa-play", label, { path }), portraits), stopSpeech());
        return group;
      },
      onRender: attachControlListeners,
    },
    {
      // ▶ label : play a vault sound on the bot its folder names.
      id: "greymon-play",
      pattern: PLAY_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { path, label, portraits } = parsePlay(match);
        return withPortraitMark(control("greymon-play", "fa-play", label, { path }), portraits);
      },
      onRender: attachControlListeners,
    },
    {
      // Hide Portraits: hide every portrait that is up, for everyone (Slice 21).
      id: "greymon-hide-portraits",
      pattern: HIDE_PORTRAITS_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { label } = parseHidePortraits(match);
        const a = control("greymon-hide-portraits", "fa-eye-slash", label, {});
        a.title = "Hide every shown portrait, for everyone";
        return a;
      },
      onRender: attachControlListeners,
    },
    {
      // ■ label : fade one bot out (or all of them).
      id: "greymon-audio-stop",
      pattern: STOP_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { role, label } = parseStop(match);
        return control("greymon-audio-stop", "fa-stop", label, { role });
      },
      onRender: attachControlListeners,
    },
    {
      // 🎁 label : give an item to the party, a named actor, or one the GM picks (Slice 18).
      id: "greymon-give",
      pattern: GIVE_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const give = parseGive(match);
        const a = control("greymon-give", "fa-gift", give.label, {
          item: give.item, target: give.target ?? "", quantity: give.quantityText,
        });
        // A UUID's name, from the compendium index or the world, when Foundry has it at hand.
        let name = null;
        if (isUuid(give.item)) {
          try { name = fromUuidSync(give.item, { strict: false })?.name ?? null; } catch { name = null; }
        }
        a.title = giveTooltip(give, name);
        return a;
      },
      onRender: attachControlListeners,
    },
    {
      // 🔥 label ✕ : light a fire on a grid square, or put it out (Slice 19).
      id: "greymon-fire",
      pattern: FIRE_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const fire = parseFire(match);
        const data = {
          scene: fire.scene, square: fire.squareText, smoke: fire.smokeText,
          place: match[4]?.trim() ?? "", label: fire.label,
        };
        const light = control("greymon-fire", "fa-fire", fire.label, data);
        light.title = `Light ${fire.label} on square ${fire.squareText}`;
        const out = control("greymon-fire-out", "fa-xmark", "", data);
        out.lastChild.remove();
        out.title = `Put out ${fire.label}`;
        const group = document.createElement("span");
        group.classList.add("greymon-fire-group");
        group.append(light, out);
        return group;
      },
      onRender: attachControlListeners,
    },
    {
      // ✕ label : put out every fire on the scene (Slice 19).
      id: "greymon-putout",
      pattern: PUTOUT_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { scene, label } = parsePutOut(match);
        const a = control("greymon-putout", "fa-fire-extinguisher", label, { scene, label });
        a.title = `Put out every fire on ${scene}`;
        return a;
      },
      onRender: attachControlListeners,
    },
    {
      // 🎲 label ■ : roll for a rumor at this place, then stop speech (Slice 20).
      id: "greymon-rumors",
      pattern: RUMORS_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { place, when, label } = parseRumors(match);
        const roll = control("greymon-rumors-roll", "fa-dice", label, { place, when });
        roll.title = `Roll for a rumor: ${place}`;
        const group = document.createElement("span");
        group.classList.add("greymon-rumors-group");
        group.append(roll, stopSpeech());
        return group;
      },
      onRender: attachControlListeners,
    },
    {
      // 🗣 label ✕ : tell this rumor behind a roll; ✕ (heard rows only) marks it unheard (Slice 20).
      id: "greymon-rumor",
      pattern: RUMOR_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { number, path, label } = parseRumor(match);
        const tell = control("greymon-rumor", "fa-comment", label, { number: String(number), path });
        tell.title = `Tell rumor ${number}: plays ${soundName(path)}`;
        const unheard = control("greymon-rumor-unheard", "fa-xmark", "", { number: String(number) });
        unheard.lastChild.remove();
        unheard.title = "Mark unheard";
        const group = document.createElement("span");
        group.classList.add("greymon-rumor-group");
        group.append(tell, unheard);
        return group;
      },
      onRender: (el) => {
        attachControlListeners(el);
        const tell = el.matches?.(".greymon-rumor") ? el : el.querySelector?.(".greymon-rumor");
        if (tell) markHeardRow(tell);
      },
    },
    {
      // Set up the fight (Slice 23): build the fight from a combat page, never opened.
      id: "greymon-squads",
      pattern: SQUADS_PATTERN,
      enricher: async (match) => fightControl("setup", match),
      onRender: attachControlListeners,
    },
    {
      // Start the fight (Slice 23): reveal, roll, round 1, unpause, and the mix if given.
      id: "greymon-start-combat",
      pattern: START_COMBAT_PATTERN,
      enricher: async (match) => fightControl("start", match),
      onRender: attachControlListeners,
    },
  );
}
