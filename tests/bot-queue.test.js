// Scene switches from @GoTo run one at a time in click order, and a switch that a later click has
// replaced before it started is skipped, so the last scene clicked is the one left active (T075).
import { describe, expect, it } from "vitest";
import { makeLatestQueue } from "../scripts/run-sheet/bot.js";

const tick = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeScene(name, log, ms = 20) {
  return async () => {
    log.push(`start ${name}`);
    await tick(ms);
    log.push(`end ${name}`);
    return name;
  };
}

describe("makeLatestQueue", () => {
  it("runs one task when clicks are far apart", async () => {
    const queue = makeLatestQueue();
    const log = [];
    expect(await queue(fakeScene("stables", log))).toBe("stables");
    expect(await queue(fakeScene("fight", log))).toBe("fight");
    expect(log).toEqual(["start stables", "end stables", "start fight", "end fight"]);
  });

  it("three quick clicks: the first (already under way) finishes, the middle is skipped, the last runs", async () => {
    const queue = makeLatestQueue();
    const log = [];
    const first = queue(fakeScene("fight", log, 50));
    await tick(5);
    const middle = queue(fakeScene("stables", log));
    await tick(5);
    const last = queue(fakeScene("fight again", log));
    expect(await Promise.all([first, middle, last])).toEqual(["fight", undefined, "fight again"]);
    expect(log).toEqual(["start fight", "end fight", "start fight again", "end fight again"]);
  });

  it("clicks queued before any has started: only the last runs", async () => {
    const queue = makeLatestQueue();
    const log = [];
    const results = await Promise.all([
      queue(fakeScene("fight", log)), queue(fakeScene("stables", log)), queue(fakeScene("fight again", log)),
    ]);
    expect(results).toEqual([undefined, undefined, "fight again"]);
    expect(log).toEqual(["start fight again", "end fight again"]);
  });

  it("never overlaps two tasks, even when the earlier one is slower", async () => {
    const queue = makeLatestQueue();
    const log = [];
    const slow = queue(fakeScene("slow", log, 60));
    await tick(5);
    const fast = queue(fakeScene("fast", log, 5));
    await Promise.all([slow, fast]);
    expect(log).toEqual(["start slow", "end slow", "start fast", "end fast"]);
  });

  it("a failed task does not block the next one", async () => {
    const queue = makeLatestQueue();
    const log = [];
    const failed = queue(async () => { throw new Error("no scene"); });
    await expect(failed).rejects.toThrow("no scene");
    expect(await queue(fakeScene("stables", log))).toBe("stables");
  });
});
