// Player Battle Countdown: the card text and the end sound setting.
import { describe, expect, it } from "vitest";
import { countdownCard, parseSoundSetting } from "../../scripts/gm-tools/player-battle-countdown/logic.js";

describe("countdownCard", () => {
  it("is the same card text as before", () => {
    expect(countdownCard("Countdown started!", 30)).toBe("<b>Countdown started!</b><br>Time remaining: 30s");
    expect(countdownCard("Countdown started!", 0)).toBe("<b>Countdown started!</b><br>Time remaining: 0s");
  });
});

describe("parseSoundSetting", () => {
  it("reads a vault path under Assets/audio, trimmed", () => {
    expect(parseSoundSetting(" Assets/audio/Shared/SFX/Gong.mp3 ")).toEqual({ path: "Assets/audio/Shared/SFX/Gong.mp3" });
  });
  it("is null when empty (no sound)", () => {
    expect(parseSoundSetting("")).toBeNull();
    expect(parseSoundSetting("   ")).toBeNull();
    expect(parseSoundSetting(undefined)).toBeNull();
  });
  it("refuses the old Soundboard|Sound form and anything outside Assets/audio, naming the setting", () => {
    for (const bad of ["Combat|Sword Clash", "Sword Clash", "Assets/audio", "Assets/images/x.png",
      "/Users/gm/x.mp3", "Assets/audio/../x.mp3", "Assets/audio//x.mp3", "Assets/audio/SFX|Gong"]) {
      expect(() => parseSoundSetting(bad)).toThrow("Countdown end sound must be a vault path under Assets/audio");
    }
  });
});
