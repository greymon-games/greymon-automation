// Calls to Green Circle Voice, and the click queue for @GoTo buttons.

import { buildAmbienceRequest } from "./logic.js";

const TIMEOUT_MS = 2000;

/** POST /kenku/ambience. Returns { status, body } or { networkError: true }. */
export async function setAmbience(botUrl, token, { soundboard, sounds }) {
  const { url, init } = buildAmbienceRequest(botUrl, token, { soundboard, sounds });
  let response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return { networkError: true };          // bot not running, blocked request or timeout
  }
  let body = null;
  try {
    body = await response.json();
  } catch {
    /* no JSON body */
  }
  return { status: response.status, body };
}

let chain = Promise.resolve();

/** Run clicks one after another, so the last click decides the final scene and ambience. */
export function enqueue(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}
