# Greymon Automation

A small Foundry VTT module for the *Breaking the Green Circle* campaign (D&D 5e, 2024 rules, Foundry V13/V14).

Player macros can't roll saving throws for monsters or change them. This module uses [socketlib](https://github.com/manuelVo/foundryvtt-socketlib) to run those steps on the GM's client and send the result back to the player's macro.

## What it provides

```js
const api = game.modules.get("greymon-automation")?.api;
```

- `api.forceSave({ targetUuid, sourceTokenUuid, ability, dc, source, onFail: { prone, pushFeet } })` rolls the target's saving throw. On a failure it can push the target straight away from the source token (stopping at walls and other tokens) and give it the Prone condition. Returns `{ name, total, dc, success, prone, pushed, blocked, legendary }`.
- `api.searingSmite({ targetUuid, casterName, dc, dice })` puts a Searing Smite effect on the target. At the start of each of its turns in combat, the GM client rolls and applies the fire damage, then rolls the Constitution save; a success, or one minute passing, ends it.

Used by the Hammer of Faith macro (Valorian Hammerheart). A GM must be logged in.

## Run Sheet controls (GM only)

Journal pages synced from the campaign's Obsidian vault can carry two tags. The vault sync writes them; nobody types them by hand.

- `@GoTo[<scene>|<soundboard>|<sound 1>;<sound 2>]{label}` is a **scene button**. One click activates the Foundry scene, which moves every player to it, then asks the Green Circle Voice bot to make that Kenku FM soundboard play exactly those sounds (an empty list means silence). The scene switches even if the bot or Kenku is down, and the GM sees a short message either way.
- `@Show[<image URL>]{label}` or `@Show[<image URL>|<player title>]{label}` is a **show link**. One click shows the image to every connected player, titled only if a player title is given. The label is never shown to players.

Both render only for GM users. Players see nothing, even on a page shared with them by mistake.

The controls also work in a detached journal window ("Detach Window"), but their messages and the token prompt appear in the main Foundry window.

**Settings:**

- *Voice bot address* (world, GM only, default `http://127.0.0.1:8765`). Scene buttons call it from the GM's browser, so they work only on the computer running the bot.
- *Reset voice bot token*. The bot's API token is asked for on the first scene button click and kept in that browser's local storage only. It is never stored in the world or in this module. The token is also cleared automatically if the bot rejects it.

The module holds no campaign values: scene names, sounds and image URLs come from the synced pages.

## Install

Manifest URL: `https://raw.githubusercontent.com/mrossland/greymon-automation/main/module.json`

To release an update: raise `version` in `module.json`, rebuild `dist/module.zip` from `module.json`, `scripts/`, `styles/`, `README.md` and `LICENSE` (not `node_modules/`, `tests/` or `package.json`), and push to `main`.

## Development

`npm install`, then `npm test` runs the Vitest tests for the Run Sheet logic (`scripts/run-sheet/logic.js`).

Requires socketlib.
