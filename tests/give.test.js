// Slice 18: give links. Parsing, the item and target choice, stacking and messages.
import { describe, expect, it } from "vitest";
import {
  GIVE_PATTERN, decode, findStack, giveChatText, giveLog, giveMessage, giveTooltip, isDoubleClick,
  isUuid, packOrder, parseGive, parseQuantity, pickByName, resolveTarget, targetChoices,
} from "../scripts/run-sheet/give.js";

const all = (text) => [...text.matchAll(GIVE_PATTERN)].map(parseGive);
const one = (text) => {
  const found = all(text);
  expect(found).toHaveLength(1);
  return found[0];
};

describe("parseGive", () => {
  it("item only: ask who, one", () => {
    expect(one("@Give[Rope]{Take the rope}"))
      .toEqual({ item: "Rope", target: null, quantity: 1, quantityText: "", label: "Take the rope" });
  });

  it("party, any case", () => {
    expect(one("@Give[Rope|party]{x}").target).toBe("party");
    expect(one("@Give[Rope| Party ]{x}").target).toBe("party");
  });

  it("a named actor keeps its case", () => {
    expect(one("@Give[Rope|Test Hero]{x}").target).toBe("Test Hero");
  });

  it("a quantity, with and without a target", () => {
    expect(one("@Give[Potion|party|3]{x}")).toMatchObject({ target: "party", quantity: 3, quantityText: "3" });
    expect(one("@Give[Potion||2]{x}")).toMatchObject({ target: null, quantity: 2 });
    expect(one("@Give[Potion| | ]{x}")).toMatchObject({ target: null, quantity: 1 });
  });

  it("a field that is not a quantity is kept for the message", () => {
    expect(one("@Give[Potion|party|two]{x}")).toMatchObject({ quantity: null, quantityText: "two" });
    expect(one("@Give[Potion|party|0]{x}").quantity).toBeNull();
    expect(one("@Give[Potion|party|1.5]{x}").quantity).toBeNull();
  });

  it("a UUID item", () => {
    expect(one("@Give[Compendium.world.loot.Item.abc123|party]{Loot}").item).toBe("Compendium.world.loot.Item.abc123");
  });

  it("trims and decodes entities", () => {
    expect(one("@Give[ Thieves&#39; Tools &amp; Kit | Test Hero ]{ Tools }"))
      .toMatchObject({ item: "Thieves' Tools & Kit", target: "Test Hero", label: "Tools" });
  });

  it("a fourth field doesn't match", () => {
    expect(all("@Give[Rope|party|1|extra]{x}")).toHaveLength(0);
  });

  it("several tags in one paragraph", () => {
    expect(all("<p>@Give[A|party]{a} and @Give[B]{b}</p>").map((g) => g.item)).toEqual(["A", "B"]);
  });
});

describe("helpers", () => {
  it("parseQuantity", () => {
    expect(parseQuantity(undefined)).toBe(1);
    expect(parseQuantity(" 12 ")).toBe(12);
    expect(parseQuantity("-1")).toBeNull();
  });

  it("decode leaves other text alone", () => {
    expect(decode("a &copy; b")).toBe("a &copy; b");
  });

  it("isUuid", () => {
    expect(isUuid("Item.abc")).toBe(true);
    expect(isUuid("Compendium.dnd5e.items.Item.xyz")).toBe(true);
    expect(isUuid("Item of Power")).toBe(false);
    expect(isUuid("Potion of Healing")).toBe(false);
  });

  it("giveTooltip", () => {
    expect(giveTooltip({ item: "Rope", target: null, quantity: 1 })).toBe("Gives Rope to a character you pick");
    expect(giveTooltip({ item: "Potion", target: "party", quantity: 2 })).toBe("Gives Potion ×2 to the party");
    expect(giveTooltip({ item: "Potion", target: "Test Hero", quantity: null })).toBe("Gives Potion to Test Hero");
    expect(giveTooltip({ item: "Compendium.x.y.Item.z", target: "party", quantity: 1 }, "Lamp")).toBe("Gives Lamp to the party");
  });

  it("isDoubleClick", () => {
    expect(isDoubleClick(null, 1000)).toBe(false);
    expect(isDoubleClick(1000, 2000)).toBe(true);
    expect(isDoubleClick(1000, 2600)).toBe(false);
  });
});

