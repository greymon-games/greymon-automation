// Slice 19: scene fires. Parsing, squares, levels, the fire's documents, the sound and messages.
import { describe, expect, it } from "vitest";
import {
  FIRE_PATTERN, PUTOUT_PATTERN, fireDocuments, fireKey, fireLog, fireMessage, fireProblem,
  firesOnScene, onScene, parseFire, parsePlace, parsePutOut, parseSmoke, parseSquare, placement,
  putOutAllMessage, soundStep, squareAt, squareCentre,
} from "../scripts/run-sheet/fire.js";

const fires = (text) => [...text.matchAll(FIRE_PATTERN)].map(parseFire);
const one = (text) => {
  const found = fires(text);
  expect(found).toHaveLength(1);
  return found[0];
};

describe("parseFire", () => {
  it("scene and square only", () => {
    expect(one("@Fire[Test Barn|14,9]{Fire 1}")).toEqual({
      scene: "Test Barn", squareText: "14,9", square: { col: 14, row: 9 },
      smokeText: "", smoke: "none", place: null, label: "Fire 1",
    });
  });

  it("smoke and a level", () => {
    const f = one("@Fire[W|20,4|Heavy|Loft]{Fire 2}");
    expect(f.smoke).toBe("heavy");
    expect(f.place).toEqual({ level: "Loft" });
  });

  it("no smoke and an elevation", () => {
    const f = one("@Fire[W|3,3||10]{D}");
    expect(f.smoke).toBe("none");
    expect(f.place).toEqual({ elevation: 10 });
  });

  it("spaces and entities", () => {
    const f = one("@Fire[ Smith&#39;s Forge | 2 , 3 | light ]{ A }");
    expect(f.scene).toBe("Smith's Forge");
    expect(f.square).toEqual({ col: 2, row: 3 });
    expect(f.smoke).toBe("light");
    expect(f.label).toBe("A");
  });

  it("several in a table", () => {
    expect(fires("| 1 | @Fire[W|1,1]{A} |\n| 2 | @Fire[W|2,1|light]{B} |")).toHaveLength(2);
  });

  it("a scene with no square does not match", () => {
    expect(fires("@Fire[14,9]{x}")).toHaveLength(0);
  });

  it("bad fields are refused at click time", () => {
    expect(fireProblem(one("@Fire[W|x,3]{A}"))).toEqual({ error: "bad-square", squareText: "x,3" });
    expect(fireProblem(one("@Fire[W|3,3|thick]{A}"))).toEqual({ error: "bad-smoke", smokeText: "thick" });
    expect(fireProblem(one("@Fire[W|3,3|light]{A}"))).toBeNull();
  });
});

describe("field parsers", () => {
  it("squares are whole numbers from 1", () => {
    expect(parseSquare("1,1")).toEqual({ col: 1, row: 1 });
    expect(parseSquare("0,1")).toBeNull();
    expect(parseSquare("1.5,2")).toBeNull();
    expect(parseSquare("-1,2")).toBeNull();
    expect(parseSquare("1")).toBeNull();
    expect(parseSquare("")).toBeNull();
  });

  it("smoke values", () => {
    expect(parseSmoke("")).toBe("none");
    expect(parseSmoke("NONE")).toBe("none");
    expect(parseSmoke("Light")).toBe("light");
    expect(parseSmoke("smoky")).toBeNull();
  });

  it("place: number is feet, text is a level", () => {
    expect(parsePlace("")).toBeNull();
    expect(parsePlace("-5")).toEqual({ elevation: -5 });
    expect(parsePlace("7.5")).toEqual({ elevation: 7.5 });
    expect(parsePlace("Loft 2")).toEqual({ level: "Loft 2" });
  });
});

describe("parsePutOut and onScene", () => {
  it("put out all", () => {
    const [m] = "@PutOut[Test Barn]{Put out all}".matchAll(PUTOUT_PATTERN);
    expect(parsePutOut(m)).toEqual({ scene: "Test Barn", label: "Put out all" });
  });

  it("scene names match without case or entities", () => {
    expect(onScene("test barn", "Test Barn")).toBe(true);
    expect(onScene("Smith&#39;s Forge", "Smith's Forge")).toBe(true);
    expect(onScene("Other", "Test Barn")).toBe(false);
    expect(onScene("Other", undefined)).toBe(false);
  });
});

