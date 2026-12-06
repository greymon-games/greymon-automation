// Preload Scenes: picking scenes from Claude's list, the dialog's folder groups and the messages.
import { describe, expect, it } from "vitest";
import {
  dialogHtml, goToScenes, groupByFolder, nextPageUuids, nextPlanMessage, pagesForScene, pickScenes, planNext, preloadSummary, shouldShow, startMessage,
} from "../../scripts/gm-tools/preload-scenes/logic.js";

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

// ---- Next scenes ---------------------------------------------------------------------------
// Page HTML in the shape the sync writes (greymon-sync tests/golden, rules 2, 4 and 9).

const U = (j, p) => `JournalEntry.${j.padEnd(16, "0")}.JournalEntryPage.${p.padEnd(16, "0")}`;
const ROAD = U("Jrn9Chapter", "PgRoad");
const GATE = U("JrnPlaces", "PgGate");
const CAMP = U("JrnPlaces", "PgCamp");
const YARD = U("Jrn9Chapter", "PgYard");

const yardHtml = `<p>@GoTo[Old Mill|Mill - Night]{Go to the mill} · @GoTo[Bridge|]{Fight}</p>
<p>See also @UUID[${CAMP}]{the camp} in the prose.</p>
<aside class="greymon-options"><p><strong>What now?</strong></p><ul><li>@UUID[${ROAD}]{Chase them} if they run</li><li>@UUID[${GATE}]{Gatehouse}</li></ul></aside>
<p>Inline <code>@UUID[${CAMP}]{x} @GoTo[Camp|]{y}</code> stays code.</p>
<h2>Next</h2><ul><li>@UUID[${ROAD}]{Ride on}</li><li>@UUID[${GATE}]{Gatehouse}</li><li>@UUID[${YARD}]{Stay}</li></ul>
`;
const pages = {
  [ROAD]: { uuid: ROAD, name: "Act 2 - The Road", html: "<p>@GoTo[Market Square|Road - Day]{Go} and later @GoTo[Bridge|Bridge]{Cross}</p>" },
  [GATE]: { uuid: GATE, name: "Gatehouse", html: "<p>Talk to the guard. No scene button.</p>" },
  [YARD]: { uuid: YARD, name: "Act 1 - The Yard", html: yardHtml },
};
const pageOf = (uuid) => pages[uuid] ?? null;

describe("nextPageUuids", () => {
  it("takes option blocks and the Next section, in page order, each once", () => {
    expect(nextPageUuids(yardHtml)).toEqual([ROAD, GATE, YARD]);
  });
  it("ignores page links in the prose and in code", () => {
    expect(nextPageUuids(yardHtml)).not.toContain(CAMP);
  });
  it("is empty for a page with no options", () => {
    expect(nextPageUuids("<p>@UUID[" + ROAD + "]{Road}</p>")).toEqual([]);
    expect(nextPageUuids(undefined)).toEqual([]);
  });
});

describe("goToScenes", () => {
  it("reads every @GoTo form, each scene once, not from code", () => {
    expect(goToScenes(yardHtml)).toEqual(["Old Mill", "Bridge"]);
    expect(goToScenes("@GoTo[Camp]{Go} @GoTo[Camp|Camp - Day]{Again}")).toEqual(["Camp"]);
  });
});

describe("pagesForScene", () => {
  it("finds the pages with a button for the scene", () => {
    expect(pagesForScene(Object.values(pages), "Bridge").map((p) => p.name)).toEqual(["Act 2 - The Road", "Act 1 - The Yard"]);
    expect(pagesForScene(Object.values(pages), "Nowhere")).toEqual([]);
  });
});

describe("planNext", () => {
  const source = pages[YARD];
  it("preloads the scenes of each option page, skips the page itself and the current scene", () => {
    const plan = planNext([source], pageOf, scenes, "s2");
    expect(plan.options).toEqual(["Act 2 - The Road", "Gatehouse"]);
    expect(plan.picked.map((s) => s.name)).toEqual(["Market Square", "Bridge"]);
    expect(plan.noScene).toEqual(["Gatehouse"]);
    expect(plan.skippedActive).toBe(false);
  });
  it("does not preload the scene the players are on", () => {
    const plan = planNext([source], pageOf, scenes, "s1");
    expect(plan.picked.map((s) => s.name)).toEqual(["Bridge"]);
    expect(plan.skippedActive).toBe(true);
  });
  it("reports missing pages and scenes not in the world", () => {
    const lost = U("Gone", "Gone");
    const odd = { uuid: "x", name: "Odd", html: `<h2>Next</h2><ul><li>@UUID[${lost}]{Lost}</li><li>@UUID[${CAMP}]{Camp}</li></ul>` };
    const withCamp = { ...pages, [CAMP]: { uuid: CAMP, name: "Camp", html: "@GoTo[Far Away|]{Go}" } };
    const plan = planNext([odd], (u) => withCamp[u] ?? null, scenes, null);
    expect(plan.missingPages).toEqual([lost]);
    expect(plan.missingScenes).toEqual(["Far Away"]);
    expect(plan.picked).toEqual([]);
  });
  it("joins several source pages", () => {
    const other = { uuid: "o", name: "Other", html: `<h2>Next</h2><ul><li>@UUID[${YARD}]{Yard}</li></ul>` };
    const plan = planNext([source, other], pageOf, scenes, null);
    expect(plan.options).toEqual(["Act 2 - The Road", "Gatehouse"]);
  });
});

describe("nextPlanMessage", () => {
  it("says what it found", () => {
    const plan = planNext([pages[YARD]], pageOf, scenes, "s1");
    expect(nextPlanMessage(["Act 1 - The Yard"], plan)).toEqual({
      level: "info",
      text: "Preload Scenes: 2 option(s) on Act 1 - The Yard; no scene button on Gatehouse; the current scene is already loaded.",
    });
  });
  it("warns when there are no options", () => {
    const plan = planNext([pages[ROAD]], pageOf, scenes, null);
    expect(nextPlanMessage(["Act 2 - The Road"], plan)).toEqual({ level: "warn", text: "Preload Scenes: Act 2 - The Road has no options to preload." });
  });
  it("warns about missing pages and scenes", () => {
    const plan = { options: ["A"], noScene: [], missingPages: ["u"], missingScenes: ["Far Away"], skippedActive: false, picked: [] };
    expect(nextPlanMessage(["P"], plan)).toEqual({
      level: "warn",
      text: "Preload Scenes: 1 option(s) on P; 1 option link(s) to a missing page; scene(s) not in this world: Far Away; nothing new to preload.",
    });
  });
});

describe("dialogHtml ticks", () => {
  it("ticks the scenes asked for", () => {
    const html = dialogHtml(groupByFolder(scenes), new Set(["s3"]));
    expect(html).toContain('value="s3" checked>');
    expect(html).not.toContain('value="s1" checked');
  });
});

describe("shouldShow", () => {
  const plan = { options: ["A"], missingPages: [] };
  it("always shows when not quiet", () => {
    expect(shouldShow({ level: "info" }, plan, false)).toBe(true);
  });
  it("after a scene button, shows only problems", () => {
    expect(shouldShow({ level: "info" }, plan, true)).toBe(false);
    expect(shouldShow({ level: "warn" }, plan, true)).toBe(true);
  });
  it("after a scene button, says nothing for a page without options", () => {
    expect(shouldShow({ level: "warn" }, { options: [], missingPages: [] }, true)).toBe(false);
  });
});
