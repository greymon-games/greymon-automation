// Add Squads to Combat (GM): Squad Combat Initiative squads from combat journal pages.
//
// FIRST RUN of a page in a combat (from its link, or with that page on screen):
//   - Uses the combat shown in the tracker (or an empty one made with +); starts one if none.
//   - Places any PC from the page's PC Placement table whose token is not on the scene.
//   - Creates the Party squad (Average, no captain) from PC tokens not already in a squad,
//     one token per PC actor; extra tokens of the same actor are reported, not added.
//   - Creates each squad under Enemies and Allies (Captain mode, captain-death morale)
//     not already in the combat; skips tokens already in a squad.
//   - Skips Enemy Reserves and Allied Reserves (their tokens need not be on the scene yet).
//   - Rolls initiative for squads added after the combat has started.
//   - Splits the party from "### Party groups" lines (PC aliases only). No roll.
//   - Remembers the page on the combat.
// LATER RUNS (the page on screen is already used by this combat, or no page is on screen):
//   - Opens a dialog: squads from this combat's pages not yet in it (reserves first) to tick and
//     bring in, a Reveal tokens option, and a Party squads grid to split or regroup the party.
// Whispers the GM a report. Validates before changing anything.

import { escapeHtml as esc } from "../shared.js";
import {
  choosePcTokens, extraPcSummary, isCombatPageHtml, offeredSquads, orphanSummary, parsePage,
  planPartyMoves, resolveSquad, validatePartyGroups, validatePlacement,
} from "./logic.js";

const MODULE = "squad-combat-initiative";
const FLAG_SCOPE = "world";
const FLAG_PAGES = "addSquadsPages";
const PARTY_NAME = "Party";
const NEW_SQUAD_COLUMNS = 2;

const isCombatPage = (p) => p?.documentName === "JournalEntryPage" && p.type === "text" && isCombatPageHtml(p.text?.content);

function pageFromEvent(ev) {
  const el = ev?.target?.closest?.("[data-page-id]");
  if (!el) return null;
  const pageId = el.dataset.pageId;
  for (const entry of game.journal) {
    const p = entry.pages.get(pageId);
    if (p) return p;
  }
  return null;
}

// Only pages actually on screen. Foundry V14 keeps page sheet instances after the GM switches pages,
// so stale page instances are ignored: a journal counts only the page it is showing, and a page sheet
// counts only as its own open, visible window.
function pagesOnScreen() {
  const apps = new Set([
    ...(foundry.applications?.instances?.values?.() ?? []),
    ...Object.values(ui.windows ?? {}),
  ]);
  const elementOf = (app) => (app.element instanceof HTMLElement ? app.element : app.element?.[0]) ?? null;
  const isShown = (app) => {
    const el = elementOf(app);
    if (!app.rendered || !el || !el.isConnected) return false;
    if (app.minimized || el.classList.contains("minimized")) return false;
    return el.getClientRects().length > 0;
  };
  const found = new Map();
  for (const app of apps) {
    const doc = app.document ?? app.object;
    if (!doc || !isShown(app)) continue;
    const el = elementOf(app);
    if (doc.documentName === "JournalEntryPage") {
      // A page sheet drawn inside a journal window is covered by that journal below.
      if (el.parentElement?.closest?.(".journal-entry, .journal-sheet, [data-application-part='pages']")) continue;
      if (isCombatPage(doc)) found.set(doc.uuid, doc);
      continue;
    }
    if (doc.documentName !== "JournalEntry") continue;
    const ids = new Set();
    const current = app.pageId ?? app._pageId ?? app.options?.pageId ?? null;
    // Single-page view: the current page. Scroll view: every page article that is visible.
    for (const art of el.querySelectorAll("article[data-page-id], .journal-entry-page[data-page-id]")) {
      if (art.tagName === "LI") continue;
      if (!art.getClientRects().length) continue;
      ids.add(art.dataset.pageId);
    }
    if (!ids.size && current) ids.add(current);
    for (const id of ids) {
      const p = doc.pages.get(id);
      if (isCombatPage(p)) found.set(p.uuid, p);
    }
  }
  return [...found.values()];
}

