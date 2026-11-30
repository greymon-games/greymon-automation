// Vault Journal Sync: finding the sync file, the per-entry decision and the log (Slice 4 contract).
import { describe, expect, it } from "vitest";
import { entryPlan, logHtml, pickSyncUrl, whoChanged } from "../../scripts/gm-tools/vault-journal-sync/logic.js";

describe("pickSyncUrl", () => {
  const base = "https://assets.example/acct/camp/_sync/";
  it("finds journal-sync.json by its exact file name", () => {
    expect(pickSyncUrl([`${base}journal-pages-x.json`, `${base}old-journal-sync.json`, `${base}journal-sync.json`])).toBe(`${base}journal-sync.json`);
  });
  it("ignores a query string on the listed URL", () => {
    expect(pickSyncUrl([`${base}journal-sync.json?v=2`])).toBe(`${base}journal-sync.json?v=2`);
  });
  it("is null when the file isn't there", () => {
    expect(pickSyncUrl([`${base}journal-pages-x.json`])).toBeNull();
    expect(pickSyncUrl([])).toBeNull();
  });
});

describe("entryPlan", () => {
  const journal = { name: "Chapter 2" };
  const page = { id: "p1", name: "Act 7", fp: "aaa", changedBy: "Ana", changedAt: "2026-12-01T17:40:00.000Z" };
  it("reports a missing journal and a missing page", () => {
    expect(entryPlan({ journal: "j9", name: "X", page: "p1" }, null, null))
      .toEqual({ skip: "MISSING JOURNAL j9 (X)" });
    expect(entryPlan({ journal: "j1", name: "X", page: "p9" }, journal, null))
      .toEqual({ skip: "MISSING PAGE p9 (Chapter 2 / X)" });
  });
  it("skips a page changed since the snapshot unless it is an overwrite", () => {
    expect(entryPlan({ page: "p1", expect: "bbb" }, journal, page))
      .toEqual({ skip: "CHANGED SINCE SNAPSHOT: Chapter 2 / Act 7 (by Ana, 2026-12-01T17:40:00.000Z)" });
    expect(entryPlan({ page: "p1", expect: "bbb", overwrite: true }, journal, page)).toEqual({ write: "overwritten" });
  });
  it("updates when the fingerprint matches, or when there is nothing to expect (old sync files)", () => {
    expect(entryPlan({ page: "p1", expect: "aaa" }, journal, page)).toEqual({ write: "updated" });
    expect(entryPlan({ page: "p1" }, journal, page)).toEqual({ write: "updated" });
  });
  it("creates a page when the entry has no page id", () => {
    expect(entryPlan({ page: "", name: "New" }, journal, null)).toEqual({ create: true });
  });
});

describe("whoChanged", () => {
  it("falls back when Foundry doesn't know", () => {
    expect(whoChanged(null, null)).toBe("unknown, ?");
  });
});

describe("logHtml", () => {
  it("is the Slice 4 log page, escaping only &, < and >", () => {
    expect(logHtml("2026-12-01T18:00:00.000Z", 2, ["updated: A / B's <page> & more"]))
      .toBe("<p>Run 2026-12-01T18:00:00.000Z: 2 entries.</p><ul><li>updated: A / B's &lt;page&gt; &amp; more</li></ul>");
  });
});
