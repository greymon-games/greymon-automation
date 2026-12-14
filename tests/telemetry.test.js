// Slice 8: a trace per click, and the click reports sent to Greymon Voice's /log.
import { describe, expect, it } from "vitest";
import { buildRequest, buildAmbienceRequest } from "../scripts/run-sheet/logic.js";
import { clickLog, makeMissedLog, newTraceparent, sceneLog } from "../scripts/run-sheet/telemetry.js";

const counting = () => {
  let n = 0;
  return (size) => Uint8Array.from({ length: size }, () => n++ % 256);
};

describe("newTraceparent", () => {
  it("is a sampled W3C traceparent", () => {
    expect(newTraceparent()).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(newTraceparent(counting())).toBe("00-000102030405060708090a0b0c0d0e0f-1011121314151617-01");
  });

  it("is new for every click", () => {
    expect(newTraceparent()).not.toBe(newTraceparent());
  });

  it("never uses an all-zero id, which W3C forbids", () => {
    const zerosFirst = (() => {
      let calls = 0;
      return (size) => (calls++ === 0 ? new Uint8Array(size) : new Uint8Array(size).fill(7));
    })();
    expect(newTraceparent(zerosFirst)).toBe(`00-${"07".repeat(16)}-${"07".repeat(8)}-01`);
  });
});

describe("buildRequest with a trace", () => {
  it("adds the traceparent header only when given", () => {
    const tp = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    expect(buildRequest("http://h", "t", "/clip", {}, tp).init.headers.traceparent).toBe(tp);
    expect(buildRequest("http://h", "t", "/clip", {}).init.headers).not.toHaveProperty("traceparent");
    expect(buildAmbienceRequest("http://h", "t", "Mix", tp).init.headers.traceparent).toBe(tp);
  });
});

describe("clickLog", () => {
  it("reports a played sound", () => {
    const record = clickLog("play", "Door slam", { status: 200, body: {} }, 812.4, { level: "info", text: "Playing Door slam" });
    expect(record).toEqual({
      event: "click",
      level: "info",
      message: "Playing Door slam",
      attributes: { kind: "play", label: "Door slam", outcome: "ok", durationMs: 812, status: 200 },
    });
  });

  it("reports a problem the GM was warned about", () => {
    const record = clickLog("play", "Door", { status: 200, body: {} }, 5, { level: "warn", text: "Greymon Effects is not running." });
    expect(record.level).toBe("warning");
    expect(record.attributes.outcome).toBe("problem");
  });

  it("reports an unreachable bot without a status", () => {
    const record = clickLog("clip", "Halt", { networkError: true }, 5000, { level: "error", text: "Voice bot not running" });
    expect(record.level).toBe("error");
    expect(record.attributes).toEqual({ kind: "clip", label: "Halt", outcome: "unreachable", durationMs: 5000 });
  });

  it("trims a long label", () => {
    const record = clickLog("play", "x".repeat(500), { status: 200 }, 1, { level: "info", text: "ok" });
    expect(record.attributes.label).toHaveLength(200);
  });
});

describe("sceneLog portraitsHidden (Slice 22)", () => {
  it("adds the count only when the hide ran", () => {
    expect(sceneLog("To the stables", true, 10, undefined, 2).attributes).toEqual({ kind: "goto", label: "To the stables", durationMs: 10, portraitsHidden: 2 });
    expect(sceneLog("To the stables", true, 10, undefined, 0).attributes.portraitsHidden).toBe(0);
    expect(sceneLog("To the stables", true, 10).attributes).not.toHaveProperty("portraitsHidden");
  });
});

describe("sceneLog", () => {
  it("reports a switch and a failure", () => {
    expect(sceneLog("To the stables", true, 1234.6)).toEqual({
      event: "scene", level: "info", message: "Scene switched: To the stables",
      attributes: { kind: "goto", label: "To the stables", durationMs: 1235 },
    });
    expect(sceneLog("Gate", false, 10, "no permission").message).toBe("Scene not switched: no permission");
  });
});

describe("makeMissedLog", () => {
  it("keeps the last clicks made while the bot was down, with their time, until drained", () => {
    let t = 0;
    const missed = makeMissedLog(2, () => `T${++t}`);
    const rec = (label) => ({ event: "click", level: "error", message: "down", attributes: { label } });
    missed.add(rec("a"));
    missed.add(rec("b"));
    missed.add(rec("c"));
    expect(missed.size).toBe(2);
    expect(missed.drain().map((r) => [r.attributes.label, r.attributes.at])).toEqual([["b", "T2"], ["c", "T3"]]);
    expect(missed.drain()).toEqual([]);
  });
});

describe("fightLog (Slice 23)", () => {
  it("records the kind, outcome and counts, no names", async () => {
    const { fightLog } = await import("../scripts/run-sheet/telemetry.js");
    const rec = fightLog("fight-setup", "Set up", "built", 812.4, { level: "info", text: "ready" },
      { placed: 4, squads: 5, combatsEnded: 0, startingPointSaved: true, names: ["x"] });
    expect(rec).toEqual({
      event: "click", level: "info", message: "ready",
      attributes: { kind: "fight-setup", label: "Set up", outcome: "built", durationMs: 812, placed: 4, squads: 5, combatsEnded: 0, startingPointSaved: true },
    });
    expect(fightLog("fight-start", "Go", "failed", 1, { level: "error", text: "x" }).level).toBe("error");
  });
});