describe("packOrder", () => {
  const packs = [{ id: "a.one", label: "One" }, { id: "b.two", label: "Two" }];
  it("blank: every pack, unordered", () => {
    expect(packOrder("", packs)).toEqual({ packs, ordered: false });
    expect(packOrder(undefined, packs).ordered).toBe(false);
  });
  it("a setting: its order, unknown ids left out", () => {
    expect(packOrder("b.two, nope ,a.one", packs)).toEqual({ packs: [packs[1], packs[0]], ordered: true });
  });
});

describe("pickByName", () => {
  const world = [{ uuid: "Item.w1", name: "Rope" }];
  const packs = [
    { id: "a", label: "Pack A", entries: [{ uuid: "C.a.1", name: "Potion" }, { uuid: "C.a.2", name: "Bag" }, { uuid: "C.a.3", name: "Bag" }] },
    { id: "b", label: "Pack B", entries: [{ uuid: "C.b.1", name: "Potion" }, { uuid: "C.b.2", name: "Rope" }, { uuid: "C.b.3", name: "Lamp" }] },
  ];
  it("world Items first, any case", () => {
    expect(pickByName("rope", world, packs, false)).toEqual({ uuid: "Item.w1" });
  });
  it("two world Items with the name", () => {
    expect(pickByName("Rope", [...world, { uuid: "Item.w2", name: "rope" }], packs, false))
      .toEqual({ error: "many", where: "2 world Items" });
  });
  it("one compendium holds it", () => {
    expect(pickByName("Lamp", world, packs, false)).toEqual({ uuid: "C.b.3" });
  });
  it("two compendiums, unordered: refused", () => {
    expect(pickByName("Potion", world, packs, false)).toEqual({ error: "many", where: "Pack A, Pack B" });
  });
  it("two compendiums, ordered: the first wins", () => {
    expect(pickByName("Potion", world, packs, true)).toEqual({ uuid: "C.a.1" });
    expect(pickByName("Potion", world, [packs[1], packs[0]], true)).toEqual({ uuid: "C.b.1" });
  });
  it("twice in one compendium", () => {
    expect(pickByName("Bag", world, packs, true)).toEqual({ error: "many", where: "2 in Pack A" });
  });
  it("nowhere", () => {
    expect(pickByName("Nothing", world, packs, false)).toEqual({ error: "none" });
  });
});

describe("targets", () => {
  const actors = [
    { id: "p", name: "The Party", type: "group", hasPlayerOwner: true },
    { id: "g", name: "Another Group", type: "group", hasPlayerOwner: false },
    { id: "c2", name: "Zed", type: "character", hasPlayerOwner: true },
    { id: "c1", name: "Ann", type: "character", hasPlayerOwner: true },
    { id: "c3", name: "Spare", type: "character", hasPlayerOwner: false },
    { id: "n", name: "Goblin", type: "npc", hasPlayerOwner: false },
  ];
  it("picker: party, groups, player characters", () => {
    expect(targetChoices(actors, "p").map((c) => `${c.kind}:${c.name}`))
      .toEqual(["party:The Party", "group:Another Group", "character:Ann", "character:Zed"]);
  });
  it("picker: party members right after the party", () => {
    expect(targetChoices(actors, "p", ["c2", "c3"]).map((c) => `${c.kind}:${c.name}`))
      .toEqual(["party:The Party", "member:Spare", "member:Zed", "group:Another Group", "character:Ann"]);
  });
  it("picker with no party set", () => {
    expect(targetChoices(actors, null)[0]).toEqual({ id: "g", name: "Another Group", kind: "group" });
  });
  it("party", () => {
    expect(resolveTarget("party", actors, "p")).toEqual({ id: "p" });
    expect(resolveTarget("party", actors, null)).toEqual({ error: "no-party" });
  });
  it("by name, any case", () => {
    expect(resolveTarget("ann", actors, "p")).toEqual({ id: "c1" });
    expect(resolveTarget("Nobody", actors, "p")).toEqual({ error: "no-actor" });
    expect(resolveTarget("Ann", [...actors, { id: "x", name: "Ann" }], "p")).toEqual({ error: "many-actors" });
  });
});

