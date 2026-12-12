// What a give link does when the GM clicks it (Slice 18). Thin Foundry layer: the choices and the
// messages are pure functions in give.js.

import {
  findStack, giveChatText, giveLog, giveMessage, isDoubleClick, isUuid, packOrder, pickByName,
  resolveTarget, targetChoices,
} from "./give.js";
import { sendLog } from "./bot.js";
import { newTraceparent } from "./telemetry.js";
import { hostApplication, notify } from "./feedback.js";
import { storedToken } from "./token.js";

const MODULE_ID = "greymon-automation";
const lastClick = new WeakMap();

/** Click on a give link. data: the control's dataset (item, target, quantity). */
export async function giveItem(data, label, el) {
  const now = Date.now();
  if (isDoubleClick(lastClick.get(el), now)) return;
  lastClick.set(el, now);

  const started = performance.now();
  const result = await tryGive(data, el);
  const message = giveMessage(result);
  notify(message.level, message.text, el);
  if (result.given && game.settings.get(MODULE_ID, "giveAnnounce")) announce(result.given);
  const token = storedToken();
  if (token) {
    sendLog(game.settings.get(MODULE_ID, "botUrl"), token, giveLog(label, message, performance.now() - started), newTraceparent());
  }
}

async function tryGive({ item: ref, target, quantity: quantityText }, el) {
  const quantity = quantityText ? Number(quantityText) : 1;
  if (!Number.isInteger(quantity) || quantity < 1) return { error: "quantity", quantityText };
  try {
    const found = await findItem(ref);
    if (found.error) return { ...found, item: ref };
    const item = found.item;
    if (item.system?.quantity === undefined) return { error: "not-physical", item: item.name };

    const actor = await findTarget(target, el);
    if (actor === null) return { cancelled: true };
    if (actor.error) return { ...actor, target };

    const total = await addTo(actor, item, quantity);
    return { given: { item: item.name, quantity, target: actor.name, total } };
  } catch (err) {
    console.error(`${MODULE_ID} | give link`, err);
    return { error: "failed", message: err.message };
  }
}

/** { item } for a UUID or a name, or { error, where? }. */
async function findItem(ref) {
  if (isUuid(ref)) {
    const doc = await fromUuid(ref);
    return doc?.documentName === "Item" ? { item: doc } : { error: "no-uuid" };
  }
  const world = game.items.map((i) => ({ uuid: i.uuid, name: i.name }));
  const allPacks = game.packs.filter((p) => p.documentName === "Item").map((p) => ({ id: p.collection, label: p.collection, pack: p }));
  const { packs, ordered } = packOrder(game.settings.get(MODULE_ID, "giveCompendiums"), allPacks);
  for (const p of packs) {
    const index = await p.pack.getIndex();
    p.entries = index.map((e) => ({ uuid: e.uuid ?? `Compendium.${p.id}.Item.${e._id}`, name: e.name }));
  }
  const pick = pickByName(ref, world, packs, ordered);
  if (pick.error) return { error: pick.error === "none" ? "no-item" : "many", where: pick.where };
  return { item: await fromUuid(pick.uuid) };
}

/** The target actor: from the tag, or asked for. null when the GM closes the picker. */
async function findTarget(target, el) {
  const party = game.actors.party ?? null;
  if (target) {
    const actors = game.actors.map((a) => ({ id: a.id, name: a.name }));
    const found = resolveTarget(target, actors, party?.id ?? null);
    return found.error ? found : game.actors.get(found.id);
  }
  const choices = targetChoices(
    game.actors.map((a) => ({ id: a.id, name: a.name, type: a.type, hasPlayerOwner: a.hasPlayerOwner })),
    party?.id ?? null,
    party?.system?.members?.map?.((m) => m.actor?.id).filter(Boolean) ?? [],
  );
  if (!choices.length) return { error: "no-actor" };
  const id = await pickTarget(choices, el);
  return id ? game.actors.get(id) : null;
}

const sourceOf = (doc) => doc._stats?.compendiumSource ?? doc._stats?.duplicateSource ?? doc.flags?.core?.sourceId ?? null;

/** Copy the item (and a container's contents) to the actor, or raise a matching stack. Returns the
 * new total when stacked, else undefined. */
async function addTo(actor, item, quantity) {
  const source = item.pack ? item.uuid : (item._stats?.compendiumSource ?? item.uuid);
  const held = actor.items.map((i) => ({
    id: i.id, name: i.name, type: i.type, source: sourceOf(i), container: i.system?.container ?? null,
    quantity: i.system?.quantity ?? 0,
  }));
  const stack = findStack(held, { name: item.name, type: item.type, source });
  if (stack) {
    const total = stack.quantity + quantity;
    await actor.items.get(stack.id).update({ "system.quantity": total });
    return total;
  }

  const first = (doc) => {
    const data = game.items.fromCompendium(doc, { clearSort: false, keepId: true, clearOwnership: false });
    foundry.utils.setProperty(data, "system.quantity", quantity);
    if (item.pack) foundry.utils.setProperty(data, "_stats.compendiumSource", item.uuid);
    else {
      foundry.utils.setProperty(data, "_stats.compendiumSource", item._stats?.compendiumSource ?? null);
      foundry.utils.setProperty(data, "_stats.duplicateSource", item.uuid);
    }
    return data;
  };
  const ItemClass = CONFIG.Item.documentClass;
  const data = typeof ItemClass.createWithContents === "function"
    ? await ItemClass.createWithContents([item], { transformFirst: first })
    : [first(item)];
  await actor.createEmbeddedDocuments("Item", data, { keepId: true });
  return undefined;
}

function announce({ item, quantity, target }) {
  const text = foundry.utils.escapeHTML?.(giveChatText(item, quantity, target)) ?? giveChatText(item, quantity, target);
  ChatMessage.create({ content: `<p>${text}</p>` });
}

// ---- The picker: in the clicked window, as the token prompt is (Slice 14) ----------------------

const KIND = { party: "Party", member: "Party member", group: "Group", character: "Character" };

function pickerConfig(choices) {
  const esc = (s) => foundry.utils.escapeHTML?.(s) ?? s;
  const options = choices
    .map((c, n) => `<option value="${c.id}"${n === 0 ? " selected" : ""}>${esc(c.name)} (${KIND[c.kind]})</option>`)
    .join("");
  return {
    window: { title: "Give to" },
    content: `<p>Who gets it?</p><select name="target" autofocus>${options}</select>`,
  };
}
const readTarget = (_event, button) => button.form.elements.target.value;

/** The chosen actor id, or null when the dialog is closed. */
function pickTarget(choices, el) {
  const { DialogV2 } = foundry.applications.api;
  const config = pickerConfig(choices);
  const inMain = () => DialogV2.prompt({ ...config, ok: { label: "Give", callback: readTarget }, rejectClose: false });
  const host = hostApplication(el);
  if (!host) return inMain();
  return new Promise((resolve) => {
    let value = null;
    const dialog = new DialogV2({
      ...config,
      buttons: [{ action: "ok", label: "Give", default: true, callback: readTarget }],
      submit: (result) => { value = result; },
    });
    dialog.addEventListener("close", () => resolve(value), { once: true });
    host.renderChild(dialog, { force: true }).catch((err) => {
      console.error(`${MODULE_ID} | give picker in the detached window`, err);
      resolve(inMain());
    });
  });
}