// A barn: square grid of 140 px, no padding, 2800 × 3220 (20 × 23 squares).
const barn = { type: 1, size: 140, sceneX: 0, sceneY: 0, sceneWidth: 2800, sceneHeight: 3220 };
const padded = { type: 1, size: 100, sceneX: 2500, sceneY: 1700, sceneWidth: 9890, sceneHeight: 6640 };

describe("squares", () => {
  it("centre of the first square and of a later one", () => {
    expect(squareCentre(barn, 1, 1)).toEqual({ x: 70, y: 70 });
    expect(squareCentre(barn, 14, 9)).toEqual({ x: 13.5 * 140, y: 8.5 * 140 });
  });

  it("counts from the map, not the padding", () => {
    expect(squareCentre(padded, 1, 1)).toEqual({ x: 2550, y: 1750 });
  });

  it("the last (partial) square is on the map; one past it is not", () => {
    expect(squareCentre(padded, 99, 67).error).toBeUndefined();
    expect(squareCentre(padded, 100, 1)).toEqual({ error: "off-map" });
    expect(squareCentre(barn, 20, 23).error).toBeUndefined();
    expect(squareCentre(barn, 21, 1)).toEqual({ error: "off-map" });
    expect(squareCentre(barn, 1, 24)).toEqual({ error: "off-map" });
  });

  it("square grids only", () => {
    expect(squareCentre({ ...barn, type: 0 }, 1, 1)).toEqual({ error: "no-grid" });
    expect(squareAt({ ...barn, type: 2 }, 10, 10)).toEqual({ error: "no-grid" });
  });

  it("squareAt is the inverse of squareCentre", () => {
    for (const [c, r] of [[1, 1], [14, 9], [20, 23]]) {
      const { x, y } = squareCentre(barn, c, r);
      expect(squareAt(barn, x, y)).toEqual({ col: c, row: r });
      expect(squareAt(barn, x - 69, y + 69)).toEqual({ col: c, row: r });
    }
    expect(squareAt(padded, 2500, 1700)).toEqual({ col: 1, row: 1 });
    expect(squareAt(padded, 2499, 1700)).toEqual({ error: "off-map" });
  });
});

// Four levels (Foundry 14), shaped like a real scene read from the live world (research R2).
const levels = [
  { id: "cellar", name: "Cellar", bottom: -15, top: 0 },
  { id: "ground", name: "Ground", bottom: 0, top: 20 },
  { id: "loft", name: "Loft", bottom: 20, top: 30 },
  { id: "roof", name: "Roof", bottom: 30, top: null },
];

describe("placement", () => {
  it("no place: the initial level at its bottom", () => {
    expect(placement(levels, "ground", null)).toEqual({ levelId: "ground", levelName: "Ground", elevation: 0 });
  });

  it("a level by name, any case", () => {
    expect(placement(levels, "ground", { level: "loft" })).toEqual({ levelId: "loft", levelName: "Loft", elevation: 20 });
  });

  it("an unknown level", () => {
    expect(placement(levels, "ground", { level: "Attic" })).toEqual({ error: "no-level", level: "Attic" });
  });

  it("an elevation goes on the level that holds it", () => {
    expect(placement(levels, "ground", { elevation: 10 }).levelId).toBe("ground");
    expect(placement(levels, "ground", { elevation: 20 }).levelId).toBe("loft");
    expect(placement(levels, "ground", { elevation: -5 })).toEqual({ levelId: "cellar", levelName: "Cellar", elevation: -5 });
    expect(placement(levels, "ground", { elevation: 100 }).levelId).toBe("roof");
  });

  it("an elevation below every level stays on the initial level", () => {
    expect(placement(levels, "ground", { elevation: -40 })).toEqual({ levelId: "ground", levelName: "Ground", elevation: -40 });
  });

  it("a scene without levels", () => {
    expect(placement([], null, null)).toEqual({ levelId: null, levelName: null, elevation: 0 });
    expect(placement([], null, { elevation: 5 })).toEqual({ levelId: null, levelName: null, elevation: 5 });
  });
});

