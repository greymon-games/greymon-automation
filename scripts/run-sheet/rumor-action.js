// What the rumor controls do when the GM clicks them (Slice 20). Thin Foundry layer: parsing, the
// roll formula, the decision, the journal line and the messages are pure functions in rumor.js.

import {
  ROLL_FLAVOR, RUMOR_FLAG, appendToLastList, chatContent, decide, dieFor, heardAt,
  journalItem, journalProblem, nothingNewContent, placeKey, rumorCount, rumorLog, rumorMessage,
  rumorRow, voicePart, withHeard, withoutHeard,
} from "./rumor.js";
import { requestFor } from "./logic.js";
import { enqueueRumor, enqueueSpeech, post, sendLog } from "./bot.js";
import { newTraceparent } from "./telemetry.js";
import { notify } from "./feedback.js";
import { clearToken, getToken, storedToken } from "./token.js";

const MODULE_ID = "greymon-automation";
const setting = (key) => game.settings.get(MODULE_ID, key);

/** The rumors block around a control: its scene page, table, place and date. */
function contextOf(el) {
  const aside = el.closest?.("aside.greymon-rumors");
  const table = aside?.querySelector("table");
  if (!table) return { error: { error: "no-table" } };
  const pageId = el.closest?.("[data-page-id]")?.dataset.pageId;
  const page = pageId && game.journal.find((j) => j.pages.has(pageId))?.pages.get(pageId);
  if (!page) return { error: { error: "no-page" } };
  const roller = aside.querySelector(".greymon-rumors-roll");
  return { page, table, place: roller?.dataset.place ?? "", when: roller?.dataset.when ?? "" };
}

const heardOf = (page, place) => heardAt(page.getFlag(MODULE_ID, RUMOR_FLAG), place);

async function setHeard(page, place, heard) {
  await page.setFlag(MODULE_ID, RUMOR_FLAG, { [placeKey(place)]: heard });
}

/** The public roll, waiting until Dice So Nice's dice have settled. Returns the total. */
async function publicRoll(count) {
  const roll = await new Roll(dieFor(count)).evaluate();
  const speaker = ChatMessage.getSpeaker({ user: game.user });
  const message = await roll.toMessage({ speaker, flavor: ROLL_FLAVOR }, { messageMode: "public" });
  if (message?.id) await game.dice3d?.waitFor3DAnimationByMessageID(message.id);
  return roll.total;
}

async function postChat(alias, content) {
  try {
    await ChatMessage.create({ speaker: { alias }, content });
    return { ok: true };
  } catch (err) {
    console.error(`${MODULE_ID} | rumor chat`, err);
    return { error: err.message };
  }
}

/** Append the rumor to the rumor page. */
async function addToJournal(item) {
  const journalName = String(setting("rumorJournal") ?? "").trim();
  const pageName = String(setting("rumorPage") ?? "").trim();
  const journal = journalName ? game.journal.getName(journalName) : null;
  const page = journal && pageName ? journal.pages.getName(pageName) : null;
  const problem = journalProblem({ journalName, pageName, journal, page });
  if (problem) return { error: problem };
  try {
    await page.update({ "text.content": appendToLastList(page.text.content ?? "", item) });
    return { ok: true };
  } catch (err) {
    console.error(`${MODULE_ID} | rumor journal`, err);
    return { error: err.message };
  }
}

/** Play the rumor's recording on Greymon Voice, as a @Clip click does. */
async function playRecording(path, el, traceparent) {
  const token = await getToken(el);
  if (!token) return { noToken: true };
  const { path: route, body } = requestFor("clip", { path });
  const result = await post(setting("botUrl"), token, route, body, traceparent);
  const shown = voicePart(result);
  if (shown.clearToken) clearToken();
  return shown;
}

/**
 * Roll or pick, on the rumor queue so the heard record is written before the next click decides.
 * After the dice settle: nothing new, or chat, journal (not for a retell), the heard mark and the
 * recording. Each step goes ahead when another fails (constitution VIII).
 */
