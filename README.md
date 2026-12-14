# Greymon Automation

A small Foundry VTT module for Greymon games (D&D 5e, 2024 rules, Foundry V13/V14).

Player macros can't roll saving throws for monsters or change them. This module uses [socketlib](https://github.com/manuelVo/foundryvtt-socketlib) to run those steps on the GM's client and send the result back to the player's macro.

## What it provides

```js
const api = game.modules.get("greymon-automation")?.api;
```

- `api.forceSave({ targetUuid, sourceTokenUuid, ability, dc, source, onFail: { prone, pushFeet } })` rolls the target's saving throw. On a failure it can push the target straight away from the source token (stopping at walls and other tokens) and give it the Prone condition. Returns `{ name, total, dc, success, prone, pushed, blocked, legendary }`.
- `api.searingSmite({ targetUuid, casterName, dc, dice })` puts a Searing Smite effect on the target. At the start of each of its turns in combat, the GM client rolls and applies the fire damage, then rolls the Constitution save; a success, or one minute passing, ends it.

Used by player attack macros that push, knock prone or burn their targets. A GM must be logged in.

## Run Sheet controls (GM only)

Journal pages synced from the campaign's Obsidian vault can carry these tags. The vault sync writes them; nobody types them by hand.

- `@GoTo[<scene>]{label}` is a **scene button**. One click activates the Foundry scene, which moves every player to it. `@GoTo[<scene>|<mix>]{label}` then asks Greymon Voice to crossfade the Greymon Ambience bot to that ambience mix (the same mix already playing carries on); `@GoTo[<scene>|]{label}` fades the ambience out. The scene switches even if a bot is down, and the GM sees a short message either way.
- `@Show[<image URL>]{label}` or `@Show[<image URL>|<player title>]{label}` is a **show link**. One click shows the image to every connected player, titled only if a player title is given. The label is never shown to players.
- From 1.8.0 a show link can also play a sound: `@Show[<image URL>|<player title>|<vault path>]{label}`, or `@Show[<image URL>||<vault path>]{label}` for no player title. The vault path is the same kind of path `@Play` takes (see below). One click shows the image first, then queues the sound exactly as a `@Play` click would: the same bot by folder, the same audio queue, so an effect ending in "(Loop)" loops and Music dips the ambience. The GM gets one message, for example "Shown to players. ▶ Drone (Loop).ogg (Effects)". If there is no token, or the sound fails, the image is still shown and the message says why the sound wasn't played. The link has a speaker icon after its label and a tooltip naming the file. Image and sound are not frame-synced: each player's browser loads the image at its own pace. A player title can't contain `|`.
- From 1.12.1 a show link can show a **video** (`.webm`, `.mp4`). Core Foundry plays a shared video muted and looping; this module makes it play on every client from the start, once, with sound and playback controls. If a browser refuses sound before the player has clicked the page, the video starts muted with a **Click for sound** button over it.

Every control renders only for GM users. Players see nothing, even on a page shared with them by mistake.

Recorded lines, and playing and stopping sounds (also written by the vault sync):

- `@Clip[<vault-relative path>]{label}` draws **▶ label** followed by a **■** stop control. ▶ plays that recording through the Greymon Voice bot (a new clip or line cuts off whatever it is playing); ■ stops speech. `@Clip[]{label}` is a stop-speech control on its own.
- `@Play[<vault path>]{label}` draws **▶ label**, which plays a file from the vault's `Assets/audio` on the bot its folder names: `Dialogue` or `Narration` on Greymon Voice, `Music` on Greymon Music (a folder under `Music` plays as a playlist, and the ambience dips until it ends), `SFX` on Greymon Effects (a file ending in "(Loop)" loops until the next effect), `Ambience` on Greymon Ambience.
- `@Stop[<role>]{label}` draws **■ label**, which fades one bot out: `ambience`, `music`, `effects` or `dialogue` (cuts off the line), or `all` for all quiet.

Portraits (from 1.12.0; also written by the vault sync). These use the optional module Portraits and NPC Dock (`ginzzzu-portraits`), which must be active in the world:

- `@Clip[<vault path>|<name>, <name>]{label}` and `@Play[<vault path>|<name>]{label}` also show the portraits of the world actors named after the `|` (exact names, comma-separated), for everyone. The portraits appear at the click; the audio plays exactly as the same tag without names would. The control has a portrait icon after its label and a tooltip naming the actors. A blank field is no portraits.
- A portrait already up stays up: a second click changes nothing. Portraits stay up after the audio ends. From 1.13.0, a scene link (`@GoTo`) hides every shown portrait for everyone once its scene has switched, even when the link names the scene already active; the GM sees "Portraits hidden (n)." only when something was hidden. A failed switch hides nothing. The world setting "Hide portraits on scene links" (on by default) turns this off. Scenes switched any other way leave portraits up.
- `@HidePortraits[]{label}` (or `@HidePortraits{label}`) draws a Hide Portraits control that hides every portrait that is up, for everyone, including ones opened by hand in the portrait module.
- The GM gets one message for the click, for example "Halt!: playing. Portraits: Tam Reed, Old Mona." A name that matches no world actor, or matches several (the first is shown), is named in the message; neither stops the audio or the other portraits. With the portrait module not active the audio still plays and the message says why no portrait showed. If the audio fails or there is no token, the portraits are still shown.

