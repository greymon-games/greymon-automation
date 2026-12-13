// Campaign settings for the GM tools (FR-011) and the "Restore GM tool macros" menu (FR-015).
// World settings, GM-only. No campaign values here: the GM sets them in the world.

import { escapeHtml } from "./shared.js";
import { planFor, restore, restoreReport } from "./restore.js";

const MODULE_ID = "greymon-automation";

const SETTINGS = {
  forgeFolder: {
    name: "Forge campaign folder",
    hint: "Folder in the Forge Assets Library that holds this campaign's files, without a leading or trailing slash. Used by Vault Journal Snapshot and Vault Journal Sync.",
    default: "",
  },
  syncFolder: {
    name: "Sync folder",
    hint: "Folder inside the Forge campaign folder for the sync and snapshot files. Must match Greymon Voice's FORGE_ASSET_ROOT.",
    default: "_sync",
  },
  playerJournals: {
    name: "Player journals",
    hint: "Journals the players write in (Foundry-first), comma-separated; * matches any text. Must equal sync_player_journals in the vault's Vault Journal Sync note.",
    default: "",
  },
  countdownSound: {
    name: "Countdown end sound",
    hint: "Sound Player Battle Countdown plays at 0 on the Greymon Effects bot: a vault path under Assets/audio, for example Assets/audio/Shared/SFX/<file>.mp3. Empty: no sound.",
    default: "",
  },
};

/** Value of a GM tool setting. */
export function setting(key) {
  return game.settings.get(MODULE_ID, key);
}

/** Settings menu entry: opening it shows what a restore will do, and asks first. */
class RestoreMenu extends foundry.applications.api.ApplicationV2 {
  async render() {
    const plan = planFor();
    const nothing = !plan.update.length && !plan.create.length;
    const content = `<ul>${plan.lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>`;
    const { DialogV2 } = foundry.applications.api;
    if (nothing) {
      await DialogV2.prompt({ window: { title: "Restore GM tool macros" }, content, ok: { label: "Close" }, rejectClose: false });
      return this;
    }
    const ok = await DialogV2.confirm({
      window: { title: "Restore GM tool macros" },
      content: `${content}<p>Names, IDs, images, folders and hotbar slots are kept.</p>`,
      yes: { label: "Restore" },
      no: { label: "Cancel" },
      rejectClose: false,
    });
    if (!ok) return this;
    try {
      const result = await restore();
      ui.notifications[result.failed.length ? "warn" : "info"](restoreReport(result), { permanent: !!result.failed.length });
    } catch (err) {
      ui.notifications.error(`Restore GM tool macros: ${err.message}`);
    }
    return this;
  }
}

export function registerGmToolSettings() {
  for (const [key, def] of Object.entries(SETTINGS)) {
    game.settings.register(MODULE_ID, key, {
      name: def.name,
      hint: def.hint,
      scope: "world",
      config: true,
      restricted: true,
      type: String,
      default: def.default,
    });
  }
  game.settings.register(MODULE_ID, "preloadAfterGoTo", {
    name: "Preload next scenes after a scene button",
    hint: "After a Run Sheet scene button switches the scene, Preload Scenes loads the scenes that page's options lead to for everyone connected. Messages only when something is wrong.",
    scope: "world",
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
  });
  game.settings.register(MODULE_ID, "hidePortraitsOnGoTo", {
    name: "Hide portraits on scene links",
    hint: "After a Run Sheet scene link switches the scene, hide every portrait shown with Portraits and NPC Dock, for everyone. Messages only when portraits were hidden or could not be.",
    scope: "world",
    config: true,
    restricted: true,
    type: Boolean,
    default: true,
  });
  game.settings.registerMenu(MODULE_ID, "restoreGmTools", {
    name: "GM tool macros",
    label: "Restore GM tool macros",
    hint: "Put back any GM tool macro that was changed or deleted by hand. Old versions are kept in the Greymon Automation Restore Log journal.",
    icon: "fa-solid fa-rotate-left",
    type: RestoreMenu,
    restricted: true,
  });
}
