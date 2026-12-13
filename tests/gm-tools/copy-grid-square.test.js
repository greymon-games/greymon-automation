// Slice 19: Copy Grid Square, pure parts.
import { describe, expect, it } from "vitest";
import { copyFailedText, squareResult } from "../../scripts/gm-tools/copy-grid-square/logic.js";
import { squareCentre } from "../../scripts/run-sheet/fire.js";

const grid = { type: 1, size: 140, sceneX: 0, sceneY: 0, sceneWidth: 2800, sceneHeight: 3220 };

describe("squareResult", () => {
  it("copies column,row", () => {
    expect(squareResult(grid, 1900, 1200, "W")).toEqual({ level: "info", text: "Square 14,9 copied", copy: "14,9" });
  });

  it("round-trips with the fire links' rule", () => {
    const { x, y } = squareCentre(grid, 7, 3);
    expect(squareResult(grid, x, y, "W").copy).toBe("7,3");
  });

  it("off the map and gridless scenes", () => {
    expect(squareResult(grid, -10, 5, "W").copy).toBeUndefined();
    expect(squareResult({ ...grid, type: 0 }, 5, 5, "W").text).toBe("Copy Grid Square: W has no square grid.");
  });

  it("clipboard refused", () => {
    expect(copyFailedText("14,9")).toContain("14,9");
  });
});
