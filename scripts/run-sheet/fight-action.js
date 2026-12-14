// Slice 23: what the fight links do (Foundry calls only; the plans are pure, in
// ../gm-tools/add-squads/logic.js, and the build is shared with Add Squads in build.js).
//   Set up the fight (@Squads): the combat page is read in the background, never opened.
//   Start the fight (@StartCombat): reveal, roll, round 1, unpause. The mix is queued by actions.js.
// Contract: specs/023-combat-controls/contracts/fight-tags.md in greymon-platform.

import { escapeHtml as esc } from "../gm-tools/shared.js";
import { combatPages, fightSession, isCombatPage, MODULE } from "../gm-tools/add-squads/build.js";
import { combatListText, olderCombatsHtml, planSetup, planStart } from "../gm-tools/add-squads/logic.js";
import { hasStartingPoint, saveStartingPoint } from "../gm-tools/scene-starting-point/index.js";
import { alreadyRunningText, missingPageText, wrongSceneText } from "./fight.js";
import { fightLog, newTraceparent } from "./telemetry.js";
import { sendLog } from "./bot.js";
import { notify } from "./feedback.js";
import { storedToken } from "./token.js";

const SETUP = "Set up the fight";
const START = "Start the fight";

const combatsInfo = () => game.combats.contents.map((c) => ({
  id: c.id, sceneId: c.scene?.id ?? null, sceneName: c.scene?.name ?? null,
  started: c.started, round: c.round, combatants: c.combatants.size, pages: combatPages(c),
}));

/** Squad Combat Initiative and the combat page, or null after telling the GM. */
async function prerequisites(data, who, el) {
  const api = game.modules.get(MODULE)?.api;
  if (!api) { notify("error", `${who}: Squad Combat Initiative is not active.`, el); return null; }
  let page = null;
  try { page = await fromUuid(data.page); } catch { page = null; }
  if (!isCombatPage(page)) { notify("error", missingPageText(who), el); return null; }
  return { api, page };
}

/** Where this link stands on the viewed scene, or null after telling the GM (wrong scene). */
function plan(data, who, el) {
  const scene = canvas.scene;
  const p = planSetup({
    link: data,
    viewed: scene ? { id: scene.id, name: scene.name } : null,
    combats: combatsInfo(),
    hasStartingPoint: scene ? hasStartingPoint(scene) : false,
  });
  if (p.action === "noScene") { notify("error", `${who}: no scene is being viewed.`, el); return null; }
  if (p.action === "wrongScene") { notify("warn", wrongSceneText(p.want, p.viewing), el); return null; }
  return { scene, ...p };
}

function logFight(kind, text, outcome, started, message, counts) {
  const token = storedToken();
  if (!token) return;
  sendLog(game.settings.get("greymon-automation", "botUrl"), token,
    fightLog(kind, text, outcome, performance.now() - started, message, counts), newTraceparent());
}

/** Set up the fight. Returns { outcome, combat } (combat when one was built or found). */
export async function setUpFight(data, text, el) {
  const started = performance.now();
  const counts = {};
  let outcome = "invalid";
  let message = { level: "info", text: "" };
  let combat = null;
  const say = (level, t) => { message = { level, text: t }; notify(level, t, el); };
  try {
    const ctx = await prerequisites(data, SETUP, el);
    if (!ctx) return { outcome };
    const p = plan(data, SETUP, el);
    if (!p) { outcome = "wrong-scene"; return { outcome }; }
    const { scene } = p;

    if (p.action === "dialog") {
      combat = game.combats.get(p.combatId);
      if (!combat.active) await combat.activate();
      const session = fightSession({ scene, api: ctx.api, combat, who: SETUP, notifyError: (t) => say("error", t) });
      await session.dialog(ctx.page);
      Object.assign(counts, { revealed: session.counts.revealed, squads: session.counts.squads });
      outcome = "dialog";
      return { outcome, combat };
    }

    const session = fightSession({ scene, api: ctx.api, combat: null, who: SETUP, notifyError: (t) => say("error", t) });
    const result = await session.build(ctx.page, {
      variant: data.variant ?? "",
      freshCombat: true,
      beforeChanges: async () => {
        // Asked only once the page has passed validation; the starting point is taken before any
        // change (Mark, clarify Q1); No keeps the older combats (Mark, clarify Q2).
        let endOlder = false;
        if (p.older.length) {
          endOlder = await foundry.applications.api.DialogV2.confirm({
            window: { title: "End older combats?" },
            content: olderCombatsHtml(p.older),
            rejectClose: false,
          }) === true;
        }
        if (p.saveStartingPoint) {
          const saved = await saveStartingPoint(scene);
          session.afterReport.push(`Starting point saved: ${saved.count} token(s), ${saved.hidden} hidden.`);
          counts.startingPointSaved = true;
        }
        if (p.older.length && endOlder) {
          for (const o of p.older) await game.combats.get(o.id)?.delete();
          session.afterReport.push(`Ended ${p.older.length} older combat(s): ${esc(combatListText(p.older))}.`);
          counts.combatsEnded = p.older.length;
        } else if (p.older.length) {
          session.afterReport.push(`<strong>Left</strong> ${p.older.length} older combat(s): ${esc(combatListText(p.older))}.`);
          counts.combatsEnded = 0;
        }
      },
    });
    Object.assign(counts, { placed: session.counts.placed, squads: session.counts.squads });
    combat = session.combat;
    if (!result.ok) return { outcome };
    outcome = "built";
    say("info", `${SETUP}: ${ctx.page.name} is ready, not started.`);
    return { outcome, combat };
  } catch (err) {
    outcome = "failed";
    say("error", `${SETUP} failed: ${err.message}`);
    console.error("greymon-automation | set up the fight", err);
    return { outcome, combat };
  } finally {
    logFight("fight-setup", text, outcome, started, message, counts);
  }
}

