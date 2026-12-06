// @vitest-environment happy-dom
// Slice 14: Run Sheet messages and the token prompt in the window where the click happened
// (greymon-platform specs/014-detached-window-messages).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_MS, detachedDocument, hostApplication, notify, showToast } from "../scripts/run-sheet/feedback.js";
// token.js defines a settings menu class from Foundry's ApplicationV2 when it loads.
vi.hoisted(() => { globalThis.foundry = { applications: { api: { ApplicationV2: class {} } } }; });
const { getToken } = await import("../scripts/run-sheet/token.js");

/** A second document, as Foundry's "Detach Window" gives a journal. */
function detached() {
  const doc = document.implementation.createHTMLDocument("Journal");
  const sheet = doc.createElement("div");
  const control = doc.createElement("a");
  sheet.append(control);
  doc.body.append(sheet);
  return { doc, sheet, control };
}

const mainControl = () => {
  const a = document.createElement("a");
  document.body.append(a);
  return a;
};

const fakeTimers = () => {
  const calls = [];
  return { calls, setTimeout: (fn, ms) => calls.push({ fn, ms }) };
};

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("detachedDocument", () => {
  it("is null for a control in the main window, or no control", () => {
    expect(detachedDocument(mainControl())).toBeNull();
    expect(detachedDocument(undefined)).toBeNull();
  });

  it("is the control's own document when it is detached", () => {
    const { doc, control } = detached();
    expect(detachedDocument(control)).toBe(doc);
  });
});

describe("showToast", () => {
  it("adds a toast with the level and text to that document", () => {
    const { doc } = detached();
    const toast = showToast(doc, "warn", "Not played: bot is down", fakeTimers());
    expect(toast.ownerDocument).toBe(doc);
    expect(toast.className).toBe("greymon-toast warn");
    expect(toast.textContent).toBe("Not played: bot is down");
    expect(doc.getElementById("greymon-toasts").contains(toast)).toBe(true);
    expect(document.getElementById("greymon-toasts")).toBeNull();
  });

  it("stacks toasts in one box and removes the box with the last one", () => {
    const { doc } = detached();
    const timers = fakeTimers();
    showToast(doc, "info", "one", timers);
    showToast(doc, "error", "two", timers);
    expect(doc.querySelectorAll("#greymon-toasts .greymon-toast")).toHaveLength(2);
    expect(timers.calls.map((c) => c.ms)).toEqual([TOAST_MS.info, TOAST_MS.error]);
    timers.calls[0].fn();
    expect(doc.querySelectorAll(".greymon-toast")).toHaveLength(1);
    timers.calls[1].fn();
    expect(doc.getElementById("greymon-toasts")).toBeNull();
  });

  it("goes away when clicked", () => {
    const { doc } = detached();
    const toast = showToast(doc, "info", "Shown to players", fakeTimers());
    toast.dispatchEvent(new Event("click"));
    expect(doc.querySelector(".greymon-toast")).toBeNull();
  });
});

describe("notify", () => {
  let notifications;
  beforeEach(() => {
    notifications = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    vi.stubGlobal("ui", { notifications });
  });

  it("a main-window click: Foundry's notification only, as before", () => {
    notify("info", "Shown to players", mainControl());
    expect(notifications.info).toHaveBeenCalledWith("Shown to players");
    expect(document.querySelector(".greymon-toast")).toBeNull();
  });

  it("a detached-window click: the main window's notification and a toast where the click was", () => {
    const { doc, control } = detached();
    notify("error", "Scene not found: Cellar", control);
    expect(notifications.error).toHaveBeenCalledWith("Scene not found: Cellar");
    expect(doc.querySelector(".greymon-toast.error").textContent).toBe("Scene not found: Cellar");
  });

  it("no control (a sound from a GM tool): main window only", () => {
    notify("warn", "Not done: no voice bot token.");
    expect(notifications.warn).toHaveBeenCalledOnce();
  });
});

describe("hostApplication", () => {
  it("finds the detached sheet that holds the control", () => {
    const { sheet, control } = detached();
    const other = { element: document.createElement("div"), renderChild() {} };
    const host = { element: sheet, renderChild() {} };
    expect(hostApplication(control, new Map([["a", other], ["b", host]]))).toBe(host);
  });

  it("is null in the main window, or when Foundry has no renderChild (before V14)", () => {
    const { sheet, control } = detached();
    expect(hostApplication(mainControl(), new Map([["b", { element: document.body, renderChild() {} }]]))).toBeNull();
    expect(hostApplication(control, new Map([["b", { element: sheet }]]))).toBeNull();
  });
});

describe("getToken", () => {
  /** A stand-in for Foundry's DialogV2: answers with `answer` when rendered, then closes. */
  function stubFoundry(apps, answer) {
    const rendered = [];
    class DialogV2 extends EventTarget {
      constructor(config) { super(); this.config = config; }
      static prompt = vi.fn(async () => answer);
      submit() {
        this.config.submit(answer);
        this.dispatchEvent(new Event("close"));
      }
    }
    vi.stubGlobal("foundry", { applications: { api: { DialogV2 }, instances: apps } });
    return { DialogV2, rendered };
  }

  it("returns the stored token without asking", async () => {
    window.localStorage.setItem("gcv.token", "kept");
    expect(await getToken(detached().control)).toBe("kept");
  });

  it("a main-window click asks with Foundry's prompt, in the main window", async () => {
    const { DialogV2 } = stubFoundry(new Map(), " typed ");
    expect(await getToken(mainControl())).toBe("typed");
    expect(DialogV2.prompt).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem("gcv.token")).toBe("typed");
  });

  it("a detached-window click opens the prompt as a child of that journal sheet", async () => {
    const { sheet, control } = detached();
    const children = [];
    const host = { element: sheet, renderChild: vi.fn(async (dialog) => { children.push(dialog); dialog.submit(); }) };
    const { DialogV2 } = stubFoundry(new Map([["sheet", host]]), "secret");
    expect(await getToken(control)).toBe("secret");
    expect(DialogV2.prompt).not.toHaveBeenCalled();
    expect(host.renderChild).toHaveBeenCalledWith(children[0], { force: true });
    expect(children[0].config.window.title).toBe("Voice bot token");
  });

  it("closing the detached prompt without saving gives no token", async () => {
    const { sheet, control } = detached();
    const host = { element: sheet, renderChild: async (dialog) => dialog.dispatchEvent(new Event("close")) };
    stubFoundry(new Map([["sheet", host]]), "unused");
    expect(await getToken(control)).toBeNull();
    expect(window.localStorage.getItem("gcv.token")).toBeNull();
  });

  it("falls back to the main-window prompt if the child window can't open", async () => {
    const { sheet, control } = detached();
    const host = { element: sheet, renderChild: async () => { throw new Error("no"); } };
    const { DialogV2 } = stubFoundry(new Map([["sheet", host]]), "fallback");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getToken(control)).toBe("fallback");
    expect(DialogV2.prompt).toHaveBeenCalledOnce();
  });
});
