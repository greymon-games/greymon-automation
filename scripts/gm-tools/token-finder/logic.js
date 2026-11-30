// Token finder: pure parts. Tokens come in as { id, name, disposition, hp, elevation, hidden }.

import { escapeHtml } from "../shared.js";

/** Foundry's CONST.TOKEN_DISPOSITIONS values. */
export const DISPOSITIONS = Object.freeze({ SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 });

const GROUPS = [
  { label: "Party / Friendly", disposition: DISPOSITIONS.FRIENDLY },
  { label: "Neutral", disposition: DISPOSITIONS.NEUTRAL },
  { label: "Hostile", disposition: DISPOSITIONS.HOSTILE },
  { label: "Secret", disposition: DISPOSITIONS.SECRET },
];

/** [{ label, tokens }] in the fixed order, names sorted, empty groups left out. */
export function groupTokens(tokens) {
  return GROUPS.map((g) => ({
    label: g.label,
    tokens: tokens.filter((t) => t.disposition === g.disposition).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.tokens.length);
}

export function tokenRow(t) {
  const hp = t.hp ? ` · ${t.hp.value}/${t.hp.max} HP` : "";
  const elev = t.elevation ? ` · ${t.elevation} ft up` : "";
  const hidden = t.hidden ? " · hidden" : "";
  return `<li><a data-token-id="${escapeHtml(t.id)}" style="cursor:pointer">${escapeHtml(t.name)}</a><span style="opacity:.7">${hp}${elev}${hidden}</span></li>`;
}

export function finderHtml(groups) {
  return groups.map((g) => `<h3>${g.label} (${g.tokens.length})</h3><ul style="margin:0 0 .5em;padding-left:1.2em">${g.tokens.map(tokenRow).join("")}</ul>`).join("");
}
