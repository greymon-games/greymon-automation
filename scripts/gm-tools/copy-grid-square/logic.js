// Copy Grid Square (Slice 19): pure parts. The square rule is the fire links' own (fire.js), so a
// copied square always lights on the square clicked.

import { squareAt } from "../../run-sheet/fire.js";

/** The text to copy and the message for a click at canvas point (x, y), or a refusal. */
export function squareResult(grid, x, y, sceneName) {
  const square = squareAt(grid, x, y);
  if (square.error === "no-grid") return { level: "warn", text: `Copy Grid Square: ${sceneName} has no square grid.` };
  if (square.error) return { level: "warn", text: "Copy Grid Square: that point is off the map." };
  const text = `${square.col},${square.row}`;
  return { level: "info", text: `Square ${text} copied`, copy: text };
}

/** The message when the clipboard refused the text: the GM can still read it off the message. */
export function copyFailedText(square) {
  return `Square ${square}: not copied (the browser refused the clipboard). Type it into the note.`;
}

export const PROMPT_TEXT = "Copy Grid Square: click a square on the map. Escape or right click cancels.";
export const CANCELLED_TEXT = "Copy Grid Square: cancelled.";
