// Add Squads to Combat: pure parts. Reading a combat page's HTML and planning squads. Foundry
// documents are passed in as plain objects (tokens { id, name }, actors { id }, levels { id, name }).
// parsePage needs a DOM (the browser's, or happy-dom in tests) to read the page HTML.

import { escapeHtml } from "../shared.js";

export const DISCIPLINES = ["standard", "expendable", "elite", "fearless"];
export const START_HEADINGS = ["Enemies", "Allies"];
export const RESERVE_HEADINGS = ["Enemy Reserves", "Allied Reserves", "Arriving mid-combat"]; // the last is the old name for Enemy Reserves

const ALIAS_LINE = /^([A-Z][A-Z0-9]*)\s*=\s*(.+)$/;

/** A page with a "Squads" heading is a combat page. */
export function isCombatPageHtml(html) {
  return /<h2[^>]*>\s*Squads\s*<\/h2>/i.test(html ?? "");
}

/**
 * A squad line's brace tags, for example "expendable, ambush" (Slice 23): at most one discipline
 * (standard if none) and "ambush". `text` is what is inside the braces, or null for no braces.
 */
export function parseSquadTags(text, squadName = "") {
  const out = { discipline: "standard", ambush: false, problems: [] };
  if (text == null) return out;
  const raw = text.split(",").map((t) => t.trim()).filter(Boolean);
  const who = `Squad "${squadName}"`;
  if (raw.length > 2) out.problems.push(`${who}: at most two tags, a discipline and ambush {${text.trim()}}.`);
  let discipline = null;
  for (const tag of raw) {
    const t = tag.toLowerCase();
    if (t === "ambush") {
      if (out.ambush) out.problems.push(`${who}: ambush is written twice.`);
      out.ambush = true;
    } else if (DISCIPLINES.includes(t)) {
      if (discipline) out.problems.push(`${who}: two disciplines {${discipline}} and {${t}}; give one.`);
      else discipline = t;
    } else {
      out.problems.push(`${who}: unknown tag {${tag}}.`);
    }
  }
  out.discipline = discipline ?? "standard";
  return out;
}

/** One squad line under Enemies, Allies or a reserves heading, or null if the line isn't one. */
export function parseSquadLine(line, heading, page) {
  const [body, ...noteParts] = line.split(/\s+[—–]\s+/);
  const m = body.match(/^([^=:]+?)\s*=\s*(.+?)\s*(?:\{([^{}]*)\})?\s*$/);
  if (!m) return null;
  const [, name, list, tagText] = m;
  const tags = parseSquadTags(tagText ?? null, name.trim());
  const parts = list.split(",").map((s) => s.trim()).filter(Boolean);
  const captains = parts.filter((p) => p.endsWith("*")).map((p) => p.slice(0, -1));
  const sq = {
    name: name.trim(), heading, reserve: RESERVE_HEADINGS.includes(heading),
    ally: heading === "Allies" || heading === "Allied Reserves",
    members: parts.map((p) => p.replace(/\*$/, "")), captain: captains[0], discipline: tags.discipline,
    ambush: tags.ambush, note: noteParts.join(" — ").trim(), page, problems: [...tags.problems],
  };
  if (captains.length !== 1) sq.problems.push(`Squad "${sq.name}" must mark exactly one captain with *.`);
  if (sq.captain && !sq.members.includes(sq.captain)) sq.problems.push(`Squad "${sq.name}": captain ${sq.captain} is not a member.`);
  return sq;
}

