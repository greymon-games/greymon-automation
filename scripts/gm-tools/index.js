// GM tools shipped by Greymon Automation (Slice 5). Each tool's world macro is a fixed stub that
// calls api.gmTools.run; the tool's code is in ./<tool>/ (logic.js pure and tested, index.js thin).

import { checkMacros, noticeText } from "./check.js";
import { GM_TOOLS, findTool, validateRegistry } from "./registry.js";
import { restore, worldMacros } from "./restore.js";
import { registerGmToolSettings } from "./settings.js";

const MODULE_ID = "greymon-automation";

Hooks.once("init", registerGmToolSettings);

/** Run a GM tool from its stub. Returns the tool's result, or undefined after a message. */
async function run(tool, { scope, event, macro } = {}) {
  const entry = findTool(GM_TOOLS, tool);
  if (!entry) {
    ui.notifications.error(`Greymon Automation: unknown GM tool ${tool}.`);
    return undefined;
  }
  if (entry.gmOnly && !game.user.isGM) {
    ui.notifications.warn(`${entry.name}: GM only.`);
    return undefined;
  }
  console.debug(`${MODULE_ID} | GM tool ${tool} run from macro ${macro?.name ?? "(none)"}`);
  try {
    const { default: runTool } = await import(`./${tool}/index.js`);
    return await runTool({ scope: scope ?? {}, event, macro, entry });
  } catch (err) {
    console.error(`${MODULE_ID} | ${entry.name}`, err);
    ui.notifications.error(`${entry.name}: ${err.message}`);
    return undefined;
  }
}

/** Check rows for every GM tool macro in the world. Read-only. */
function check() {
  return checkMacros(GM_TOOLS, worldMacros());
}

/** The api.gmTools object (world-macros contract). */
export function gmToolsApi() {
  return Object.freeze({
    run,
    check,
    restore,
    tools: GM_TOOLS.map((e) => ({ ...e, ownership: { ...e.ownership } })),
  });
}

/** On load, a GM sees one notice naming any GM tool macro changed or deleted by hand. Nothing is written. */
export function checkOnLoad() {
  const problems = validateRegistry(GM_TOOLS);
  if (problems.length) console.error(`${MODULE_ID} | GM tool registry: ${problems.join("; ")}`);
  if (!game.user.isGM || !GM_TOOLS.length) return;
  const notice = noticeText(check());
  if (notice) ui.notifications.warn(notice, { permanent: true });
}
