// Slice 20: rumor tables. Pure logic, no Foundry globals (npm test).
//
// A synced scene page carries a rumors block written by the vault sync, never typed by hand:
//
//   <aside class="greymon-rumors"><p><strong>Rumors: <place></strong>
//     @Rumors[<place>|<when>]{<label>}</p>
//   <table> … one row per rumor: #, Rumor, Teller, Journal, (GM), @Rumor[<n>|<vault path>]{<label>}
//   </table></aside>
//
// @Rumors rolls for a rumor; @Rumor picks one behind a roll whose result is ignored. Everything a
// click needs is read from the rendered table, so no rumor text lives in this module.
// See specs/020-rumor-rolls/contracts/rumor-tables.md in the greymon-platform repository.

import { actionMessage } from "./logic.js";

/** Matches a roll tag. Groups: place, when (may be empty), label. */
export const RUMORS_PATTERN = /@Rumors\[([^\]|]+)\|([^\]|]*)\]\{([^}]+)\}/g;

/** Matches a pick tag. Groups: rumor number, recording's vault path, label. */
export const RUMOR_PATTERN = /@Rumor\[(\d+)\|([^\]|]+)\]\{([^}]+)\}/g;

/** The heard record's flag key on the scene page. */
export const RUMOR_FLAG = "rumors";

/** What the chat says when a roll lands on a rumor already heard (Mark, 2026-12-13). */
export const NOTHING_NEW = "Nothing new was learned.";

/** The roll card's flavor: names neither the rumor nor the place's table. */
export const ROLL_FLAVOR = "Asking around for news";

const clean = (s) => (s ?? "").trim();

/** { place, when (or ""), label } */
export function parseRumors(match) {
  const [, place, when, label] = match;
  return { place: clean(place), when: clean(when), label: clean(label) };
}

/** { number, path, label } */
export function parseRumor(match) {
  const [, number, path, label] = match;
  return { number: Number(number), path: clean(path), label: clean(label) };
}

/** Die sizes Dice So Nice 6.4 draws in 3D (research R1). */
export const DSN_FACES = [2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 20, 24, 30, 100, 1000, 10000];

/** The roll formula for a table of n rumors: 1dn when Dice So Nice draws that die, otherwise the
 * next larger die rerolled above n, which is still even over 1 to n ("1d10rr>9" for 9). */
export function dieFor(n) {
  if (!Number.isInteger(n) || n < 1) throw new Error(`A rumor table needs at least one rumor, not ${n}`);
  if (DSN_FACES.includes(n)) return `1d${n}`;
  const bigger = DSN_FACES.find((f) => f > n);
  return bigger ? `1d${bigger}rr>${n}` : `1d${n}`;
}

/** The heard record's key for a place: lower case, every other run of characters "-" (flag keys
 * can't hold dots). */
export function placeKey(place) {
  return clean(place).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "place";
}

/** The numbers heard at a place, from the page flag ({ <placeKey>: [n, …] } or undefined). */
export function heardAt(flag, place) {
  const list = flag?.[placeKey(place)];
  return Array.isArray(list) ? list.filter(Number.isInteger) : [];
}

const sorted = (set) => [...set].sort((a, b) => a - b);

/** The heard list with n added (sorted, no repeats). */
export function withHeard(heard, n) {
  return sorted(new Set([...heard, n]));
}

/** The heard list without n. */
export function withoutHeard(heard, n) {
  return heard.filter((h) => h !== n);
}

/**
 * What a click does (data-model.md Click state).
 * kind "roll": the result chooses the rumor. kind "pick": the clicked number does; the result is
 * ignored. Returns { outcome: "tell" | "retell" | "nothing-new", number }.
 */
export function decide({ kind, number, result, heard }) {
  const chosen = kind === "roll" ? result : number;
  const isHeard = heard.includes(chosen);
  if (kind === "roll") return { outcome: isHeard ? "nothing-new" : "tell", number: chosen };
  return { outcome: isHeard ? "retell" : "tell", number: chosen };
}

/** HTML-escape text for chat and journal content. */
export function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** The date heard for the journal: the note's when with a trailing day count removed
 * ("Monday, May 1, 1300 (Day 50)" gives "Monday, May 1, 1300"). */
export function journalDate(when) {
  return clean(when).replace(/\s*\(Day\s+-?\d+\)\s*$/i, "");
}

/** One journal list item: the line, then teller, place and date in brackets (data-model.md). */
export function journalItem({ journal, teller, place, when }) {
  const date = journalDate(when);
  const about = [teller, place, date].map(clean).filter(Boolean).map(escapeHtml).join(", ");
  return `<li>${escapeHtml(clean(journal))}${about ? ` (${about})` : ""}</li>`;
}

/** The page HTML with item added at the end of its last list, or in a new list at the end when the
 * page has none. The last closing list tag always closes the page's last top-level list. */
export function appendToLastList(html, item) {
  const text = String(html ?? "");
  const lower = text.toLowerCase();
  const at = Math.max(lower.lastIndexOf("</ul>"), lower.lastIndexOf("</ol>"));
  if (at === -1) {
    const gap = !text || text.endsWith("\n") ? "" : "\n";
    return `${text}${gap}<ul>\n${item}\n</ul>`;
  }
  const before = text.slice(0, at);
  const gap = before.endsWith("\n") ? "" : "\n";
  return `${before}${gap}${item}\n${text.slice(at)}`;
}

