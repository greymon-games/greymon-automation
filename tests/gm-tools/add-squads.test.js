// @vitest-environment happy-dom
// Add Squads to Combat: reading a combat page and planning squads, all with made-up names.
import { describe, expect, it } from "vitest";
import {
  choosePcTokens,
  extraPcSummary,
  findLevel,
  isCombatPageHtml,
  offeredSquads,
  orphanSummary,
  parsePage,
  parseSquadLine,
  planPartyMoves,
  resolveSquad,
  validatePartyGroups,
  validatePlacement,
} from "../../scripts/gm-tools/add-squads/logic.js";

const PAGE = { name: "The Mill", uuid: "JournalEntry.j.JournalEntryPage.p" };
const HTML = `
<h1>The Mill</h1>
<h2>Aliases</h2>
<h3>PCs</h3>
<p>ANA = Ana Brook<br>BO = Bo Stone</p>
<h3>Monsters</h3>
<p>G1 = Gate Guard (1)<br>G2 = Gate Guard 2<br>G3 = Gate Guard 3<br>A1 = Archer</p>
<h3>Allies</h3>
<p>LG1 = Mill Guard</p>
<h2>PC Placement</h2>
<table><tr><th>Alias</th><th>Actor</th><th>X</th><th>Y</th><th>Elevation</th><th>Level</th></tr>
<tr><td>ANA</td><td>Ana Brook</td><td>100</td><td>200</td><td></td><td>Upper</td></tr>
<tr><td>BO</td><td>Bo Stone</td><td>x</td><td>200</td><td>5</td><td></td></tr></table>
<h2>Squads</h2>
<h3>Enemies</h3>
<p>Gate Guards = G1*, G2, G3 {elite}</p>
<p>ANA, BO = ANA, BO</p>
<h3>Allies</h3>
<p>Mill Watch = LG1*</p>
<h3>Enemy Reserves</h3>
<p>Tower Archers = A1* {standard} — arrives: when the bell rings</p>
<h3>Arriving mid-combat</h3>
<p>Late Guards = G3*</p>
<h3>Party groups</h3>
<p>Rear Guard = BO*</p>
`;

describe("isCombatPageHtml", () => {
  it("needs a Squads heading", () => {
    expect(isCombatPageHtml(HTML)).toBe(true);
    expect(isCombatPageHtml("<h2>Notes</h2>")).toBe(false);
    expect(isCombatPageHtml(null)).toBe(false);
  });
});

describe("parseSquadLine", () => {
  it("reads name, members, captain, tag and note", () => {
    const sq = parseSquadLine("Tower Archers = A1*, A2 {elite} — arrives: at dusk", "Enemy Reserves", PAGE);
    expect(sq).toMatchObject({
      name: "Tower Archers", heading: "Enemy Reserves", reserve: true, ally: false,
      members: ["A1", "A2"], captain: "A1", discipline: "elite", note: "arrives: at dusk", problems: [],
    });
  });
  it("defaults to standard and flags an unknown tag", () => {
    expect(parseSquadLine("X = A*", "Enemies", PAGE).discipline).toBe("standard");
    expect(parseSquadLine("X = A* {brave}", "Enemies", PAGE).problems).toEqual(['Squad "X": unknown tag {brave}.']);
  });
  it("needs exactly one captain who is a member", () => {
    expect(parseSquadLine("X = A, B", "Allies", PAGE).problems).toEqual(['Squad "X" must mark exactly one captain with *.']);
    expect(parseSquadLine("X = A*, B*", "Allies", PAGE).problems[0]).toContain("exactly one captain");
  });
  it("marks allied squads", () => {
    expect(parseSquadLine("X = A*", "Allied Reserves", PAGE)).toMatchObject({ ally: true, reserve: true });
  });
  it("ignores lines that aren't squads", () => {
    expect(parseSquadLine("Just some prose.", "Enemies", PAGE)).toBeNull();
  });
});

