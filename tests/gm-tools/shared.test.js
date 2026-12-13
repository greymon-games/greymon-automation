// Slice 5 foundation: shared helpers, the GM tool registry, the stub, the hand-edit check and the
// restore plan. All pure; the Foundry side is covered by live checks L0 to L4.
import { describe, expect, it } from "vitest";
import { escapeHtml, requireSetting, sha256Hex } from "../../scripts/gm-tools/shared.js";
import { GM_TOOLS, OWNERSHIP, findTool, validateEntry, validateRegistry } from "../../scripts/gm-tools/registry.js";
import { stubCommand } from "../../scripts/gm-tools/stub.js";
import { checkMacros, noticeText, restoreLogHtml, restorePlan } from "../../scripts/gm-tools/check.js";

// A made-up entry, valid in every field.
const entry = (over = {}) => ({
  tool: "sample-tool",
  name: "Sample Tool",
  macroId: "AbCdEfGh12345678",
  gmOnly: true,
  folder: "GM",
  ownership: { default: OWNERSHIP.NONE },
  firstVersion: "1.3.0",
  ...over,
});

describe("escapeHtml", () => {
  it("escapes the five HTML characters", () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jo'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jo&#39;&lt;/a&gt;");
  });
  it("turns null and undefined into an empty string", () => {
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
  });
});

