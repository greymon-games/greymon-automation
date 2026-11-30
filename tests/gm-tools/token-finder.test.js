// Token finder: grouping by disposition and the row text.
import { describe, expect, it } from "vitest";
import { finderHtml, groupTokens, tokenRow } from "../../scripts/gm-tools/token-finder/logic.js";

const tok = (over) => ({ id: "t1", name: "Ana", disposition: 1, hp: null, elevation: 0, hidden: false, ...over });

describe("groupTokens", () => {
  it("groups by disposition in a fixed order, names sorted, empty groups left out", () => {
    const groups = groupTokens([
      tok({ id: "a", name: "Wolf", disposition: -1 }),
      tok({ id: "b", name: "Bo", disposition: 1 }),
      tok({ id: "c", name: "Ana", disposition: 1 }),
      tok({ id: "d", name: "Shade", disposition: -2 }),
    ]);
    expect(groups.map((g) => [g.label, g.tokens.map((t) => t.name)])).toEqual([
      ["Party / Friendly", ["Ana", "Bo"]],
      ["Hostile", ["Wolf"]],
      ["Secret", ["Shade"]],
    ]);
  });
});

describe("tokenRow", () => {
  it("shows HP, elevation and hidden", () => {
    const row = tokenRow(tok({ hp: { value: 7, max: 12 }, elevation: 10, hidden: true }));
    expect(row).toContain(`data-token-id="t1"`);
    expect(row).toContain(" · 7/12 HP · 10 ft up · hidden");
  });
  it("leaves out what a token doesn't have", () => {
    expect(tokenRow(tok())).toContain(`<span style="opacity:.7"></span>`);
  });
  it("escapes the name", () => {
    expect(tokenRow(tok({ name: "<b>X</b>" }))).toContain("&lt;b&gt;X&lt;/b&gt;");
  });
});

describe("finderHtml", () => {
  it("has a heading with a count per group", () => {
    const html = finderHtml(groupTokens([tok({ id: "a" }), tok({ id: "b", name: "Bo" })]));
    expect(html).toContain("<h3>Party / Friendly (2)</h3>");
  });
});