describe("fire keys", () => {
  it("square and level", () => {
    expect(fireKey(14, 9, "ground")).toBe("14,9@ground");
    expect(fireKey(14, 9, null)).toBe("14,9@-");
  });

  it("groups marked documents and skips the rest", () => {
    const map = firesOnScene([
      { id: "t1", type: "Tile", key: "1,1@g" },
      { id: "t2", type: "Tile", key: "1,1@g" },
      { id: "l1", type: "AmbientLight", key: "1,1@g" },
      { id: "l2", type: "AmbientLight", key: "2,1@g" },
      { id: "hand", type: "Tile", key: undefined },
    ]);
    expect(map.size).toBe(2);
    expect(map.get("1,1@g")).toEqual({ Tile: ["t1", "t2"], AmbientLight: ["l1"] });
    expect(map.get("2,1@g")).toEqual({ Tile: [], AmbientLight: ["l2"] });
  });
});

// Template data as a fire tile, its light and a smoke tile give it (toObject()).
const templates = {
  fire: {
    _id: "fireTile", name: "Template Fire", x: 10200, y: 5050, width: 250, height: 250, elevation: 0,
    levels: ["a", "b"], sort: 31, alpha: 1, hidden: true, texture: { src: "fire.webm", anchorX: 0.5, anchorY: 0.5 },
    flags: { other: { keep: 1 } },
  },
  light: { _id: "fireLight", name: "Template Fire Light", x: 10325, y: 5175, elevation: 0, levels: ["a"], hidden: false, config: { dim: 20, bright: 10, animation: { type: "flame" } }, flags: {} },
  smoke: { _id: "smokeTile", name: "Smoke", x: 9700, y: 4800, width: 750, height: 432, alpha: 0.5, sort: 32, levels: [], flags: {} },
};
const base = { templates, centre: { x: 1890, y: 1190 }, size: 140, key: "14,9@ground", label: "Fire 1", moduleId: "greymon-automation" };
const ground = { levelId: "ground", levelName: "Ground", elevation: 0 };

describe("fireDocuments", () => {
  it("a fire tile on one square and its light, centred, marked, shown", () => {
    const { tiles, light } = fireDocuments({ ...base, smoke: "none", place: ground });
    expect(tiles).toHaveLength(1);
    const [fire] = tiles;
    expect(fire._id).toBeUndefined();
    expect(fire).toMatchObject({ x: 1820, y: 1120, width: 140, height: 140, hidden: false, name: "Fire 1", elevation: 0, levels: ["ground"] });
    expect(fire.texture.src).toBe("fire.webm");
    expect(fire.flags).toEqual({ other: { keep: 1 }, "greymon-automation": { fire: "14,9@ground" } });
    expect(light._id).toBeUndefined();
    expect(light).toMatchObject({ x: 1890, y: 1190, hidden: false, name: "Fire 1", levels: ["ground"] });
    expect(light.config).toEqual(templates.light.config);
    expect(light.flags["greymon-automation"].fire).toBe("14,9@ground");
  });

  it("never changes the templates", () => {
    const before = structuredClone(templates);
    fireDocuments({ ...base, smoke: "heavy", place: ground });
    expect(templates).toEqual(before);
  });

  it("light and heavy smoke: own size, centred, above the fire", () => {
    for (const [smoke, alpha] of [["light", 0.5], ["heavy", 0.9]]) {
      const { tiles } = fireDocuments({ ...base, smoke, place: ground });
      expect(tiles).toHaveLength(2);
      expect(tiles[1]).toMatchObject({ x: 1890 - 375, y: 1190 - 216, width: 750, height: 432, alpha, sort: 32, hidden: false });
      expect(tiles[1].flags["greymon-automation"].fire).toBe("14,9@ground");
    }
  });

  it("an elevation on a scene without levels keeps the template's levels field out", () => {
    const { tiles, light } = fireDocuments({ ...base, smoke: "none", place: { levelId: null, levelName: null, elevation: 10 } });
    expect(tiles[0].elevation).toBe(10);
    expect(light.elevation).toBe(10);
    expect(tiles[0].levels).toEqual(["a", "b"]);
  });
});

describe("soundStep", () => {
  it("first fire plays, last out stops, the rest do nothing", () => {
    expect(soundStep(0, 1)).toBe("play");
    expect(soundStep(1, 2)).toBeNull();
    expect(soundStep(2, 1)).toBeNull();
    expect(soundStep(1, 0)).toBe("stop");
    expect(soundStep(3, 0)).toBe("stop");
    expect(soundStep(0, 0)).toBeNull();
  });
});

