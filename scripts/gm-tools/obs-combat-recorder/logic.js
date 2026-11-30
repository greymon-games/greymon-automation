// OBS Combat Recorder: pure parts (obs-websocket v5 protocol, and when to start and stop).

/** Browser storage key for the OBS WebSocket password (kept in this browser only). */
export const PASSWORD_KEY = "greymon-automation.obsPassword";

async function sha256b64(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}

/** The Identify authentication string obs-websocket v5 expects. */
export async function obsAuthentication(password, salt, challenge) {
  return sha256b64((await sha256b64(password + salt)) + challenge);
}

/**
 * What to do with one message from OBS: { send }, { resolve }, { reject } or null (ignore).
 * `state` is { password, requestType, requestId }.
 */
export async function obsStep(msg, { password, requestType, requestId }) {
  if (msg.op === 0) { // Hello -> Identify, with authentication if OBS asks for it
    const d = { rpcVersion: 1 };
    const auth = msg.d?.authentication;
    if (auth) d.authentication = await obsAuthentication(password, auth.salt, auth.challenge);
    return { send: { op: 1, d } };
  }
  if (msg.op === 2) return { send: { op: 6, d: { requestType, requestId } } }; // Identified -> request
  if (msg.op === 7 && msg.d?.requestId === requestId) {
    const s = msg.d.requestStatus;
    return s.result ? { resolve: msg.d } : { reject: s.comment ?? `${requestType} failed` };
  }
  return null;
}

/** A combat update: true when recording should start (the first combat to reach round 1). */
export function recordingOnRound(active, combatId, changed) {
  if (!("round" in changed) || changed.round < 1 || active.has(combatId)) return false;
  const first = active.size === 0;
  active.add(combatId);
  return first;
}

/** A combat deleted: true when recording should stop (no recorded combat left). */
export function recordingOnDelete(active, combatId) {
  return active.delete(combatId) && active.size === 0;
}
