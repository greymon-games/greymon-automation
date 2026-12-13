// @vitest-environment happy-dom
// Shown videos play from the start, once, with sound; muted with an unmute button if the browser
// refuses sound (fix for the "video does not start" report, 2026-12-13).
import { afterEach, describe, expect, it, vi } from "vitest";
import { onRenderImagePopout, playWithSound } from "../scripts/run-sheet/video-popout.js";

function popout({ refuseSound = false, refuseAll = false } = {}) {
  const figure = document.createElement("figure");
  const video = document.createElement("video");
  video.setAttribute("autoplay", "");
  video.setAttribute("loop", "");
  video.muted = true;
  video.loop = true;
  figure.append(video);
  document.body.append(figure);
  video.pause = vi.fn();
  video.play = vi.fn(() => {
    if (refuseAll) return Promise.reject(Object.assign(new Error("no"), { name: "NotSupportedError" }));
    if (refuseSound && !video.muted) return Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    return Promise.resolve();
  });
  return { figure, video };
}

afterEach(() => { document.body.innerHTML = ""; });

describe("playWithSound", () => {
  it("plays from the start, once, unmuted", async () => {
    const { video } = popout();
    expect(await playWithSound(video)).toBe("sound");
    expect(video.muted).toBe(false);
    expect(video.loop).toBe(false);
    expect(video.hasAttribute("loop")).toBe(false);
    expect(video.currentTime).toBe(0);
    expect(video.play).toHaveBeenCalledTimes(1);
  });

  it("falls back to muted with an unmute button when sound is refused", async () => {
    const { figure, video } = popout({ refuseSound: true });
    expect(await playWithSound(video)).toBe("muted");
    expect(video.muted).toBe(true);
    const button = figure.querySelector(".greymon-video-unmute");
    expect(button).not.toBeNull();
    video.play = vi.fn(() => Promise.resolve());
    button.click();
    expect(video.muted).toBe(false);
    expect(video.play).toHaveBeenCalled();
    expect(figure.querySelector(".greymon-video-unmute")).toBeNull();
  });

  it("reports a video that will not play at all", async () => {
    const { figure, video } = popout({ refuseAll: true });
    expect(await playWithSound(video)).toBe("failed");
    expect(figure.querySelector(".greymon-video-unmute")).toBeNull();
  });
});

describe("onRenderImagePopout", () => {
  it("ignores an image popout", () => {
    const el = document.createElement("div");
    el.innerHTML = "<figure><img src='a.webp'></figure>";
    expect(() => onRenderImagePopout({}, el)).not.toThrow();
  });

  it("starts a video once, even if the popout renders again", async () => {
    const { figure, video } = popout();
    onRenderImagePopout({}, figure);
    onRenderImagePopout({}, figure);
    await Promise.resolve();
    expect(video.play).toHaveBeenCalledTimes(1);
    expect(video.muted).toBe(false);
  });
});
