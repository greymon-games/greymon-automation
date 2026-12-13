// Shown videos play with sound (fix for the "video does not start" report, 2026-12-13).
//
// A Run Sheet @Show of a video (.webm, .mp4) uses core's "shareImage", like "Show Players". Core's
// ImagePopout renders the video as <video autoplay loop muted>, so a narrated video is silent and
// loops, and its dark first seconds look like a frozen frame. This runs on every client (players
// and GM) when an ImagePopout with a video renders: it plays the video from the start, once, with
// sound. A browser that refuses sound before the player has clicked the page gets the video muted
// with a "Click for sound" button over it, so the picture still starts.

const BUTTON_CLASS = "greymon-video-unmute";

/**
 * Play a popout's video from the start, once, with sound. Resolves to "sound" when the browser
 * allowed sound, "muted" when it only allowed muted playback (an unmute button is added), or
 * "failed" when the video would not play at all.
 */
export async function playWithSound(video) {
  video.loop = false;
  video.removeAttribute("loop");
  video.controls = true;
  video.pause();
  video.currentTime = 0;
  video.muted = false;
  video.volume = 1;
  try {
    await video.play();
    return "sound";
  } catch (err) {
    if (err?.name !== "NotAllowedError") return "failed";
  }
  video.muted = true;
  try {
    await video.play();
  } catch {
    return "failed";
  }
  addUnmuteButton(video);
  return "muted";
}

/** A button over the video that turns the sound on (a click is the gesture the browser wants). */
export function addUnmuteButton(video) {
  const holder = video.parentElement;
  if (!holder || holder.querySelector(`.${BUTTON_CLASS}`)) return;
  const button = video.ownerDocument.createElement("button");
  button.type = "button";
  button.className = BUTTON_CLASS;
  button.innerHTML = '<i class="fa-solid fa-volume-high"></i> Click for sound';
  button.addEventListener("click", (event) => {
    event.preventDefault();
    video.muted = false;
    if (video.ended || video.currentTime > 1) video.currentTime = 0;
    video.play().catch(() => {});
    button.remove();
  });
  holder.style.position ||= "relative";
  holder.append(button);
}

/** renderImagePopout hook: only acts on a popout that holds a video. */
export function onRenderImagePopout(app, element) {
  const root = element instanceof HTMLElement ? element : app?.element;
  const video = root?.querySelector?.("video");
  if (!video || video.dataset.greymonSound) return;
  video.dataset.greymonSound = "1";
  playWithSound(video).then((outcome) => {
    if (outcome === "failed") console.warn("Greymon Automation | a shown video would not play", video.currentSrc);
  });
}