async function tellOrRoll(kind, ctx, number) {
  if (ctx.error) return { outcome: ctx.error };
  const { page, table, place, when } = ctx;
  const count = rumorCount(table);
  if (!count) return { outcome: { error: "no-table" } };
  if (kind === "pick" && !rumorRow(table, number)) return { outcome: { error: "no-row", number } };

  const result = await publicRoll(count);
  const heard = heardOf(page, place);
  const decision = decide({ kind, number, result, heard });
  const row = rumorRow(table, decision.number);
  if (!row) return { outcome: { error: "no-row", number: decision.number } };
  const parts = { number: row.number, name: row.name, journalName: String(setting("rumorJournal") ?? "").trim() || undefined };

  if (decision.outcome === "nothing-new") {
    await postChat(game.user.name, nothingNewContent());
    return { outcome: "nothing-new", parts };
  }

  parts.chat = await postChat(row.teller || "Someone", chatContent({ place, journal: row.journal }));
  if (decision.outcome === "tell") {
    parts.journal = await addToJournal(journalItem({ journal: row.journal, teller: row.teller, place, when }));
    try {
      await setHeard(page, place, withHeard(heard, row.number));
    } catch (err) {
      console.error(`${MODULE_ID} | rumor heard`, err);
    }
  } else {
    parts.journal = { skipped: true };
  }
  return { outcome: decision.outcome, parts, path: row.path };
}

async function run(kind, el, number) {
  const started = performance.now();
  const traceparent = newTraceparent();
  // Read the page and table now: a heard mark written by an earlier queued click re-renders the
  // page, which takes this control out of the document before its turn comes (live check L11).
  const ctx = contextOf(el);
  let step;
  try {
    step = await enqueueRumor(() => tellOrRoll(kind, ctx, number));
  } catch (err) {
    console.error(`${MODULE_ID} | rumor`, err);
    step = { outcome: { error: "failed", message: err.message } };
  }
  if (step.path) step.parts.voice = await enqueueSpeech(() => playRecording(step.path, el, traceparent));
  const shown = rumorMessage(step.outcome, step.parts);
  notify(shown.level, shown.text, el);
  const token = storedToken();
  if (token) {
    const attrs = { action: kind, ...(step.parts?.number ? { rumor: step.parts.number } : {}),
      result: typeof step.outcome === "string" ? step.outcome : "error" };
    sendLog(setting("botUrl"), token, rumorLog(step.parts?.name ?? kind, shown, performance.now() - started, attrs), traceparent);
  }
}

/** Click on 🎲 Roll for a rumor. */
export function rollRumor(el) {
  return run("roll", el);
}

/** Click on 🗣 Tell: a roll the players see, whose result is ignored. */
export function pickRumor(el) {
  return run("pick", el, Number(el.dataset.number));
}

/** Click on ✕ of a heard row: back to unheard. Touches nothing the players see. */
export async function markUnheard(el) {
  const number = Number(el.dataset.number);
  const ctx = contextOf(el);
  const outcome = await enqueueRumor(async () => {
    if (ctx.error) return { outcome: ctx.error };
    const row = rumorRow(ctx.table, number);
    if (!row) return { outcome: { error: "no-row", number } };
    await setHeard(ctx.page, ctx.place, withoutHeard(heardOf(ctx.page, ctx.place), number));
    return { outcome: "unheard", parts: { number, name: row.name } };
  }).catch((err) => ({ outcome: { error: "failed", message: err.message } }));
  const shown = rumorMessage(outcome.outcome, outcome.parts);
  notify(shown.level, shown.text, el);
}

/** After a rumor control renders: mark its row heard from the scene page's flag. */
export function markHeardRow(control) {
  const aside = control.closest?.("aside.greymon-rumors");
  const row = control.closest?.("tr");
  const roller = aside?.querySelector(".greymon-rumors-roll");
  const pageId = control.closest?.("[data-page-id]")?.dataset.pageId;
  if (!row || !roller || !pageId) return;
  const page = game.journal.find((j) => j.pages.has(pageId))?.pages.get(pageId);
  if (!page) return;
  const heard = heardOf(page, roller.dataset.place).includes(Number(control.dataset.number));
  row.classList.toggle("greymon-rumor-heard", heard);
}

