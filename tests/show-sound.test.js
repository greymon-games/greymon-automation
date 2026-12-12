// Slice 16: a show link with a sound. @Show takes an optional third field, a vault path as @Play
// takes; the old forms are unchanged. One message tells the GM about the image and the sound.
import { describe, expect, it } from "vitest";
import {
  SHOW_PATTERN,
  actionMessage,
  parseShow,
  showSoundMessage,
  showSoundTooltip,
  soundName,
} from "../scripts/run-sheet/logic.js";

const url = "//example.com/assets/handout/old%20cottage.webp";
const sfx = "Assets/audio/SFX/Drone (Loop).ogg";
const all = (text) => [...text.matchAll(SHOW_PATTERN)].map(parseShow);
const one = (text) => {
  const found = all(text);
  expect(found).toHaveLength(1);
  return found[0];
};

describe("parseShow: old forms unchanged", () => {
  it("image only", () => {
    expect(one(`@Show[${url}]{Show the cottage}`))
      .toEqual({ src: url, title: null, sound: null, label: "Show the cottage" });
  });

  it("image and player title", () => {
    expect(one(`@Show[${url}|The old cottage]{Show the cottage}`))
      .toEqual({ src: url, title: "The old cottage", sound: null, label: "Show the cottage" });
  });

  it("a blank title is none, with or without a sound field", () => {
    expect(one(`@Show[${url}| ]{Show}`)).toMatchObject({ title: null, sound: null });
    expect(one(`@Show[${url}||]{Show}`)).toMatchObject({ title: null, sound: null });
    expect(one(`@Show[${url}| | ]{Show}`)).toMatchObject({ title: null, sound: null });
  });
});

describe("parseShow: with a sound", () => {
  it("title and sound", () => {
    expect(one(`@Show[${url}|The old cottage|${sfx}]{Vision}`))
      .toEqual({ src: url, title: "The old cottage", sound: sfx, label: "Vision" });
  });

  it("sound and no title", () => {
    expect(one(`@Show[${url}||${sfx}]{Vision}`))
      .toEqual({ src: url, title: null, sound: sfx, label: "Vision" });
  });

  it("a Music folder, as @Play takes", () => {
    expect(one(`@Show[${url}||Assets/audio/Music/Night Road]{Road}`).sound).toBe("Assets/audio/Music/Night Road");
  });

  it("trims spaces around every field", () => {
    expect(one(`@Show[ ${url} |  The old cottage  |  ${sfx}  ]{  Vision  }`))
      .toEqual({ src: url, title: "The old cottage", sound: sfx, label: "Vision" });
  });

  it("keeps spaces inside a sound path", () => {
    expect(one(`@Show[${url}||Assets/audio/SFX/Door  Creak.mp3]{Door}`).sound).toBe("Assets/audio/SFX/Door  Creak.mp3");
  });

  it("odd characters in a player title", () => {
    const titles = [
      "The Miller's Wife",
      "Café à la Mode",
      "Fire & Ash",
      "\"Who goes there?\"",
      "Dawn: day 3 (late) {draft}",
      "Up/Down",
      "50% <done>",
    ];
    for (const title of titles) {
      expect(one(`@Show[${url}|${title}|${sfx}]{Show}`)).toEqual({ src: url, title, sound: sfx, label: "Show" });
      expect(one(`@Show[${url}|${title}]{Show}`)).toEqual({ src: url, title, sound: null, label: "Show" });
    }
  });

  it("finds each tag on a line with several", () => {
    expect(all(`@Show[${url}]{A} then @Show[${url}||${sfx}]{B} and @Play[${sfx}]{C}`)
      .map((t) => [t.label, t.sound])).toEqual([["A", null], ["B", sfx]]);
  });

  it("takes no fourth field: such a tag is left as text", () => {
    expect(all(`@Show[${url}|A|${sfx}|extra]{Show}`)).toEqual([]);
  });

  it("needs an image", () => {
    expect(all(`@Show[||${sfx}]{Show}`)).toEqual([]);
  });
});

describe("soundName and the tooltip", () => {
  it("is the last part of the path", () => {
    expect(soundName(sfx)).toBe("Drone (Loop).ogg");
    expect(soundName("Assets/audio/Music/Night Road/")).toBe("Night Road");
    expect(soundName("  one.mp3 ")).toBe("one.mp3");
    expect(soundName("")).toBe("");
  });

  it("names the file", () => {
    expect(showSoundTooltip(sfx)).toBe("Shows the image and plays Drone (Loop).ogg");
  });
});

describe("showSoundMessage", () => {
  const play = (result) => actionMessage("play", "Vision", result);

  it("image shown and sound playing", () => {
    const sound = play({ status: 200, body: { playing: "Drone (Loop).ogg", type: "effects", bots: { effects: "ok" } } });
    expect(showSoundMessage(sound))
      .toEqual({ level: "info", text: "Shown to players. ▶ Drone (Loop).ogg (Effects)", clearToken: false });
  });

  it("no token: the image was still shown", () => {
    expect(showSoundMessage({ noToken: true }))
      .toEqual({ level: "warn", text: "Shown to players. Sound not played: no voice bot token.", clearToken: false });
  });

  it("bot not running", () => {
    expect(showSoundMessage(play({ networkError: true })))
      .toEqual({ level: "error", text: "Shown to players. Sound not played: Voice bot not running.", clearToken: false });
  });

  it("a bad path, without repeating 'Not played'", () => {
    const m = showSoundMessage(play({ status: 404, body: { error: "Sound not found: Assets/audio/SFX/x.mp3" } }));
    expect(m.text).toBe("Shown to players. Sound not played: Sound not found: Assets/audio/SFX/x.mp3.");
    expect(m.level).toBe("error");
  });

  it("a player bot that is down", () => {
    const m = showSoundMessage(play({ status: 200, body: { playing: "x", type: "effects", bots: { effects: "Greymon Effects is not running" } } }));
    expect(m).toEqual({ level: "warn", text: "Shown to players. Sound not played: Greymon Effects is not running.", clearToken: false });
  });

  it("a rejected token is cleared, as for @Play", () => {
    const m = showSoundMessage(play({ status: 401, body: null }));
    expect(m.clearToken).toBe(true);
    expect(m.text).toBe("Shown to players. Sound not played: Token rejected. You will be asked for it again on the next click.");
  });

  it("a bot error", () => {
    expect(showSoundMessage(play({ status: 500, body: { error: "boom" } })).text)
      .toBe("Shown to players. Sound not played: Voice bot error: boom.");
  });
});
