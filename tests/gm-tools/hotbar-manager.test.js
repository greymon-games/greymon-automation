// Hotbar Manager: slots, shifting and the small macros it writes for players.
import { describe, expect, it } from "vitest";
import { actionMacroFor, firstEmpty, hotbarRows, shiftUpdate, validateSlot } from "../../scripts/gm-tools/hotbar-manager/logic.js";

const exists = (id) => ["m1", "m2", "m3"].includes(id);

describe("firstEmpty", () => {
  it("finds the first empty slot from a starting slot", () => {
    expect(firstEmpty({ 1: "m1", 2: "m2" }, 1, exists, 10)).toBe(3);
    expect(firstEmpty({ 1: "m1", 2: "m2" }, 2, exists, 10)).toBe(3);
  });
  it("treats a slot pointing at a deleted macro as empty", () => {
    expect(firstEmpty({ 1: "m1", 2: "gone" }, 1, exists, 10)).toBe(2);
  });
  it("returns null when no slot is free", () => {
    expect(firstEmpty({ 1: "m1", 2: "m2" }, 1, exists, 2)).toBeNull();
  });
});

describe("shiftUpdate", () => {
  it("moves slot..gap-1 down one and places the new macro", () => {
    expect(shiftUpdate({ 1: "m1", 2: "m2", 3: "m3" }, 2, 4, "new")).toEqual({ 2: "new", 3: "m2", 4: "m3" });
  });
  it("only places the macro when the slot is the gap", () => {
    expect(shiftUpdate({ 1: "m1" }, 2, 2, "new")).toEqual({ 2: "new" });
  });
});

describe("validateSlot", () => {
  it("accepts whole numbers in range", () => {
    expect(validateSlot(1, 10)).toBeNull();
    expect(validateSlot(10, 10)).toBeNull();
  });
  it("rejects anything else", () => {
    for (const bad of [0, 11, 2.5, NaN]) expect(validateSlot(bad, 10)).toBe("<b>Slot must be a whole number from 1 to 10.</b>");
  });
});

describe("actionMacroFor", () => {
  const uuid = "Actor.abc.Item.def";
  it("writes the same command for an Item and an Activity", () => {
    const cmd = `const doc = await fromUuid("${uuid}");\nif (!doc) return ui.notifications.warn("Sword no longer exists.");\nawait doc.use();`;
    expect(actionMacroFor("item", uuid, "Sword")).toBe(cmd);
    expect(actionMacroFor("activity", uuid, "Sword")).toBe(cmd);
  });
  it("opens journals and pages, and draws from tables", () => {
    expect(actionMacroFor("journal", "JournalEntry.x", "Notes")).toContain("doc.sheet.render(true);");
    expect(actionMacroFor("table", "RollTable.y", "Loot")).toContain("await doc.draw();");
  });
  it("escapes the name inside the generated string", () => {
    expect(actionMacroFor("item", uuid, `Bo's "Axe"`)).toContain(`warn("Bo&#39;s &quot;Axe&quot; no longer exists.")`);
  });
  it("rejects other kinds", () => {
    expect(() => actionMacroFor("scene", uuid, "X")).toThrow();
  });
});

describe("hotbarRows", () => {
  it("lists each slot, filled or empty", () => {
    const html = hotbarRows({ 1: "m1" }, (id) => (id === "m1" ? { name: "Find", img: "i.png", uuid: "Macro.m1" } : null), 2);
    expect(html).toContain(`<tr><td>1</td><td><img src="i.png"`);
    expect(html).toContain("<code>Macro.m1</code>");
    expect(html).toContain("<tr><td>2</td><td><i>empty</i></td><td></td></tr>");
  });
});
