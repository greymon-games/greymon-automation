// Audit Token Display: which actors' prototype tokens don't show name and bars to everyone.
import { describe, expect, it } from "vitest";
import { auditActors, auditHtml } from "../../scripts/gm-tools/audit-token-display/logic.js";

const MODES = { NONE: 0, CONTROL: 10, OWNER_HOVER: 20, HOVER: 30, OWNER: 40, ALWAYS: 50 };
const actor = (over) => ({ id: "a1", name: "Ana", type: "character", folder: "Party", displayName: 50, displayBars: 50, ...over });

describe("auditActors", () => {
  it("lists actors off on name, bars or both", () => {
    const off = auditActors([actor(), actor({ id: "a2", displayName: 30 }), actor({ id: "a3", displayBars: 0 }), actor({ id: "a4", displayName: 0, displayBars: 0 })], MODES);
    expect(off.map((a) => a.id)).toEqual(["a2", "a3", "a4"]);
  });
  it("is empty when every actor is fine", () => {
    expect(auditActors([actor()], MODES)).toEqual([]);
  });
});

describe("auditHtml", () => {
  it("counts in the heading and names the modes", () => {
    const html = auditHtml([actor({ displayName: 30 })], 5, MODES);
    expect(html).toContain("<strong>Token display audit:</strong> 1 of 5 actors differ.");
    expect(html).toContain("<td>HOVER</td><td>ALWAYS</td><td>a1</td>");
  });
  it("escapes names and folders", () => {
    expect(auditHtml([actor({ name: "<i>X</i>", folder: "A & B", displayName: 0 })], 1, MODES)).toContain("<td>&lt;i&gt;X&lt;/i&gt;</td><td>character</td><td>A &amp; B</td>");
  });
});
