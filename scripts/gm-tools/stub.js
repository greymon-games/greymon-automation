// The command of each GM tool's world macro. It never changes between releases (FR-010): a release
// changes the module's code, and the macro only calls it. Contract: Slice 5 contracts/world-macros.md.

export function stubCommand({ tool, name }) {
  return [
    `// Greymon Automation GM tool "${tool}". The code is in the module, not here; don't edit this macro.`,
    `const gmTools = game.modules.get("greymon-automation")?.api?.gmTools;`,
    `if (!gmTools) return ui.notifications.error(${JSON.stringify(`${name} needs the Greymon Automation module. Enable it in Manage Modules.`)});`,
    `return gmTools.run(${JSON.stringify(tool)}, { scope, event: scope?.event ?? globalThis.event, macro: this });`,
  ].join("\n");
}