/** The chat message content for a told rumor; the teller is the message's speaker. */
export function chatContent({ place, journal }) {
  return `<p class="greymon-rumor-place"><em>${escapeHtml(clean(place))}</em></p><p>${escapeHtml(clean(journal))}</p>`;
}

/** The chat message content when nothing new was learned. */
export function nothingNewContent() {
  return `<p>${NOTHING_NEW}</p>`;
}

const cellText = (cell) => clean(cell?.textContent).replace(/\s+/g, " ");

/** Column positions by header text (case ignored): { rumor, teller, journal }. */
function columns(table) {
  const head = table.querySelector("thead tr") ?? table.querySelector("tr");
  const names = [...(head?.children ?? [])].map((c) => cellText(c).toLowerCase());
  return { rumor: names.indexOf("rumor"), teller: names.indexOf("teller"), journal: names.indexOf("journal") };
}

/** The pick controls in a table, in row order. */
export function rumorControls(table) {
  return [...table.querySelectorAll(".greymon-rumor")];
}

/** How many rumors a table holds. */
export function rumorCount(table) {
  return rumorControls(table).length;
}

/** A rumor's row read from the rendered table: { number, name, teller, journal, path, row }, or
 * null when the number is not in the table (research R8). */
export function rumorRow(table, number) {
  const control = rumorControls(table).find((c) => Number(c.dataset.number) === number);
  const row = control?.closest("tr");
  if (!row) return null;
  const cells = [...row.children];
  const col = columns(table);
  const at = (i) => (i >= 0 ? cellText(cells[i]) : "");
  return { number, name: at(col.rumor) || `Rumor ${number}`, teller: at(col.teller), journal: at(col.journal), path: control.dataset.path, row };
}

const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
const RANK = { info: 0, warn: 1, error: 2 };
const worst = (a, b) => (RANK[b] > RANK[a] ? b : a);

/**
 * The GM's one message for a click (contracts/rumor-tables.md Messages).
 * outcome: "tell" | "retell" | "nothing-new" | "unheard" | { error }.
 * parts: { number, name, journalName, voice, journal, chat }:
 *   voice: actionMessage("clip", …) for the recording's call, or { noToken: true };
 *   journal: { ok: true } | { skipped: true } (retell) | { error: <reason> };
 *   chat: { ok: true } | { error: <reason> }.
 * Returns { level, text, clearToken }.
 */
export function rumorMessage(outcome, parts = {}) {
  const { number, name, journalName = "the journal" } = parts;
  if (outcome?.error) return { level: "error", text: errorText(outcome), clearToken: false };
  if (outcome === "nothing-new") return { level: "info", text: `Rolled ${number}, ${name}: already heard`, clearToken: false };
  if (outcome === "unheard") return { level: "info", text: `Marked unheard: ${name}`, clearToken: false };

  const { voice = {}, journal = {}, chat = {} } = parts;
  const done = [];
  const problems = [];
  let level = "info";
  let clearToken = false;

  if (voice.noToken) {
    problems.push("Not played: no voice bot token.");
    level = worst(level, "warn");
  } else if (voice.level === "info") {
    done.push("playing");
  } else if (voice.level) {
    problems.push(`Not played: ${sentence(voice.text.replace(/^Clip not played:\s*/, ""))}`);
    level = worst(level, voice.level);
    clearToken = Boolean(voice.clearToken);
  }

  const posted = [];
  if (chat.ok) posted.push("chat");
  else if (chat.error) {
    problems.push(`Not posted to chat: ${sentence(chat.error)}`);
    level = worst(level, "error");
  }
  if (journal.ok) posted.push(journalName);
  else if (journal.error) {
    problems.push(`Not added to the journal: ${sentence(journal.error)}`);
    level = worst(level, "warn");
  }
  if (posted.length) done.push(`posted to ${posted.join(" and ")}`);
  if (journal.skipped) done.push("already in the journal");

  const head = `Rumor ${number}, ${name}`;
  const text = [done.length ? `${head}: ${done.join(", ")}` : head, ...problems].join(". ").replace(/\.\./g, ".");
  return { level, text, clearToken };
}

function errorText(outcome) {
  switch (outcome.error) {
    case "no-page":
      return "Not rolled: open the rumors on their journal page";
    case "no-table":
      return "Not rolled: no rumor table around this control";
    case "no-row":
      return `Not rolled: rumor ${outcome.number} is not in the table`;
    default:
      return `Not rolled: ${outcome.message ?? outcome.error}`;
  }
}

/** The journal's problem text when the settings are blank or the page can't be found. */
export function journalProblem({ journalName, pageName, journal, page }) {
  if (!journalName) return "set Rumor journal in the module settings";
  if (!pageName) return "set Rumor page in the module settings";
  if (!journal) return `journal "${journalName}" not found`;
  if (!page) return `page "${pageName}" not found in ${journalName}`;
  return null;
}

/** The voice part of the message, from the clip call's result. */
export function voicePart(result) {
  return actionMessage("clip", "Rumor", result);
}

const MAX_LABEL = 200;

/** The POST /log body for a rumor click (event "rumor"). */
export function rumorLog(label, message, durationMs, extra = {}) {
  return {
    event: "rumor",
    level: message.level === "info" ? "info" : message.level === "warn" ? "warning" : "error",
    message: message.text,
    attributes: {
      kind: "rumor",
      label: String(label ?? "").slice(0, MAX_LABEL),
      outcome: message.level === "info" ? "ok" : "problem",
      durationMs: Math.round(durationMs),
      ...extra,
    },
  };
}
