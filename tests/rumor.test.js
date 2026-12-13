// @vitest-environment happy-dom
// Slice 20: rumor tables. Parsing, the roll formula, the decision, the journal line, reading the
// table and the GM's messages. The rumors here are made up.
import { describe, expect, it } from "vitest";
import {
  DSN_FACES, NOTHING_NEW, RUMORS_PATTERN, RUMOR_PATTERN, appendToLastList, chatContent, decide,
  dieFor, escapeHtml, heardAt, journalDate, journalItem, journalProblem, parseRumor, parseRumors,
  placeKey, rumorCount, rumorLog, rumorMessage, rumorRow, voicePart, withHeard, withoutHeard,
} from "../scripts/run-sheet/rumor.js";

const all = (pattern, parse, text) => [...text.matchAll(pattern)].map(parse);

describe("parsing", () => {
  it("a roll tag with a date", () => {
    expect(all(RUMORS_PATTERN, parseRumors, "@Rumors[The Brass Kettle|Monday, May 1 (Day 50)]{Roll for a rumor}"))
      .toEqual([{ place: "The Brass Kettle", when: "Monday, May 1 (Day 50)", label: "Roll for a rumor" }]);
  });

  it("a roll tag with no date", () => {
    expect(all(RUMORS_PATTERN, parseRumors, "@Rumors[Mill Yard|]{Roll}")).toEqual([{ place: "Mill Yard", when: "", label: "Roll" }]);
  });

  it("a pick tag", () => {
    expect(all(RUMOR_PATTERN, parseRumor, "@Rumor[3|Assets/audio/Test/Miller - The Mill.mp3]{Tell}"))
      .toEqual([{ number: 3, path: "Assets/audio/Test/Miller - The Mill.mp3", label: "Tell" }]);
  });

  it("the two patterns don't match each other's tags", () => {
    expect([..."@Rumors[A|]{Roll}".matchAll(RUMOR_PATTERN)]).toHaveLength(0);
    expect([..."@Rumor[1|a.mp3]{Tell}".matchAll(RUMORS_PATTERN)]).toHaveLength(0);
  });
});

describe("dieFor", () => {
  it("rolls the table's own die when Dice So Nice draws it", () => {
    expect(dieFor(2)).toBe("1d2");
    expect(dieFor(5)).toBe("1d5");
    expect(dieFor(12)).toBe("1d12");
  });

  it("rolls the next drawn die with a reroll above the table size", () => {
    expect(dieFor(9)).toBe("1d10rr>9");
    expect(dieFor(11)).toBe("1d12rr>11");
    expect(dieFor(13)).toBe("1d14rr>13");
  });

  it("refuses an empty table", () => {
    expect(() => dieFor(0)).toThrow();
  });

  it("every drawn size is its own die", () => {
    for (const f of DSN_FACES) expect(dieFor(f)).toBe(`1d${f}`);
  });
});

describe("heard record", () => {
  it("place keys have no dots or spaces", () => {
    expect(placeKey("St. Anne's Common Room")).toBe("st-anne-s-common-room");
    expect(placeKey("  ")).toBe("place");
  });

  it("reads, adds and removes", () => {
    const flag = { "mill-yard": [3, 1] };
    expect(heardAt(flag, "Mill Yard")).toEqual([3, 1]);
    expect(heardAt(undefined, "Mill Yard")).toEqual([]);
    expect(withHeard([3, 1], 2)).toEqual([1, 2, 3]);
    expect(withHeard([1], 1)).toEqual([1]);
    expect(withoutHeard([1, 2, 3], 2)).toEqual([1, 3]);
  });
});

describe("decide", () => {
  it("a roll on an unheard rumor tells it", () => {
    expect(decide({ kind: "roll", result: 2, heard: [1] })).toEqual({ outcome: "tell", number: 2 });
  });

  it("a roll on a heard rumor gives nothing new", () => {
    expect(decide({ kind: "roll", result: 1, heard: [1] })).toEqual({ outcome: "nothing-new", number: 1 });
  });

  it("a pick ignores the result", () => {
    expect(decide({ kind: "pick", number: 3, result: 1, heard: [1] })).toEqual({ outcome: "tell", number: 3 });
  });

  it("a pick on a heard rumor retells it", () => {
    expect(decide({ kind: "pick", number: 1, result: 2, heard: [1] })).toEqual({ outcome: "retell", number: 1 });
  });
});