/** Everything Add Squads reads from a combat page. `page` is attached to each squad (for its name). */
export function parsePage(html, page) {
  const out = { page, pcRoster: {}, npcAliases: {}, squads: [], partyGroups: [], placement: [], placements: {}, errors: [] };
  const div = document.createElement("div");
  div.innerHTML = html ?? "";
  div.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
  let h2 = null;
  let h3 = null;
  for (const el of div.querySelectorAll("h1, h2, h3, p, table")) {
    if (el.tagName === "P" && el.closest("table")) continue;
    if (el.tagName === "H1") { h2 = null; h3 = null; continue; }
    if (el.tagName === "H2") { h2 = el.textContent.trim(); h3 = null; continue; }
    if (el.tagName === "H3") { h3 = el.textContent.trim(); continue; }

    if (el.tagName === "TABLE") {
      const variant = placementVariant(h2);
      if (variant === null) continue;
      const table = (out.placements[variant] ??= { name: variant, rows: [], errors: [] });
      const head = [...el.querySelectorAll("tr")][0];
      const cols = [...(head?.children ?? [])].map((c) => c.textContent.trim().toLowerCase());
      const ix = (n) => cols.indexOf(n);
      for (const tr of [...el.querySelectorAll("tr")].slice(1)) {
        const cells = [...tr.children].map((c) => c.textContent.trim());
        const elevCell = ix("elevation") >= 0 ? cells[ix("elevation")] : "";
        const levelCell = ix("level") >= 0 ? cells[ix("level")] : "";
        const row = { alias: cells[ix("alias")], actor: cells[ix("actor")], x: Number(cells[ix("x")]), y: Number(cells[ix("y")]), elevation: elevCell === "" ? 0 : Number(elevCell), level: levelCell };
        const where = variant ? `PC Placement: ${variant}` : "PC Placement";
        if (!row.actor || !Number.isFinite(row.x) || !Number.isFinite(row.y) || !Number.isFinite(row.elevation)) table.errors.push(`${where} row is incomplete: ${cells.join(" | ")}`);
        else table.rows.push(row);
      }
      continue;
    }

    for (const raw of el.textContent.split("\n")) {
      const line = raw.trim();
      if (!line) continue;

      if (h2 === "Aliases") {
        const m = line.match(ALIAS_LINE);
        if (!m) continue;
        if (h3?.startsWith("PCs")) out.pcRoster[m[1]] = m[2].trim();
        else out.npcAliases[m[1]] = m[2].trim();
        continue;
      }
      if (h2 !== "Squads") continue;

      if (h3 === "Party groups") {
        const m = line.match(/^([^=:]+?)\s*=\s*(.+?)\s*$/);
        if (!m) continue;
        const aliases = m[2].split(",").map((s) => s.trim().replace(/\*$/, "")).filter(Boolean);
        out.partyGroups.push({ name: m[1].trim(), aliases });
        continue;
      }

      if (START_HEADINGS.includes(h3) || RESERVE_HEADINGS.includes(h3)) {
        const sq = parseSquadLine(line, h3, page);
        if (sq) out.squads.push(sq);
      }
    }
  }
  // The default table keeps today's shape: its rows in placement, its row problems in errors.
  if (out.placements[""]) {
    out.placement = out.placements[""].rows;
    out.errors.push(...out.placements[""].errors);
  }
  // A line made only of PC aliases is a party group example in the prose, not a squad.
  out.squads = out.squads.filter((sq) => !sq.members.every((m) => m in out.pcRoster));
  return out;
}

/** "" for a "PC Placement" heading, the name for "PC Placement: <name>", null for any other. */
export function placementVariant(heading) {
  if (heading == null) return null;
  if (/^PC Placement$/i.test(heading)) return "";
  const m = heading.match(/^PC Placement\s*:\s*(.+)$/i);
  return m ? m[1].trim() : null;
}

/**
 * The placement table a setup uses (Slice 23): "PC Placement" with no variant, else
 * "PC Placement: <variant>" (any case). Returns { rows, errors } for that table, and in errors a
 * problem naming the variants found when there is no such table. `otherErrors` are the page's
 * problems without the default table's row problems (a broken default table doesn't block a variant).
 */
export function placementFor(parsed, variant) {
  const want = (variant ?? "").trim();
  const defaultErrors = new Set(parsed.placements?.[""]?.errors ?? []);
  const otherErrors = parsed.errors.filter((e) => !defaultErrors.has(e));
  if (!want) return { rows: parsed.placement, errors: [...(parsed.placements?.[""]?.errors ?? [])], otherErrors };
  const key = Object.keys(parsed.placements ?? {}).find((k) => k && k.toLowerCase() === want.toLowerCase());
  if (key === undefined) {
    const found = Object.keys(parsed.placements ?? {}).filter(Boolean);
    return { rows: [], errors: [`No PC Placement: ${want} on "${parsed.page?.name}"; found: ${found.join(", ") || "none"}.`], otherErrors };
  }
  return { rows: parsed.placements[key].rows, errors: [...parsed.placements[key].errors], otherErrors };
}