Giving items (from 1.9.0; also written by the vault sync):

- `@Give[<item>|<target>|<quantity>]{label}` draws a **gift link**, which copies an item into an actor's inventory. `<item>` is a UUID (`Item.<id>` for a world Item, `Compendium.<pack>.Item.<id>` for a compendium entry, as Foundry's own drag gives) or a name. A name is looked up in the world Items first, then in the Item compendiums (see the settings). `<target>` is `party` for the dnd5e primary party (a group actor), or an actor's name; with no target (`@Give[<item>]{label}`, or `@Give[<item>||<quantity>]{label}`) the GM picks one at click time: the party, other groups, or a player character. `<quantity>` is a whole number, 1 if left out.
- The item is always copied: a world Item stays in the Items sidebar, and a compendium entry keeps its compendium source. A consumable the target already holds from the same source (same name, not inside a container) has its quantity raised, as dnd5e does when one is dropped on a sheet; anything else is a new copy with that quantity. A container comes with its contents. Spells, features and other items without a quantity are refused.
- The GM gets one message, for example "Given: Potion of Healing ×2 to The Party (now 4)", and players see "The Party receives Potion of Healing ×2." in chat. A name that matches several items, an unknown target, or no primary party gives nothing and says why. A double click gives once.

Scene fires (from 1.10.0; also written by the vault sync, which puts the note's `foundry_scene` first):

- `@Fire[<scene>|<column>,<row>]{label}` draws **🔥 label ✕**. 🔥 lights a fire on that grid square of the scene: a copy of the *Fire tile template* scaled to one square, and a copy of the *Fire light template* with its light settings unchanged, both centred on the square and shown to everyone at once. ✕ puts that fire out (its tile, light and smoke are deleted). Squares are counted from 1 at the top-left square of the map, not the scene's padding; the *Copy Grid Square* GM tool copies a clicked square. Square grids only.
- A third field adds smoke: `@Fire[<scene>|<column>,<row>|light]{label}` or `|heavy` puts the *Smoke tile template* at its own size, centred on the fire and above it, at opacity 0.5 or 0.9. Blank or `none` is no smoke.
- A fourth field places the fire on a scene level by name (`|heavy|Catwalk`, or `||Catwalk` with no smoke), at the level's bottom, or at an elevation in feet (`||10`) on the level that holds it. Without it the fire is on the scene's initial level.
- `@PutOut[<scene>]{label}` puts out every fire these links placed on the scene. Tiles and lights placed by hand are never touched: fires are known by a module flag, not by name.
- The first fire lit on a scene plays the *Fire sound* on the Effects bot (a file ending in "(Loop)" loops); the last one put out stops the Effects bot. A sound problem never stops a fire: the message says why it wasn't played.
- A fire link acts only when its scene is the active scene ("Not on <scene>" otherwise). Lighting a fire that burns says "Already burning", putting out one that doesn't says "Not burning", and two quick clicks place one fire.

Rumor tables (from 1.11.0; written by the vault sync from a rumors callout in a scene note):

- `@Rumors[<place>|<date heard>]{label}` draws **🎲 label ■** above a table of rumors (#, Rumor, Teller, Journal, and GM notes when the vault has them); each row ends with `@Rumor[<n>|<vault path>]{label}`, drawn **🗣 label**.
- 🎲 rolls one die with as many faces as the table has rumors, as a public roll every player sees (Dice So Nice animates it; a table size Dice So Nice has no die for rolls the next larger die and rerolls results above the table size). When the dice settle, rumor *n* is told: its Journal text goes to chat for everyone with the teller as speaker, it is added at the end of the last list on the *Rumor page* (teller, place and date heard in brackets), its recording plays through Greymon Voice exactly as a `@Clip` (■ stops it), and the row is marked heard (dimmed, ✓). A roll that lands on a rumor already heard here posts "Nothing new was learned." and nothing else.
- 🗣 tells that rumor behind the same public roll, whose result is ignored, so the players can't tell a pick from a roll. A heard rumor picked again is posted and played again but not added to the journal twice.
- A heard row shows ✕, which marks it unheard (for a mistaken click; remove the journal line by hand). The heard record is a flag on the scene's page, per place; it is not part of the page text, so the vault sync's edit guard ignores it.
- Each step goes ahead when another fails: with Greymon Voice down the rumor is still posted, and the GM's message says what wasn't done. Two quick clicks run in order.

Fights (from 1.14.0; also written by the vault sync, which turns a combat note's name into its page and puts the note's `foundry_scene` first). They need Squad Combat Initiative (`squad-combat-initiative`) and a combat page, the one the Add Squads macro reads. The GM clicks them on the scene page; the combat page is read in the background and never opened:

- `@Squads[<scene>|<page UUID>]{label}` is **Set up the fight**. It acts only when the viewed scene is `<scene>` ("This fight is on <scene>; you are viewing <other>." otherwise). It checks the whole page first and changes nothing if anything is wrong (the problems are whispered). If any other combat is in the world, a running one from last session included, it lists them and asks whether to end them (ending deletes them, as End Combat does); No keeps them and sets up beside them. Then it saves a Scene Starting Point if the scene has none (before anything changes, so Reset gives the scene as prepared), places every PC from the page's *PC Placement* table whose token isn't on the scene, makes a new combat on the scene (not started), builds the Party squad and every Enemies and Allies squad with their tokens still hidden, and remembers the page on the combat. Clicked again once that combat exists, it opens the Add Squads dialog (reserves, Reveal tokens, hidden squads, party split and regroup) for it.
- `@Squads[<scene>|<page UUID>|<variant>]{label}` places the PCs from the page's *PC Placement: <variant>* table instead, for example a second way in. An unknown variant changes nothing and names the variants on the page.
- `@StartCombat[<scene>|<page UUID>]{label}` is **Start the fight**. It reveals every Enemies and Allies squad except those tagged `ambush`, rolls initiative for every squad (the party's too) with Squad Combat Initiative's group roll, starts round 1 and unpauses the game. With no combat set up from that page it asks to set it up first (*PC Placement*). On a fight already running it says so and changes nothing. `@StartCombat[<scene>|<page UUID>|<mix>]{label}` also crossfades the Greymon Ambience bot to that mix, as a scene button does; the fight starts even if the bot is down.
- A squad line on the combat page takes up to two tags in one pair of braces: a discipline (`standard`, `expendable`, `elite`, `fearless`) and `ambush`, for example `Gate Crew = G1*, G2 {expendable, ambush}`. An ambush squad is in the combat from the start but stays hidden at Start the fight; reveal it from the dialog under *Reveal hidden squads*. Lines with one tag or none read as before.
- The Add Squads macro and its link on a combat page work as before.

Speech clicks and audio clicks (ambience, play, stop) are queued separately, so stopping speech never waits behind a scene switch. Scene switches from `@GoTo` have a queue of their own: they run one at a time, and a switch that a later click replaced before it started is skipped, so after quick clicks the last scene clicked is the one left active, with its mix.

Each click is one trace (Greymon Automation 1.5.0): the module sends a W3C `traceparent` header with the click's call, so Greymon Voice and the bot that plays the sound continue the same trace in its telemetry. After the call the module reports what the GM was told and how long it took to Greymon Voice's `POST /log`, in that trace; scene switches are reported too. A click made while Greymon Voice was down is kept (the last 20) and reported once it answers again. Reporting never delays a click and never shows a message. Nothing is reported when no token is stored.

The controls also work in a detached journal window ("Detach Window"). From 1.7.0 a click there shows its message in that window too (a small toast at the top; click it to dismiss), and the token prompt opens there; the main Foundry window still shows every message as before.

**Settings:**

- *Voice bot address* (world, GM only, default `http://127.0.0.1:8765`). Scene buttons call it from the GM's browser, so they work only on the computer running the bot.
- *Announce given items in chat* (world, GM only, default on). A gift link posts "<who> receives <item>." for everyone.
- *Compendiums for give links by name* (world, GM only, default blank). Item compendium ids, comma-separated (for example `world.loot, dnd5e.equipment24`), searched in that order when a gift link names an item that is not a world Item; the first one holding the name wins. Blank searches every Item compendium and refuses a name found in two of them (use a UUID or this setting).
- *Fire tile template*, *Fire light template* and *Smoke tile template* (world, GM only, default blank). The UUIDs (for example `Scene.<id>.Tile.<id>` and `Scene.<id>.AmbientLight.<id>`; right-click a document's ID button to copy one) of a tile and a light on any scene, copied by every fire link. Changing the template changes later fires, not burning ones. A fire with smoke needs the smoke template; one without doesn't.
- *Fire sound* (world, GM only, default blank). The vault path (as `@Play` takes) the Effects bot plays when the first fire on a scene is lit. Blank: fires are silent.
- *Rumor journal* and *Rumor page* (world, GM only, default blank). The journal and page that receive the rumors the party hears from rumor tables, for example the party's shared journal and its news page. Blank: rumors are told but not written to a journal.
- *Reset voice bot token*. The bot's API token is asked for on the first scene button click and kept in that browser's local storage only. It is never stored in the world or in this module. The token is also cleared automatically if the bot rejects it.

The module holds no campaign values: scene names, sounds, image URLs and items come from the synced pages, the fire templates and sound, and the rumor journal and page, from world settings.

## Sound Search (GM only)

Finds a sound by name and plays it without a `@Play` tag. Open it with the **Sound Search** button at the top of the Playlists sidebar, with Control+Shift+S (change it in *Configure Controls*), or from a macro with `game.modules.get("greymon-automation").api.soundSearch.open()`.

Type part of a name: every sound whose folder or name holds each word you type is listed, names that start with what you typed first. Pick a kind (Ambience, Music, Effects, Dialogue) to narrow the list, or browse a kind with nothing typed. Click a result, or press Enter for the first one, and it plays exactly as a `@Play` button would, on the bot its folder names; an ambience mix crossfades the ambience. Mixes not yet built are listed but can't be played.

The list comes from Greymon Voice (`GET /audio/search`, which reads the vault), so it needs the bot running on this computer and the same token as the Run Sheet buttons. If the bot is down the window says so; nothing else is affected.

## GM tools (world macros that run module code)

Some general GM tools ship as code in this module, in `scripts/gm-tools/<tool>/`. Each tool keeps a
world macro with a stable name and ID, so journal links and hotbar slots keep working, but the macro
holds only a fixed stub:

```js
const gmTools = game.modules.get("greymon-automation")?.api?.gmTools;
if (!gmTools) return ui.notifications.error("<Name> needs the Greymon Automation module. Enable it in Manage Modules.");
return gmTools.run("<tool>", { scope, event: scope?.event ?? globalThis.event, macro: this });
```

A new module version changes the tools' code; nobody edits the macros. `macro.execute({...})`
arguments reach the tool as `scope`. Every tool except Find my token refuses players.

`api.gmTools` also has `check()` (is each tool's macro still its stub?), `restore()` and `tools` (the
list of tools, names and macro IDs).

**Preload Scenes and the players' options.** Preload Scenes downloads scene art into every connected
player's browser ahead of a switch. Its dialog starts with the *next scenes* ticked: the scenes named
by the `@GoTo` buttons on the pages that the Run Sheet page on screen offers as options (its Next
section and its option blocks). With no Run Sheet page on screen, it uses the pages with a `@GoTo`
button for the current scene. The current scene is never preloaded again. From Claude,
`execute({ next: true })` preloads those scenes without the dialog, `execute({ page: "<page UUID>" })`
uses that page's options, and `execute({ scenes: [...] })` preloads the scenes named. After a Run
Sheet scene button (`@GoTo`) switches the scene, the next scenes of the page holding the button are
preloaded the same way, with a message only when something is wrong; the world setting *Preload next
scenes after a scene button* turns this off.

**Copy Grid Square** (from 1.10.0). Run it, then click a square on the map: it copies `<column>,<row>`
for a fire link (the same count the fire links use) and shows it. Escape or a right click cancels.

**Hand edits.** When a GM loads the world, the module compares each tool's macro with its stub. If one
was changed or deleted, the GM sees a notice naming it, and nothing is changed. *Configure Settings,
Greymon Automation, Restore GM tool macros* puts them back with the same names and IDs. The old
versions are kept first in the GM-only journal "Greymon Automation Restore Log". That same restore
turns an existing macro full of code into a stub the first time a tool ships.

**Settings** (world, GM only): *Forge campaign folder*, *Sync folder* (default `_sync`), *Player
journals* (comma-separated journal names, `*` matches any text) and *Countdown end sound* (a vault
path under `Assets/audio`, normally an `SFX` file, played on the Greymon Effects bot). A tool that needs an empty setting stops with a message naming it.

## Install

Manifest URL: `https://raw.githubusercontent.com/greymon-games/greymon-automation/main/module.json`

To release an update: raise `version` in `module.json`, rebuild `dist/module.zip` from `module.json`, `scripts/`, `styles/`, `README.md` and `LICENSE` (not `node_modules/`, `tests/` or `package.json`), and push to `main`.

## Development

`npm install`, then `npm test` runs the Vitest tests for the Run Sheet logic (`scripts/run-sheet/logic.js` and `give.js`) and each GM tool's `logic.js`.

This repository is public. `npm run spoiler-check` must pass before each commit: it checks every
tracked file and `dist/module.zip` against a private deny list kept outside this repository, and
fails if the list isn't there.

Requires socketlib.
