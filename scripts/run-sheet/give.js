// Slice 18: give links. Pure logic, no Foundry globals (npm test).
//
//   @Give[<item>]{<label>}                       ask the GM who gets one
//   @Give[<item>|party]{<label>}                 give one to the primary party (a group actor)
//   @Give[<item>|<actor name>]{<label>}          give one to that actor
//   @Give[<item>|<target>|<quantity>]{<label>}   give that many ("||3" asks who)
//
// <item> is a UUID (Item.<id> or Compendium.<pack>.Item.<id>) or a name: world Items first, then
// the Item compendiums. The item is copied, never moved (Mark, 2026-12-12). See
// specs/018-give-items/contracts/give-tag.md in the greymon-platform repository.

/** Matches a give tag. Groups: item, optional target, optional quantity, label. At most three
 * fields: a tag with a fourth doesn't match (the sync refuses it). */
export const GIVE_PATTERN = /@Give\[([^\]|]+)(?:\|([^\]|]*)(?:\|([^\]|]*))?)?\]\{([^}]+)\}/g;

const ENTITIES = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&#x27;": "'", "&apos;": "'", "&lt;": "<", "&gt;": ">", "&nbsp;": " " };

/** Undo the HTML entities an editor or the sync may write into a tag ("Thieves&#39; Tools"). */
export function decode(text) {
  return String(text ?? "").replace(/&(?:amp|quot|#39|#x27|apos|lt|gt|nbsp);/g, (e) => ENTITIES[e]);
}

const clean = (s) => decode(s).trim();
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

/** A quantity field: blank is 1, a whole number of at least 1 is itself, anything else null. */
export function parseQuantity(text) {
  const t = clean(text);
  if (!t) return 1;
  return /^\d+$/.test(t) && Number(t) >= 1 ? Number(t) : null;
}

/** Turn a GIVE_PATTERN match into { item, target (null = ask, "party", or a name), quantity (null
 * when the field is not a quantity), quantityText, label }. */
export function parseGive(match) {
  const [, item, target, quantity, label] = match;
  const t = clean(target);
  return {
    item: clean(item),
    target: !t ? null : t.toLowerCase() === "party" ? "party" : t,
    quantity: parseQuantity(quantity),
    quantityText: clean(quantity),
    label: clean(label),
  };
}

/** An item field that is a UUID rather than a name. */
export function isUuid(ref) {
  return /^(Item|Compendium)\.\S+$/.test(clean(ref));
}

/** "×3", or nothing for one. */
const times = (n) => (n > 1 ? ` ×${n}` : "");

/** The tooltip on a give link. name: the item's name when the tag holds a UUID (else the tag's
 * item is used). */
export function giveTooltip({ item, target, quantity }, name) {
  const who = target === null ? "a character you pick" : target === "party" ? "the party" : target;
  return `Gives ${name || item}${times(quantity ?? 1)} to ${who}`;
}

/**
 * The compendiums a name is looked up in. setting: the "Compendiums for give links by name" text
 * (pack ids, comma-separated). packs: every Item compendium, as [{ id, label }] in Foundry's order.
 * Returns { packs, ordered }: with a setting, its packs in its order (unknown ids left out) and
 * ordered true (the first pack holding the name wins); blank, every pack and ordered false (a name
 * in two packs is refused).
 */
export function packOrder(setting, packs) {
  const ids = String(setting ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!ids.length) return { packs, ordered: false };
  const byId = new Map(packs.map((p) => [p.id, p]));
  return { packs: ids.map((id) => byId.get(id)).filter(Boolean), ordered: true };
}

/**
 * Choose the item a name means. world: [{ uuid, name }] (world Items). packs: [{ id, label,
 * entries: [{ uuid, name }] }] in lookup order. Names match without regard to case.
 * @returns {{uuid:string}|{error:"none"}|{error:"many", where:string}}
 */
export function pickByName(name, world, packs, ordered) {
  const hits = world.filter((i) => same(i.name, name));
  if (hits.length === 1) return { uuid: hits[0].uuid };
  if (hits.length > 1) return { error: "many", where: `${hits.length} world Items` };

  const found = packs
    .map((p) => ({ pack: p, hits: p.entries.filter((e) => same(e.name, name)) }))
    .filter((f) => f.hits.length);
  if (!found.length) return { error: "none" };
  const first = found[0];
  if (ordered || found.length === 1) {
    if (first.hits.length === 1) return { uuid: first.hits[0].uuid };
    return { error: "many", where: `${first.hits.length} in ${first.pack.label}` };
  }
  return { error: "many", where: found.map((f) => f.pack.label).join(", ") };
}

/**
 * Who a give link can go to, for the picker: the primary party first, then its members, then
 * other group actors, then the other player characters, each group by name. actors: [{ id, name,
 * type, hasPlayerOwner }]. memberIds: the party's member actor ids.
 * @returns {{id:string, name:string, kind:"party"|"member"|"group"|"character"}[]}
 */
export function targetChoices(actors, partyId, memberIds = []) {
  const byName = (a, b) => a.name.localeCompare(b.name);
  const members = new Set(memberIds);
  const party = actors.filter((a) => a.id === partyId);
  const inParty = actors.filter((a) => members.has(a.id) && a.id !== partyId).sort(byName);
  const rest = actors.filter((a) => a.id !== partyId && !members.has(a.id));
  const groups = rest.filter((a) => a.type === "group").sort(byName);
  const pcs = rest.filter((a) => a.type === "character" && a.hasPlayerOwner).sort(byName);
  return [
    ...party.map((a) => ({ id: a.id, name: a.name, kind: "party" })),
    ...inParty.map((a) => ({ id: a.id, name: a.name, kind: "member" })),
    ...groups.map((a) => ({ id: a.id, name: a.name, kind: "group" })),
    ...pcs.map((a) => ({ id: a.id, name: a.name, kind: "character" })),
  ];
}

/**
 * The actor a named target means. target: "party" or a name. actors: [{ id, name }].
 * @returns {{id:string}|{error:"no-party"}|{error:"no-actor"}|{error:"many-actors"}}
 */
export function resolveTarget(target, actors, partyId) {
  if (target === "party") return partyId ? { id: partyId } : { error: "no-party" };
  const hits = actors.filter((a) => same(a.name, target));
  if (hits.length === 1) return { id: hits[0].id };
  return { error: hits.length ? "many-actors" : "no-actor" };
}

/**
 * The item a give stacks onto, as dnd5e stacks a consumable dropped on a sheet: a consumable of
 * the same source and name that is not inside a container. Anything else is a new copy (null).
 * given: { name, type, source }. items: the target's [{ id, name, type, source, container, quantity }].
 */
export function findStack(items, given) {
  if (given.type !== "consumable" || !given.source) return null;
  return items.find((i) => i.type === "consumable" && i.source === given.source && i.name === given.name
    && !i.container) ?? null;
}

/**
 * The GM message for a give click.
 * result: { given: { item, quantity, target, total? } } | { cancelled: true } | { error, ... }
 * @returns {{level:"info"|"error", text:string}}
 */
export function giveMessage(result) {
  if (result.cancelled) return { level: "info", text: "Not given" };
  if (result.given) {
    const { item, quantity, target, total } = result.given;
    const now = total !== undefined ? ` (now ${total})` : "";
    return { level: "info", text: `Given: ${item}${times(quantity)} to ${target}${now}` };
  }
  const why = {
    "no-item": () => `no item named ${result.item}`,
    "no-uuid": () => `${result.item} not found`,
    "many": () => `several items named ${result.item} (${result.where}). Use a UUID or set Compendiums for give links by name`,
    "not-physical": () => `${result.item} is not an inventory item`,
    "no-party": () => "no primary party is set",
    "no-actor": () => `no actor named ${result.target}`,
    "many-actors": () => `several actors named ${result.target}`,
    "quantity": () => `"${result.quantityText}" is not a quantity`,
    "failed": () => result.message,
  }[result.error];
  return { level: "error", text: `Not given: ${why ? why() : "unknown problem"}` };
}

/** The public chat line for a give. */
export function giveChatText(item, quantity, target) {
  return `${target} receives ${item}${times(quantity)}.`;
}

/** Two clicks on the same give link this close together (ms) are one double click. */
export const DOUBLE_CLICK_MS = 1500;

/** Whether a click comes too soon after the last one on the same link (null = never clicked). */
export function isDoubleClick(lastAt, now, gap = DOUBLE_CLICK_MS) {
  return lastAt != null && now - lastAt < gap;
}

const MAX_LABEL = 200;

/** The POST /log body for a give click (no bot call; sent only when a token is stored). */
export function giveLog(label, message, durationMs) {
  return {
    event: "give",
    level: message.level === "info" ? "info" : "error",
    message: message.text,
    attributes: {
      kind: "give",
      label: String(label ?? "").slice(0, MAX_LABEL),
      outcome: message.level === "info" ? "ok" : "problem",
      durationMs: Math.round(durationMs),
    },
  };
}
