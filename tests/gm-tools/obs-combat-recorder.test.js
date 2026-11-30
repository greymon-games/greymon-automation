// OBS Combat Recorder: the obs-websocket v5 handshake and when recording starts and stops.
import { describe, expect, it } from "vitest";
import { PASSWORD_KEY, obsAuthentication, obsStep, recordingOnDelete, recordingOnRound } from "../../scripts/gm-tools/obs-combat-recorder/logic.js";

describe("PASSWORD_KEY", () => {
  it("has no campaign prefix", () => {
    expect(PASSWORD_KEY).toBe("greymon-automation.obsPassword");
  });
});

describe("obsAuthentication", () => {
  it("is base64(sha256(base64(sha256(password + salt)) + challenge))", async () => {
    // Computed independently with Python's hashlib and base64.
    expect(await obsAuthentication("supersecret", "lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=", "+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY="))
      .toBe("sQBlPUYd9mki/3XVFBp4Pt08FCMWdMVIqnFWdEitUME=");
  });
});

describe("obsStep", () => {
  const state = { password: "pw", requestType: "StartRecord", requestId: "r1" };
  it("answers Hello with Identify, with authentication when OBS asks for it", async () => {
    expect(await obsStep({ op: 0, d: {} }, state)).toEqual({ send: { op: 1, d: { rpcVersion: 1 } } });
    const step = await obsStep({ op: 0, d: { authentication: { salt: "s", challenge: "c" } } }, state);
    expect(step.send.op).toBe(1);
    expect(step.send.d.authentication).toBe(await obsAuthentication("pw", "s", "c"));
  });
  it("sends the request once identified", async () => {
    expect(await obsStep({ op: 2, d: {} }, state)).toEqual({ send: { op: 6, d: { requestType: "StartRecord", requestId: "r1" } } });
  });
  it("resolves or rejects on its own response only", async () => {
    expect(await obsStep({ op: 7, d: { requestId: "other", requestStatus: { result: true } } }, state)).toBeNull();
    expect(await obsStep({ op: 7, d: { requestId: "r1", requestStatus: { result: true } } }, state))
      .toEqual({ resolve: { requestId: "r1", requestStatus: { result: true } } });
    expect(await obsStep({ op: 7, d: { requestId: "r1", requestStatus: { result: false, comment: "Not recording" } } }, state))
      .toEqual({ reject: "Not recording" });
    expect(await obsStep({ op: 7, d: { requestId: "r1", requestStatus: { result: false } } }, state))
      .toEqual({ reject: "StartRecord failed" });
  });
});

describe("recording", () => {
  it("starts only when the first combat reaches round 1", () => {
    const active = new Set();
    expect(recordingOnRound(active, "c1", { round: 0 })).toBe(false);
    expect(recordingOnRound(active, "c1", { turn: 1 })).toBe(false);
    expect(recordingOnRound(active, "c1", { round: 1 })).toBe(true);
    expect(recordingOnRound(active, "c1", { round: 2 })).toBe(false);
    expect(recordingOnRound(active, "c2", { round: 1 })).toBe(false); // already recording
    expect([...active]).toEqual(["c1", "c2"]);
  });
  it("stops only when the last recorded combat is deleted", () => {
    const active = new Set(["c1", "c2"]);
    expect(recordingOnDelete(active, "other")).toBe(false);
    expect(recordingOnDelete(active, "c1")).toBe(false);
    expect(recordingOnDelete(active, "c2")).toBe(true);
  });
});
