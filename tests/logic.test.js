import { describe, expect, it } from "vitest";
import {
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

describe("parseGoTo", () => {
  it("reads scene, soundboard, sounds and label", () => {
    const m = first(GOTO_PATTERN,
      "Then @GoTo[Village - Barn at Night|Ambient|Barn - Restless Horses (Loop);Night Crickets]{Go to the barn} and wait.");
    expect(parseGoTo(m)).toEqual({
      scene: "Village - Barn at Night",
      soundboard: "Ambient",
      sounds: ["Barn - Restless Horses (Loop)", "Night Crickets"],
      label: "Go to the barn",
    });
  });

  it("treats an empty sound list as silence", () => {
    const m = first(GOTO_PATTERN, "@GoTo[Forest Road|Ambient|]{Ride}");
    expect(parseGoTo(m).sounds).toEqual([]);
  });

  it("trims spaces and drops empty sound entries", () => {
    const m = first(GOTO_PATTERN, "@GoTo[ Tower | Ambient | Crow ; ;Wind ]{ Arrive }");
    expect(parseGoTo(m)).toEqual({ scene: "Tower", soundboard: "Ambient", sounds: ["Crow", "Wind"], label: "Arrive" });
  });

  it("finds several buttons in one page", () => {
    GOTO_PATTERN.lastIndex = 0;
    const text = "@GoTo[A|Ambient|x]{One} text @GoTo[B|Ambient|]{Two}";
    const labels = [...text.matchAll(GOTO_PATTERN)].map((m) => parseGoTo(m).label);
    expect(labels).toEqual(["One", "Two"]);
  });

  it("does not match the unexpanded vault form", () => {
    expect(first(GOTO_PATTERN, "@GoTo[The fight]{Start the fight}")).toBeNull();
  });
});

describe("buildAmbienceRequest", () => {
  it("builds the POST for the bot", () => {
    const { url, init } = buildAmbienceRequest("http://127.0.0.1:8765/", "secret",
      { soundboard: "Ambient", sounds: ["A", "B"] });
    expect(url).toBe("http://127.0.0.1:8765/kenku/ambience");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: "Bearer secret", "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({ soundboard: "Ambient", sounds: ["A", "B"] });
  });
});

describe("ambienceMessage", () => {
  it("lists started, stopped and kept", () => {
    const r = ambienceMessage("Start the fight",
      { status: 200, body: { started: ["A", "B"], stopped: ["C"], kept: ["D"] } });
    expect(r).toEqual({ level: "info", text: "Start the fight: started A, B; stopped C; kept D", clearToken: false });
  });

  it("leaves out empty parts", () => {
    const r = ambienceMessage("Go", { status: 200, body: { started: ["A"], stopped: [], kept: [] } });
    expect(r.text).toBe("Go: started A");
  });

  it("says silent when nothing is left playing", () => {
    expect(ambienceMessage("Ride", { status: 200, body: { started: [], stopped: ["C"], kept: [] } }).text)
      .toBe("Ride: ambience silent; stopped C");
    expect(ambienceMessage("Ride", { status: 200, body: { started: [], stopped: [], kept: [] } }).text)
      .toBe("Ride: ambience silent");
  });

  it("clears the token on 401", () => {
    expect(ambienceMessage("Go", { status: 401, body: { error: "unauthorized" } })).toEqual({
      level: "error",
      text: "Token rejected. You will be asked for it again on the next click.",
      clearToken: true,
    });
  });

  it("shows the bot's text on 400", () => {
    expect(ambienceMessage("Go", { status: 400, body: { error: "Kenku FM is not running" } })).toEqual({
      level: "error", text: "Ambience not changed: Kenku FM is not running", clearToken: false,
    });
  });

  it("shows a bot error on 500", () => {
    expect(ambienceMessage("Go", { status: 500, body: { error: "boom" } }).text).toBe("Voice bot error: boom");
  });

  it("says the bot is not running on a network error or timeout", () => {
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
      .toEqual({ src: url, title: null, label: "Show the cottage" });
  });

  it("reads a player title", () => {
    expect(parseShow(first(SHOW_PATTERN, `@Show[${url}|The old cottage]{Show the cottage}`)))
      .toEqual({ src: url, title: "The old cottage", label: "Show the cottage" });
  });

  it("reads a protocol-relative URL, as the sync writes it", () => {
    // Foundry's hyperlink step turns "https://..." text into a link before custom enrichers run,
    // which breaks the tag, so the sync writes "//host/path" (V14 finding, research.md).
    const rel = "//example.com/assets/handout/old%20cottage.webp";
    expect(parseShow(first(SHOW_PATTERN, `@Show[${rel}|The old cottage]{Show the cottage}`)))
      .toEqual({ src: rel, title: "The old cottage", label: "Show the cottage" });
  });

  it("treats a blank player title as none", () => {
    expect(parseShow(first(SHOW_PATTERN, `@Show[${url}| ]{Show}`)).title).toBeNull();
  });
});
