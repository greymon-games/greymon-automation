// Text enrichers for the Run Sheet tags. GM users get a control; everyone else gets an empty
// span, as a safeguard in case a page is ever shared with players by mistake.
//
// onRender runs when the tag is placed in a page, in whichever window shows it (including a
// detached window), and gives the control its own click listener.

import {
  CLIP_PATTERN, GOTO_PATTERN, MUSIC_PATTERN, PLAY_PATTERN, SHOW_PATTERN, SOUND_PATTERN, STOP_PATTERN,
  parseClip, parseGoTo, parseMusic, parsePlay, parseShow, parseSound, parseStop,
} from "./logic.js";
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

/** The small stop-speech control. Icon only after a clip; with a label when written on its own. */
function stopSpeech(label = "") {
  const a = control("greymon-stop-speech", "fa-stop", label, {});
  a.title = "Stop speech";
  if (!label) a.lastChild.remove();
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
        const { src, title, label } = parseShow(match);
        return control("greymon-show", "fa-eye", label, { src, title: title ?? "" });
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
        const { path, label } = parseClip(match);
        if (!path) return stopSpeech(label);
        const group = document.createElement("span");
        group.classList.add("greymon-clip-group");
        group.append(control("greymon-clip", "fa-play", label, { path }), stopSpeech());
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
        const { path, label } = parsePlay(match);
        return control("greymon-play", "fa-play", label, { path });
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
      id: "greymon-sound",
      pattern: SOUND_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { soundboard, sound, action, label } = parseSound(match);
        return control("greymon-sound", action === "stop" ? "fa-volume-xmark" : "fa-volume-high", label,
          { soundboard, sound, action });
      },
      onRender: attachControlListeners,
    },
    {
      id: "greymon-music",
      pattern: MUSIC_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { playlist, label } = parseMusic(match);
        return control("greymon-music", playlist ? "fa-music" : "fa-stop", label, { playlist: playlist ?? "" });
      },
      onRender: attachControlListeners,
    },
  );
}
