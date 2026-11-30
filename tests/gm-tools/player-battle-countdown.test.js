// Player Battle Countdown: the card text and the Kenku sound setting.
import { describe, expect, it } from "vitest";
import { countdownCard, parseSoundSetting } from "../../scripts/gm-tools/player-battle-countdown/logic.js";

describe("countdownCard", () => {
  it("is the same card text as before", () => {
    expect(countdownCard("Countdown started!", 30)).toBe("<b>Countdown started!</b><br>Time remaining: 30s");
    expect(countdownCard("Countdown started!", 0)).toBe("<b>Countdown started!</b><br>Time remaining: 0s");
  });
});

describe("parseSoundSetting", () => {
  it("reads Soundboard|Sound, trimmed", () => {
    expect(parseSoundSetting(" Combat | Sword Clash ")).toEqual({ soundboard: "Combat", sound: "Sword Clash" });
  });
  it("is null when empty (no sound)", () => {
    expect(parseSoundSetting("")).toBeNull();
    expect(parseSoundSetting("   ")).toBeNull();
    expect(parseSoundSetting(undefined)).toBeNull();
  });
  it("names the setting when it is malformed", () => {
    for (const bad of ["Sword Clash", "|Sword", "Combat|", "a|b|c"]) {
      expect(() => parseSoundSetting(bad)).toThrow("Countdown end sound must be written Soundboard|Sound");
    }
  });
});