/** Token names the page gives monsters and allies, as written and without a trailing "(...)". */
export function npcTokenNames(npcAliases) {
  const names = new Set();
  for (const written of Object.values(npcAliases ?? {})) {
    names.add(written);
    names.add(written.replace(/\s*\([^()]*\)\s*$/, ""));
  }
  return names;
}

/**
 * Resolve a squad's aliases to tokens: `byName` maps a token name to the tokens with that name.
 * Sets sq.tokens and sq.captainToken; problems go on sq.problems.
 */
export function resolveSquad(sq, npcAliases, byName) {
  const resolve = (alias) => {
    const written = npcAliases[alias];
    if (!written) { sq.problems.push(`${alias} is not in the Monsters or Allies list of "${sq.page.name}".`); return null; }
    const candidates = [written, written.replace(/\s*\([^()]*\)\s*$/, "")];
    for (const name of candidates) {
      const list = byName.get(name) ?? [];
      if (list.length === 1) return list[0];
      if (list.length > 1) { sq.problems.push(`${alias}: ${list.length} tokens on this scene are named "${name}".`); return null; }
    }
    sq.problems.push(`${alias}: no token named "${candidates[1]}" on this scene.`);
    return null;
  };
  sq.tokens = sq.members.map(resolve);
  sq.captainToken = sq.captain ? sq.tokens[sq.members.indexOf(sq.captain)] ?? null : null;
}

/** A scene level by name: exact match first, then the first that starts with it (any case). */
export function findLevel(levels, name) {
  const want = name.trim().toLowerCase();
  return levels.find((l) => (l.name ?? "").trim().toLowerCase() === want)
    ?? levels.find((l) => (l.name ?? "").trim().toLowerCase().startsWith(want))
    ?? null;
}

/**
 * PC Placement rows to act on: PCs not on the scene yet, with their level ID.
 * ctx: { rosterNames: Set, actorByName(name), onScene(actor), levels }.
 */
export function validatePlacement(placement, { rosterNames, actorByName, onScene, levels }) {
  const toPlace = [];
  const errors = [];
  for (const row of placement) {
    if (!rosterNames.has(row.actor)) errors.push(`PC Placement: ${row.actor} is not in the PC roster.`);
    const actor = actorByName(row.actor);
    if (!actor) { errors.push(`PC Placement: no actor named "${row.actor}".`); continue; }
    if (onScene(actor)) continue; // never touch a PC already on the scene
    let levelId = null;
    if (row.level) {
      const lvl = findLevel(levels, row.level);
      if (!lvl) {
        const names = levels.map((l) => `"${l.name}"`).join(", ") || "none found";
        errors.push(`PC Placement: no level named "${row.level}" on this scene (levels found: ${names}).`);
        continue;
      }
      levelId = lvl.id;
    }
    toPlace.push({ row, actor, levelId });
  }
  return { toPlace, errors };
}

/**
 * Check the "Party groups" lines and collect each group's actors (set as pgp.actors).
 * ctx: { partyName, pcRoster, squadNames: Set, actorByName(name), onScene(actor) }.
 */
