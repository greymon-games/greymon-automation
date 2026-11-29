// Run Sheet controls for synced vault pages: @GoTo (scene and Kenku ambience) and @Show (show
// an image to players). GM only. No campaign values live here: scene names, sounds and image
// URLs come from the synced page; the bot address is a world setting.

import { MODULE_ID, handleControlClick } from "./actions.js";
import { registerEnrichers } from "./enrichers.js";
import { ResetTokenMenu } from "./token.js";

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "botUrl", {
    name: "Voice bot address",
    hint: "Green Circle Voice local API, reached from the GM's browser on the Mac running it.",
    scope: "world",
    config: true,
    restricted: true,
    type: String,
    default: "http://127.0.0.1:8765",
  });
  game.settings.registerMenu(MODULE_ID, "resetToken", {
    name: "Voice bot token",
    label: "Reset voice bot token",
    hint: "Forget the token stored in this browser. You will be asked for it on the next scene button click.",
    icon: "fa-solid fa-key",
    type: ResetTokenMenu,
    restricted: false,
  });
  registerEnrichers();
});

// Fallback for controls in the main window. Each control also gets its own listener when Foundry
// renders it (enrichers.js), which is what makes buttons work in a detached window.
Hooks.once("ready", () => {
  document.body.addEventListener("click", handleControlClick);
});
