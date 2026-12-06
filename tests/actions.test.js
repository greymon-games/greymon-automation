// Slice 2: clip and stop-speech tags, their bot requests, and the shared messages.
import { describe, expect, it } from "vitest";
import {
  CLIP_PATTERN,
  parseClip,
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

describe("requestFor", () => {
  it("maps each control to its bot route and body", () => {
    expect(requestFor("clip", { path: "Assets/a.mp3" })).toEqual({ path: "/clip", body: { path: "Assets/a.mp3" } });
    expect(requestFor("stop", {})).toEqual({ path: "/stop", body: {} });
    expect(requestFor("play", { path: "Assets/audio/SFX/a.mp3" })).toEqual({ path: "/audio/play", body: { path: "Assets/audio/SFX/a.mp3" } });
    expect(requestFor("audio-stop", { role: "music" })).toEqual({ path: "/audio/stop", body: { role: "music" } });
  });

  it("knows no retired kinds", () => {
    expect(() => requestFor("sound", {})).toThrow("Unknown control: sound");
    expect(() => requestFor("music", {})).toThrow("Unknown control: music");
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
    play: "Not played",
    "audio-stop": "Not stopped",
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