export function validatePartyGroups(partyGroups, { partyName, pcRoster, squadNames, actorByName, onScene }) {
  const errors = [];
  const seen = new Map();
  for (const pgp of partyGroups) {
    if (pgp.name === partyName) errors.push(`Party group "${pgp.name}": use another name; "${partyName}" is the whole party.`);
    if (squadNames.has(pgp.name)) errors.push(`Party group "${pgp.name}" has the same name as an enemy or allied squad.`);
    if (!pgp.aliases.length) errors.push(`Party group "${pgp.name}" lists no PCs.`);
    pgp.actors = [];
    for (const alias of pgp.aliases) {
      const actorName = pcRoster[alias];
      if (!actorName) { errors.push(`Party group "${pgp.name}": ${alias} is not in the PC roster.`); continue; }
      if (seen.has(alias)) { errors.push(`${alias} is in two party groups (${seen.get(alias)} and ${pgp.name}).`); continue; }
      seen.set(alias, pgp.name);
      const actor = actorByName(actorName);
      if (!actor) { errors.push(`Party group "${pgp.name}": no actor named "${actorName}".`); continue; }
      if (!onScene(actor)) { errors.push(`Party group "${pgp.name}": ${actorName} has no token on this scene.`); continue; }
      pgp.actors.push(actor);
    }
  }
  return errors;
}

/**
 * One token per PC actor. Items are { id, key (the actor), isPC, ... }. Keeps the token already in a
 * squad, else the one in the combat, else the first found; the others are extras.
 */
export function choosePcTokens(tokens, groupedIds, inCombatIds) {
  const byActor = new Map();
  for (const t of tokens) {
    if (!t.isPC) continue;
    if (!byActor.has(t.key)) byActor.set(t.key, []);
    byActor.get(t.key).push(t);
  }
  const keep = [];
  const extra = [];
  for (const list of byActor.values()) {
    const k = list.find((t) => groupedIds.has(t.id)) ?? list.find((t) => inCombatIds.has(t.id)) ?? list[0];
    keep.push(k);
    for (const t of list) if (t !== k) extra.push(t);
  }
  return { keep, extra };
}

/**
 * Squads from this combat's pages that aren't in the combat yet: reserves first, a name on two pages
 * listed once. Each offered squad gets its page's NPC aliases as sq.npcAliases.
 */
export function offeredSquads(parsedPages, inCombat) {
  const offered = [];
  const seenNames = new Set();
  for (const want of [true, false]) {
    for (const pp of parsedPages) {
      for (const sq of pp.squads) {
        if (sq.reserve !== want || seenNames.has(sq.name) || inCombat(sq.name)) continue;
        seenNames.add(sq.name);
        sq.npcAliases = pp.npcAliases;
        offered.push(sq);
      }
    }
  }
  return offered;
}

/**
 * The party grid's changes: { moves: [{ token, col }], errors }. pcs: [{ token, current }] where
 * current is the column now (-1 = not in the combat); picks: the chosen column per PC; names: each
 * column's name as entered; takenNames: every squad name in use or offered; partySquadNames: names of
 * existing party squads (a new column may reuse one).
 */
export function planPartyMoves({ pcs, picks, columns, names, partyName, takenNames, partySquadNames }) {
  const moves = [];
  pcs.forEach(({ token, current }, ri) => {
    const pick = picks[ri];
    if (pick >= 0 && pick !== current) moves.push({ token, col: pick });
  });
  const errors = [];
  const newNames = new Set();
  for (const ci of new Set(moves.map((m) => m.col))) {
    if (!columns[ci].isNew) continue;
    const name = names[ci];
    if (!name) { errors.push("A PC is in a new squad column with no name. Give the column a name."); continue; }
    if (name === partyName) { errors.push(`"${partyName}" is the whole party; give the new squad another name.`); continue; }
    if (newNames.has(name)) { errors.push(`Two new squad columns are both named "${escapeHtml(name)}".`); continue; }
    newNames.add(name);
    if (takenNames.has(name) && !partySquadNames.has(name)) errors.push(`"${escapeHtml(name)}" is already the name of an enemy or allied squad.`);
  }
  return { moves, errors };
}

/** "2 × Wolf (Pack), Bo (no squad)" for combatants whose tokens are gone. Items: { name, group }. */
export function orphanSummary(orphans) {
  const counts = {};
  for (const c of orphans) { const k = `${c.name} (${c.group})`; counts[k] = (counts[k] ?? 0) + 1; }
  return Object.entries(counts).map(([k, n]) => (n > 1 ? `${n} × ${k}` : k)).join(", ");
}