describe("sha256Hex", () => {
  // Hex computed by the sync converter: greymon_sync.snapshot.fingerprint(text) (greymon-sync).
  // The macros and the converter must agree, or every page would look changed in Foundry.
  it("matches the converter's fingerprint for UTF-8 text", async () => {
    expect(await sha256Hex("<p>Café — “quoted” text, and a line\nbreak.</p>"))
      .toBe("d8a21f28ba8131a4630c09baf9746f801b5880d29430445631ea3cf286db31d4");
  });
  it("matches the converter for empty text", async () => {
    expect(await sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });
});

describe("requireSetting", () => {
  it("returns the trimmed value", () => {
    expect(requireSetting("  folder ", "Forge campaign folder")).toBe("folder");
  });
  it("names the missing setting", () => {
    expect(() => requireSetting("  ", "Forge campaign folder"))
      .toThrow("set Forge campaign folder in the Greymon Automation settings.");
    expect(() => requireSetting(undefined, "Sync folder")).toThrow("set Sync folder");
  });
});

describe("registry", () => {
  it("is valid as shipped", () => {
    expect(validateRegistry(GM_TOOLS)).toEqual([]);
  });
  it("accepts a complete entry", () => {
    expect(validateEntry(entry())).toEqual([]);
  });
  it("rejects missing or wrong fields", () => {
    const problems = validateEntry({ tool: "Bad Tool", name: "", macroId: "short", gmOnly: "yes", folder: 3, ownership: null, firstVersion: "" });
    expect(problems).toEqual(expect.arrayContaining([
      expect.stringContaining("tool"), expect.stringContaining("name"), expect.stringContaining("macroId"),
      expect.stringContaining("gmOnly"), expect.stringContaining("folder"), expect.stringContaining("ownership"),
      expect.stringContaining("firstVersion"),
    ]));
  });
  it("allows only find-my-token to be usable by players", () => {
    expect(validateEntry(entry({ gmOnly: false }))).toEqual([expect.stringContaining("gmOnly")]);
    expect(validateEntry(entry({ tool: "find-my-token", gmOnly: false, folder: "Party", ownership: { default: OWNERSHIP.OBSERVER } }))).toEqual([]);
  });
  it("rejects duplicate tools and macro IDs", () => {
    const problems = validateRegistry([entry(), entry({ name: "Other" }), entry({ tool: "other", name: "Other 2" })]);
    expect(problems).toEqual(expect.arrayContaining([expect.stringContaining("sample-tool"), expect.stringContaining("AbCdEfGh12345678")]));
  });
  it("finds a tool by key", () => {
    expect(findTool([entry()], "sample-tool").name).toBe("Sample Tool");
    expect(findTool([entry()], "nope")).toBeNull();
  });
});

describe("stubCommand", () => {
  it("is the fixed four-line stub of the world-macros contract", () => {
    expect(stubCommand(entry())).toBe([
      `// Greymon Automation GM tool "sample-tool". The code is in the module, not here; don't edit this macro.`,
      `const gmTools = game.modules.get("greymon-automation")?.api?.gmTools;`,
      `if (!gmTools) return ui.notifications.error("Sample Tool needs the Greymon Automation module. Enable it in Manage Modules.");`,
      `return gmTools.run("sample-tool", { scope, event: scope?.event ?? globalThis.event, macro: this });`,
    ].join("\n"));
  });
  it("varies only with the tool and name", () => {
    const a = stubCommand(entry({ macroId: "ZZZZZZZZZZZZZZZZ", folder: "Party" }));
    expect(a).toBe(stubCommand(entry()));
  });
  it("quotes a name safely", () => {
    expect(stubCommand(entry({ name: `Odd "Name"` }))).toContain(`"Odd \\"Name\\" needs`);
  });
});

describe("checkMacros", () => {
  const e = entry();
  const stub = stubCommand(e);
  const macro = (over = {}) => ({ id: e.macroId, name: e.name, type: "script", command: stub, ...over });

  it("is ok when name, type and command match", () => {
    expect(checkMacros([e], [macro()])).toEqual([
      expect.objectContaining({ tool: "sample-tool", status: "ok", reasons: [] }),
    ]);
  });
  it("ignores trailing whitespace on each line", () => {
    const padded = stub.split("\n").map((l) => `${l}   `).join("\n") + "\n\n";
    expect(checkMacros([e], [macro({ command: padded })])[0].status).toBe("ok");
  });
  it("reports name, type and command changes", () => {
    const [row] = checkMacros([e], [macro({ name: "Renamed", type: "chat", command: `${stub}\n// mine` })]);
    expect(row.status).toBe("changed");
    expect(row.reasons).toEqual(["name", "type", "command"]);
    expect(row.current).toEqual({ name: "Renamed", type: "chat", command: `${stub}\n// mine` });
  });
  it("reports a missing macro", () => {
    expect(checkMacros([e], [])[0]).toEqual(expect.objectContaining({ status: "missing", reasons: [], current: null }));
  });
  it("accepts a Map or any iterable of macros", () => {
    expect(checkMacros([e], new Map([[e.macroId, macro()]]).values())[0].status).toBe("ok");
  });
});

describe("noticeText", () => {
  it("is null when every macro is ok", () => {
    expect(noticeText([{ name: "A", status: "ok", reasons: [] }])).toBeNull();
  });
  it("names each changed and missing macro and says nothing changed", () => {
    expect(noticeText([
      { name: "Token finder", status: "changed", reasons: ["command"] },
      { name: "Preload Scenes", status: "missing", reasons: [] },
      { name: "Fine", status: "ok", reasons: [] },
    ])).toBe("Greymon Automation: GM tool macros changed by hand: Token finder (command), Preload Scenes (missing). "
      + "Nothing was changed. To put them back, use Configure Settings, Greymon Automation, Restore GM tool macros.");
  });
});

describe("restorePlan", () => {
  const a = entry();
  const b = entry({ tool: "other-tool", name: "Other Tool", macroId: "QwErTy1234567890" });
  const rows = checkMacros([a, b], [{ id: a.macroId, name: a.name, type: "script", command: "old code" }]);

  it("updates changed macros and recreates missing ones", () => {
    const plan = restorePlan(rows, [a, b]);
    expect(plan.update.map((u) => u.entry.tool)).toEqual(["sample-tool"]);
    expect(plan.update[0].data).toEqual({ name: "Sample Tool", type: "script", command: stubCommand(a) });
    expect(plan.create.map((c) => c.entry.tool)).toEqual(["other-tool"]);
    expect(plan.lines).toEqual([
      "Replace the command of Sample Tool (your version is kept in the Restore Log).",
      "Recreate Other Tool with ID QwErTy1234567890.",
    ]);
  });
  it("names every part that changes", () => {
    const [row] = checkMacros([a], [{ id: a.macroId, name: "Mine", type: "chat", command: "x" }]);
    expect(restorePlan([row], [a]).lines[0]).toBe("Replace the name, type and command of Sample Tool (your version is kept in the Restore Log).");
  });
  it("says all is well when nothing needs doing", () => {
    const ok = checkMacros([a], [{ id: a.macroId, name: a.name, type: "script", command: stubCommand(a) }]);
    expect(restorePlan(ok, [a])).toEqual({ update: [], create: [], lines: ["All GM tool macros are as the module expects."] });
  });
});

describe("restoreLogHtml", () => {
  it("keeps each old command, escaped, and lists recreated macros", () => {
    const a = entry();
    const b = entry({ tool: "other-tool", name: "Other Tool", macroId: "QwErTy1234567890" });
    const rows = checkMacros([a, b], [{ id: a.macroId, name: "Mine", type: "script", command: "if (a < b) return;" }]);
    const html = restoreLogHtml(restorePlan(rows, [a, b]), "2026-12-01T10:00:00.000Z");
    expect(html).toContain("2026-12-01T10:00:00.000Z");
    expect(html).toContain("Sample Tool (AbCdEfGh12345678)");
    expect(html).toContain("Old name: Mine");
    expect(html).toContain("<pre>if (a &lt; b) return;</pre>");
    expect(html).toContain("Recreated: Other Tool (QwErTy1234567890)");
  });
});

describe("registry at release 1.3.0", () => {
  // The 11 GM tools, their world macro names and IDs, folders and default ownership, as read from
  // the live world on 2026-11-29 (Slice 5 data model). A change here changes what Restore writes.
  const expected = [
    ["add-squads", "Add Squads to Combat", "Q1jAxRivOhJHmXKi"],
    ["scene-starting-point", "Scene Starting Point", "rXuuZSsElCUd3EGa"],
    ["vault-journal-sync", "Vault Journal Sync", "GAldGY9d1WhVqH7V"],
    ["vault-journal-snapshot", "Vault Journal Snapshot", "chStH3LsroCKN8Qg"],
    ["preload-scenes", "Preload Scenes", "exyDG2sEJybYqxBP"],
    ["hotbar-manager", "Hotbar Manager", "AtPgi2ZLD38hiwdT"],
    ["token-finder", "Token finder", "81oXuUsUiVYMemwN"],
    ["obs-combat-recorder", "OBS Combat Recorder", "sOqVfgNMbqeNgdnH"],
    ["audit-token-display", "Audit Token Display", "Lk2Fos5G789CUbTd"],
    ["player-battle-countdown", "Player Battle Countdown", "nCW9QPKWcn2xiAxI"],
    ["find-my-token", "Find my token", "fqiugsfvfqTOLE3M"],
    // Slice 19 (1.9.1): a new macro, created by Restore.
    ["copy-grid-square", "Copy Grid Square", "FtzOA0fOE1YDhA8O"],
  ];
  it("has exactly the 12 GM tools with their names and macro IDs", () => {
    expect(GM_TOOLS).toHaveLength(12);
    const actual = GM_TOOLS.map((e) => [e.tool, e.name, e.macroId]);
    expect(actual).toEqual(expect.arrayContaining(expected));
  });
  it("puts the GM tools in the GM folder, GM only, and Find my token in Party for players", () => {
    for (const e of GM_TOOLS) {
      if (e.tool === "find-my-token") {
        expect(e).toMatchObject({ gmOnly: false, folder: "Party", ownership: { default: OWNERSHIP.OBSERVER } });
      } else {
        expect(e).toMatchObject({ gmOnly: true, folder: "GM", ownership: { default: OWNERSHIP.NONE } });
      }
      expect(e.firstVersion).toBe(e.tool === "copy-grid-square" ? "1.9.1" : "1.3.0");
    }
  });
});