describe("journal line", () => {
  it("drops the day count from the date", () => {
    expect(journalDate("Monday, May 1, 1300 (Day 50)")).toBe("Monday, May 1, 1300");
    expect(journalDate("Day 3")).toBe("Day 3");
    expect(journalDate("")).toBe("");
  });

  it("teller, place and date in brackets, escaped", () => {
    expect(journalItem({ journal: "The mill burned <again>", teller: "A miller", place: "Mill Yard", when: "May 1 (Day 50)" }))
      .toBe("<li>The mill burned &lt;again&gt; (A miller, Mill Yard, May 1)</li>");
  });

  it("no date", () => {
    expect(journalItem({ journal: "Bread is dear", teller: "A baker", place: "Market", when: "" }))
      .toBe("<li>Bread is dear (A baker, Market)</li>");
  });

  it("appends to the last list, on its own line", () => {
    const page = "<ul>\n<li>a</li>\n</ul>\n<h2>Chapter 2</h2>\n<ul>\n<li>b</li>\n</ul>";
    expect(appendToLastList(page, "<li>c</li>")).toBe("<ul>\n<li>a</li>\n</ul>\n<h2>Chapter 2</h2>\n<ul>\n<li>b</li>\n<li>c</li>\n</ul>");
  });

  it("appends after a nested list's outer item", () => {
    const page = "<ul><li>a<ul><li>a1</li></ul></li></ul>";
    expect(appendToLastList(page, "<li>c</li>")).toBe("<ul><li>a<ul><li>a1</li></ul></li>\n<li>c</li>\n</ul>");
  });

  it("an ordered list counts too", () => {
    expect(appendToLastList("<ol><li>a</li></ol>", "<li>b</li>")).toBe("<ol><li>a</li>\n<li>b</li>\n</ol>");
  });

  it("a page with no list gets one", () => {
    expect(appendToLastList("<p>News</p>", "<li>c</li>")).toBe("<p>News</p>\n<ul>\n<li>c</li>\n</ul>");
    expect(appendToLastList("", "<li>c</li>")).toBe("<ul>\n<li>c</li>\n</ul>");
  });

  it("names the missing setting, journal or page", () => {
    expect(journalProblem({ journalName: "", pageName: "P" })).toMatch(/Rumor journal/);
    expect(journalProblem({ journalName: "J", pageName: "" })).toMatch(/Rumor page/);
    expect(journalProblem({ journalName: "J", pageName: "P", journal: null })).toBe('journal "J" not found');
    expect(journalProblem({ journalName: "J", pageName: "P", journal: {}, page: null })).toBe('page "P" not found in J');
    expect(journalProblem({ journalName: "J", pageName: "P", journal: {}, page: {} })).toBeNull();
  });
});

describe("chat", () => {
  it("place and line, escaped", () => {
    expect(chatContent({ place: "Mill & Yard", journal: 'He said "no"' }))
      .toBe('<p class="greymon-rumor-place"><em>Mill &amp; Yard</em></p><p>He said &quot;no&quot;</p>');
  });

  it("escapes quotes", () => {
    expect(escapeHtml("it's")).toBe("it&#39;s");
  });

  it("nothing new", () => {
    expect(NOTHING_NEW).toBe("Nothing new was learned.");
  });
});

function table({ gm = true } = {}) {
  const el = document.createElement("table");
  el.innerHTML = `<thead><tr><th>#</th><th>Rumor</th><th>Teller</th><th>Journal</th>${gm ? "<th>GM</th>" : ""}<th></th></tr></thead>
    <tbody>
      <tr><td>1</td><td>The mill</td><td>A miller</td><td>The mill <em>burned</em></td>${gm ? "<td>Flavor</td>" : ""}
        <td><a class="greymon-rumor" data-number="1" data-path="Assets/audio/a.mp3">Tell</a></td></tr>
      <tr><td>2</td><td>Bread</td><td>A baker</td><td>Bread is dear</td>${gm ? "<td>True</td>" : ""}
        <td><a class="greymon-rumor" data-number="2" data-path="Assets/audio/b.mp3">Tell</a></td></tr>
    </tbody>`;
  return el;
}