/** "2 extra Ana tokens, 1 extra Bo token" from the actor name of each extra token. */
export function extraPcSummary(actorNames) {
  const counts = {};
  for (const k of actorNames) counts[k] = (counts[k] ?? 0) + 1;
  return Object.entries(counts).map(([k, n]) => `${n} extra ${k} token${n > 1 ? "s" : ""}`).join(", ");
}

// ---- Slice 23: the fight links (Set up the fight, Start the fight) -------------------------

/**
 * What a Set up click does. link: { scene (name), page (UUID) }; viewed: { id, name } or null;
 * combats: [{ id, sceneId, sceneName, started, round, combatants, pages }] in world order;
 * hasStartingPoint: whether the viewed scene has one.
 * Returns { action: "noScene" } | { action: "wrongScene", want, viewing } |
 * { action: "dialog", combatId } | { action: "build", older, saveStartingPoint }.
 */
export function planSetup({ link, viewed, combats, hasStartingPoint }) {
  if (!viewed) return { action: "noScene" };
  if (viewed.name !== link.scene) return { action: "wrongScene", want: link.scene, viewing: viewed.name };
  const fight = fightCombat(combats, viewed.id, link.page);
  if (fight) return { action: "dialog", combatId: fight.id };
  return { action: "build", older: combats.map((c) => ({ ...c })), saveStartingPoint: !hasStartingPoint };
}

/** The newest combat on this scene built from this page (its pages hold the UUID), or null. */
export function fightCombat(combats, sceneId, pageUuid) {
  const mine = combats.filter((c) => c.sceneId === sceneId && (c.pages ?? []).includes(pageUuid));
  return mine.length ? mine[mine.length - 1] : null;
}

/** The older-combats question (research R6). */
export function olderCombatsHtml(older) {
  const items = older.map((c) => {
    const where = c.sceneName ? escapeHtml(c.sceneName) : "no scene";
    const state = c.started ? `round ${c.round}` : "not started";
    return `<li>${where}: ${state}, ${c.combatants} combatant${c.combatants === 1 ? "" : "s"}</li>`;
  }).join("");
  return `<p>${older.length === 1 ? "This combat is" : `These ${older.length} combats are`} still in the world:</p><ul>${items}</ul>
    <p>End ${older.length === 1 ? "it" : "them"} before setting up this fight? Ending deletes a combat, as End Combat does. No keeps ${older.length === 1 ? "it" : "them"} and sets up beside ${older.length === 1 ? "it" : "them"}.</p>`;
}

/** "Old Barn (round 3), no scene (not started)" for the report. */
export function combatListText(older) {
  return older.map((c) => `${c.sceneName ?? "no scene"} (${c.started ? `round ${c.round}` : "not started"})`).join(", ");
}

/**
 * What a Start click does to a not-started fight combat (data-model.md Start plan).
 * squads: the page's parsed squads; groups: [{ id, name, hidden }]; members: [{ id, groupId,
 * rolled, tokenHidden }] (groupId null for a combatant in no squad).
 */
export function planStart({ squads, groups, members }) {
  const starting = new Map(squads.filter((sq) => !sq.reserve).map((sq) => [sq.name, sq]));
  const reveal = [];
  const keptHidden = [];
  const roll = [];
  for (const g of groups) {
    const own = members.filter((m) => m.groupId === g.id);
    const sq = starting.get(g.name);
    if (sq?.ambush) keptHidden.push(g.name);
    else if (sq && (g.hidden || own.some((m) => m.tokenHidden))) reveal.push(g.id);
    if (own.some((m) => !m.rolled)) roll.push(g.id);
  }
  const rollUngrouped = members.filter((m) => !m.groupId && !m.rolled).map((m) => m.id);
  return { reveal, roll, rollUngrouped, keptHidden };
}

/** Squads in the combat to offer under "Reveal hidden squads": hidden groups, or every token hidden. */
export function hiddenSquads(groups, members) {
  return groups.filter((g) => {
    const own = members.filter((m) => m.groupId === g.id);
    return own.length > 0 && (g.hidden || own.every((m) => m.tokenHidden));
  });
}
