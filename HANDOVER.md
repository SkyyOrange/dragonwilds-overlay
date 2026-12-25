# Handover notes

Last updated: 2026-12-25

## Goal

In the owner's words: "I want to have an ingame overlay over the map of Runescape Dragonwilds to help find things i'm looking for and other features." Asked what to find first, the owner said "resources and mobs and quests".

## Current state

Version 0.2.0 is a working Electron app for Windows. It is a transparent, always-on-top window with a searchable list and map markers.

- Resources, mobs, quests and a few useful places (lodestones, vaults, treasure, lore notes).
- Two views: **Overlay map** (our own full map) and **On game map** (markers only, lined up by clicking two matching places).
- **Play with overlay** (Alt+L): the overlay stays up while all input goes to the game. Our own map shrinks to a corner map. It shows a fixed area, because the player's position isn't known.
- Changeable shortcuts, tray icon, opacity, marker size. Choices are remembered.

README.md covers how to run, test and build it.

## How it fits together

| Path | Purpose |
| --- | --- |
| `src/main.js` | Window, tray, global shortcuts, click-through, saving settings |
| `src/align.js` | Maths for lining our map up with the game's map |
| `src/settings.js` | Loads and checks the saved settings |
| `renderer/` | Everything visible: list, search, map (Leaflet), line-up steps |
| `data/markers.json` | Built-in locations. Generated, so don't edit by hand |
| `scripts/update-data.mjs`, `scripts/wiki-parse.mjs` | Rebuild that file from the wiki |
| `test/unit`, `test/app` | Quick tests, and tests that drive the real app |
| `.github/workflows/build.yml` | Tests and builds on Windows for each pull request. The .exe is the run's `DragonwildsOverlay` artifact |

Coordinates are game units. The map projection numbers in `renderer/app.js` come from the wiki's `MediaWiki:Gadget-maps.js`. If the wiki changes its map image, check them again there and in `BOUNDS` in `scripts/wiki-parse.mjs`.

## Confirmed facts

- The wiki stores marker positions in `Module:Map/<name>.json` pages, under CC BY-NC-SA 3.0. Reuse needs credit, the same licence, and no selling.
- The wiki's API page asks tools to use a descriptive User-Agent and allows reasonable use. Keep requests batched.
- TH.GL (dragonwilds.th.gl) already offers a free, ad-supported overlay that includes live player position. Its robots.txt bars AI crawlers, so no data was taken from it.
- Jagex's Dragonwilds modding guidelines, as read through a summary on 2026-12-25, don't mention overlays or third-party tools either way.
- 377 wiki points were dropped because they were outside the surface map or malformed.
- Five quests have no mapped location on the wiki: First Steps, Know It In Your Bones, Restoring Balance, Rune Mysteries, Saradomin's Grace. They still show their start text.

## Owner's decisions

- Find resources, mobs and quests first.
- The owner plays on Windows in borderless fullscreen.
- The overlay should stay up during play, like Overwolf apps, without leaving the game (asked 2026-12-25).
- Always leave handover notes for ChatGPT or other AIs.

## Assumptions made by the assistant

- The app never reads the game's memory or files. This is the cautious choice, and it means there is no live player position.
- The owner's screenshot of a web map was treated as inspiration for the list and toggles.
- True exclusive fullscreen isn't supported. Drawing there needs hooking into the game, as Overwolf does. That was avoided on purpose.
- The shortcuts Alt+M and Alt+L were picked to avoid TH.GL's F5 to F10 keys. They haven't been checked against the game's own keys.

## Not tested or unfinished

- **Not yet tried over the real game.** Check that it shows on top, that shortcuts work while the game has focus, that click-through works, and that lining up is accurate.
- The game's map may be drawn differently from the wiki's. If markers drift further off away from the two chosen places, that is the likely cause.
- When the game's map is moved or zoomed, markers don't follow by themselves.
- There is one surface layer. Underground and vault markers are not separated.
- The .exe is unsigned and uses the default Electron icon.
- The second sentence of the Jagex notice in the app is a paraphrase. Copy the exact wording from section 8.1 of the Fan Content Policy before sharing the app with others.

## Suggested next step

Have the owner try it with the game, then fix whatever that shows. After that, ideas to raise with the owner: marking things as found, following the game's map automatically by screen capture.
