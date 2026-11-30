// OBS Combat Recorder (GM): run once per session to arm, again to disarm. While armed, OBS starts
// recording when a combat reaches round 1 and stops when the encounter is deleted. Needs OBS on this
// computer with Tools > WebSocket Server Settings enabled. The password is asked for once and kept in
// this browser only; hold Shift while clicking to enter a new one. A rejected password is forgotten.

import { PASSWORD_KEY, obsStep, recordingOnDelete, recordingOnRound } from "./logic.js";

const OBS_URL = "ws://127.0.0.1:4455";

/** One request to OBS. Resolves with the response, or rejects with a message. */
function obsRequest(requestType, password) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(OBS_URL, "obswebsocket.json");
    const state = { password, requestType, requestId: foundry.utils.randomID() };
    let done = false;
    const finish = (fn, val) => { if (!done) { done = true; fn(val); } ws.close(); };
    ws.onerror = () => finish(reject, new Error("Can't reach OBS. Is it open with WebSocket enabled?"));
    ws.onclose = (e) => finish(reject, new Error(`OBS closed the connection (code ${e.code}). Check the password.`));
    ws.onmessage = async (ev) => {
      const step = await obsStep(JSON.parse(ev.data), state);
      if (!step) return;
      if (step.send) ws.send(JSON.stringify(step.send));
      else if (step.resolve) finish(resolve, step.resolve);
      else finish(reject, new Error(step.reject));
    };
  });
}

export default async function obsCombatRecorder({ event }) {
  // Toggle off if already armed.
  if (globalThis.obsCombatRecorder) {
    const { updateId, deleteId } = globalThis.obsCombatRecorder;
    Hooks.off("updateCombat", updateId);
    Hooks.off("deleteCombat", deleteId);
    delete globalThis.obsCombatRecorder;
    return ui.notifications.info("OBS Recorder: disarmed.");
  }

  let password = null;
  try { password = localStorage.getItem(PASSWORD_KEY); } catch { /* storage blocked */ }
  if (!password || event?.shiftKey) {
    password = await foundry.applications.api.DialogV2.prompt({
      window: { title: "OBS Combat Recorder" },
      content: `<label>OBS WebSocket password <input type="password" name="pw" autofocus></label>`,
      ok: { label: "Save", callback: (_ev, button) => button.form.elements.pw.value },
      rejectClose: false,
    });
    if (!password) return ui.notifications.warn("OBS Recorder: no password entered.");
    try { localStorage.setItem(PASSWORD_KEY, password); } catch { /* storage blocked */ }
  }

  const fail = (e) => ui.notifications.error(`OBS Recorder: ${e.message}`);

  // Check the connection before arming.
  try {
    await obsRequest("GetVersion", password);
  } catch (e) {
    if (/password/i.test(e.message)) { try { localStorage.removeItem(PASSWORD_KEY); } catch { /* storage blocked */ } }
    return fail(e);
  }

  const active = new Set(); // combats being recorded
  const updateId = Hooks.on("updateCombat", (combat, changed) => {
    if (!recordingOnRound(active, combat.id, changed)) return;
    obsRequest("StartRecord", password)
      .then(() => ui.notifications.info(`OBS Recorder: recording (${combat.scene?.name ?? "combat"})`))
      .catch(fail);
  });
  const deleteId = Hooks.on("deleteCombat", (combat) => {
    if (!recordingOnDelete(active, combat.id)) return;
    obsRequest("StopRecord", password)
      .then(() => ui.notifications.info("OBS Recorder: recording saved"))
      .catch(fail);
  });

  globalThis.obsCombatRecorder = { updateId, deleteId };
  ui.notifications.info("OBS Recorder: armed. Combats will be recorded automatically.");
  return undefined;
}
