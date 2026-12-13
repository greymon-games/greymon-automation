import { describe, expect, it } from "vitest";
import {
  PLAY_PATTERN,
  parsePlay,
  STOP_PATTERN,
  STOP_ROLES,
  parseStop,
  requestFor,
  actionMessage,
  GOTO_PATTERN,
  SHOW_PATTERN,
  parseGoTo,
  parseShow,
  buildAmbienceRequest,
  shareImagePayload,
  ambienceMessage,
} from "../scripts/run-sheet/logic.js";

const first = (pattern, text) => {
  pattern.lastIndex = 0;
  return pattern.exec(text);
};

describe("parseGoTo (Slice 10: one mix)", () => {
  it("reads scene, mix and label", () => {
    const m = first(GOTO_PATTERN, "Then @GoTo[Village - Barn at Night|Old Stables - Night]{Go to the barn} and wait.");
    expect(parseGoTo(m)).toEqual({ scene: "Village - Barn at Night", mix: "Old Stables - Night", label: "Go to the barn" });
  });

  it("a one-part tag switches the scene only (mix null)", () => {
    expect(parseGoTo(first(GOTO_PATTERN, "@GoTo[Battle Map]{Start the fight}")))
      .toEqual({ scene: "Battle Map", mix: null, label: "Start the fight" });
  });

  it("an empty mix fades ambience out", () => {
    expect(parseGoTo(first(GOTO_PATTERN, "@GoTo[Forest Road|]{Ride}")).mix).toBe("");
  });

  it("trims spaces", () => {
    expect(parseGoTo(first(GOTO_PATTERN, "@GoTo[ Tower | Oak Lodge - Day ]{ Arrive }")))
      .toEqual({ scene: "Tower", mix: "Oak Lodge - Day", label: "Arrive" });
  });

  it("finds several buttons in one page", () => {
    GOTO_PATTERN.lastIndex = 0;
    const text = "@GoTo[A|Mix One]{One} text @GoTo[B|]{Two} and @GoTo[C]{Three}";
    expect([...text.matchAll(GOTO_PATTERN)].map((m) => parseGoTo(m).label)).toEqual(["One", "Two", "Three"]);
  });

  it("does not match the retired three-part form", () => {
    expect(first(GOTO_PATTERN, "@GoTo[Yard|Ambient|Crickets;Wind]{Go}")).toBeNull();
  });
});

describe("buildAmbienceRequest", () => {
  it("builds the POST to /audio/ambience", () => {
    const { url, init } = buildAmbienceRequest("http://127.0.0.1:8765/", "secret", "Oak Lodge - Day");
    expect(url).toBe("http://127.0.0.1:8765/audio/ambience");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: "Bearer secret", "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({ mix: "Oak Lodge - Day" });
  });

  it("sends an empty mix for silence", () => {
    expect(JSON.parse(buildAmbienceRequest("http://x", "t", "").init.body)).toEqual({ mix: "" });
  });
});

describe("ambienceMessage (Slice 10)", () => {
  const ok = (body) => ({ status: 200, body });

  it("names the mix", () => {
    expect(ambienceMessage("Go", ok({ mix: "Oak Lodge - Day", playing: "Oak Lodge - Day", unchanged: false,
      bots: { ambience: "ok" } }))).toEqual({ level: "info", text: "Ambience: Oak Lodge - Day", clearToken: false });
  });

  it("says unchanged when the mix was already on", () => {
    expect(ambienceMessage("Go", ok({ mix: "Oak Lodge - Day", unchanged: true, bots: { ambience: "ok" } })).text)
      .toBe("Ambience unchanged: Oak Lodge - Day");
  });

  it("says off for silence", () => {
    expect(ambienceMessage("Ride", ok({ mix: "", stopped: "Oak Lodge - Day", bots: { ambience: "ok" } })).text)
      .toBe("Ambience off");
  });

  it("warns, after the scene switched, when the Ambience bot is down", () => {
    expect(ambienceMessage("Go", ok({ mix: "Oak Lodge - Day", playing: null, unchanged: false,
      bots: { ambience: "Greymon Ambience is not running" } }))).toEqual({
      level: "warn", text: "Scene switched. Greymon Ambience is not running.", clearToken: false,
    });
    expect(ambienceMessage("Go", ok({ mix: "X", bots: { ambience: "Greymon Ambience is not in a voice channel. Use /join." } })).text)
      .toBe("Scene switched. Greymon Ambience is not in a voice channel. Use /join.");
  });

  it("clears the token on 401", () => {
    expect(ambienceMessage("Go", { status: 401, body: { error: "unauthorized" } })).toEqual({
      level: "error",
      text: "Token rejected. You will be asked for it again on the next click.",
      clearToken: true,
    });
  });

  it("shows the bot's text on 400 (a mix not built)", () => {
    const error = 'Mix "Rain - Night" has not been built. Ask Claude to build it.';
    expect(ambienceMessage("Go", { status: 400, body: { error } })).toEqual({
      level: "error", text: `Ambience not changed: ${error}`, clearToken: false,
    });
  });

  it("shows a bot error on 500", () => {
    expect(ambienceMessage("Go", { status: 500, body: { error: "boom" } }).text).toBe("Voice bot error: boom");
  });

  it("says Greymon Voice is not running on a network error or timeout", () => {
    expect(ambienceMessage("Go", { networkError: true })).toEqual({
      level: "error", text: "Voice bot not running", clearToken: false,
    });
  });

  it("copes with a missing error body", () => {
    expect(ambienceMessage("Go", { status: 400, body: null }).text).toBe("Ambience not changed: HTTP 400");
  });
});