describe("parsePage", () => {
  const p = parsePage(HTML, PAGE);
  it("reads the PC roster and the NPC aliases", () => {
    expect(p.pcRoster).toEqual({ ANA: "Ana Brook", BO: "Bo Stone" });
    expect(p.npcAliases).toMatchObject({ G1: "Gate Guard (1)", LG1: "Mill Guard", A1: "Archer" });
  });
  it("reads squads under every heading, the old one as a reserve, and drops all-PC lines", () => {
    expect(p.squads.map((s) => [s.name, s.heading, s.reserve])).toEqual([
      ["Gate Guards", "Enemies", false],
      ["Mill Watch", "Allies", false],
      ["Tower Archers", "Enemy Reserves", true],
      ["Late Guards", "Arriving mid-combat", true],
    ]);
    expect(p.squads[0].page).toBe(PAGE);
  });
  it("reads party groups, dropping captain marks", () => {
    expect(p.partyGroups).toEqual([{ name: "Rear Guard", aliases: ["BO"] }]);
  });
  it("reads PC Placement rows and reports incomplete ones", () => {
    expect(p.placement).toEqual([{ alias: "ANA", actor: "Ana Brook", x: 100, y: 200, elevation: 0, level: "Upper" }]);
    expect(p.errors).toEqual(["PC Placement row is incomplete: BO | Bo Stone | x | 200 | 5 | "]);
  });
  it("works without Elevation and Level columns", () => {
    const q = parsePage(`<h2>PC Placement</h2><table><tr><th>Alias</th><th>Actor</th><th>X</th><th>Y</th></tr><tr><td>A</td><td>Ana</td><td>1</td><td>2</td></tr></table>`, PAGE);
    expect(q.placement).toEqual([{ alias: "A", actor: "Ana", x: 1, y: 2, elevation: 0, level: "" }]);
  });
});

