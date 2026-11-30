// Find my token: which token comes next, and the messages.
import { describe, expect, it } from "vitest";
import { findMessage, nextIndex, orderTokens } from "../../scripts/gm-tools/find-my-token/logic.js";

const t = (id, actorId) => ({ id, actorId });

describe("orderTokens", () => {
  it("puts the assigned character's tokens first, then the others in scene order", () => {
    const tokens = [t("pet", "a-pet"), t("pc", "a-pc"), t("mount", "a-mount")];
    expect(orderTokens(tokens, "a-pc").map((x) => x.id)).toEqual(["pc", "pet", "mount"]);
  });
  it("keeps scene order when there is no assigned character", () => {
    expect(orderTokens([t("x", "1"), t("y", "2")], null).map((x) => x.id)).toEqual(["x", "y"]);
  });
});

describe("nextIndex", () => {
  it("starts at the first token and cycles", () => {
    expect(nextIndex(undefined, 3)).toBe(0);
    expect(nextIndex(0, 3)).toBe(1);
    expect(nextIndex(2, 3)).toBe(0);
  });
  it("restarts when the number of tokens shrank", () => {
    expect(nextIndex(4, 2)).toBe(1);
  });
});

describe("findMessage", () => {
  it("needs a scene", () => {
    expect(findMessage({ hasScene: false })).toBe("Find My Token: no scene is being viewed.");
  });
  it("sends a GM without a character to Token finder", () => {
    expect(findMessage({ hasScene: true, isGM: true, hasCharacter: false, count: 2 }))
      .toBe("Find My Token: the GM has no assigned character. Use the Token Finder macro instead.");
  });
  it("says when none of the user's tokens are here", () => {
    expect(findMessage({ hasScene: true, isGM: false, hasCharacter: true, count: 0 }))
      .toBe("Find My Token: none of your tokens are on this scene.");
  });
  it("is null when there is a token to go to", () => {
    expect(findMessage({ hasScene: true, isGM: false, hasCharacter: true, count: 1 })).toBeNull();
  });
});
