// Text enrichers for the Run Sheet tags. GM users get a control; everyone else gets an empty
// span, as a safeguard in case a page is ever shared with players by mistake.
//
// onRender runs when the tag is placed in a page, in whichever window shows it (including a
// detached window), and gives the control its own click listener.

import { GOTO_PATTERN, SHOW_PATTERN, parseGoTo, parseShow } from "./logic.js";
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

export function registerEnrichers() {
  CONFIG.TextEditor.enrichers.push(
    {
      id: "greymon-goto",
      pattern: GOTO_PATTERN,
      enricher: async (match) => {
        if (!game.user?.isGM) return nothing();
        const { scene, soundboard, sounds, label } = parseGoTo(match);
        return control("greymon-goto", "fa-map", label,
          { scene, soundboard, sounds: JSON.stringify(sounds) });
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
  );
}