/** Start the fight. Returns true when the combat was started by this click (then the mix plays). */
export async function startFight(data, text, el) {
  const started = performance.now();
  const counts = {};
  let outcome = "invalid";
  let message = { level: "info", text: "" };
  const say = (level, t) => { message = { level, text: t }; notify(level, t, el); };
  try {
    const ctx = await prerequisites(data, START, el);
    if (!ctx) return false;
    const p = plan(data, START, el);
    if (!p) { outcome = "wrong-scene"; return false; }
    const { scene } = p;

    let combat;
    if (p.action === "build") {
      const yes = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Set up the fight first?" },
        content: `<p>No combat has been set up from <strong>${esc(ctx.page.name)}</strong> on this scene.</p>
          <p>Set it up now (PC Placement), then start it?</p>`,
        rejectClose: false,
      });
      if (yes !== true) { outcome = "cancelled"; return false; }
      const setup = await setUpFight({ ...data, variant: "" }, text, el);
      if (setup.outcome !== "built") return false;
      combat = setup.combat;
    } else {
      combat = game.combats.get(p.combatId);
    }

    if (combat.started) {
      outcome = "already-running";
      say("info", alreadyRunningText(ctx.page.name, combat.round));
      return false;
    }
    if (!combat.active) await combat.activate();

    const session = fightSession({ scene, api: ctx.api, combat, who: START });
    const parsed = session.parse(ctx.page);
    const sp = planStart({ squads: parsed.squads, groups: session.groupList(), members: session.memberList() });
    const name = (id) => session.groupList().find((g) => g.id === id)?.name ?? id;
    const lines = session.report;

    counts.revealed = 0;
    for (const id of sp.reveal) {
      try { await session.revealSquad(id); counts.revealed += 1; lines.push(`Revealed ${esc(name(id))}.`); } catch (err) { session.errors.push(`${esc(name(id))} not revealed: ${err.message}`); }
    }
    if (sp.keptHidden.length) lines.push(`Kept hidden (ambush): ${sp.keptHidden.map(esc).join(", ")}.`);
    counts.rolled = 0;
    for (const id of sp.roll) {
      try { await ctx.api.rollGroupInitiative(combat, id); counts.rolled += 1; } catch (err) { session.errors.push(`${esc(name(id))}: initiative not rolled: ${err.message}`); }
    }
    if (counts.rolled) lines.push(`Initiative rolled for ${sp.roll.map((id) => esc(name(id))).join(", ")}.`);
    if (sp.rollUngrouped.length) {
      try { await combat.rollInitiative(sp.rollUngrouped); lines.push(`Initiative rolled for ${sp.rollUngrouped.length} combatant(s) in no squad.`); } catch (err) { session.errors.push(`Initiative not rolled for combatants in no squad: ${err.message}`); }
    }

    await combat.startCombat();
    lines.push(`Round ${combat.round}.`);
    if (game.paused) game.togglePause(false, { broadcast: true });
    const active = game.scenes.active;
    if (active && active.id !== scene.id) lines.push(`<strong>Warning:</strong> the players are on ${esc(active.name)}, not this scene.`);

    await session.whisperReport(`${START}: ${ctx.page.name}`);
    outcome = "started";
    say(session.errors.length ? "warn" : "info", `${START}: ${ctx.page.name}, round ${combat.round}.${session.errors.length ? " Some steps failed; see the whisper." : ""}`);
    return true;
  } catch (err) {
    outcome = "failed";
    say("error", `${START} failed: ${err.message}`);
    console.error("greymon-automation | start the fight", err);
    return false;
  } finally {
    logFight("fight-start", text, outcome, started, message, counts);
  }
}
