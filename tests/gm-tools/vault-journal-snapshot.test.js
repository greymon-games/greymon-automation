// Vault Journal Snapshot: the player journal rule and the snapshot file (Slice 4 contract).
import { describe, expect, it } from "vitest";
import {
  buildSnapshot, isPlayerJournal, parsePlayerJournals, ruleToRegExp, snapshotFileName, snapshotLogLine,
  snapshotRow, syncFolderPath,
} from "../../scripts/gm-tools/vault-journal-snapshot/logic.js";

describe("parsePlayerJournals", () => {
  it("splits on commas and trims, keeping order", () => {
    expect(parsePlayerJournals(" Heroes' Journal , *'s Journal ")).toEqual(["Heroes' Journal", "*'s Journal"]);
  });
  it("names the setting when empty", () => {
    expect(() => parsePlayerJournals(" , ")).toThrow("set Player journals in the Greymon Automation settings.");
  });
});

describe("ruleToRegExp and isPlayerJournal", () => {
  const rules = ["Heroes' Journal", "*'s Journal"];
  it("matches whole names, with * for any text", () => {
    expect(isPlayerJournal(rules, "Heroes' Journal")).toBe(true);
    expect(isPlayerJournal(rules, "Ana Brook's Journal")).toBe(true);
    expect(isPlayerJournal(rules, "Chapter 2")).toBe(false);
    expect(isPlayerJournal(rules, "Heroes' Journal (old)")).toBe(false);
  });
  it("treats regex characters in names literally", () => {
    expect(ruleToRegExp("A.B (x)").test("A.B (x)")).toBe(true);
    expect(ruleToRegExp("A.B (x)").test("AxB (x)")).toBe(false);
  });
});

describe("syncFolderPath", () => {
  it("joins the two settings without stray slashes", () => {
    expect(syncFolderPath("/my-campaign/", "/_sync/")).toBe("my-campaign/_sync");
  });
  it("names a missing setting", () => {
    expect(() => syncFolderPath("", "_sync")).toThrow("set Forge campaign folder");
    expect(() => syncFolderPath("x", " ")).toThrow("set Sync folder");
  });
});

describe("snapshotRow", () => {
  const page = { id: "p1", name: "Welcome", fp: "ab12", flag: null, modifiedTime: Date.UTC(2026, 11, 1, 18, 2, 11) };
  it("has the Slice 4 fields, with html only for player journals", () => {
    expect(snapshotRow(page, { name: "Ana", isGM: false }, false, "<p>x</p>")).toEqual({
      id: "p1", name: "Welcome", fp_now: "ab12", flag: null, changed_by: "Ana", changed_by_gm: false, changed_at: "2026-12-01T18:02:11.000Z",
    });
    expect(snapshotRow(page, null, true, "<p>x</p>")).toMatchObject({ changed_by: "unknown", changed_by_gm: false, html: "<p>x</p>" });
  });
  it("has a null time when Foundry has none", () => {
    expect(snapshotRow({ ...page, modifiedTime: null }, null, false, "").changed_at).toBeNull();
  });
});

describe("buildSnapshot", () => {
  it("has exactly the keys of the snapshot contract (Slice 4, actors from Slice 21)", () => {
    const snap = buildSnapshot({
      made: "2026-12-01T18:02:11.000Z", rules: ["*'s Journal"], journals: [], scenes: ["Mill"], actors: ["Tam", "Tam"],
    });
    expect(Object.keys(snap)).toEqual(["made", "player_rule", "journals", "scenes", "actors"]);
    expect(snap.player_rule).toEqual(["*'s Journal"]);
    expect(snap.actors).toEqual(["Tam", "Tam"]);
  });
});

describe("file name and log line", () => {
  it("are as before", () => {
    expect(snapshotFileName("AbCdEfGh12345678")).toBe("journal-pages-AbCdEfGh12345678.json");
    expect(snapshotLogLine("2026-12-01T18:02:11.000Z", "journal-pages-x.json", 26, 150))
      .toBe("Snapshot 2026-12-01T18:02:11.000Z: journal-pages-x.json (26 journals, 150 pages)");
  });
});