describe("shareImagePayload", () => {
  it("shows the title when there is one", () => {
    expect(shareImagePayload("//example.com/a.webp", "The old cottage")).toEqual({
      image: "//example.com/a.webp", title: "The old cottage", caption: "", uuid: null, showTitle: true,
    });
  });

  it("hides the title when there is none", () => {
    expect(shareImagePayload("//example.com/a.webp", null))
      .toEqual({ image: "//example.com/a.webp", title: "", caption: "", uuid: null, showTitle: false });
  });
});

describe("parseShow", () => {
  const url = "https://example.com/assets/handout/old%20cottage.webp";

  it("reads a URL with no player title", () => {
    expect(parseShow(first(SHOW_PATTERN, `@Show[${url}]{Show the cottage}`)))
      .toEqual({ src: url, title: null, sound: null, label: "Show the cottage" });
  });

  it("reads a player title", () => {
    expect(parseShow(first(SHOW_PATTERN, `@Show[${url}|The old cottage]{Show the cottage}`)))
      .toEqual({ src: url, title: "The old cottage", sound: null, label: "Show the cottage" });
  });

  it("reads a protocol-relative URL, as the sync writes it", () => {
    // Foundry's hyperlink step turns "https://..." text into a link before custom enrichers run,
    // which breaks the tag, so the sync writes "//host/path" (V14 finding, research.md).
    const rel = "//example.com/assets/handout/old%20cottage.webp";
    expect(parseShow(first(SHOW_PATTERN, `@Show[${rel}|The old cottage]{Show the cottage}`)))
      .toEqual({ src: rel, title: "The old cottage", sound: null, label: "Show the cottage" });
  });

  it("treats a blank player title as none", () => {
    expect(parseShow(first(SHOW_PATTERN, `@Show[${url}| ]{Show}`)).title).toBeNull();
  });
});

describe("@Stop (Slice 10)", () => {
  const all = (text) => [...text.matchAll(STOP_PATTERN)].map(parseStop);
  const ok = (body) => ({ status: 200, body });

  it("parses a role and a label", () => {
    expect(all("@Stop[music]{Music off} and @Stop[ All ]{All quiet}")).toEqual([
      { role: "music", label: "Music off" },
      { role: "all", label: "All quiet" },
    ]);
  });

  it("lists the five roles", () => {
    expect(STOP_ROLES).toEqual(["ambience", "music", "effects", "dialogue", "all"]);
  });

  it("does not match the retired three-part form or the retired @Sound tag", () => {
    expect(all("@Stop[music|x]{No} @Sound[Ambient|Wind]{Wind}")).toEqual([]);
  });

  it("posts the role to /audio/stop", () => {
    expect(requestFor("audio-stop", { role: "effects" })).toEqual({ path: "/audio/stop", body: { role: "effects" } });
  });

  it("says which bot stopped", () => {
    expect(actionMessage("audio-stop", "Music off", ok({ role: "music", stopped: { music: "Chase" },
      bots: { music: "ok" } }))).toEqual({ level: "info", text: "■ Music stopped", clearToken: false });
    expect(actionMessage("audio-stop", "Quiet", ok({ role: "all", stopped: {},
      bots: { dialogue: "ok", ambience: "ok", music: "ok", effects: "ok" } })).text).toBe("■ All quiet");
  });

  it("warns when a bot is down", () => {
    expect(actionMessage("audio-stop", "Quiet", ok({ role: "all", stopped: {},
      bots: { dialogue: "ok", ambience: "ok", music: "Greymon Music is not running", effects: "ok" } }))).toEqual({
      level: "warn", text: "Greymon Music is not running.", clearToken: false,
    });
  });

  it("names the refusal", () => {
    const error = '"jukebox" is not a bot to stop. Use ambience, music, effects, dialogue or all.';
    expect(actionMessage("audio-stop", "Stop", { status: 400, body: { error } }).text).toBe(`Not stopped: ${error}`);
  });
});