export default async function addSquads({ scope, event }) {
  const api = game.modules.get(MODULE)?.api;
  const report = [];
  const errors = [];

  async function whisperReport(title) {
    const items = [
      ...errors.map((e) => `<li><strong>Error:</strong> ${e}</li>`),
      ...report.map((r) => `<li>${r}</li>`),
    ].join("");
    await ChatMessage.create({
      speaker: { alias: "Squad Builder" },
      whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id),
      content: `<p><strong>${title}</strong></p><ul>${items || "<li>Nothing to do.</li>"}</ul>`,
    });
  }

  if (!api) return ui.notifications.error("Add Squads: Squad Combat Initiative is not active.");
  const scene = canvas.scene;
  if (!scene) return ui.notifications.error("Add Squads: no scene is being viewed.");

  // 1. The combat page on screen (optional)
  let page = pageFromEvent(scope?.event ?? event);
  if (!isCombatPage(page)) page = null;
  if (!page) {
    const open = pagesOnScreen();
    if (open.length === 1) page = open[0];
    else if (open.length > 1) {
      return ui.notifications.error(`Add Squads: ${open.length} combat pages are on screen (${open.map((p) => p.name).join(", ")}). Close all but one and try again.`);
    }
  }
  const parse = (pg) => parsePage(pg.text.content, pg);

  // 2. Shared helpers: tokens, levels, PCs, combat
  const byName = new Map();
  for (const t of scene.tokens) {
    if (!byName.has(t.name)) byName.set(t.name, []);
    byName.get(t.name).push(t);
  }
  function sceneLevels() {
    const coll = scene.levels ?? scene.getEmbeddedCollection?.("Level") ?? null;
    if (!coll) return [];
    return coll.contents ?? [...coll];
  }
  const baseActorName = (t) => game.actors.get(t.actorId)?.name ?? t.actor?.name;
  const actorType = (t) => game.actors.get(t.actorId)?.type ?? t.actor?.type;

  // Combat: the one shown in the tracker if it is on this scene or an empty unlinked one, else any on
  // this scene, else an empty unlinked one.
  const isEmptyUnlinked = (c) => c && !c.scene && c.combatants.size === 0;
  function findCombat() {
    const viewed = game.combats.viewed ?? game.combat;
    if (viewed && (viewed.scene?.id === scene.id || isEmptyUnlinked(viewed))) return viewed;
    return game.combats.find((c) => c.scene?.id === scene.id && c.active)
      ?? game.combats.find((c) => c.scene?.id === scene.id)
      ?? game.combats.find(isEmptyUnlinked)
      ?? null;
  }
  let combat = findCombat();
  const groupsFlag = () => combat.getFlag(MODULE, "groups") ?? {};
  const groupIdByName = (name) => Object.entries(groupsFlag()).find(([, g]) => g?.name === name)?.[0] ?? null;
  const groupedTokenIds = () => new Set(combat.combatants.filter((c) => c.getFlag(MODULE, "groupId")).map((c) => c.tokenId));
  const combatantFor = (t) => combat.combatants.find((c) => c.tokenId === t.id);
  async function ensureCombatants(tokens) {
    const missing = tokens.filter((t) => !combatantFor(t));
    if (missing.length) await combat.createEmbeddedDocuments("Combatant", missing.map((t) => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId })));
    return tokens.map((t) => combatantFor(t)?.id).filter(Boolean);
  }

  // One token per PC actor. Keep the one in a squad, else in the combat, else the first found.
  function pcTokensOnScene(rosterNames) {
    const items = scene.tokens.map((t) => ({
      id: t.id, token: t, key: t.actorId ?? baseActorName(t),
      isPC: rosterNames.has(baseActorName(t)) || actorType(t) === "character",
    }));
    const grouped = combat ? groupedTokenIds() : new Set();
    const inCombat = new Set(combat ? combat.combatants.map((c) => c.tokenId) : []);
    const { keep, extra } = choosePcTokens(items, grouped, inCombat);
    return { keep: keep.map((i) => i.token), extra: extra.map((i) => i.token) };
  }

  async function addSquad(sq, { reveal = false } = {}) {
    const grouped = groupedTokenIds();
    const free = sq.tokens.filter((t) => t && !grouped.has(t.id));
    if (!free.length) { report.push(`Skipped ${sq.name}: all its tokens are already in other squads.`); return; }
    if (reveal) {
      const hidden = free.filter((t) => t.hidden);
      if (hidden.length) await scene.updateEmbeddedDocuments("Token", hidden.map((t) => ({ _id: t.id, hidden: false })));
    }
    const captainId = free.includes(sq.captainToken) ? sq.captainToken.id : null;
    try {
      const groupId = await api.createGroup(combat, {
        name: sq.name,
        initiativeMode: "captain",
        moraleTrigger: "captainDeath",
        discipline: sq.discipline,
        captainId,
        hidden: free.every((t) => t.hidden),
      }, free.map((t) => t.id));
      let line = `Created ${sq.name} (${sq.ally ? "ally" : "enemy"}, ${sq.discipline}, captain ${captainId ? sq.captainToken.name : "none"}): ${free.length} token(s).`;
      if (free.length < sq.tokens.length) line += ` ${sq.tokens.length - free.length} already in other squads were left there.`;
      if (reveal) line += " Tokens revealed.";
      if (combat.started && groupId) {
        await api.rollGroupInitiative(combat, groupId);
        line += " Initiative rolled.";
      }
      report.push(line);
    } catch (err) {
      report.push(`<strong>${sq.name} failed:</strong> ${err.message}`);
    }
  }

  // Move PCs into a party squad by name, creating it if needed.
  async function putPCsInPartySquad(name, tokens) {
    const existingId = groupIdByName(name);
    if (!existingId) {
      await api.createGroup(combat, { name, initiativeMode: "average", moraleTrigger: "manual" }, tokens.map((t) => t.id));
      report.push(`Created ${name} (average): ${tokens.map((t) => t.name).join(", ")}.`);
      return;
    }
    const notIn = tokens.filter((t) => combatantFor(t)?.getFlag(MODULE, "groupId") !== existingId);
    if (!notIn.length) return;
    const ids = await ensureCombatants(notIn);
    await api.addCombatantsToGroup(combat, existingId, ids);
    report.push(`Moved into ${name}: ${notIn.map((t) => t.name).join(", ")}.`);
  }

  async function rememberPage(pg) {
    const used = combat.getFlag(FLAG_SCOPE, FLAG_PAGES) ?? [];
    if (!used.includes(pg.uuid)) await combat.setFlag(FLAG_SCOPE, FLAG_PAGES, [...used, pg.uuid]);
  }

  // 3. First run of this page, or the mid-combat dialog
  const usedPages = () => (combat?.getFlag(FLAG_SCOPE, FLAG_PAGES) ?? []).map((u) => fromUuidSync(u)).filter(isCombatPage);
  const firstRun = page && !(combat?.getFlag(FLAG_SCOPE, FLAG_PAGES) ?? []).includes(page.uuid);

  if (firstRun) return buildFromPage(page);
  if (!page && (!combat || !usedPages().length)) {
    return ui.notifications.error("Add Squads: open a combat page (one with a Squads section) and run this from its link.");
  }
  return midCombatDialog();

  // 4. First run: build from the page
  async function buildFromPage(pg) {
    const parsed = parse(pg);
    errors.push(...parsed.errors);
    const { pcRoster, npcAliases, placement, partyGroups } = parsed;
    const startSquads = parsed.squads.filter((sq) => !sq.reserve);
    if (!parsed.squads.length && !partyGroups.length) errors.push(`No squads found under Squads on "${pg.name}".`);
    for (const sq of startSquads) { resolveSquad(sq, npcAliases, byName); errors.push(...sq.problems); }

    const rosterNames = new Set(Object.values(pcRoster));
    const levels = sceneLevels();
    const placed = validatePlacement(placement, {
      rosterNames,
      actorByName: (n) => game.actors.getName(n) ?? null,
      onScene: (actor) => scene.tokens.some((t) => t.actorId === actor.id),
      levels,
    });
    errors.push(...placed.errors);
    const toPlace = placed.toPlace;

    errors.push(...validatePartyGroups(partyGroups, {
      partyName: PARTY_NAME,
      pcRoster,
      squadNames: new Set(parsed.squads.map((sq) => sq.name)),
      actorByName: (n) => game.actors.getName(n) ?? null,
      onScene: (actor) => scene.tokens.some((t) => t.actorId === actor.id) || toPlace.some((p) => p.actor.id === actor.id),
    }));

    if (errors.length) {
      await whisperReport(`Add Squads: nothing changed — fix "${pg.name}" first`);
      return ui.notifications.error(`Add Squads: ${errors.length} problem(s) on "${pg.name}". See the whisper in chat.`);
    }

    // Place missing PCs
    if (toPlace.length) {
      const data = [];
      for (const { row, actor, levelId } of toPlace) {
        const tokenData = { x: row.x, y: row.y, elevation: row.elevation };
        if (levelId) tokenData.level = levelId;
        const td = await actor.getTokenDocument(tokenData);
        data.push(td.toObject());
      }
      const created = await scene.createEmbeddedDocuments("Token", data);
      for (const t of created) {
        if (!byName.has(t.name)) byName.set(t.name, []);
        byName.get(t.name).push(t);
      }
      report.push(`Placed ${toPlace.map((p) => p.row.actor).join(", ")}.`);
    }

    // Combat
    if (!combat) {
      combat = await Combat.implementation.create({ scene: scene.id, active: true });
      report.push("Started a new combat on this scene.");
    } else if (isEmptyUnlinked(combat)) {
      await combat.update({ scene: scene.id });
      if (!combat.active) await combat.activate();
      report.push("Used the empty combat in the tracker and linked it to this scene.");
    } else {
      if (!combat.active) await combat.activate();
      report.push(`Using the existing combat on this scene (${combat.started ? `round ${combat.round}` : "not started"}, ${combat.combatants.size} combatants).`);
      const orphans = combat.combatants.filter((c) => !scene.tokens.has(c.tokenId));
      if (orphans.length) {
        const list = orphanSummary(orphans.map((c) => ({ name: c.name, group: groupsFlag()[c.getFlag(MODULE, "groupId")]?.name ?? "no squad" })));
        report.push(`<strong>Warning:</strong> ${orphans.length} combatant(s) have no token on this scene: ${list}. End this combat and run again for a clean start, or remove them from the tracker.`);
      }
    }

    // Party squad
    const { keep: pcTokens, extra: extraPCs } = pcTokensOnScene(rosterNames);
    if (extraPCs.length) {
      report.push(`<strong>Warning:</strong> ${extraPcSummary(extraPCs.map(baseActorName))} on this scene, not added to ${PARTY_NAME}. Delete the strays from the map.`);
    }
    const freePCs = pcTokens.filter((t) => !groupedTokenIds().has(t.id));
    if (freePCs.length) {
      try {
        const partyId = groupIdByName(PARTY_NAME);
        if (!partyId) {
          await api.createGroup(combat, { name: PARTY_NAME, initiativeMode: "average", moraleTrigger: "manual" }, freePCs.map((t) => t.id));
          report.push(`Created ${PARTY_NAME} (average): ${freePCs.map((t) => t.name).join(", ")}.`);
        } else {
          const ids = await ensureCombatants(freePCs);
          await api.addCombatantsToGroup(combat, partyId, ids);
          report.push(`Added to ${PARTY_NAME}: ${freePCs.map((t) => t.name).join(", ")}.`);
        }
      } catch (err) {
        report.push(`<strong>Party failed:</strong> ${err.message}`);
      }
    } else if (pcTokens.length) {
      report.push("PCs already in a squad; left as they are.");
    }

    // Enemy and allied squads (reserves wait for the dialog)
    for (const sq of startSquads) {
      if (groupIdByName(sq.name)) { report.push(`Skipped ${sq.name}: already in this combat.`); continue; }
      await addSquad(sq);
    }
    const reserves = parsed.squads.filter((sq) => sq.reserve && !groupIdByName(sq.name));
    if (reserves.length) report.push(`In reserve (run Add Squads again to bring them in): ${reserves.map((sq) => esc(sq.name)).join(", ")}.`);

    // Party groups (split party). No roll: Squad Combat Initiative recalculates each squad's average.
    for (const pgp of partyGroups) {
      const tokens = pgp.actors
        .map((a) => pcTokens.find((t) => t.actorId === a.id) ?? scene.tokens.find((t) => t.actorId === a.id))
        .filter(Boolean);
      try {
        const before = report.length;
        await putPCsInPartySquad(pgp.name, tokens);
        if (report.length === before) report.push(`Skipped ${pgp.name}: already in this combat with all its PCs.`);
      } catch (err) {
        report.push(`<strong>${pgp.name} failed:</strong> ${err.message}`);
      }
    }
    if (partyGroups.length) {
      const partyId = groupIdByName(PARTY_NAME);
      const left = partyId ? combat.combatants.filter((c) => c.getFlag(MODULE, "groupId") === partyId) : [];
      report.push(left.length ? `${PARTY_NAME} now holds: ${left.map((c) => c.name).join(", ")}.` : `${PARTY_NAME} is now empty.`);
    }

    await rememberPage(pg);
    await whisperReport(`Add Squads: ${pg.name}`);
    return undefined;
  }

  // 5. Later runs: the mid-combat dialog
  async function midCombatDialog() {
    const pages = [...new Map([page, ...usedPages()].filter(Boolean).map((p) => [p.uuid, p])).values()];
    const parsedPages = pages.map(parse);

    const offered = offeredSquads(parsedPages, (name) => !!groupIdByName(name));

    // PCs and party squads. A party squad is Party, or an average squad holding only PCs.
    const rosterNames = new Set(parsedPages.flatMap((pp) => Object.values(pp.pcRoster)));
    const { keep: pcTokens } = pcTokensOnScene(rosterNames);
    const pcTokenIds = new Set(pcTokens.map((t) => t.id));
    const partySquads = Object.entries(groupsFlag())
      .filter(([id, g]) => {
        if (!g) return false;
        if (g.name === PARTY_NAME) return true;
        const members = combat.combatants.filter((c) => c.getFlag(MODULE, "groupId") === id);
        return g.initiativeMode === "average" && members.length > 0 && members.every((c) => pcTokenIds.has(c.tokenId));
      })
      .map(([id, g]) => ({ id, name: g.name }));
    if (!partySquads.some((s) => s.name === PARTY_NAME)) partySquads.unshift({ id: null, name: PARTY_NAME });
    partySquads.sort((a, b) => (a.name === PARTY_NAME ? -1 : b.name === PARTY_NAME ? 1 : 0));
    const columns = [...partySquads.map((s) => ({ ...s, isNew: false })),
      ...Array.from({ length: NEW_SQUAD_COLUMNS }, (_, i) => ({ id: null, name: "", isNew: true, key: `new${i}` }))];
    // -1 = not in the combat (for example a captive PC whose token waits on the scene).
    const currentColumn = (t) => {
      if (!combatantFor(t)) return -1;
      const gid = combatantFor(t)?.getFlag(MODULE, "groupId");
      const i = columns.findIndex((c) => !c.isNew && c.id && c.id === gid);
      return i >= 0 ? i : 0;
    };

    if (!offered.length && !pcTokens.length) {
      return ui.notifications.info("Add Squads: no squads left to bring in and no PCs on this scene.");
    }

    // Dialog HTML
    const squadRows = offered.map((sq, i) => `
      <label style="display:flex;gap:.5em;align-items:flex-start;margin:.15em 0">
        <input type="checkbox" name="sq${i}">
        <span><strong>${esc(sq.name)}</strong> <em>(${esc(sq.heading)}${pages.length > 1 ? `, ${esc(sq.page.name)}` : ""})</em>
        — ${sq.members.length} token(s)${sq.note ? `<br><span style="opacity:.8">${esc(sq.note)}</span>` : ""}</span>
      </label>`).join("");
    const squadSection = offered.length ? `
      <h3 style="margin:.3em 0">Bring in squads</h3>
      ${squadRows}
      <label style="display:flex;gap:.5em;margin:.4em 0 .2em"><input type="checkbox" name="reveal" checked> Reveal tokens of squads brought in</label>` :
      "<p><em>No squads left to bring in.</em></p>";

    const head = columns.map((c, ci) => (c.isNew
      ? `<th><input type="text" name="colname${ci}" placeholder="New squad" style="width:7em"></th>`
      : `<th>${esc(c.name)}</th>`)).join("") + "<th>Not in combat</th>";
    const body = pcTokens.map((t, ri) => {
      const cur = currentColumn(t);
      const cells = columns.map((c, ci) => `<td style="text-align:center"><input type="radio" name="pc${ri}" value="${ci}" ${ci === cur ? "checked" : ""}></td>`).join("")
        + `<td style="text-align:center"><input type="radio" name="pc${ri}" value="-1" ${cur === -1 ? "checked" : "disabled"}></td>`;
      return `<tr><td>${esc(t.name)}</td>${cells}</tr>`;
    }).join("");
    const partySection = pcTokens.length ? `
      <h3 style="margin:.6em 0 .3em">Party squads</h3>
      <p style="margin:0 0 .3em;opacity:.8">Pick each PC's squad. Name a new column to split; move everyone to ${PARTY_NAME} to regroup. A PC not in the combat joins only if you pick a squad. No initiative is rolled.</p>
      <table><thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody></table>` : "";

    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: `Add Squads — ${combat.started ? `round ${combat.round}` : "not started"}` },
      position: { width: Math.max(460, 200 + columns.length * 95) },
      content: `<div>${squadSection}${partySection}</div>`,
      buttons: [
        {
          action: "apply", label: "Apply", icon: "fa-solid fa-check", default: true,
          callback: (_event, button) => {
            const f = button.form.elements;
            return {
              squads: offered.map((_, i) => !!f[`sq${i}`]?.checked),
              reveal: !!f.reveal?.checked,
              names: columns.map((c, ci) => (c.isNew ? (f[`colname${ci}`]?.value ?? "").trim() : c.name)),
              picks: pcTokens.map((_, ri) => Number(button.form.querySelector(`input[name="pc${ri}"]:checked`)?.value ?? currentColumn(pcTokens[ri]))),
            };
          },
        },
        { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark" },
      ],
      rejectClose: false,
    });
    if (!result || result === "cancel") return undefined;

    // Validate
    const chosen = offered.filter((_, i) => result.squads[i]);
    for (const sq of chosen) {
      resolveSquad(sq, sq.npcAliases, byName);
      errors.push(...sq.problems);
    }
    const plan = planPartyMoves({
      pcs: pcTokens.map((t) => ({ token: t, current: currentColumn(t) })),
      picks: result.picks,
      columns,
      names: result.names,
      partyName: PARTY_NAME,
      takenNames: new Set([...Object.values(groupsFlag()).map((g) => g?.name), ...offered.map((s) => s.name)]),
      partySquadNames: new Set(partySquads.map((s) => s.name)),
    });
    errors.push(...plan.errors);
    const moves = plan.moves;
    if (errors.length) {
      await whisperReport("Add Squads: nothing changed — fix the choices and run again");
      return ui.notifications.error(`Add Squads: ${errors.length} problem(s). See the whisper in chat.`);
    }

    // Bring in squads
    for (const sq of chosen) {
      if (groupIdByName(sq.name)) { report.push(`Skipped ${sq.name}: already in this combat.`); continue; }
      await addSquad(sq, { reveal: result.reveal });
    }

    // Party squads
    if (moves.length) {
      const byCol = new Map();
      for (const m of moves) {
        if (!byCol.has(m.col)) byCol.set(m.col, []);
        byCol.get(m.col).push(m.token);
      }
      for (const [ci, tokens] of byCol) {
        const name = result.names[ci];
        try { await putPCsInPartySquad(name, tokens); } catch (err) { report.push(`<strong>${esc(name)} failed:</strong> ${err.message}`); }
      }
      // Delete party squads left empty, except Party itself.
      for (const s of partySquads) {
        if (!s.id || s.name === PARTY_NAME) continue;
        const left = combat.combatants.filter((c) => c.getFlag(MODULE, "groupId") === s.id);
        if (!left.length && groupsFlag()[s.id]) {
          const ok = await api.deleteGroup(combat, s.id, { confirm: false });
          report.push(ok ? `Removed ${esc(s.name)}: no PCs left in it.` : `<strong>Warning:</strong> ${esc(s.name)} is empty; remove it in the tracker.`);
        }
      }
      const summary = Object.entries(groupsFlag())
        .map(([id, g]) => ({ name: g?.name, members: combat.combatants.filter((c) => c.getFlag(MODULE, "groupId") === id && pcTokenIds.has(c.tokenId)) }))
        .filter((s) => s.name === PARTY_NAME || s.members.length)
        .map((s) => `${esc(s.name)}: ${s.members.map((c) => c.name).join(", ") || "empty"}`);
      report.push(`Party squads now: ${summary.join("; ")}.`);
    }

    if (page) await rememberPage(page);
    if (!chosen.length && !moves.length) report.push("No changes chosen.");
    await whisperReport("Add Squads: mid-combat changes");
    return undefined;
  }
}
