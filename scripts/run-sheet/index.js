// Run Sheet controls for synced vault pages: @GoTo (scene and Kenku ambience) and @Show (show
// an image to players). GM only. No campaign values live here: scene names, sounds and image
// URLs come from the synced page; the bot address is a world setting.

import { ambienceMessage } from "./logic.js";
import { enqueue, setAmbience } from "./bot.js";
import { registerEnrichers } from "./enrichers.js";
import { ResetTokenMenu, clearToken, getToken } from "./token.js";

const MODULE_ID = "greymon-automation";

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

Hooks.once("ready", () => {
  document.body.addEventListener("click", (event) => {
    const el = event.target.closest?.(".greymon-goto, .greymon-show");
    if (!el || !game.user.isGM) return;
    event.preventDefault();
    event.stopPropagation();
    if (el.classList.contains("greymon-goto")) enqueue(() => goTo(el.dataset, el.textContent.trim()));
    else showImage(el.dataset);
  });
});

async function goTo({ scene: sceneName, soundboard, sounds }, label) {
  const scene = game.scenes.getName(sceneName);
  if (!scene) return ui.notifications.error(`Scene not found: ${sceneName}`);
  await scene.activate();

  const token = await getToken();
  if (!token) return ui.notifications.warn("Scene switched; ambience not changed (no token).");

  const botUrl = game.settings.get(MODULE_ID, "botUrl");
  const result = await setAmbience(botUrl, token, { soundboard, sounds: JSON.parse(sounds || "[]") });
  const { level, text, clearToken: clear } = ambienceMessage(label, result);
  if (clear) clearToken();
  ui.notifications[level](text);
}

// Expected V13/V14 route; confirmed (or replaced) by the feasibility check, task T006.
async function showImage({ src, title }) {
  try {
    const ImagePopout = foundry.applications?.apps?.ImagePopout;
    if (ImagePopout) {
      const popout = new ImagePopout({ src, window: { title: title || "" } });
      popout.shareImage({ showTitle: Boolean(title) });
    } else {
      game.socket.emit("shareImage", {
        image: src, title: title || "", caption: "", uuid: null, showTitle: Boolean(title),
      });
    }
    ui.notifications.info("Shown to players");
  } catch (err) {
    ui.notifications.error(`Could not show the image: ${err.message}`);
  }
}
