// Player Battle Countdown: pure parts.

/** The countdown chat card. */
export function countdownCard(flavor, remaining) {
  return `<b>${flavor}</b><br>Time remaining: ${remaining}s`;
}

/**
 * The "Countdown end sound" setting: a vault path under Assets/audio, normally an SFX file, played on
 * the Greymon Effects bot → { path }; empty → null (no sound, FR-016). Anything else (for example the
 * old Kenku "Soundboard|Sound" form) throws a message naming the setting.
 */
export function parseSoundSetting(text) {
  const path = (text ?? "").trim().replace(/\\/g, "/");
  if (!path) return null;
  const parts = path.split("/");
  if (parts[0] !== "Assets" || parts[1] !== "audio" || parts.length < 3 || parts.includes("..")
      || parts.some((part) => !part) || path.includes("|")) {
    throw new Error(
      "Countdown end sound must be a vault path under Assets/audio, for example "
      + "Assets/audio/Shared/SFX/<file>.mp3. Fix it in the Greymon Automation settings.",
    );
  }
  return { path };
}
