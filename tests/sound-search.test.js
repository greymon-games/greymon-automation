// Sound Search (Slice 13): the GET /audio/search request, what the window shows for each reply, and
// searching as the GM types (latest reply wins). specs/013-sound-search in greymon-platform.
import { describe, expect, it, vi } from "vitest";
import {
  KINDS, SEARCH_DELAY_MS, buildSearchRequest, firstPlayable, makeSearcher, resultRow, searchView,
} from "../scripts/sound-search/logic.js";

const effect = { kind: "effects", title: "Door Slam", folder: "Chapter 1/SFX",
  path: "Assets/audio/Chapter 1/SFX/Door Slam.mp3", playlist: false, playable: true };
const playlist = { kind: "music", title: "Road Chase", folder: "Chapter 2/Music",
  path: "Assets/audio/Chapter 2/Music/Road Chase", playlist: true, playable: true };
const unbuilt = { kind: "ambience", title: "Cellar", folder: "Ambience mix",
  path: "Assets/audio/Shared/Ambience/Cellar.flac", playlist: false, playable: false,
  message: "Not built. Ask Claude to build it." };

describe("buildSearchRequest", () => {
  it("builds an authorized GET with the text, kind and limit", () => {
    const { url, init } = buildSearchRequest("http://127.0.0.1:8765/", "tok", "  wolf howl ", "effects");
    expect(url).toBe("http://127.0.0.1:8765/audio/search?q=wolf+howl&kind=effects&limit=50");
    expect(init).toEqual({ method: "GET", headers: { Authorization: "Bearer tok" } });
  });

  it("encodes what was typed and defaults the kind", () => {
    const { url } = buildSearchRequest("http://h:1", "t", "a&b=c/ é", "", 10);
    const params = new URL(url).searchParams;
    expect(params.get("q")).toBe("a&b=c/ é");
    expect(params.get("kind")).toBe("all");
    expect(params.get("limit")).toBe("10");
  });
});

describe("resultRow", () => {
  it("labels kind and folder", () => {
    expect(resultRow(effect)).toEqual({ title: "Door Slam", detail: "Effects · Chapter 1/SFX",
      path: effect.path, playable: true, note: "" });
    expect(resultRow(playlist).detail).toBe("Music playlist · Chapter 2/Music");
  });

  it("marks an unbuilt mix as not playable, with the bot's message", () => {
    expect(resultRow(unbuilt)).toMatchObject({ playable: false, note: "Not built. Ask Claude to build it.",
      detail: "Ambience · Ambience mix" });
  });

  it("every kind the bot returns has a label", () => {
    expect(KINDS.map((k) => k.value)).toEqual(["all", "ambience", "music", "effects", "dialogue"]);
  });
});

describe("searchView", () => {
  it("lists the results", () => {
    const view = searchView("door", { status: 200, body: { results: [effect, unbuilt], truncated: false } });
    expect(view.rows.map((r) => r.title)).toEqual(["Door Slam", "Cellar"]);
    expect(view).toMatchObject({ message: "", level: "info", clearToken: false });
  });

  it("says when the list is cut", () => {
    const view = searchView("d", { status: 200, body: { results: [effect], truncated: true } });
    expect(view.message).toBe("Showing the first 1. Type more to narrow.");
  });

  it("says when nothing matches", () => {
    expect(searchView(" zzz ", { status: 200, body: { results: [] } }).message).toBe('No sounds match "zzz".');
    expect(searchView("", { status: 200, body: { results: [] } }).message).toBe("No sounds of this kind.");
  });

  it("uses the Run Sheet's wording for failures", () => {
    expect(searchView("x", { networkError: true })).toMatchObject({ level: "error", message: "Voice bot not running", rows: [] });
    expect(searchView("x", { status: 401, body: null })).toMatchObject({ level: "error", clearToken: true });
    expect(searchView("x", { status: 400, body: { error: "kind must be ..." } }).message).toBe("Search failed: kind must be ...");
    expect(searchView("x", { status: 500, body: null }).message).toBe("Voice bot error: HTTP 500");
    expect(searchView("x", { status: 404, body: null }).message).toMatch(/no sound search yet/);
    expect(searchView("x", { noToken: true }).message).toBe("No voice bot token. Type again to enter it.");
  });
});

describe("firstPlayable", () => {
  it("skips rows that cannot play", () => {
    expect(firstPlayable([resultRow(unbuilt), resultRow(effect)]).title).toBe("Door Slam");
    expect(firstPlayable([resultRow(unbuilt)])).toBeNull();
    expect(firstPlayable([])).toBeNull();
  });
});

describe("makeSearcher", () => {
  it("waits for a pause in typing and sends one search", async () => {
    vi.useFakeTimers();
    try {
      const search = vi.fn(async (text) => text);
      const shown = [];
      const s = makeSearcher(search, (text, reply) => shown.push(reply));
      s.later("d", "all");
      s.later("do", "all");
      s.later("door", "all");
      await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS - 1);
      expect(search).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(search).toHaveBeenCalledTimes(1);
      expect(search).toHaveBeenCalledWith("door", "all");
      expect(shown).toEqual(["door"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows only the latest reply when an earlier one comes back last", async () => {
    const replies = {};
    const search = (text) => new Promise((resolve) => { replies[text] = resolve; });
    const shown = [];
    const s = makeSearcher(search, (text) => shown.push(text));
    const slow = s.now("wo", "all");
    const fast = s.now("wolf", "all");
    replies.wolf("wolf");
    await fast;
    replies.wo("wo");
    await slow;
    expect(shown).toEqual(["wolf"]);
  });

  it("now() cancels a search still waiting for the delay", async () => {
    vi.useFakeTimers();
    try {
      const search = vi.fn(async (text, kind) => `${text}/${kind}`);
      const shown = [];
      const s = makeSearcher(search, (_t, reply) => shown.push(reply));
      s.later("door", "all");
      await s.now("door", "music");
      await vi.advanceTimersByTimeAsync(SEARCH_DELAY_MS * 2);
      expect(search).toHaveBeenCalledTimes(1);
      expect(shown).toEqual(["door/music"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
