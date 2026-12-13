// Calls to Greymon Voice, and the click queues.

import { buildAmbienceRequest, buildRequest } from "./logic.js";

// Greymon Voice gives each audio bot 3 seconds before reporting it down, so wait a little longer.
const TIMEOUT_MS = 5000;

/** POST to a bot route. Returns { status, body, durationMs } or { networkError: true, durationMs }. */
export async function post(botUrl, token, path, body, traceparent) {
  return send(buildRequest(botUrl, token, path, body, traceparent));
}

async function send({ url, init }) {
  const started = performance.now();
  let response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    // bot not running, blocked request or timeout
    return { networkError: true, durationMs: performance.now() - started };
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    /* no JSON body */
  }
  return { status: response.status, body: data, durationMs: performance.now() - started };
}

/** POST /audio/ambience: crossfade to a mix, or "" to fade ambience out. */
export function setAmbience(botUrl, token, mix, traceparent) {
  return send(buildAmbienceRequest(botUrl, token, mix, traceparent));
}

/** POST /log (Slice 8). Fire and forget: a click's report never waits on it, and a failure is
 * silent because the GM has already been told the click's own result. */
export function sendLog(botUrl, token, record, traceparent) {
  return send(buildRequest(botUrl, token, "/log", record, traceparent)).catch(() => ({ networkError: true }));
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

/** Fire clicks (Slice 19), in order, so a second quick click on a fire finds the first one burning. */
export const enqueueFire = makeQueue();

/** Rumor clicks (Slice 20), in order, so the heard record is written before the next click decides. */
export const enqueueRumor = makeQueue();
