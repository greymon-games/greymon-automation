// Run Sheet controls for synced vault pages: @GoTo (scene and ambience mix), @Show (show
// an image to players), @Clip, @Play, @Stop, @Give (give an item, Slice 18), @Fire and @PutOut (scene fires, Slice 19), @Rumors and @Rumor (rumor tables, Slice 20). GM only. No campaign values live here: scene names, sounds and image
// URLs come from the synced page; the bot address is a world setting.

import { MODULE_ID, handleControlClick } from "./actions.js";
import { registerEnrichers } from "./enrichers.js";
import { ResetTokenMenu } from "./token.js";
import { onRenderImagePopout } from "./video-popout.js";

// A shown video plays from the start, once, with sound, on every client (see video-popout.js).
Hooks.on("renderImagePopout", onRenderImagePopout);

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "botUrl", {
    name: "Voice bot address",
    hint: "Greymon Voice local API, reached from the GM's browser on the Mac running it.",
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
  game.settings.register(MODULE_ID, "giveAnnounce", {
    name: "Announce given items in chat",
    hint: "When a Run Sheet give link gives an item, post \"<who> receives <item>.\" in chat for everyone.",
    scope: "world",
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
  });
  game.settings.register(MODULE_ID, "giveCompendiums", {
    name: "Compendiums for give links by name",
    hint: "Item compendium ids, comma-separated, searched in this order when a give link names an item that is not a world Item (the first one holding it wins). Blank: every Item compendium, and a name found in two of them is refused.",
    scope: "world",
    config: true,
    restricted: true,
    type: String,
    default: "",
  });
  for (const [key, name, hint] of [
    ["fireTileTemplate", "Fire tile template", "UUID of the tile a fire link copies for its flames (Slice 19), for example Scene.<id>.Tile.<id>. Scaled to one grid square."],
    ["fireLightTemplate", "Fire light template", "UUID of the light a fire link copies, with its settings unchanged, for example Scene.<id>.AmbientLight.<id>."],
    ["smokeTileTemplate", "Smoke tile template", "UUID of the tile a fire link copies for smoke, at its own size; light smoke at opacity 0.5, heavy at 0.9."],
    ["rumorJournal", "Rumor journal", "Journal whose page receives the rumors the party hears from Run Sheet rumor tables (Slice 20), for example the party's shared journal. Blank: rumors are not written to a journal."],
    ["rumorPage", "Rumor page", "Page in the rumor journal; each rumor told is added at the end of its last list."],
    ["fireSound", "Fire sound", "Vault path of the sound the Effects bot plays when the first fire on a scene is lit (as @Play takes it). The bot stops when the last fire is put out. Blank: fires are silent."],
  ]) {
    game.settings.register(MODULE_ID, key, { name, hint, scope: "world", config: true, restricted: true, type: String, default: "" });
  }
  registerEnrichers();
});

// Fallback for controls in the main window. Each control also gets its own listener when Foundry
// renders it (enrichers.js), which is what makes buttons work in a detached window.
Hooks.once("ready", () => {
  document.body.addEventListener("click", handleControlClick);
});