describe("play (Slice 10: /audio/play)", () => {
  const ok = (body) => ({ status: 200, body });
  it("posts the path to /audio/play", () => {
    expect(requestFor("play", { path: "Assets/audio/Shared/SFX/Gong.mp3" }))
      .toEqual({ path: "/audio/play", body: { path: "Assets/audio/Shared/SFX/Gong.mp3" } });
  });
  it("names what plays and on which bot", () => {
    expect(actionMessage("play", "Gong", ok({ type: "effects", playing: "Gong", loop: false, bots: { effects: "ok" } })))
      .toEqual({ level: "info", text: "▶ Gong (Effects)", clearToken: false });
    expect(actionMessage("play", "Theme", ok({ type: "music", playing: "Theme", tracks: 1,
      bots: { music: "ok", ambience: "ok" } })).text).toBe("▶ Theme (Music)");
  });
  it("warns when the bot is down", () => {
    expect(actionMessage("play", "Gong", ok({ type: "effects", playing: null,
      bots: { effects: "Greymon Effects is not running" } }))).toEqual({
      level: "warn", text: "Greymon Effects is not running.", clearToken: false,
    });
  });
  it("names a refused path", () => {
    expect(actionMessage("play", "Gong", { status: 400, body: { error: "Sound not found: x" } }).text)
      .toBe("Not played: Sound not found: x");
  });
});

describe("@Play (Slice 10)", () => {
  const all = (text) => [...text.matchAll(PLAY_PATTERN)].map(parsePlay);
  const ok = (body) => ({ status: 200, body });

  it("parses a vault path and a label", () => {
    expect(all("@Play[Assets/audio/Chapter 9/SFX/Road/Alarm Bell.mp3]{Alarm} · @Play[ Assets/audio/Chapter 9/Music/Chase ]{Chase}"))
      .toEqual([
        { path: "Assets/audio/Chapter 9/SFX/Road/Alarm Bell.mp3", label: "Alarm" },
        { path: "Assets/audio/Chapter 9/Music/Chase", label: "Chase" },
      ]);
  });

  it("keeps brackets in a file name out, and needs a path", () => {
    // A second field is portrait names since Slice 21 (tests/portraits.test.js); a third never matches.
    expect(all("@Play[]{Nothing} @Play[a|b|c]{Pipes}")).toEqual([]);
  });

  it("posts the path to /audio/play", () => {
    expect(requestFor("play", { path: "Assets/audio/Chapter 9/Music/Chase" }))
      .toEqual({ path: "/audio/play", body: { path: "Assets/audio/Chapter 9/Music/Chase" } });
  });

  it("names the title and the bot", () => {
    expect(actionMessage("play", "Alarm", ok({ type: "effects", playing: "Alarm Bell", loop: false,
      bots: { effects: "ok" } })).text).toBe("▶ Alarm Bell (Effects)");
    expect(actionMessage("play", "Chase", ok({ type: "music", playing: "Chase 1", tracks: 3,
      bots: { music: "ok", ambience: "ok" } })).text).toBe("▶ Chase 1 (Music)");
    expect(actionMessage("play", "Offer", ok({ type: "dialogue", playing: "The Offer",
      bots: { dialogue: "ok" } })).text).toBe("▶ The Offer (Dialogue)");
  });

  it("warns when the bot is down, and names the refusal", () => {
    expect(actionMessage("play", "Chase", ok({ type: "music", playing: null, tracks: 3,
      bots: { music: "Greymon Music is not running" } }))).toEqual({
      level: "warn", text: "Greymon Music is not running.", clearToken: false,
    });
    const error = "Can't tell which bot plays Assets/audio/Chapter 9/Other/x.mp3: it is not in a Dialogue, Narration, Music, Ambience or SFX folder.";
    expect(actionMessage("play", "X", { status: 400, body: { error } }).text).toBe(`Not played: ${error}`);
  });
});
