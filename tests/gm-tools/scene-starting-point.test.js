// Scene Starting Point: what a reset would change, and the messages.
import { describe, expect, it } from "vitest";
import { diffStartingPoint, introHtml, resetConfirmHtml, resetReportHtml, saveSummary } from "../../scripts/gm-tools/scene-starting-point/logic.js";

const saved = [
  { _id: "t1", name: "Ana", actorLink: true, hidden: false },
  { _id: "t2", name: "Guard", actorLink: false, hidden: true },
  { _id: "t3", name: "Bo", actorLink: true, hidden: false },
  { _id: "t4", name: "Ana", actorLink: true, hidden: false },
];
const current = [{ id: "t1", name: "Ana" }, { id: "t3", name: "Bo" }, { id: "t9", name: "Horse" }];

describe("diffStartingPoint", () => {
  it("finds tokens added and deleted since, and the linked actor names once each", () => {
    expect(diffStartingPoint(saved, current)).toEqual({
      extra: ["Horse"], missing: ["Guard", "Ana"], linkedNames: ["Ana", "Bo"],
    });
  });
  it("is empty when nothing changed", () => {
    expect(diffStartingPoint([saved[2]], [{ id: "t3", name: "Bo" }])).toEqual({ extra: [], missing: [], linkedNames: ["Bo"] });
  });
});

describe("saveSummary", () => {
  it("counts tokens and hidden ones", () => {
    expect(saveSummary(saved)).toEqual({ count: 4, hidden: 1 });
  });
});

describe("introHtml", () => {
  it("describes a saved point", () => {
    expect(introHtml({ savedWhen: "1/2/2026", savedCount: 4, tokenCount: 3, combatCount: 1 }))
      .toBe("<p>Starting point saved <strong>1/2/2026</strong> with 4 token(s).</p>\n    <p>The scene has 3 token(s) now and 1 combat(s).</p>");
  });
  it("says when none is saved", () => {
    expect(introHtml({ savedWhen: null, savedCount: 0, tokenCount: 2, combatCount: 0 })).toContain("No starting point saved for this scene yet.");
  });
});

describe("resetConfirmHtml", () => {
  it("lists only what applies, escaped", () => {
    const html = resetConfirmHtml({ savedWhen: "then", extra: ["<Horse>"], missing: [], combatCount: 2, linkedNames: ["Ana"] });
    expect(html).toContain("<strong>Deletes</strong> 1 token(s) added since: &lt;Horse&gt;.");
    expect(html).not.toContain("Brings back");
    expect(html).toContain("<strong>Deletes</strong> 2 combat(s) on this scene.");
    expect(html).toContain("Linked actors keep their sheet HP and effects: Ana.");
  });
});

describe("resetReportHtml", () => {
  it("reports what the reset did", () => {
    expect(resetReportHtml({ sceneName: "Mill", savedCount: 4, extra: ["Horse"], missing: ["Guard"], combatCount: 0 }))
      .toBe("<p><strong>Reset Mill to its starting point</strong></p><ul><li>4 token(s) restored.</li><li>Deleted: Horse.</li><li>Brought back: Guard.</li></ul>");
  });
});
