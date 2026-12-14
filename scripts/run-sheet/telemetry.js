// Slice 8: each Run Sheet click is one trace. The click gets a W3C traceparent, sent with its bot
// call, so Greymon Voice and the player bot continue the same trace in Application Insights. After
// the call the module reports what the GM saw (POST /log on Greymon Voice), in the same trace.
// Pure logic, no Foundry globals (npm test). See specs/008-telemetry-traces/contracts/log-api.md in
// the greymon-platform repository.

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const defaultRandom = (n) => crypto.getRandomValues(new Uint8Array(n));

/** A new sampled W3C traceparent: 00-<32 hex trace id>-<16 hex span id>-01. Never all zeros. */
export function newTraceparent(random = defaultRandom) {
  let traceId;
  let spanId;
  do traceId = hex(random(16)); while (/^0+$/.test(traceId));
  do spanId = hex(random(8)); while (/^0+$/.test(spanId));
  return `00-${traceId}-${spanId}-01`;
}

const LEVEL = { info: "info", warn: "warning", error: "error" };
const MAX_LABEL = 200;

/** The POST /log body for one click: what was clicked, what the GM was told, how long it took; extra
 * adds attributes (Slice 21: the portraits a clip or play link showed). */
export function clickLog(kind, label, result, durationMs, message, extra = {}) {
  const attributes = {
    kind,
    label: String(label ?? "").slice(0, MAX_LABEL),
    outcome: result.networkError ? "unreachable" : message.level === "info" ? "ok" : "problem",
    durationMs: Math.round(durationMs),
    ...extra,                                       // Slice 21: portrait attributes
  };
  if (result.status !== undefined) attributes.status = result.status;
  return { event: "click", level: LEVEL[message.level] ?? "info", message: message.text, attributes };
}

/** The POST /log body for a scene switch (pure Foundry, no bot call). */
export function sceneLog(label, ok, durationMs, error, portraitsHidden) {
  const attributes = { kind: "goto", label: String(label ?? "").slice(0, MAX_LABEL), durationMs: Math.round(durationMs) };
  if (Number.isInteger(portraitsHidden)) attributes.portraitsHidden = portraitsHidden;   // Slice 22: the hide ran
  return {
    event: "scene",
    level: ok ? "info" : "error",
    message: ok ? `Scene switched: ${label}` : `Scene not switched: ${error}`,
    attributes,
  };
}

/**
 * Clicks that failed because Greymon Voice was not running cannot be logged at the time. Keep the
 * last few, with when they happened, and send them once the bot answers again.
 */
export function makeMissedLog(max = 20, now = () => new Date().toISOString()) {
  let missed = [];
  return {
    add(record) {
      missed.push({ ...record, attributes: { ...record.attributes, at: now() } });
      if (missed.length > max) missed = missed.slice(-max);
    },
    drain() {
      const out = missed;
      missed = [];
      return out;
    },
    get size() {
      return missed.length;
    },
  };
}

/** The POST /log body for a Hide Portraits click (pure Foundry, no bot call; Slice 21). */
export function hidePortraitsLog(label, message, hidden) {
  return {
    event: "click",
    level: LEVEL[message.level] ?? "info",
    message: message.text,
    attributes: { kind: "hide-portraits", label: String(label ?? "").slice(0, MAX_LABEL), portraitsHidden: hidden },
  };
}

const FIGHT_COUNTS = ["placed", "squads", "revealed", "rolled", "combatsEnded"];

/** The POST /log body for a fight link click (Slice 23; pure Foundry, no bot call). kind is
 * "fight-setup" or "fight-start"; outcome as in the spec's data model; counts are numbers only. */
export function fightLog(kind, label, outcome, durationMs, message, counts = {}) {
  const attributes = { kind, label: String(label ?? "").slice(0, MAX_LABEL), outcome, durationMs: Math.round(durationMs) };
  for (const key of FIGHT_COUNTS) if (Number.isInteger(counts[key])) attributes[key] = counts[key];
  if (counts.startingPointSaved !== undefined) attributes.startingPointSaved = !!counts.startingPointSaved;
  return { event: "click", level: LEVEL[message.level] ?? "info", message: message.text, attributes };
}
