// Player Battle Countdown: pure parts.

/** The countdown chat card. */
export function countdownCard(flavor, remaining) {
  return `<b>${flavor}</b><br>Time remaining: ${remaining}s`;
}

/**
 * The "Countdown end sound" setting: "Soundboard|Sound" → { soundboard, sound }; empty → null (no
 * sound, FR-016). Anything else throws a message naming the setting.
 */
export function parseSoundSetting(text) {
  const value = (text ?? "").trim();
  if (!value) return null;
  const parts = value.split("|").map((p) => p.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error("Countdown end sound must be written Soundboard|Sound (a Kenku soundboard and sound). Fix it in the Greymon Automation settings.");
  }
  return { soundboard: parts[0], sound: parts[1] };
}
