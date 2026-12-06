// Slice 2: clip, stop-speech, sound and music tags, their bot requests, and the shared messages.
import { describe, expect, it } from "vitest";
import {
  CLIP_PATTERN,
  SOUND_PATTERN,
  MUSIC_PATTERN,
  parseClip,
  parseSound,
  parseMusic,
  requestFor,
  buildRequest,
  actionMessage,
  ambienceMessage,
} from "../scripts/run-sheet/logic.js";

const first = (pattern, text) => {
  pattern.lastIndex = 0;
  return pattern.exec(text);
};

describe("parseClip", () => {
  it("reads a vault-relative path and label", () => {
    const m = first(CLIP_PATTERN, "@Clip[Assets/lines/Act 1/Guard - Halt.mp3]{Halt!}");
    expect(parseClip(m)).toEqual({ path: "Assets/lines/Act 1/Guard - Halt.mp3", label: "Halt!" });
  });

  it("treats an empty path as stop speech", () => {
    expect(parseClip(first(CLIP_PATTERN, "@Clip[]{Stop speech}"))).toEqual({ path: null, label: "Stop speech" });
  });
});

describe("parseSound", () => {
  it("reads soundboard, sound and play", () => {
    expect(parseSound(first(SOUND_PATTERN, "@Sound[Chase|Alarm Bell]{Alarm bell}")))
      .toEqual({ soundboard: "Chase", sound: "Alarm Bell", action: "play", label: "Alarm bell" });
  });

  it("reads stop", () => {
    expect(parseSound(first(SOUND_PATTERN, "@Sound[Chase|Hooves (Loop)|stop]{Stop hooves}")).action).toBe("stop");
  });

  it("needs both a soundboard and a sound", () => {
    expect(first(SOUND_PATTERN, "@Sound[Alarm Bell]{Alarm}")).toBeNull();
  });
});

describe("parseMusic", () => {
  it("reads a playlist", () => {
    expect(parseMusic(first(MUSIC_PATTERN, "@Music[Chase]{Chase music}"))).toEqual({ playlist: "Chase", label: "Chase music" });
  });

  it("treats an empty playlist as stop", () => {
    expect(parseMusic(first(MUSIC_PATTERN, "@Music[]{Stop the music}")).playlist).toBeNull();
  });
});

describe("requestFor", () => {
  it("maps each control to its bot route and body", () => {
    expect(requestFor("clip", { path: "Assets/a.mp3" })).toEqual({ path: "/clip", body: { path: "Assets/a.mp3" } });
    expect(requestFor("stop", {})).toEqual({ path: "/stop", body: {} });
    expect(requestFor("sound", { soundboard: "B", sound: "S", action: "play" }))
      .toEqual({ path: "/kenku/play", body: { name: "S", soundboard: "B" } });
    expect(requestFor("sound", { soundboard: "B", sound: "S", action: "stop" }))
      .toEqual({ path: "/kenku/stop", body: { name: "S", soundboard: "B" } });
    expect(requestFor("music", { playlist: "Chase" })).toEqual({ path: "/kenku/music", body: { name: "Chase" } });
    expect(requestFor("music", { playlist: null })).toEqual({ path: "/kenku/music/stop", body: {} });
  });
});

describe("buildRequest", () => {
  it("builds an authorized JSON POST", () => {
    const { url, init } = buildRequest("http://127.0.0.1:8765/", "t", "/clip", { path: "Assets/a.mp3" });
    expect(url).toBe("http://127.0.0.1:8765/clip");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: "Bearer t", "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({ path: "Assets/a.mp3" });
  });
});

describe("actionMessage: success", () => {
  const ok = (body) => ({ status: 200, body });

  it("clip", () => {
    expect(actionMessage("clip", "The Offer", ok({ playing: "x.mp3" })))
      .toEqual({ level: "info", text: "The Offer: playing", clearToken: false });
  });

  it("stop speech", () => {
    expect(actionMessage("stop", "Stop", ok({ result: "Stopped." })).text).toBe("Speech stopped");
    expect(actionMessage("stop", "Stop", ok({ result: "Nothing is playing." })).text).toBe("Nothing was playing");
  });

  it("sound", () => {
    expect(actionMessage("sound", "Alarm bell", ok({ playing: "Alarm Bell", loop: false })).text)
      .toBe("Alarm bell: playing Alarm Bell");
    expect(actionMessage("sound", "Stop hooves", ok({ stopped: "Hooves (Loop)" })).text)
      .toBe("Stop hooves: stopped Hooves (Loop)");
  });

  it("music", () => {
    expect(actionMessage("music", "Chase music", ok({ playing: "Chase", kind: "playlist" })).text)
      .toBe("Chase music: playing Chase");
    expect(actionMessage("music", "Stop", ok({ stopped: true })).text).toBe("Music stopped");
  });

  it("ambience is the same as ambienceMessage", () => {
    const result = ok({ mix: "Oak Lodge - Day", unchanged: false, bots: { ambience: "ok" } });
    expect(actionMessage("ambience", "Go", result)).toEqual(ambienceMessage("Go", result));
    expect(ambienceMessage("Go", result).text).toBe("Ambience: Oak Lodge - Day");
  });
});

describe("actionMessage: errors are the same for every kind", () => {
  const prefixes = {
    clip: "Clip not played",
    stop: "Speech not stopped",
    sound: "Sound not changed",
    music: "Music not changed",
    ambience: "Ambience not changed",
  };

  for (const [kind, prefix] of Object.entries(prefixes)) {
    it(`${kind}: 400, 401, 500 and network error`, () => {
      expect(actionMessage(kind, "L", { status: 400, body: { error: "Nope" } }))
        .toEqual({ level: "error", text: `${prefix}: Nope`, clearToken: false });
      expect(actionMessage(kind, "L", { status: 401, body: { error: "unauthorized" } })).toEqual({
        level: "error", text: "Token rejected. You will be asked for it again on the next click.", clearToken: true,
      });
      expect(actionMessage(kind, "L", { status: 500, body: { error: "boom" } }).text).toBe("Voice bot error: boom");
      expect(actionMessage(kind, "L", { networkError: true }).text).toBe("Voice bot not running");
    });
  }
});
