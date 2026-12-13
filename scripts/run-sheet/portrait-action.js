// Slice 21: the Foundry side of portraits (thin; the rules are in portraits.js). Portraits belong to
// Ginzzzu's Portraits and NPC Dock: a world actor's flag portraitShown, written from this GM client,
// shows or hides its portrait on every client. One update call per click, never a toggle.

import {
  PORTRAIT_FLAG, PORTRAIT_MODULE, failedOutcome, hideMessage, hideOutcome, inactiveOutcome, portraitOutcome,
} from "./portraits.js";
import { hidePortraitsLog, newTraceparent } from "./telemetry.js";
import { notify } from "./feedback.js";
import { sendLog } from "./bot.js";
import { storedToken } from "./token.js";

const MODULE_ID = "greymon-automation";

const active = () => !!game.modules.get(PORTRAIT_MODULE)?.active;
const shown = (actor) => actor.getFlag(PORTRAIT_MODULE, PORTRAIT_FLAG) === true;

/** Show the named actors' portraits. Never throws: every problem is in the outcome. */
export async function showPortraits(names) {
  if (!active()) return inactiveOutcome();
  const outcome = portraitOutcome(names, (name) =>
    game.actors.contents.filter((a) => a.name === name).map((a) => ({ id: a.id, shown: shown(a) })));
  if (!outcome.updates.length) return outcome;
  try {
    await Actor.implementation.updateDocuments(outcome.updates);
    return outcome;
  } catch (err) {
    console.error("greymon-automation | portraits not shown", err);
    return failedOutcome(outcome, err);
  }
}

/** Hide every shown portrait (Slice 21's Hide Portraits, and Slice 22's scene links). Never throws:
 * the outcome says inactive, how many were hidden, or the error. */
export async function hideShownPortraits() {
  if (!active()) return { inactive: true, hidden: 0, updates: [], error: null };
  const outcome = hideOutcome(game.actors.contents.map((a) => ({ id: a.id, shown: shown(a) })));
  if (!outcome.updates.length) return outcome;
  try {
    await Actor.implementation.updateDocuments(outcome.updates);
    return outcome;
  } catch (err) {
    console.error("greymon-automation | portraits not hidden", err);
    return { ...outcome, hidden: 0, error: String(err?.message ?? err) };
  }
}

/** Hide Portraits: hide every shown portrait, then one message in the clicked control's window. */
export async function hidePortraits(label, el) {
  const outcome = await hideShownPortraits();
  const message = hideMessage(outcome);
  notify(message.level, message.text, el);
  const token = storedToken();
  if (token) {
    sendLog(game.settings.get(MODULE_ID, "botUrl"), token, hidePortraitsLog(label, message, outcome.hidden), newTraceparent());
  }
}