describe("rumorRow", () => {
  it("reads a row by number, columns by header", () => {
    const row = rumorRow(table(), 1);
    expect(row).toMatchObject({ number: 1, name: "The mill", teller: "A miller", journal: "The mill burned", path: "Assets/audio/a.mp3" });
  });

  it("works without a GM column", () => {
    expect(rumorRow(table({ gm: false }), 2)).toMatchObject({ teller: "A baker", journal: "Bread is dear", path: "Assets/audio/b.mp3" });
  });

  it("null for a number not in the table", () => {
    expect(rumorRow(table(), 5)).toBeNull();
  });

  it("counts the rumors", () => {
    expect(rumorCount(table())).toBe(2);
  });
});

describe("rumorMessage", () => {
  const ok = { level: "info", text: "Rumor: playing", clearToken: false };
  const base = { number: 3, name: "The mill", journalName: "Party Journal" };

  it("told", () => {
    expect(rumorMessage("tell", { ...base, voice: ok, chat: { ok: true }, journal: { ok: true } }).text)
      .toBe("Rumor 3, The mill: playing, posted to chat and Party Journal");
  });

  it("retold", () => {
    expect(rumorMessage("retell", { ...base, voice: ok, chat: { ok: true }, journal: { skipped: true } }).text)
      .toBe("Rumor 3, The mill: playing, posted to chat, already in the journal");
  });

  it("voice bot down: the rest still reported, as an error", () => {
    const m = rumorMessage("tell", { ...base, voice: voicePart({ networkError: true }), chat: { ok: true }, journal: { ok: true } });
    expect(m).toMatchObject({ level: "error", text: "Rumor 3, The mill: posted to chat and Party Journal. Not played: Voice bot not running." });
  });

  it("no token", () => {
    expect(rumorMessage("tell", { ...base, voice: { noToken: true }, chat: { ok: true }, journal: { ok: true } }))
      .toMatchObject({ level: "warn", text: "Rumor 3, The mill: posted to chat and Party Journal. Not played: no voice bot token." });
  });

  it("journal not set", () => {
    const m = rumorMessage("tell", { ...base, voice: ok, chat: { ok: true }, journal: { error: "set Rumor page in the module settings" } });
    expect(m).toMatchObject({ level: "warn", text: "Rumor 3, The mill: playing, posted to chat. Not added to the journal: set Rumor page in the module settings." });
  });

  it("a rejected token is cleared", () => {
    const m = rumorMessage("tell", { ...base, voice: voicePart({ status: 401, body: {} }), chat: { ok: true }, journal: { ok: true } });
    expect(m.clearToken).toBe(true);
  });

  it("nothing new and unheard", () => {
    expect(rumorMessage("nothing-new", base).text).toBe("Rolled 3, The mill: already heard");
    expect(rumorMessage("unheard", base).text).toBe("Marked unheard: The mill");
  });

  it("errors", () => {
    expect(rumorMessage({ error: "no-page" }).text).toBe("Not rolled: open the rumors on their journal page");
    expect(rumorMessage({ error: "no-row", number: 7 }).text).toBe("Not rolled: rumor 7 is not in the table");
    expect(rumorMessage({ error: "failed", message: "boom" })).toMatchObject({ level: "error", text: "Not rolled: boom" });
  });
});

describe("rumorLog", () => {
  it("one record per click", () => {
    expect(rumorLog("The mill", { level: "warn", text: "x" }, 12.6, { action: "roll" })).toEqual({
      event: "rumor", level: "warning", message: "x",
      attributes: { kind: "rumor", label: "The mill", outcome: "problem", durationMs: 13, action: "roll" },
    });
  });
});