describe("findStack", () => {
  const held = [
    { id: "1", name: "Potion", type: "consumable", source: "S1", container: null, quantity: 2 },
    { id: "2", name: "Potion", type: "consumable", source: "S1", container: "bag", quantity: 1 },
    { id: "3", name: "Rope", type: "loot", source: "S2", container: null, quantity: 1 },
  ];
  it("a consumable of the same source and name, not in a container", () => {
    expect(findStack(held, { name: "Potion", type: "consumable", source: "S1" })?.id).toBe("1");
  });
  it("other sources, names or types are new copies", () => {
    expect(findStack(held, { name: "Potion", type: "consumable", source: "S9" })).toBeNull();
    expect(findStack(held, { name: "Potion (Greater)", type: "consumable", source: "S1" })).toBeNull();
    expect(findStack(held, { name: "Rope", type: "loot", source: "S2" })).toBeNull();
    expect(findStack(held, { name: "Potion", type: "consumable", source: null })).toBeNull();
  });
  it("only the one in a container: a new copy", () => {
    expect(findStack([held[1]], { name: "Potion", type: "consumable", source: "S1" })).toBeNull();
  });
});

describe("messages", () => {
  it("given", () => {
    expect(giveMessage({ given: { item: "Rope", quantity: 1, target: "The Party" } }))
      .toEqual({ level: "info", text: "Given: Rope to The Party" });
    expect(giveMessage({ given: { item: "Potion", quantity: 2, target: "Ann", total: 4 } }))
      .toEqual({ level: "info", text: "Given: Potion ×2 to Ann (now 4)" });
  });
  it("cancelled", () => {
    expect(giveMessage({ cancelled: true })).toEqual({ level: "info", text: "Not given" });
  });
  it.each([
    [{ error: "no-item", item: "Lamp" }, "Not given: no item named Lamp"],
    [{ error: "no-uuid", item: "Item.x" }, "Not given: Item.x not found"],
    [{ error: "many", item: "Potion", where: "Pack A, Pack B" },
      "Not given: several items named Potion (Pack A, Pack B). Use a UUID or set Compendiums for give links by name"],
    [{ error: "not-physical", item: "Fireball" }, "Not given: Fireball is not an inventory item"],
    [{ error: "no-party" }, "Not given: no primary party is set"],
    [{ error: "no-actor", target: "Nobody" }, "Not given: no actor named Nobody"],
    [{ error: "many-actors", target: "Ann" }, "Not given: several actors named Ann"],
    [{ error: "quantity", quantityText: "two" }, 'Not given: "two" is not a quantity'],
    [{ error: "failed", message: "boom" }, "Not given: boom"],
  ])("%o", (result, text) => {
    expect(giveMessage(result)).toEqual({ level: "error", text });
  });
  it("chat", () => {
    expect(giveChatText("Rope", 1, "The Party")).toBe("The Party receives Rope.");
    expect(giveChatText("Potion", 3, "Ann")).toBe("Ann receives Potion ×3.");
  });
  it("log", () => {
    expect(giveLog("Take it", { level: "info", text: "Given: Rope to Ann" }, 12.6)).toEqual({
      event: "give", level: "info", message: "Given: Rope to Ann",
      attributes: { kind: "give", label: "Take it", outcome: "ok", durationMs: 13 },
    });
    expect(giveLog("x", { level: "error", text: "Not given: boom" }, 1).attributes.outcome).toBe("problem");
  });
});
