// Player Battle Countdown (GM): pauses the game and runs a 30-second countdown card in chat. At 0 it
// posts "Time's up!" and plays the "Countdown end sound" setting (a vault path) on the Greymon Effects
// bot via Greymon Voice,
// from the GM's browser (constitution principle V: Foundry clients play no session audio). If the
// sound can't play, the GM sees a warning; the pause and countdown are not affected.

import { countdownCard, parseSoundSetting } from "./logic.js";

const DURATION = 30; // seconds
const FLAVOR = "Countdown started!";
const END_MESSAGE = "Time's up!";

export default async function playerBattleCountdown() {
  // Read the sound first, so a malformed setting stops the tool before anything happens.
  const sound = parseSoundSetting(game.settings.get("greymon-automation", "countdownSound"));
  if (!sound) ui.notifications.info("Player Battle Countdown: no Countdown end sound is set, so it will end without a sound.");

  await game.togglePause(true, true);

  let remaining = DURATION;
  const card = await ChatMessage.create({ content: countdownCard(FLAVOR, remaining), speaker: { alias: "GM" } });

  const interval = setInterval(async () => {
    remaining -= 1;
    if (remaining > 0) {
      await card.update({ content: countdownCard(FLAVOR, remaining) });
      return;
    }
    clearInterval(interval);
    await card.update({ content: countdownCard(FLAVOR, 0) });
    await ChatMessage.create({ content: `<b>${END_MESSAGE}</b>`, speaker: { alias: "GM" } });
    if (sound) {
      // Loaded here, not at the top: the Run Sheet code needs Foundry's classes.
      const { playSound } = await import("../../run-sheet/actions.js");
      await playSound(sound.path, "Countdown end sound");
    }
  }, 1000);
  return undefined;
}
