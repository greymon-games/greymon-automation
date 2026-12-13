// Slice 21: portraits on clip and play links, and Hide Portraits. Old forms parse exactly as before.
import { describe, expect, it } from "vitest";
import {
  CLIP_PATTERN, HIDE_PORTRAITS_PATTERN, PLAY_PATTERN, actionMessage, parseClip, parseHidePortraits, parsePlay,
} from "../scripts/run-sheet/logic.js";
import {
  PORTRAIT_KEY, failedOutcome, hideMessage, hideOutcome, inactiveOutcome, parsePortraits, portraitAttributes,
  portraitOutcome, portraitTooltip, sceneHideMessage, withPortraits,
} from "../scripts/run-sheet/portraits.js";
import { clickLog } from "../scripts/run-sheet/telemetry.js";

const clip = "Assets/audio/Act 1/Dialogue/Guard - Halt.mp3";
const sfx = "Assets/audio/SFX/Door Creak.ogg";
const all = (pattern, parse, text) => [...text.matchAll(pattern)].map(parse);

describe("parsePortraits", () => {
  it("splits on commas, trims, drops blanks and repeats, keeps order", () => {
    expect(parsePortraits(" Tam Reed , Old Mona,,  Tam Reed ,")).toEqual(["Tam Reed", "Old Mona"]);
  });

  it("blank, commas only and undefined are no names", () => {
    expect(parsePortraits("")).toEqual([]);
    expect(parsePortraits(" , , ")).toEqual([]);
    expect(parsePortraits(undefined)).toEqual([]);
  });

  it("decodes the entities a synced page stores", () => {
    expect(parsePortraits("Mona&#39;s Cat, Reed &amp; Son")).toEqual(["Mona's Cat", "Reed & Son"]);
  });

  it("tooltip names the actors", () => {
    expect(portraitTooltip(["Tam Reed", "Old Mona"])).toBe("Shows portraits: Tam Reed, Old Mona");
  });
});

describe("@Clip with portraits", () => {
  const parse = (t) => all(CLIP_PATTERN, parseClip, t);

  it("old forms are unchanged", () => {
    expect(parse(`@Clip[${clip}]{Halt!}`)).toEqual([{ path: clip, label: "Halt!" }]);
    expect(parse("@Clip[]{Stop speech}")).toEqual([{ path: null, label: "Stop speech" }]);
  });

  it("a names field adds portraits", () => {
    expect(parse(`@Clip[${clip}|Tam Reed, Old Mona]{Halt!}`))
      .toEqual([{ path: clip, label: "Halt!", portraits: ["Tam Reed", "Old Mona"] }]);
  });

  it("a blank names field is a plain clip", () => {
    expect(parse(`@Clip[${clip}|]{Halt!}`)).toEqual([{ path: clip, label: "Halt!" }]);
    expect(parse(`@Clip[${clip}| , ]{Halt!}`)).toEqual([{ path: clip, label: "Halt!" }]);
    expect(parse("@Clip[|]{Stop}")).toEqual([{ path: null, label: "Stop" }]);
  });

  it("stop speech with names is not a form", () => {
    expect(parse("@Clip[|Tam Reed]{Stop}")).toEqual([null]);
  });

  it("a third field never matches", () => {
    expect(parse(`@Clip[${clip}|Tam Reed|x]{Halt!}`)).toEqual([]);
  });
});

describe("@Play with portraits", () => {
  const parse = (t) => all(PLAY_PATTERN, parsePlay, t);

  it("old form unchanged, names added", () => {
    expect(parse(`@Play[${sfx}]{Creak}`)).toEqual([{ path: sfx, label: "Creak" }]);
    expect(parse(`@Play[${sfx}|Old Mona]{Creak}`)).toEqual([{ path: sfx, label: "Creak", portraits: ["Old Mona"] }]);
  });

  it("needs a path", () => {
    expect(parse("@Play[|Old Mona]{Creak}")).toEqual([]);
  });
});

describe("@HidePortraits", () => {
  const parse = (t) => all(HIDE_PORTRAITS_PATTERN, parseHidePortraits, t);

  it("with and without brackets", () => {
    expect(parse("@HidePortraits[]{Hide Portraits} @HidePortraits{ Clear }"))
      .toEqual([{ label: "Hide Portraits" }, { label: "Clear" }]);
  });

  it("text in the brackets doesn't match", () => {
    expect(parse("@HidePortraits[x]{Hide}")).toEqual([]);
  });
});

const world = {
  "Tam Reed": [{ id: "a1", shown: false }],
  "Old Mona": [{ id: "a2", shown: true }],
  Twin: [{ id: "t1", shown: false }, { id: "t2", shown: false }],
};
const lookup = (name) => world[name] ?? [];

describe("portraitOutcome", () => {
  it("updates only actors not shown yet, to true", () => {
    const o = portraitOutcome(["Tam Reed", "Old Mona"], lookup);
    expect(o).toMatchObject({ inactive: false, shown: ["Tam Reed"], already: ["Old Mona"], missing: [], ambiguous: [] });
    expect(o.updates).toEqual([{ _id: "a1", [PORTRAIT_KEY]: true }]);
    expect(PORTRAIT_KEY).toBe("flags.ginzzzu-portraits.portraitShown");
  });

  it("a repeat click while up writes nothing", () => {
    expect(portraitOutcome(["Old Mona"], lookup).updates).toEqual([]);
  });

  it("an unknown name is missing; the others still show", () => {
    const o = portraitOutcome(["Tam Raed", "Tam Reed"], lookup);
    expect(o.missing).toEqual(["Tam Raed"]);
    expect(o.updates).toHaveLength(1);
  });

  it("a shared name uses the first actor and is reported", () => {
    const o = portraitOutcome(["Twin"], lookup);
    expect(o.ambiguous).toEqual(["Twin"]);
    expect(o.updates).toEqual([{ _id: "t1", [PORTRAIT_KEY]: true }]);
  });
});

