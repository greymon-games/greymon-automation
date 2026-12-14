// @vitest-environment happy-dom
// Slice 23: squad tags, placement variants and the fight link plans, all with made-up names.
import { describe, expect, it } from "vitest";
import {
  combatListText, fightCombat, npcTokenNames, hiddenSquads, olderCombatsHtml, parsePage, parseSquadLine, parseSquadTags,
  placementFor, placementVariant, planSetup, planStart,
} from "../../scripts/gm-tools/add-squads/logic.js";

const PAGE = { name: "The Mill", uuid: "JournalEntry.aaaaaaaaaaaaaaaa.JournalEntryPage.bbbbbbbbbbbbbbbb" };
const table = (rows) => `<table><tr><th>Alias</th><th>Actor</th><th>X</th><th>Y</th><th>Elevation</th><th>Level</th></tr>${rows}</table>`;
const row = (cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;

describe("parseSquadTags", () => {
  it("reads no braces as standard, not ambush", () => {
    expect(parseSquadTags(null)).toEqual({ discipline: "standard", ambush: false, problems: [] });
  });
  it("reads a discipline, ambush alone, and both in any order and case", () => {
    expect(parseSquadTags("elite")).toMatchObject({ discipline: "elite", ambush: false, problems: [] });
    expect(parseSquadTags("ambush")).toMatchObject({ discipline: "standard", ambush: true, problems: [] });
    expect(parseSquadTags(" Ambush , EXPENDABLE ")).toMatchObject({ discipline: "expendable", ambush: true, problems: [] });
  });
  it("refuses unknown tags, two disciplines, ambush twice and more than two tags", () => {
    expect(parseSquadTags("brave", "X").problems).toEqual(['Squad "X": unknown tag {brave}.']);
    expect(parseSquadTags("elite, fearless", "X").problems).toEqual(['Squad "X": two disciplines {elite} and {fearless}; give one.']);
    expect(parseSquadTags("ambush, ambush", "X").problems).toEqual(['Squad "X": ambush is written twice.']);
    expect(parseSquadTags("elite, ambush, fearless", "X").problems[0]).toContain("at most two tags");
  });
});

describe("parseSquadLine with two tags", () => {
  it("reads {expendable, ambush} and keeps the note", () => {
    const sq = parseSquadLine("Gate Crew = B1*, B4 {expendable, ambush} — outside the gate", "Enemies", PAGE);
    expect(sq).toMatchObject({ name: "Gate Crew", members: ["B1", "B4"], captain: "B1", discipline: "expendable", ambush: true, note: "outside the gate", problems: [] });
  });
  it("reads old lines as before", () => {
    expect(parseSquadLine("Line = K1*, K2 {expendable}", "Enemies", PAGE)).toMatchObject({ discipline: "expendable", ambush: false, problems: [] });
    expect(parseSquadLine("Archer = KA*", "Enemies", PAGE)).toMatchObject({ discipline: "standard", ambush: false, members: ["KA"], problems: [] });
  });
});

describe("placement variants", () => {
  const html = `<h2>Squads</h2><h2>PC Placement</h2>${table(row(["ANA", "Ana Brook", "100", "200", "", "Ground"]) + row(["BO", "Bo Stone", "x", "1", "", ""]))}
    <h2>PC Placement: Roof</h2>${table(row(["ANA", "Ana Brook", "300", "400", "", "Roof"]))}
    <h2>PC Placement: Cellar</h2>${table(row(["BO", "Bo Stone", "?", "1", "", ""]))}`;
  const p = parsePage(html, PAGE);
  it("names headings", () => {
    expect(placementVariant("PC Placement")).toBe("");
    expect(placementVariant("PC Placement: Roof")).toBe("Roof");
    expect(placementVariant("pc placement:  Back Door ")).toBe("Back Door");
    expect(placementVariant("Placement")).toBeNull();
  });
  it("keeps the default table in placement and its problems in errors, as before", () => {
    expect(p.placement.map((r) => r.x)).toEqual([100]);
    expect(p.errors).toEqual(["PC Placement row is incomplete: BO | Bo Stone | x | 1 |  | "]);
    expect(Object.keys(p.placements)).toEqual(["", "Roof", "Cellar"]);
  });
  it("gives the default table without a variant", () => {
    const c = placementFor(p, "");
    expect(c.rows.map((r) => r.x)).toEqual([100]);
    expect(c.errors).toHaveLength(1);
    expect(c.otherErrors).toEqual([]);
  });
  it("gives a variant's table (any case) without the default table's problems", () => {
    const c = placementFor(p, "roof");
    expect(c.rows).toEqual([{ alias: "ANA", actor: "Ana Brook", x: 300, y: 400, elevation: 0, level: "Roof" }]);
    expect([...c.otherErrors, ...c.errors]).toEqual([]);
  });
  it("reports a variant's own broken rows", () => {
    expect(placementFor(p, "Cellar").errors).toEqual(["PC Placement: Cellar row is incomplete: BO | Bo Stone | ? | 1 |  | "]);
  });
  it("names the variants found for an unknown one", () => {
    expect(placementFor(p, "Rooftop").errors).toEqual(['No PC Placement: Rooftop on "The Mill"; found: Roof, Cellar.']);
    expect(placementFor(parsePage("<h2>Squads</h2>", PAGE), "Roof").errors[0]).toContain("found: none");
  });
});

describe("planSetup", () => {
  const link = { scene: "Mill Yard", page: PAGE.uuid };
  const viewed = { id: "s1", name: "Mill Yard" };
  const combats = [
    { id: "c1", sceneId: "s2", sceneName: "Old Barn", started: true, round: 3, combatants: 5, pages: [] },
    { id: "c2", sceneId: "s1", sceneName: "Mill Yard", started: false, round: 0, combatants: 0, pages: ["other"] },
  ];
  it("refuses with no scene or the wrong scene", () => {
    expect(planSetup({ link, viewed: null, combats, hasStartingPoint: false })).toEqual({ action: "noScene" });
    expect(planSetup({ link, viewed: { id: "s2", name: "Old Barn" }, combats, hasStartingPoint: false }))
      .toEqual({ action: "wrongScene", want: "Mill Yard", viewing: "Old Barn" });
  });
  it("builds, listing every combat as older and saving a starting point only when none", () => {
    const p = planSetup({ link, viewed, combats, hasStartingPoint: false });
    expect(p.action).toBe("build");
    expect(p.older.map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(p.saveStartingPoint).toBe(true);
    expect(planSetup({ link, viewed, combats: [], hasStartingPoint: true })).toEqual({ action: "build", older: [], saveStartingPoint: false });
  });
  it("opens the dialog for the newest combat built from this page on this scene", () => {
    const mine = [...combats,
      { id: "c3", sceneId: "s1", pages: [PAGE.uuid] },
      { id: "c4", sceneId: "s2", pages: [PAGE.uuid] },
      { id: "c5", sceneId: "s1", pages: ["x", PAGE.uuid] }];
    expect(planSetup({ link, viewed, combats: mine, hasStartingPoint: true })).toEqual({ action: "dialog", combatId: "c5" });
    expect(fightCombat(mine, "s9", PAGE.uuid)).toBeNull();
  });
});

describe("older combats text", () => {
  const older = [
    { sceneName: "Old Barn", started: true, round: 3, combatants: 5 },
    { sceneName: null, started: false, round: 0, combatants: 1 },
  ];
  it("lists each with scene, state and size, and says ending deletes", () => {
    const html = olderCombatsHtml(older);
    expect(html).toContain("These 2 combats are");
    expect(html).toContain("<li>Old Barn: round 3, 5 combatants</li>");
    expect(html).toContain("<li>no scene: not started, 1 combatant</li>");
    expect(html).toContain("Ending deletes a combat");
    expect(olderCombatsHtml([{ sceneName: "<b>", started: false, combatants: 0 }])).toContain("&lt;b&gt;");
  });
  it("gives a short list for the report", () => {
    expect(combatListText(older)).toBe("Old Barn (round 3), no scene (not started)");
  });
});

describe("planStart", () => {
  const squads = [
    { name: "Line", reserve: false, ambush: false },
    { name: "Gate Crew", reserve: false, ambush: true },
    { name: "Late", reserve: true, ambush: false },
    { name: "Shown", reserve: false, ambush: false },
  ];
  const groups = [
    { id: "g1", name: "Line", hidden: true },
    { id: "g2", name: "Gate Crew", hidden: true },
    { id: "g3", name: "Party", hidden: false },
    { id: "g4", name: "Late", hidden: true },
    { id: "g5", name: "Shown", hidden: false },
  ];
  const members = [
    { id: "m1", groupId: "g1", rolled: false, tokenHidden: true },
    { id: "m2", groupId: "g2", rolled: false, tokenHidden: true },
    { id: "m3", groupId: "g3", rolled: false, tokenHidden: false },
    { id: "m4", groupId: "g4", rolled: true, tokenHidden: true },
    { id: "m5", groupId: "g5", rolled: true, tokenHidden: false },
    { id: "m6", groupId: null, rolled: false, tokenHidden: false },
    { id: "m7", groupId: null, rolled: true, tokenHidden: false },
  ];
  it("reveals starting squads but not ambush, reserves, the party or squads already shown", () => {
    expect(planStart({ squads, groups, members })).toEqual({
      reveal: ["g1"], roll: ["g1", "g2", "g3"], rollUngrouped: ["m6"], keptHidden: ["Gate Crew"],
    });
  });
  it("reveals a squad whose group is shown but a token is hidden", () => {
    const m = members.map((x) => (x.id === "m5" ? { ...x, tokenHidden: true } : x));
    expect(planStart({ squads, groups, members: m }).reveal).toEqual(["g1", "g5"]);
  });
});

describe("hiddenSquads", () => {
  it("offers hidden groups and groups whose tokens are all hidden, never empty ones", () => {
    const groups = [{ id: "a", name: "A", hidden: true }, { id: "b", name: "B", hidden: false }, { id: "c", name: "C", hidden: false }, { id: "d", name: "D", hidden: true }];
    const members = [
      { groupId: "a", tokenHidden: false }, { groupId: "b", tokenHidden: true }, { groupId: "b", tokenHidden: true },
      { groupId: "c", tokenHidden: true }, { groupId: "c", tokenHidden: false },
    ];
    expect(hiddenSquads(groups, members).map((g) => g.id)).toEqual(["a", "b"]);
  });
});

describe("npcTokenNames", () => {
  it("gives each monster or ally token name as written and without its note", () => {
    expect([...npcTokenNames({ V: "Hal (Mill Owner)", B1: "Guard (1)", X: "Tess" })])
      .toEqual(["Hal (Mill Owner)", "Hal", "Guard (1)", "Guard", "Tess"]);
  });
});
