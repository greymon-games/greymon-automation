// Slice 23: the fight tags, pure parts. The sync writes
//   @Squads[<scene>|<page UUID>(|<variant>)]{label}       Set up the fight
//   @StartCombat[<scene>|<page UUID>(|<ambience mix>)]{label}  Start the fight
// from the vault forms @Squads[<combat note>(|<variant>)] and @StartCombat[<combat note>(|<mix>)].

export const SQUADS_PATTERN = /@Squads\[([^\]|]+)\|([^\]|]+)(?:\|([^\]|]*))?\]\{([^}]+)\}/g;
export const START_COMBAT_PATTERN = /@StartCombat\[([^\]|]+)\|([^\]|]+)(?:\|([^\]|]*))?\]\{([^}]+)\}/g;

const PAGE_UUID = /^JournalEntry\.[A-Za-z0-9]{16}\.JournalEntryPage\.[A-Za-z0-9]{16}$/;

/** A page UUID as the sync writes it. */
export const isPageUuid = (text) => PAGE_UUID.test(String(text ?? "").trim());

/** A matched tag's fields, or null when field 2 is not a page UUID (the text is then left alone).
 * kind "setup" carries variant, "start" carries mix; both are "" when absent. */
export function parseFightTag(kind, match) {
  const [, scene, page, third, label] = match;
  if (!isPageUuid(page)) return null;
  const extra = (third ?? "").trim();
  const base = { kind, scene: scene.trim(), page: page.trim(), label: label.trim() };
  return kind === "setup" ? { ...base, variant: extra } : { ...base, mix: extra };
}

export function fightTooltip(tag, pageName) {
  const name = pageName ?? "combat page";
  if (tag.kind === "setup") return `Set up the fight: ${name}${tag.variant ? ` (${tag.variant})` : ""}`;
  return `Start the fight: ${name}${tag.mix ? `, ambience ${tag.mix}` : ""}`;
}

export const wrongSceneText = (want, viewing) => `This fight is on ${want}; you are viewing ${viewing}.`;
export const alreadyRunningText = (pageName, round) => `${pageName} is already running, round ${round}.`;
export const missingPageText = (what) => `${what}: the combat page is missing. Sync the scene note again.`;
