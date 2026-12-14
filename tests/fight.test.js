// Slice 23: the fight tags, as the sync writes them.
import { describe, expect, it } from "vitest";
import {
  START_COMBAT_PATTERN, SQUADS_PATTERN, alreadyRunningText, fightTooltip, isPageUuid, missingPageText,
  parseFightTag, wrongSceneText,
} from "../scripts/run-sheet/fight.js";

const UUID = "JournalEntry.Ab12Cd34Ef56Gh78.JournalEntryPage.Zz12Yy34Xx56Ww78";
const first = (pattern, text) => [...text.matchAll(pattern)][0];

describe("fight tags", () => {
  it("reads @Squads with and without a variant", () => {
    expect(parseFightTag("setup", first(SQUADS_PATTERN, `@Squads[Mill Yard|${UUID}]{Set up}`)))
      .toEqual({ kind: "setup", scene: "Mill Yard", page: UUID, variant: "", label: "Set up" });
    expect(parseFightTag("setup", first(SQUADS_PATTERN, `@Squads[Mill Yard|${UUID}|Roof]{Over the roof}`)))
      .toEqual({ kind: "setup", scene: "Mill Yard", page: UUID, variant: "Roof", label: "Over the roof" });
  });
  it("reads @StartCombat with and without a mix", () => {
    expect(parseFightTag("start", first(START_COMBAT_PATTERN, `@StartCombat[Mill Yard|${UUID}]{Go}`)))
      .toEqual({ kind: "start", scene: "Mill Yard", page: UUID, mix: "", label: "Go" });
    expect(parseFightTag("start", first(START_COMBAT_PATTERN, `@StartCombat[Mill Yard|${UUID}|Mill - Fire]{Go}`)).mix).toBe("Mill - Fire");
  });
  it("leaves the vault form and a fourth field alone", () => {
    expect(parseFightTag("setup", first(SQUADS_PATTERN, "@Squads[Mill Combat|Roof]{Set up}"))).toBeNull();
    expect(first(SQUADS_PATTERN, "@Squads[Mill Combat]{Set up}")).toBeUndefined();
    expect(first(SQUADS_PATTERN, `@Squads[A|${UUID}|B|C]{x}`)).toBeUndefined();
    expect(isPageUuid("JournalEntry.?.JournalEntryPage.?")).toBe(false);
  });
  it("gives tooltips and messages", () => {
    expect(fightTooltip({ kind: "setup", variant: "Roof" }, "Mill Combat")).toBe("Set up the fight: Mill Combat (Roof)");
    expect(fightTooltip({ kind: "setup", variant: "" }, null)).toBe("Set up the fight: combat page");
    expect(fightTooltip({ kind: "start", mix: "Mill - Fire" }, "Mill Combat")).toBe("Start the fight: Mill Combat, ambience Mill - Fire");
    expect(wrongSceneText("Mill Yard", "Old Barn")).toBe("This fight is on Mill Yard; you are viewing Old Barn.");
    expect(alreadyRunningText("Mill Combat", 3)).toBe("Mill Combat is already running, round 3.");
    expect(missingPageText("Start the fight")).toBe("Start the fight: the combat page is missing. Sync the scene note again.");
  });
});
