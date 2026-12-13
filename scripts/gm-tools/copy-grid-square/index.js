// Copy Grid Square (GM): waits for one click on the canvas, then copies that square as
// "<column>,<row>" for a fire link in a vault note (Slice 19). Escape or a right click cancels.

import { CANCELLED_TEXT, PROMPT_TEXT, copyFailedText, squareResult } from "./logic.js";

let pending = null;

export default async function copyGridSquare() {
  const scene = canvas.scene;
  if (!scene) return ui.notifications.warn("Copy Grid Square: no scene is being viewed.");
  if (pending) pending.cancel();
  ui.notifications.info(PROMPT_TEXT);

  const point = await new Promise((resolve) => {
    const view = canvas.app.view;
    const onDown = (event) => {
      if (event.button === 2) return done(null);
      if (event.button !== 0) return undefined;
      event.preventDefault();
      event.stopPropagation();
      const p = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
      return done(p);
    };
    const onKey = (event) => {
      if (event.key === "Escape") done(null);
    };
    function done(value) {
      view.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
      pending = null;
      resolve(value);
    }
    view.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    pending = { cancel: () => done(null) };
  });
  if (!point) return ui.notifications.info(CANCELLED_TEXT);

  const d = scene.dimensions;
  const grid = { type: scene.grid.type, size: scene.grid.size, sceneX: d.sceneX, sceneY: d.sceneY, sceneWidth: d.sceneWidth, sceneHeight: d.sceneHeight };
  const result = squareResult(grid, point.x, point.y, scene.name);
  if (!result.copy) return ui.notifications.warn(result.text);
  try {
    await navigator.clipboard.writeText(result.copy);
  } catch {
    return ui.notifications.warn(copyFailedText(result.copy));
  }
  ui.notifications.info(result.text);
  return result.copy;
}
