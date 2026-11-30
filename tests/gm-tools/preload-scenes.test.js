// Preload Scenes: picking scenes from Claude's list, the dialog's folder groups and the messages.
import { describe, expect, it } from "vitest";
import { dialogHtml, groupByFolder, pickScenes, preloadSummary, startMessage } from "../../scripts/gm-tools/preload-scenes/logic.js";

const scenes = [
  { id: "s1", name: "Market Square", sort: 200, active: false, folderPath: "Town" },
  { id: "s2", name: "Old Mill", sort: 100, active: true, folderPath: "Town" },
  { id: "s3", name: "Bridge", sort: 100, active: false, folderPath: "Roads / North" },
  { id: "s4", name: "Camp", sort: 100, active: false, folderPath: "(No folder)" },
  { id: "s5", name: "Alley", sort: 200, active: false, folderPath: "Town" },
];

describe("pickScenes", () => {
  it("finds scenes by ID or by name, in the order asked", () => {
    const { picked, missing } = pickScenes(["Bridge", "s1"], scenes);
    expect(picked.map((s) => s.id)).toEqual(["s3", "s1"]);
    expect(missing).toEqual([]);
  });
  it("lists names it can't find", () => {
    expect(pickScenes(["Nowhere", "Camp", "s9"], scenes)).toEqual({ picked: [scenes[3]], missing: ["Nowhere", "s9"] });
  });
  it("prefers an ID over a scene named the same", () => {
    const tricky = [...scenes, { id: "x", name: "s2", sort: 0, active: false, folderPath: "Town" }];
    expect(pickScenes(["s2"], tricky).picked[0].name).toBe("Old Mill");
  });
  it("returns nothing for an empty list", () => {
    expect(pickScenes([], scenes)).toEqual({ picked: [], missing: [] });
  });
});

describe("groupByFolder", () => {
  it("groups by folder path, folders sorted by name, scenes by sort then name", () => {
    const groups = groupByFolder(scenes);
    expect(groups.map(([folder]) => folder)).toEqual(["(No folder)", "Roads / North", "Town"]);
    expect(groups[2][1].map((s) => s.name)).toEqual(["Old Mill", "Alley", "Market Square"]);
  });
});

describe("dialogHtml", () => {
  it("has one checkbox per scene and marks the active one", () => {
    const html = dialogHtml(groupByFolder(scenes));
    expect(html.match(/type="checkbox"/g)).toHaveLength(5);
    expect(html).toContain(`value="s2"> Old Mill <em>(active)</em>`);
    expect(html).toContain("<legend>Roads / North</legend>");
  });
  it("escapes scene and folder names", () => {
    const html = dialogHtml(groupByFolder([{ id: "a", name: "<b>Hall</b>", sort: 0, active: false, folderPath: "A & B" }]));
    expect(html).toContain("&lt;b&gt;Hall&lt;/b&gt;");
    expect(html).toContain("<legend>A &amp; B</legend>");
  });
});

describe("startMessage", () => {
  it("names the connected players", () => {
    expect(startMessage(2, ["Ana", "Bo"])).toBe("Preloading 2 scene(s) for Ana, Bo…");
  });
  it("says when nobody else is connected", () => {
    expect(startMessage(1, [])).toBe("Preloading 1 scene(s) for no other connected users…");
  });
});

describe("preloadSummary", () => {
  it("reports success as info", () => {
    expect(preloadSummary([{ name: "A", ok: true }, { name: "B", ok: true }], "1.5"))
      .toEqual({ level: "info", text: "Preload Scenes: 2 of 2 done in 1.5s on this client." });
  });
  it("reports failures as a warning", () => {
    expect(preloadSummary([{ name: "A", ok: true }, { name: "B", ok: false, error: "x" }], "0.4"))
      .toEqual({ level: "warn", text: "Preload Scenes: 1 of 2 done in 0.4s on this client; failed: B." });
  });
});
