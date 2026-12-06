// Calls to Greymon Voice, and the click queues.

import { buildAmbienceRequest, buildRequest } from "./logic.js";

// Greymon Voice gives each audio bot 3 seconds before reporting it down, so wait a little longer.
const TIMEOUT_MS = 5000;

/** POST to a bot route. Returns { status, body } or { networkError: true }. */
export async function post(botUrl, token, path, body) {
  return send(buildRequest(botUrl, token, path, body));
}

async function send({ url, init }) {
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

/** POST /audio/ambience: crossfade to a mix, or "" to fade ambience out. */
export function setAmbience(botUrl, token, mix) {
  return send(buildAmbienceRequest(botUrl, token, mix));
}

function makeQueue() {
  let chain = Promise.resolve();
  return (task) => {
    const run = chain.then(task, task);
    chain = run.catch(() => {});
    return run;
  };
}

/** One task at a time, in click order, skipping any task that a later click replaced before it
 * started: three quick clicks run the first and the last. A skipped task resolves to undefined. */
export function makeLatestQueue() {
  let chain = Promise.resolve();
  let latest = 0;
  return (task) => {
    const id = ++latest;
    const step = () => (id === latest ? task() : undefined);
    const run = chain.then(step, step);
    chain = run.catch(() => {});
    return run;
  };
}

/** Scene switches from @GoTo. Overlapping activations finish in any order, so they wait their turn
 * and the last scene clicked is the one left active, matching the audio queue's last mix (T075). */
export const enqueueScene = makeLatestQueue();

/** Clip and stop-speech clicks, in order. */
export const enqueueSpeech = makeQueue();

/** Ambience, sound and music calls, in order, so rapid clicks play in order and the last scene's
 * mix wins. Independent of speech, so stopping speech never waits behind them. */
export const enqueueAudio = makeQueue();
