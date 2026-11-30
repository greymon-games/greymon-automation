// Hotbar Manager (GM): view and add to a player's hotbar without opening their client.
// Pick the player, review slots 1 to 10, and add a macro or item by UUID:
//   Macro UUID                -> that macro goes on the bar (the player gets Observer on it if needed).
//   Item or Activity UUID     -> a small macro that uses it, owned by the player, in their
//                                character's macro folder if one exists.
//   Journal or Roll Table UUID -> a small macro that opens the journal or draws from the table.
// If the slot is taken, that action and the ones after it move down one slot, up to the first
// empty slot. With no empty slot at or after the chosen one, nothing changes.

import { escapeHtml } from "../shared.js";
import { actionMacroFor, firstEmpty, hotbarRows, shiftUpdate, validateSlot } from "./logic.js";

const SLOT_COUNT = 10; // first hotbar page
const TITLE = "Hotbar Manager";

const exists = (id) => !!game.macros.get(id);
const macroFor = (id) => game.macros.get(id) ?? null;

/** Turn a UUID into a macro the player can use. */
async function macroForUuid(uuid, user) {
  const doc = await fromUuid(uuid);
  if (!doc) throw new Error(`Nothing found for ${uuid}.`);

  if (doc.documentName === "Macro") {
    if (!doc.testUserPermission(user, "OBSERVER")) {
      await doc.update({ [`ownership.${user.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER });
    }
    return doc;
  }

  let kind;
  let name;
  let img;
  if (doc.documentName === "Item") {
    [kind, name, img] = ["item", doc.name, doc.img];
  } else if (typeof doc.use === "function" && doc.item) {
    // A dnd5e activity (for example one attack or save on an item).
    [kind, name, img] = ["activity", `${doc.item.name}: ${doc.name}`, doc.img ?? doc.item.img];
  } else if (doc.documentName === "JournalEntry" || doc.documentName === "JournalEntryPage") {
    [kind, name, img] = ["journal", doc.name, "icons/svg/book.svg"];
  } else if (doc.documentName === "RollTable") {
    [kind, name, img] = ["table", doc.name, doc.img];
  } else {
    throw new Error(`${doc.documentName ?? "That"} UUIDs aren't supported. Use a Macro, Item, Activity, Journal, or Roll Table UUID.`);
  }

  const folder = game.folders.find((f) => f.type === "Macro" && f.name === user.character?.name);
  return Macro.create({
    name,
    img,
    type: "script",
    command: actionMacroFor(kind, uuid, name),
    folder: folder?.id ?? null,
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE, [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
  });
}

export default async function hotbarManager() {
  const { DialogV2 } = foundry.applications.api;

  const players = game.users.filter((u) => !u.isGM);
  if (!players.length) return ui.notifications.warn(`${TITLE}: no player accounts in this world.`);
  const options = players
    .map((u) => `<option value="${u.id}">${escapeHtml(u.name)}${u.character ? ` (${escapeHtml(u.character.name)})` : ""}</option>`)
    .join("");
  const userId = await DialogV2.wait({
    window: { title: TITLE },
    content: `<div class="form-group"><label>Player</label><select name="userId">${options}</select></div>`,
    buttons: [
      { action: "ok", label: "Show hotbar", default: true, callback: (_event, button) => button.form.elements.userId.value },
      { action: "cancel", label: "Cancel" },
    ],
    rejectClose: false,
  });
  if (!userId || userId === "cancel") return undefined;
  const user = game.users.get(userId);

  let lastMessage = "";
  let lastUuid = "";
  for (;;) {
    const bar = foundry.utils.deepClone(user.hotbar ?? {});
    const openSlot = firstEmpty(bar, 1, exists, SLOT_COUNT);
    const full = openSlot === null;

    const choice = await DialogV2.wait({
      window: { title: `${TITLE}: ${user.name}` },
      position: { width: 560 },
      content: (lastMessage ? `<p>${lastMessage}</p>` : "") + hotbarRows(bar, macroFor, SLOT_COUNT)
        + (full ? `<p><b>The hotbar is full</b> (slots 1 to ${SLOT_COUNT}). Free a slot before adding an action.</p>` : "<p>Add an action?</p>"),
      buttons: full
        ? [{ action: "done", label: "Done", default: true }]
        : [{ action: "add", label: "Add action", default: true }, { action: "done", label: "Done" }],
      rejectClose: false,
    });
    if (choice !== "add") return undefined;

    const input = await DialogV2.wait({
      window: { title: `${TITLE}: add to ${user.name}` },
      position: { width: 520 },
      content: `
        <div class="form-group"><label>UUID</label><input type="text" name="uuid" value="${escapeHtml(lastUuid)}" placeholder="Macro.abc123 or Actor.abc.Item.def" autofocus></div>
        <div class="form-group"><label>Slot (1 to ${SLOT_COUNT})</label><input type="number" name="slot" min="1" max="${SLOT_COUNT}" value="${openSlot}"></div>`,
      buttons: [
        {
          action: "ok",
          label: "Add",
          default: true,
          callback: (_event, button) => ({ uuid: button.form.elements.uuid.value.trim(), slot: Number(button.form.elements.slot.value) }),
        },
        { action: "cancel", label: "Back" },
      ],
      rejectClose: false,
    });
    lastMessage = "";
    if (!input || typeof input !== "object") continue;

    const { uuid, slot } = input;
    lastUuid = uuid;
    if (!uuid) {
      lastMessage = "<b>No UUID entered.</b>";
      continue;
    }
    const slotProblem = validateSlot(slot, SLOT_COUNT);
    if (slotProblem) {
      lastMessage = slotProblem;
      continue;
    }
    const gap = firstEmpty(bar, slot, exists, SLOT_COUNT);
    if (gap === null) {
      lastMessage = `<b>No empty slot at or after slot ${slot}, so nothing can shift down.</b> Pick an earlier slot or free one first.`;
      continue;
    }

    let macro;
    try {
      macro = await macroForUuid(uuid, user);
    } catch (err) {
      console.error(err);
      lastMessage = `<b>${escapeHtml(err.message)}</b>`;
      continue;
    }

    await user.update({ hotbar: shiftUpdate(bar, slot, gap, macro.id) });
    const moved = gap > slot ? ` Slots ${slot} to ${gap - 1} moved down one.` : "";
    lastMessage = `Added <b>${escapeHtml(macro.name)}</b> to slot ${slot}.${moved}`;
    lastUuid = "";
  }
}
