# Greymon Automation

Foundry VTT module (id `greymon-automation`) for Greymon games: GM-side saving throws via
socketlib, and the Run Sheet controls on synced journal pages (`@GoTo`, `@Show`, `@Clip`,
`@Sound`, `@Music`). See README.md.

## Specs and constitution live in greymon-platform

This repository does not have its own spec-kit setup. Specs, plans, tasks and the constitution
for every slice live in the sibling repository `../greymon-platform`:

- Constitution: `../greymon-platform/.specify/memory/constitution.md` (follow it here too)
- Feature specs: `../greymon-platform/specs/<NNN-slice-name>/` (spec.md, plan.md, tasks.md, contracts/)
- Background and architecture: `../greymon-platform/docs/project-brief.md`

Run `/speckit-*` commands from greymon-platform, not from here. Feature branches in this
repository use the same names as the spec folders (for example `001-run-sheet-buttons`).

## Production is the Forge install from `main`

- This repository is **public**: the Forge installs the module from it. Never commit secrets,
  campaign content or personal details.
- The Forge installs from `module.json` on `main` (`manifest` and `download` point at
  `raw.githubusercontent.com/.../main/`). Pushing to `main` changes what the next install or
  update gets.
- Release: raise `version` in `module.json`, rebuild `dist/module.zip` from `module.json`,
  `scripts/`, `styles/`, `README.md` and `LICENSE` (not `node_modules/`, `tests/` or
  `package.json`), push to `main`, then update the module on the Forge (Bazaar, Install From
  Manifest) and restart the Forge game server outside a session. Foundry reports the new
  version only after the restart, which logs everyone out.
- Test builds on a slice branch count up 1.0.x with `manifest` and `download` pointing at that
  branch, and must raise the version or the Forge won't see them.

## GM tools

`scripts/gm-tools/` holds general GM tools that used to be code in world macros (Slice 5). Each
world macro is a fixed stub (`stub.js`) calling `api.gmTools.run("<tool>")`; never put tool code in a
macro. `registry.js` lists the tools a build ships, with each macro's name and ID: add a tool's entry
in the same commit as its code. Each tool is `<tool>/logic.js` (pure, Vitest) plus a thin
`<tool>/index.js` whose default export takes `{ scope, event, macro, entry }`.

Before every commit, `npm run spoiler-check` must pass, and the diff must be read for story content.
The deny list is private, at `../greymon-platform/docs/public-repo-denylist.txt`; never copy it here.

## Tests

```bash
npm install   # once
npm test      # Vitest, for the pure logic in scripts/run-sheet/ and scripts/gm-tools/
npm run spoiler-check   # before every commit (public repository)
```

Code that only runs inside Foundry stays thin; its checks are the live checks in each slice's
quickstart.md.