const playing = actionMessage("clip", "Halt!", { status: 200, body: {} });

describe("withPortraits", () => {
  const names = ["Tam Reed", "Old Mona"];

  it("all shown: the audio text, then the names", () => {
    expect(withPortraits(playing, portraitOutcome(names, lookup), names))
      .toEqual({ level: "info", text: "Halt!: playing. Portraits: Tam Reed, Old Mona.", clearToken: false });
  });

  it("a missing name warns once, naming it", () => {
    const n = ["Tam Reed", "Tam Raed"];
    expect(withPortraits(playing, portraitOutcome(n, lookup), n))
      .toEqual({ level: "warn", text: "Halt!: playing. Portraits: Tam Reed. No actor named Tam Raed.", clearToken: false });
  });

  it("a shared name warns", () => {
    expect(withPortraits(playing, portraitOutcome(["Twin"], lookup), ["Twin"]).text)
      .toBe("Halt!: playing. Portraits: Twin. Several actors named Twin; showed one.");
  });

  it("module not active", () => {
    expect(withPortraits(playing, inactiveOutcome(), names))
      .toEqual({ level: "warn", text: "Halt!: playing. Portraits not shown: Portraits and NPC Dock is not active.", clearToken: false });
  });

  it("the update failed", () => {
    const o = failedOutcome(portraitOutcome(names, lookup), new Error("no permission"));
    expect(withPortraits(playing, o, names))
      .toEqual({ level: "error", text: "Halt!: playing. Portraits not shown: no permission.", clearToken: false });
  });

  it("no token: portraits still reported", () => {
    expect(withPortraits({ noToken: true }, portraitOutcome(names, lookup), names))
      .toEqual({ level: "warn", text: "Not played: no voice bot token. Portraits: Tam Reed, Old Mona.", clearToken: false });
  });

  it("audio failures keep their level and token clearing", () => {
    const down = actionMessage("clip", "Halt!", { networkError: true });
    expect(withPortraits(down, portraitOutcome(names, lookup), names))
      .toEqual({ level: "error", text: "Voice bot not running. Portraits: Tam Reed, Old Mona.", clearToken: false });
    const rejected = actionMessage("play", "Creak", { status: 401, body: null });
    expect(withPortraits(rejected, portraitOutcome(names, lookup), names).clearToken).toBe(true);
  });
});

describe("Hide Portraits", () => {
  it("sets false only on shown actors", () => {
    const o = hideOutcome([{ id: "a1", shown: true }, { id: "a2", shown: false }, { id: "a3", shown: true }]);
    expect(o.hidden).toBe(2);
    expect(o.updates).toEqual([{ _id: "a1", [PORTRAIT_KEY]: false }, { _id: "a3", [PORTRAIT_KEY]: false }]);
  });

  it("messages", () => {
    expect(hideMessage(hideOutcome([{ id: "a1", shown: true }]))).toEqual({ level: "info", text: "Portraits hidden (1)." });
    expect(hideMessage(hideOutcome([]))).toEqual({ level: "info", text: "No portraits were shown." });
    expect(hideMessage({ inactive: true })).toEqual({ level: "warn", text: "Portraits and NPC Dock is not active." });
    expect(hideMessage({ error: "no permission" })).toEqual({ level: "error", text: "Portraits not hidden: no permission." });
  });
});

describe("sceneHideMessage (Slice 22)", () => {
  it("speaks only when portraits were hidden or the hide failed", () => {
    expect(sceneHideMessage(hideOutcome([{ id: "a1", shown: true }, { id: "a2", shown: true }, { id: "a3", shown: false }])))
      .toEqual({ level: "info", text: "Portraits hidden (2)." });
    expect(sceneHideMessage({ ...hideOutcome([{ id: "a1", shown: true }]), hidden: 0, error: "no permission" }))
      .toEqual({ level: "warn", text: "Scene switched; portraits not hidden: no permission." });
  });

  it("is silent when nothing was shown, the module is off, or the setting is off", () => {
    expect(sceneHideMessage(hideOutcome([{ id: "a1", shown: false }]))).toBeNull();
    expect(sceneHideMessage(hideOutcome([]))).toBeNull();
    expect(sceneHideMessage({ inactive: true, hidden: 0, updates: [], error: null })).toBeNull();
    expect(sceneHideMessage(undefined)).toBeNull();
  });
});

describe("telemetry", () => {
  it("portrait attributes join the click record", () => {
    const names = ["Tam Reed", "Tam Raed"];
    const extra = portraitAttributes(names, portraitOutcome(names, lookup));
    expect(extra).toEqual({ portraits: "Tam Reed, Tam Raed", portraitsShown: 1, portraitsMissing: 1 });
    const record = clickLog("clip", "Halt!", { status: 200 }, 12, { level: "warn", text: "x" }, extra);
    expect(record.attributes).toMatchObject({ kind: "clip", portraits: "Tam Reed, Tam Raed", portraitsShown: 1 });
  });

  it("old click records are unchanged", () => {
    expect(clickLog("clip", "Halt!", { status: 200 }, 12, { level: "info", text: "x" }).attributes)
      .toEqual({ kind: "clip", label: "Halt!", outcome: "ok", durationMs: 12, status: 200 });
  });
});