describe("messages", () => {
  const lit = (extra = {}) => ({ lit: { label: "Fire 1", smoke: "none", levelName: "Ground", showLevel: false, ...extra } });

  it("lit, with smoke and level", () => {
    expect(fireMessage(lit())).toEqual({ level: "info", text: "🔥 Fire 1 lit" });
    expect(fireMessage(lit({ smoke: "light" })).text).toBe("🔥 Fire 1 lit, smoke");
    expect(fireMessage(lit({ smoke: "heavy", showLevel: true, levelName: "Loft" })).text).toBe("🔥 Fire 1 lit, heavy smoke on Loft");
  });

  it("lit, but the sound failed", () => {
    expect(fireMessage(lit(), { level: "info", text: "▶ Fire (Effects)" })).toEqual({ level: "info", text: "🔥 Fire 1 lit" });
    expect(fireMessage(lit(), { noToken: true })).toEqual({ level: "warn", text: "🔥 Fire 1 lit. Sound not played: no voice bot token." });
    expect(fireMessage(lit(), { level: "error", text: "Voice bot not running" }).text).toBe("🔥 Fire 1 lit. Sound not played: Voice bot not running.");
    expect(fireMessage(lit(), { level: "error", text: "Not played: no such file" }).text).toBe("🔥 Fire 1 lit. Sound not played: no such file.");
  });

  it("already burning, put out, not burning", () => {
    expect(fireMessage({ already: "Fire 1" })).toEqual({ level: "info", text: "Already burning: Fire 1" });
    expect(fireMessage({ out: "Fire 1" })).toEqual({ level: "info", text: "Fire 1 put out" });
    expect(fireMessage({ out: "Fire 1" }, { level: "error", text: "Voice bot not running" }).text)
      .toBe("Fire 1 put out. Effects bot not stopped: Voice bot not running.");
    expect(fireMessage({ notBurning: "Fire 1" })).toEqual({ level: "info", text: "Not burning: Fire 1" });
  });

  it("refusals", () => {
    expect(fireMessage({ error: "wrong-scene", scene: "Test Barn" })).toEqual({ level: "warn", text: "Not on Test Barn" });
    expect(fireMessage({ error: "off-map", square: "999,3" }).text).toBe("Not lit: square 999,3 is off the map");
    expect(fireMessage({ error: "no-grid", scene: "W" }).text).toBe("Not lit: W has no square grid");
    expect(fireMessage({ error: "no-level", level: "Loft", scene: "W" }).text).toBe("Not lit: no level Loft on W");
    expect(fireMessage({ error: "no-template", setting: "smokeTileTemplate" }).text).toBe("Not lit: set Smoke tile template in Greymon Automation's settings");
    expect(fireMessage({ error: "bad-template", setting: "fireLightTemplate", type: "AmbientLight" }).text).toBe("Not lit: Fire light template names no light");
    expect(fireMessage({ error: "bad-square", squareText: "x" }).level).toBe("error");
    expect(fireMessage({ error: "failed", message: "boom" }).text).toBe("Fire not changed: boom");
  });

  it("put out all", () => {
    expect(putOutAllMessage({ count: 0 })).toEqual({ level: "info", text: "No fires burning" });
    expect(putOutAllMessage({ count: 1 }).text).toBe("1 fire put out");
    expect(putOutAllMessage({ count: 3 }).text).toBe("3 fires put out");
    expect(putOutAllMessage({ error: "wrong-scene", scene: "W" })).toEqual({ level: "warn", text: "Not on W" });
  });

  it("log record", () => {
    const rec = fireLog("fire", "Fire 1", { level: "info", text: "🔥 Fire 1 lit" }, 12.4, { action: "light", key: "1,1@g" });
    expect(rec).toEqual({
      event: "fire", level: "info", message: "🔥 Fire 1 lit",
      attributes: { kind: "fire", label: "Fire 1", outcome: "ok", durationMs: 12, action: "light", key: "1,1@g" },
    });
    expect(fireLog("put-out", "x", { level: "warn", text: "Not on W" }, 1).level).toBe("warning");
  });
});
