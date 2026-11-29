// Calls to Green Circle Voice, and the click queues.

import { buildRequest } from "./logic.js";

const TIMEOUT_MS = 2000;

/** POST to a bot route. Returns { status, body } or { networkError: true }. */
export async function post(botUrl, token, path, body) {
  const { url, init } = buildRequest(botUrl, token, path, body);
  let response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return { networkError: true };          // bot not running, blocked request or timeout
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    /* no JSON body */
  }
  return { status: response.status, body: data };
}

/** POST /kenku/ambience (Slice 1). */
export function setAmbience(botUrl, token, { soundboard, sounds }) {
  return post(botUrl, token, "/kenku/ambience", { soundboard, sounds });
}

function makeQueue() {
  let chain = Promise.resolve();
  return (task) => {
    const run = chain.then(task, task);
    chain = run.catch(() => {});
    return run;
  };
}

/** Clip and stop-speech clicks, in order. */
export const enqueueSpeech = makeQueue();

/** Scene, sound and music clicks (everything that changes Kenku), in order. Independent of speech,
 * so stopping speech never waits behind a scene switch. */
export const enqueueKenku = makeQueue();