describe("resolveSquad", () => {
  const tok = (id, name) => ({ id, name });
  const byName = new Map([
    ["Gate Guard", [tok("t1", "Gate Guard")]],
    ["Gate Guard 2", [tok("t2", "Gate Guard 2")]],
    ["Gate Guard 3", [tok("t3", "Gate Guard 3"), tok("t4", "Gate Guard 3")]],
  ]);
  it("finds tokens by alias, falling back to the name without a (…) suffix", () => {
    const sq = parseSquadLine("Pair = G1*, G2", "Enemies", PAGE);
    resolveSquad(sq, { G1: "Gate Guard (1)", G2: "Gate Guard 2" }, byName);
    expect(sq.tokens.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(sq.captainToken.id).toBe("t1");
    expect(sq.problems).toEqual([]);
  });
  it("reports unknown aliases, missing tokens and duplicate names", () => {
    const sq = parseSquadLine("Odd = G3*, G9, G5", "Enemies", PAGE);
    resolveSquad(sq, { G3: "Gate Guard 3", G5: "Nobody" }, byName);
    expect(sq.problems).toEqual([
      'G3: 2 tokens on this scene are named "Gate Guard 3".',
      'G9 is not in the Monsters or Allies list of "The Mill".',
      'G5: no token named "Nobody" on this scene.',
    ]);
    expect(sq.captainToken).toBeNull();
  });
});

describe("findLevel", () => {
  const levels = [{ id: "l1", name: "Ground" }, { id: "l2", name: "Upper Floor" }];
  it("matches exactly first, then by prefix, ignoring case", () => {
    expect(findLevel(levels, "ground").id).toBe("l1");
    expect(findLevel(levels, " upper ").id).toBe("l2");
    expect(findLevel(levels, "Roof")).toBeNull();
  });
});

describe("validatePlacement", () => {
  const actors = { "Ana Brook": { id: "a1" }, "Bo Stone": { id: "a2" } };
  const levels = [{ id: "l2", name: "Upper" }];
  const ctx = (onScene) => ({
    rosterNames: new Set(["Ana Brook", "Bo Stone"]),
    actorByName: (n) => actors[n] ?? null,
    onScene: (a) => onScene.includes(a.id),
    levels,
  });
  it("places PCs not on the scene, with their level", () => {
    const { toPlace, errors } = validatePlacement([{ actor: "Ana Brook", level: "upper" }, { actor: "Bo Stone", level: "" }], ctx(["a2"]));
    expect(errors).toEqual([]);
    expect(toPlace.map((p) => [p.actor.id, p.levelId])).toEqual([["a1", "l2"]]);
  });
  it("reports actors not in the roster or missing, and unknown levels", () => {
    const { errors } = validatePlacement([{ actor: "Cy", level: "" }, { actor: "Ana Brook", level: "Roof" }], ctx([]));
    expect(errors).toEqual([
      "PC Placement: Cy is not in the PC roster.",
      'PC Placement: no actor named "Cy".',
      'PC Placement: no level named "Roof" on this scene (levels found: "Upper").',
    ]);
  });
});

describe("validatePartyGroups", () => {
  const ctx = {
    partyName: "Party",
    pcRoster: { ANA: "Ana Brook", BO: "Bo Stone" },
    squadNames: new Set(["Gate Guards"]),
    actorByName: (n) => ({ "Ana Brook": { id: "a1" }, "Bo Stone": { id: "a2" } })[n] ?? null,
    onScene: (a) => a.id === "a1",
  };
  it("collects actors and reports every kind of problem", () => {
    const groups = [
      { name: "Party", aliases: ["ANA"] },
      { name: "Gate Guards", aliases: [] },
      { name: "Scouts", aliases: ["ANA", "ZED", "BO"] },
      { name: "Others", aliases: ["ANA"] },
    ];
    const errors = validatePartyGroups(groups, ctx);
    expect(errors).toEqual([
      'Party group "Party": use another name; "Party" is the whole party.',
      'Party group "Gate Guards" has the same name as an enemy or allied squad.',
      'Party group "Gate Guards" lists no PCs.',
      "ANA is in two party groups (Party and Scouts).",
      'Party group "Scouts": ZED is not in the PC roster.',
      'Party group "Scouts": Bo Stone has no token on this scene.',
      "ANA is in two party groups (Party and Others).",
    ]);
    expect(groups[0].actors.map((a) => a.id)).toEqual(["a1"]);
  });
});

describe("choosePcTokens", () => {
  it("keeps one token per PC actor: in a squad, else in the combat, else the first", () => {
    const tokens = [
      { id: "x1", key: "a1", isPC: true }, { id: "x2", key: "a1", isPC: true },
      { id: "y1", key: "a2", isPC: true }, { id: "y2", key: "a2", isPC: true },
      { id: "z1", key: "a3", isPC: true }, { id: "z2", key: "a3", isPC: true },
      { id: "m1", key: "m", isPC: false },
    ];
    const { keep, extra } = choosePcTokens(tokens, new Set(["x2"]), new Set(["y2"]));
    expect(keep.map((t) => t.id)).toEqual(["x2", "y2", "z1"]);
    expect(extra.map((t) => t.id)).toEqual(["x1", "y1", "z2"]);
  });
});

describe("offeredSquads", () => {
  it("offers squads not in the combat, reserves first, each name once", () => {
    const a = parsePage(HTML, PAGE);
    const b = parsePage(`<h2>Squads</h2><h3>Enemies</h3><p>Tower Archers = A1*</p><p>New Foes = N1*</p>`, { name: "Other", uuid: "u2" });
    const offered = offeredSquads([a, b], (name) => name === "Gate Guards");
    expect(offered.map((s) => s.name)).toEqual(["Tower Archers", "Late Guards", "Mill Watch", "New Foes"]);
    expect(offered[0].npcAliases).toBe(a.npcAliases);
  });
});

describe("planPartyMoves", () => {
  const columns = [
    { id: "p", name: "Party", isNew: false },
    { id: "s", name: "Scouts", isNew: false },
    { id: null, name: "", isNew: true },
    { id: null, name: "", isNew: true },
  ];
  const base = { columns, partyName: "Party", takenNames: new Set(["Party", "Scouts", "Gate Guards"]), partySquadNames: new Set(["Party", "Scouts"]) };
  const pcs = [{ token: { id: "t1" }, current: 0 }, { token: { id: "t2" }, current: 1 }, { token: { id: "t3" }, current: -1 }];

  it("moves only PCs whose pick changed, and not those left out of the combat", () => {
    const { moves, errors } = planPartyMoves({ ...base, pcs, picks: [0, 0, -1], names: ["Party", "Scouts", "", ""] });
    expect(errors).toEqual([]);
    expect(moves).toEqual([{ token: { id: "t2" }, col: 0 }]);
  });
  it("needs a name for a used new column, not Party, not twice, not an enemy squad's", () => {
    expect(planPartyMoves({ ...base, pcs, picks: [2, 1, -1], names: ["Party", "Scouts", "", ""] }).errors)
      .toEqual(["A PC is in a new squad column with no name. Give the column a name."]);
    expect(planPartyMoves({ ...base, pcs, picks: [2, 1, -1], names: ["Party", "Scouts", "Party", ""] }).errors[0]).toContain("is the whole party");
    expect(planPartyMoves({ ...base, pcs, picks: [2, 3, -1], names: ["Party", "Scouts", "Van", "Van"] }).errors)
      .toEqual(['Two new squad columns are both named "Van".']);
    expect(planPartyMoves({ ...base, pcs, picks: [2, 1, -1], names: ["Party", "Scouts", "Gate Guards", ""] }).errors)
      .toEqual(['"Gate Guards" is already the name of an enemy or allied squad.']);
  });
  it("lets a new column reuse a party squad's name", () => {
    expect(planPartyMoves({ ...base, pcs, picks: [2, 1, -1], names: ["Party", "Scouts", "Scouts", ""] }).errors).toEqual([]);
  });
});

describe("summaries", () => {
  it("counts orphaned combatants by name and squad", () => {
    expect(orphanSummary([{ name: "Wolf", group: "Pack" }, { name: "Wolf", group: "Pack" }, { name: "Bo", group: "no squad" }]))
      .toBe("2 × Wolf (Pack), Bo (no squad)");
  });
  it("counts extra PC tokens per actor", () => {
    expect(extraPcSummary(["Ana", "Ana", "Bo"])).toBe("2 extra Ana tokens, 1 extra Bo token");
  });
});
