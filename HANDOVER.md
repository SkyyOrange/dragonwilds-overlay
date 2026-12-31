# Handover notes

Last updated: 2026-12-30

## Goal

In the owner's words: "I want to have an ingame overlay over the map of Runescape Dragonwilds to help find things i'm looking for and other features." Asked what to find first, the owner said "resources and mobs and quests".

## Current state

Version 0.23.3 is a working Electron app for Windows. It is a transparent, always-on-top window with a searchable list and map markers.

- Resources, mobs, quests and a few useful places (lodestones, vaults, treasure, lore notes, merchants).
- Two views: **Overlay map** (our own full map) and **On game map** (markers that follow the game's map as it moves and zooms, with manual line-up as a fallback). In the second view the mouse goes to the game except over the overlay's own controls, so the list and the game's map can be used together.
- **One panel, always on screen** (0.17.0, `#panel`, `setUpPanel` in `renderer/app.js`). It holds the list, the view switch, opacity and line-up, and its title has **Recipes**, **Minimap** and **Expand/Minimize**. It can be moved by the title and minimized to it, never hidden or closed. Alt+L does the same as the button, and Esc or closing the window minimizes. There is no Alt+M, Hide, Open or top bar any more. Quit is only in the tray icon's menu.
- **Minimized** (called `locked` in the code): the game gets all keys and all clicks, except on the panel's title. Our own big map is hidden and the minimap stays. The title takes the mouse when Windows says a pointer is showing (`pointer` in `src/presence.js`, `watchMouse` in `src/main.js`), the mod says a menu is open, or the game's map is open (`checkMouse`). Otherwise the game uses the mouse to look around, and the title lets clicks through too. Up to 0.17.0 only the mod's word counted.
- **Settings by itself** (0.18.0): from the icon near the clock, only Settings and the minimap (to arrange it) show, and the mouse still reaches whatever is around them. Done, Esc or Alt+L closes it. If the list is already expanded, Settings opens next to it. `alone` in `src/main.js` and `renderer/app.js` is the window that is open by itself, `'recipes'` or `'settings'` (it was `peek` before).
- **Starts minimized** with the app and with each start of the game (`running` in `src/presence.js`, used in `watchGame`).
- **Minimap**: movable, resizable, zoomable, with the same markers. It hides while the game's map is recognised. With the panel expanded it shows only while Settings is open, to be arranged (`openSettings` in `renderer/app.js`).
- **Dungeons on the minimap** (0.19.0, asked 2026-12-28, needs version 10 of the mod). Off the surface map, the minimap switches to its own zoom and shows pictures of the dungeon from above, taken by the mod as the player explores, with a gold line where they walked. Pictures are kept between sessions. Settings has **Draw dungeons as you explore them**. Vault cores, chests, anima vents (0.19.2) and ore nodes (0.19.4) show as icons there, with one switch for all. Since 0.19.3 other levels look different from the player's. See "How dungeon maps work". The owner confirmed the pictures in a real vault.
- **Lodestones on the minimap** (0.20.0, asked 2026-12-29). Placed ones have a blue ring and the name "Placed lodestone", and need version 11 of the mod. Since 0.22.1 the six permanent ones show too, with a gold ring and their place's name, also without the mod. Both have a switch in Settings (`mini.lodestones`). The owner confirmed the placed ones in the real game. See "How lodestones work".
- **Enemies on the minimap** (0.21.0, asked 2026-12-29, needs version 12 of the mod). Living enemies that the game has loaded near the player are red dots that move ten times a second, with their name on hover and a switch in Settings (`mini.enemies`). The owner confirmed it in the real game. See "How enemy dots work".
- **Recipes at crafting stations** (0.23.0, asked 2026-12-30, needs the mod, version 15 since 0.23.2). While a station such as the Tannery is open in the game, a movable box shows only its recipes. **Input** lists what goes in, and picking one shows what it makes there. **Creation** lists what comes out, and picking one shows every way to make it. Both have a search (0.23.1). It can be minimized and has a switch in Settings (`station.on`). The owner tried 0.23.0 in the real game: most stations came up by themselves. See "How crafting stations work".
- **Optional UE4SS mod** (`mod/`): shares the player's position, so an arrow shows on both maps and the minimap follows it. Since 0.6.0 it also has the game draw the markers on its own map, and says when a menu is open. Without it everything else works. Since 0.12.0 the overlay finds the game through Steam (or the running game, or a folder picked under Settings), offers to install the mod and UE4SS with one click, and updates an older mod by itself.
- **Installer** (0.15.0). The .exe is now a one-click installer for the current Windows account (electron-builder's `nsis` target), with desktop and Start menu shortcuts and an uninstaller. It is still called `DragonwildsOverlay-<version>.exe`, **because 0.14.x copies look for that name**. Don't rename it.
- **Updates** (0.14.0). At the start the app asks GitHub's API for the latest release and offers it. Since 0.22.0 it also looks every 4 hours while it runs (`keepLooking` in `src/main.js`, `EVERY` in `src/update.js`), and asks once the game is closed. It brings each version up once per start. Settings has a button and a switch. The `release` job in `.github/workflows/build.yml` publishes a release for each new version number in `package.json` that reaches `main`, so **raise that number with every change that users should get**. Before 0.14.0 there were no releases and no update check, so older copies must be replaced by hand.
- **Goes along with the game's map.** `seeGameMap` in `renderer/app.js` tells `src/main.js` when the map is on screen, in either view. `matchMap` minimizes an expanded panel when the map closes. If it was left expanded there (`mapWanted`), it expands again with the map, without taking the keyboard. With **Markers follow the game's map** off, none of this happens. With the mod, the end of a menu closes it at once. Without it, 2 seconds without seeing the map does.
- **Stays on the game's screen** (0.16.0, `gameDisplay` and `moveToGame` in `src/main.js`): Windows says where the game's window is. It used to open on the mouse's screen, so going to a browser on another monitor could take the minimap there for good (reported by the owner). The mouse's screen now only counts when the game isn't open.
- Appears only while the player is in the game (`onlyInGame` setting). Shortcuts are released the rest of the time. Its tray icon opens it anywhere.
- **Recipes** (Alt+R): 1,751 wiki recipes with search, categories, ingredients and what each thing is used for. While minimized it opens alone over the game (`alone` in `src/main.js`).
- The same window says where 359 things come from: gathering spots, farming, mobs, merchants with prices, and chests and rewards, with amounts, chances, places and a Map button where our map has the source. Ingredients nobody makes have their own category, **Found or bought**.
- **Bonuses** (0.16.0): the recipe window says what a thing does for the player, for the 612 things where the wiki does (`whatItDoes` in `renderer/recipes.js`). Nothing shows for the rest.
- **Pinned recipes** (0.9.0): **Pin to screen** on a recipe keeps its ingredients on screen while playing. Several can be pinned, the box can be dragged, and Alt+P shows or hides it. It hides in menus and build mode like the minimap, with its own setting.
- Minimap can be round, see-through, and hidden in menus.
- **Map** in the recipe window (0.10.0) and the target button on each row of the list (0.11.0, with links to each person and place under a quest's Details) switch to our own map, move to the nearest location (or the busiest spot without the mod), and ping the closest 60 (`startPing` in `renderer/app.js`). Nothing is ticked unless **Keep on map** is pressed, and **Done** restores the previous view, and reopens the recipe window if it started there.
- Eight changeable shortcuts (the `...Key` settings), using any key alone or with Ctrl, Alt or Shift. Those that would type something are released while one of our search boxes has the cursor (`typing` in `src/main.js`), tray icon, opacity, marker size. Choices are remembered.

README.md covers how to run, test and build it.

## How it fits together

| Path | Purpose |
| --- | --- |
| `src/main.js` | Window, tray, global shortcuts, click-through, saving settings |
| `src/align.js` | Maths for lining our map up with the game's map |
| `src/track.js` | Recognises which part of the map is on screen (OpenCV ORB features, no rotation, position found by agreement) |
| `renderer/follow.js`, `renderer/tracker.js` | Capture the screen at about 960 pixels wide, and the worker that runs the recognition |
| `renderer/minimap.js` | The minimap: a second Leaflet map with its own copy of each marker layer |
| `src/position.js` | Reads the mod's file ten times a second, drops it after 3 seconds without a change |
| `mod/DragonwildsOverlay/Scripts/main.lua` | The mod. Writes one line, `x y z yaw count play|inventory|map|menu end`, to `%LOCALAPPDATA%\DragonwildsOverlay\position.txt` |
| `src/presence.js` | Asks Windows which program is in front (with the `koffi` package) and combines that with the mod's report. `watchGame` in `src/main.js` hides and restores the overlay |
| `src/modinstall.js`, `src/unzip.js` | Find the game, compare the mod's version, install and remove it. `LOADER` pins one UE4SS file by its SHA-256. **Raise `-- Version` in `main.lua` with every change to the mod**, or nobody gets it |
| `src/update.js`, `build/installer.nsh` | Finds and downloads a newer version and starts its installer, which replaces the installed one and opens it. The download must match the SHA-256 that GitHub gives for it. A 0.14.x single .exe starts the installer with `--replaces=<itself>`. The installer writes that down in `started-as.txt` and the new app deletes the old .exe and the download |
| `test/install.ps1` | On GitHub's Windows computers only: installs over a running 0.14.1, updates, checks the clean-up and shortcuts, and uninstalls |
| `src/dungeon.js`, `renderer/dungeon.js` | Ask the mod for dungeon pictures, tidy and keep them (`dungeons` folder next to `settings.json`), and show them on the minimap |
| `src/lodestones.js` | Reads the mod's `lodestones.txt` and tells permanent lodestones from placed ones |
| `src/stations.js` | Reads the mod's `station.txt` and works out which station it is |
| `renderer/station.js` | The box with an open station's recipes |
| `src/enemies.js` | Asks the mod for enemies and reads its `enemies.txt` |
| `src/gamemap.js` | Writes the chosen markers for the mod (`icons.txt`, `icons\*.png`) and reads its answer (`icons-shown.txt`). The overlay hides its own markers only after an `ok` for the current list while the mod is running |
| `renderer/recipes.js` | The recipe window |
| `data/recipes.json`, `data/items.png` | Recipes and item pictures. Generated by `scripts/update-recipes.mjs` with `scripts/recipe-parse.mjs` |
| `data/sources.json` | Where things come from. Generated by `scripts/update-sources.mjs` with `scripts/source-parse.mjs`. `items[name].from` rows are `[kind, source, amount, chance from 0 to 1, 1 if it varies]`, `sold` rows are `[merchant, price, currency]`, and `hint` is what the item's wiki page says |
| `data/bonuses.json` | What things do for the player, by wiki page. Generated by `scripts/update-bonuses.mjs` with `scripts/bonus-parse.mjs`. `stats` rows are `[label, value]`, `effects` rows are `[name or '', text, seconds or 0]`, and `set` lists what wearing 1, 2 and 3 pieces adds |
| `renderer/pins.js` | The pinned recipes box. A pin's id is `output|picture|number of the way to make it` |
| `scripts/wiki.mjs` | Wiki requests and picture packing shared by the scripts |
| `data/map-index.bin` | Features of the wiki's map picture. Generated by `scripts/build-map-index.mjs` |
| `data/icons.png`, `data/icons.json` | Marker icons and which cell each type uses. Generated by `scripts/build-icons.mjs`, where `CHOSEN` overrides the automatic pick |
| `src/settings.js` | Loads and checks the saved settings |
| `renderer/` | Everything visible: list, search, map (Leaflet), line-up steps |
| `data/markers.json` | Built-in locations. Generated, so don't edit by hand |
| `scripts/update-data.mjs`, `scripts/wiki-parse.mjs` | Rebuild that file from the wiki |
| `test/unit`, `test/app` | Quick tests, and tests that drive the real app. `mouse.test.js` moves the real mouse, on Windows only. Run nothing else beside the app tests, because one of them measures lag |
| `.github/workflows/build.yml` | Tests and builds on Windows for each pull request. The run's `DragonwildsOverlay` artifact holds only the .exe, with no folders. The app test's pictures are in `Screenshots` |

### How dungeon maps work

1. The overlay writes `dungeons.txt` next to `position.txt`: `on minX maxX minY maxY end` (the edges of the surface map) or `off end`. It says `off` when the overlay closes, or the minimap or the setting is off.
2. When the player has been outside those edges for about 2.5 seconds and isn't falling, `updateDungeon` in `main.lua` takes at most one square a second (two pictures, half a second apart; each is drawn in one step and saved in the next, `nextPicture`) of the 3 by 3 around them. A square is 2,560 game units and 256 pixels (512 before 0.19.5). A `SceneCapture2D` 150 units above the player's middle looks straight down without perspective, so the ceiling, being behind it, is left out. It captures plain colours without light (`CaptureSource` 7). `lookDown` turns the camera and checks that it worked.
3. The game writes `dungeon\<x>_<y>_<z>.png`, counted in squares, with the player's height. `src/dungeon.js` cuts off what is left behind the end of the file, makes the picture opaque and lighter (the game saves colours as fully see-through and without the screen's gamma), makes the empty parts (one flat grey) see-through, keeps it, and deletes the original.
4. **Levels.** Half a second before each picture, the mod takes `<x>_<y>_<z>_under.png` with the camera 330 units below the player's middle, so under their floor. What looks the same on both is on a lower level, and `dimLower` in `src/dungeon.js` makes it dark blue. It compares areas of 7 by 7 pixels, because single dark pixels are often alike by chance. A square is only taken twice if the first time was within about 10 seconds of entering, when it may still be loading. It's taken again when the player is more than 250 units from every height it was taken at. Each height is kept, and the overlay lists what it has in `dungeon-kept.txt`, which the mod reads on entering a dungeon so that it never takes those again. A new picture replaces those of its square from less than 150 units away, and those from before 0.19.3, which have no height in their name.
5. `renderer/dungeon.js` shows what is within 10 squares: of each square the picture closest to the player's height and, behind it, the one above (pale). Where there's none from the player's level, the one below shows in dark blue. All are brightened by the same amount. Icons more than 250 units above or below the player's feet are faded, with an arrow up or down. The line is fainter where it was walked on another level.

6. Once a second, between the pictures, `updateThings` in `main.lua` looks for one kind of thing: `BP_Vault_Plinth_Core_C` (cores, on their plinths), `BP_LootChest_Base_C` (all chests come from it), `BP_AnimaVent_C`, and for ore `BP_OreNode_Base_C`, `BP_OreNode_C` and `BP_MiningRock_Base_C`. How those three are related isn't known, so doubles are left out. It looks for each again after 1,000 units of walking or 30 seconds, and only keeps what is off the surface map and within 30,000 units. A vent's rune comes from whichever of its settings holds data named `AVD_<rune>`. An ore's kind comes from its class name, such as `BP_OreNode_Iron_Large_A1_C`, and only those in `ORES` are kept. The result is `things.txt`: `at x y`, then `kind x y z` lines, then `end`.
7. `watchThings` in `src/dungeon.js` merges that into `dungeons\things.json`. What is further than 2,500 units from the player stays when it isn't reported, because the game may not have it loaded.

### How lodestones work

1. Every 5 seconds `updateStones` in `main.lua` reads the game's own list: whatever setting of `GameplayObjectRegistry` has "lodestone" in its name. It should hold every lodestone in the world, also far away ones that aren't loaded.
2. In the real game the list is called `Lodestones` and each entry has `Location`, `RespawnLocation` and `Identifier`. That wasn't known when this was written, so `findPlace` searches it for a place: first through the struct's own field names, then through the names in `GUESSES`. If the list gives nothing, it uses the loaded `BP_BaseBuilding_Lodestone_C` actors and remembers them until the world changes. In that case far away ones only appear after the player has been near them since starting the game.
3. The result is `lodestones.txt`: `x y z` lines, then `end`. It's emptied when the mod starts, so that another world's lodestones don't show.
4. For each permanent one on the wiki (`Lodestone` in `data/markers.json`), `src/lodestones.js` takes the closest in the list within 2,000 units to be it, and uses the game's place for it. If there's none, it uses the wiki's. The rest are placed ones. `renderer/minimap.js` draws both.
5. `mod-log.txt` gets lines starting with "Lodestones:", with the names of the list and of the fields in an entry, and how many had no place. **Start there if none show.**

### How enemy dots work

1. The overlay writes `enemies-wanted.txt`: `on end`, or `off end` when it closes, or the minimap or the setting is off. The mod then does nothing.
2. Every 2 seconds `findEnemies` in `main.lua` asks for everything made from `DominionAICharacter`, the game's class for creatures, and leaves out those in `HARMLESS`. If that search takes long, it's done less often (under about a fiftieth of the time). In between, only the ones found are followed.
3. Ten times a second it writes `enemies.txt`: a number that goes up, `id x y z name` for each one within 30,000 units that isn't hidden or dead, then `end`. Death comes from `GetAiHealthComponent():IsDead()`, checked twice a second, and the name from `GetUserReadableName()`, or else the class name.
4. `src/enemies.js` drops them all after 3 seconds without a new number. `drawEnemies` in `renderer/minimap.js` keeps one dot for each id. In dungeons, dots more than 250 units above or below the player are faded.
5. `mod-log.txt` gets one line for each kind: "Shown as an enemy: ..." or "Not shown as an enemy: ...", and how long the search took. **Start there if dots are missing, or shouldn't be there.**

### How crafting stations work

1. `stationKind` in `main.lua` tells a station's screen by its parts: the equipment bar without the compass, chest, map or build menu, and `WBP_Panel_C` ("craft", benches with a list of recipes) or `WBP_ProcessingStation_MainPanel_C` ("process", stations with slots, such as the Tannery and Loom). Compost bins, incense burners, vessels and perhaps enchanting are "other" (`otherOpen`): their main panel is visible, or a part of theirs is really on screen. What else is showing doesn't count there, because prayer stations show parts that the inventory or a chest has too.
2. It then writes `station.txt`: `open craft`, `open process` or `open other`. For each part of the screen follow `panel shown <class>` or `panel covered <class> by <what hides it>` (`coveredBy`) and a `text ...` line for each piece of text in it (`readTexts`), then `end`. It reads the screen four times in the first 2.5 seconds and then stops. When no station is open there is only `end`.
3. `recognise` in `src/stations.js` looks for a text that equals a station's name, first in parts that are shown, and at "other" stations only in those. It ignores double letters, because the game writes "Jeweller's Bench" and the wiki "Jeweler's Bench". This is in the overlay and not in the mod, so it can be corrected without a game restart.
4. If nothing fits at a craft or process station, or two names fit at an "other" one, the box asks which station it is. For an "other" screen without any station's name nothing shows. The box's title always opens the list of stations, so a wrong guess can be corrected.
5. The compost bins, incense burners and vessels have no recipes on their wiki pages. `data/stations.json` holds what goes in them, from the wiki's `recipe` and `prayer` tables. Entries with `gives` make nothing but add Prayer experience, and the box simply lists them. `npm run update-stations` rebuilds the file. **Run it after `update-recipes`**, because it adds pictures to that script's files.
6. The game has the keyboard while the overlay is minimized. Clicking the search borrows it (`borrowKeyboard` in `src/main.js`), and picking something, Esc or clicking the game gives it back.
7. `mod-log.txt` gets a line "Station screen: ..." with what was found, and `overlay-log.txt` one with the station's name. **Start there if a station isn't recognised.** Ctrl+F9 files also hold the panel and text lines since version 14.

The square's size is in three files (`main.lua`, `src/dungeon.js`, `renderer/dungeon.js`). A unit test checks that they agree.

Coordinates are game units. The map projection numbers in `renderer/app.js` come from the wiki's `MediaWiki:Gadget-maps.js`. If the wiki changes its map image, check them again there and in `BOUNDS` in `scripts/wiki-parse.mjs`.

## Confirmed facts

- The wiki stores marker positions in `Module:Map/<name>.json` pages, under CC BY-NC-SA 3.0. Reuse needs credit, the same licence, and no selling.
- The wiki's API page asks tools to use a descriptive User-Agent and allows reasonable use. Keep requests batched.
- TH.GL (dragonwilds.th.gl) already offers a free, ad-supported overlay that includes live player position. Its robots.txt bars AI crawlers, so no data was taken from it.
- Jagex's Dragonwilds modding guidelines, as read through a summary on 2026-12-25, don't mention overlays or third-party tools either way. They allow interface and quality of life mods, and forbid unfair advantages in multiplayer, altering original files, and selling mods.
- The character save is JSON and other tools list no position in it, so it can't replace the mod. Another Lua mod, weisuoyuzai/RSDragonwilds-LiveMap (MIT), reads the position the same way. No code was copied from it.
- The owner confirmed the 0.5.0 minimap and mod work in the real game, so UE4SS loads there and the position mapping is right.
- Other Dragonwilds mods' pages say the game's map uses `MinimapPlugin`, sold as Journeyman's Minimap, whose icons are `MapIconComponent`s. Its user guide documents `Set Icon Texture`, `Icon Size` and `Icon Size Unit`. The GPL mod Djassie18698/dragonwilds-resource-map uses the same component. Only its description was read and no code was taken.
- Icons drawn by the game on its own map work in the real game (655 at once), and move smoothly: "It works beautifully". The icon class also has `SetIconTooltipText` and `SetIconLabel`, which could show names in the game.
- Recipes come from the wiki's `{{Recipe}}` template on 1,413 pages. 84 of 1,835 have no ingredients filled in (mostly capes) and are left out. 16 items have no picture.
- The wiki's drop and shop tables can be asked for in bulk with `action=bucket` (tables `dropsline` and `storeline`). On 2026-12-25 they held 2,600 and 281 rows. 131 of the shop rows are things merchants buy from the player and are left out.
- Opening a wiki page used to hide the overlay completely, and locking left the recipe window on screen where nothing could click it (reported by the owner on 0.10.1). Since 0.11.0 the overlay steps aside by itself when the browser comes to the front and returns to the same window with the game (`wiki:open` and `comeBack` in `src/main.js`), and locking closes the recipe window.
- Clicking Open and Hide quickly on 0.13.0 left the overlay ignoring the mouse until Alt+L was pressed twice (reported by the owner). A mouse message from the window, sent before it had heard about the last switch, arrived after it and was obeyed. Since 0.13.1 each switch has a number (`switches` in `src/main.js` and `src/preload.js`) and late messages are dropped. Open also takes a click straight away when the mouse is still where Hide was. On screens about 1024 pixels wide the top bar has two lines, so the two buttons are not in the same place there. GitHub's Windows computers have that size. Those buttons are gone since 0.17.0, but Expand and Minimize rely on the same numbering.
- A window without the keyboard doesn't keep `setPointerCapture` (seen on Linux on 2026-12-27), so dragging the minimized panel never let go. `setUpPanel` listens on the whole window instead.
- GitHub's Windows computers have a 1024 by 768 screen, where the recipe window could cover the minimized panel. The panel now stays on top of it. To see such failures on Linux, run the app tests with `xvfb-run -a -s "-screen 0 1024x768x24"`.
- Trying the installer on 0.13.x, the owner got "Another mod loader (dwmapi.dll) is already in the game's folder". Since 0.13.2 a `dwmapi.dll` that names itself "UE4SS Injection Proxy", with no `UE4SS.dll` and no `override.txt`, counts as a leftover and is replaced (`checkSwitch` in `src/modinstall.js`). Any other `dwmapi.dll` still stops the install.
- That notification was headed "Electron", because the build left the .exe's details unedited (`signAndEditExecutable: false`). 0.13.2 takes that setting out, and the Windows test checks the name.
- The Jagex notice in the app and README matches section 8.1 of the Fan Content Policy (checked 2026-12-26).
- **Section 6.1.3 of that policy excludes companion, guide and other gameplay-support apps that use Jagex's property. Section 4.1.6 allows mods and plugins** (read through a summary on 2026-12-26). The policy says Jagex usually contacts people first and asks them to stop. This app is partly both kinds, so sharing it publicly carries a risk.
- The owner's photo of 2026-12-26 showed the list ending partway down the panel, with nothing below its bottom row. Clicking a row far down the list caused it: the row's hidden tick box was placed relative to the panel, not the row, so the browser scrolled the whole panel to show it. Fixed in 0.14.1 (`.row` in `renderer/style.css`), with a test. It could happen in every version with the list.
- UE4SS 4.0.0's zip has `dwmapi.dll` and `ue4ss\` at its top, with an MIT licence inside. The owner's game is in Steam's `steamapps\common\RSDragonwilds\RSDragonwilds\Binaries\Win64`, and Steam's number for the game is 1374490.
- Alt+R was already taken on the owner's PC. Web pages say both AMD's Radeon software and NVIDIA's overlay use it. Which one the owner has isn't known.
- UE4SS 4.0.0's release notes list Unreal 5.6 support, which this game needs. Mods go in `RSDragonwilds\Binaries\Win64\ue4ss\Mods`.
- 377 wiki points were dropped because they were outside the surface map or malformed.
- Five quests have no mapped location on the wiki: First Steps, Know It In Your Bones, Restoring Balance, Rune Mysteries, Saradomin's Grace. They still show their start text.

- Recognition was tried on real in-game map screenshots from the wiki. All 7 showing the newer map art (December 2025 onwards) were placed, with 28 to 229 agreeing features. 4 gameplay screenshots gave no false match. The four from spring 2025 use older map art: three weren't found and one matched weakly.
- Following takes about 20 to 35 ms a frame in tests. Finding the map from scratch takes about 250 ms and is tried every 1.2 seconds while the map is closed.

- Drawing markers ahead along the drag (`drawMotion` in `renderer/app.js`) cut the typical lag in the app test from 137 ms to about 60 ms on the assistant's slow test machine. The app test prints this figure.
- GitHub's Windows computers are too slow and uneven to judge lag: 0.4.0 measured 141 ms on one run and 471 to 495 ms on another. Run side by side on one of them, 0.5.0 was no slower (mostly 424 to 502 ms, with one worse run), whether the list or minimap was open or not. So the 150 ms limit is only checked outside CI, where 1000 ms applies. Compare versions on the same computer before blaming a change.

- Bonuses come from the wiki's `Infobox Item`, `Weapon`, `Armour`, `Trinket`, `Tool`, `Bonus Perk` and `Prayer info` templates, and perk descriptions from its `perk` bucket. The game writes key words in capitals, and `calm` puts them in normal case. Most special attacks' own wiki pages are empty, so only their name and cost are shown.
- Dungeons lie outside the surface map's coordinates (the wiki's dropped points form separate groups, such as around -150000, 100000), so the minimap was plain grey with only the arrow there. The owner first reported this as happening after a lodestone teleport, then said it was "because I was in a dungeon". Since 0.16.0 the minimap says so (`explain` in `renderer/minimap.js`). In tests, teleports within the surface map work.
- Leaflet never asks again for a map picture that failed to load, which also left the map grey. This was found while looking into that report. Since 0.16.0 `tiles` in `renderer/app.js` tries again, after 1 second at first and at most every 30.

- On 0.17.0 the owner reported: "The floating window gets stuck if trying to move on build or inventory screen. To release it I have to do ALT+L", and "the minimap tends to disappear forever". Three faults were reproduced with a real mouse on GitHub's Windows computers or found in the code, and fixed in 0.17.1:
  - Where the mod said "play" although a pointer was showing, the title let every click through.
  - After closing Recipes or minimizing, the overlay kept the keyboard, so the game got no keys until it was clicked. `returnToGame` hands it back.
  - The player's position was sent only when it changed. If it arrived while the window was loading, the overlay believed there was no world, and hid the minimap, until the player moved.
- 0.17.1 was only a test build for the owner, who reported on it: "when you spam or press expand it can break and stop working until you press Alt+L". `overlay-log.txt` showed the panel minimized with a pointer showing, so it should have taken clicks. Fast clicks alone didn't break it on GitHub's Windows computers. When the window isn't told about mouse moves that go through it, the panel stops working in just that way, and switching over brings it back. Electron gets those moves from a Windows hook, which Windows can drop. Since 0.17.2 the app also asks where the mouse is, 20 times a second while it goes through (`watchMouse`), and minimizing no longer hides the window for a moment. A test takes the passed on moves away: it fails on 0.17.1 and passes on 0.17.2.
- A failed or ended screen capture could leave the map counted as open for good, which hides the minimap in **On game map**. That was found by reading the code and not seen happening. 0.17.1 tries again, and the minimap comes back as soon as the map closes.
- The owner's files on 2026-12-27 showed the minimap switched on, so it wasn't turned off by accident.

- On 0.17.2 the owner reported three things on 2026-12-28:
  - "clicking on settings on the desktop brings the whole overlay up and have to press "Alt+L" shortcut to hide it again." The tray menu's Settings opened everything. Fixed in 0.18.0.
  - "When in game, if I minimize it locks it up and can't expand until "alt+L" shortcut key is pressed." **The cause was not found.** The owner's `overlay-log.txt` shows the panel minimized on the game's map, with the mod reporting a menu and Windows a pointer, so it should have taken clicks. The same steps with a real mouse on GitHub's Windows computers worked on 0.17.2, also when Windows refuses to hand over the keyboard. 0.18.0 makes it recover instead: the main process says who has the mouse with every move, so a disagreement is put right (`actual` in `setThrough`), it keeps looking while the overlay has the mouse, and a press on the minimized panel that Windows saw but the window didn't get is carried out anyway (`checkPress`). That last case writes "a click on ... didn't arrive" in the log.
  - "Icons tend to flicker once the layout is minimized and you got back in the game. especially if you move the map around." The code showed the reasons. The list of markers was sent to the mod again whenever the overlay was hidden, shown or minimized, even if nothing had changed, and the mod then removed all icons and put them back 40 at a time (about 3 seconds for the owner's 1,079). Meanwhile the overlay drew its own, and hid those for over a second whenever one picture of the moving map wasn't recognised. Since 0.18.0 an unchanged list isn't sent (`asked` in `sendToGame`), the icons stay on the game's map while the overlay is hidden, version 2 of the mod keeps the old icons until the new ones are up, and the overlay's own markers stay for half a second (`LOST_MS`) while it looks again at once (`RETRY_MS` in `renderer/follow.js`).
- The owner tried 0.18.0 in the real game: "I can click it expand now but it wont drag and drop anywhere unless expanded". The log had "didn't arrive" for every press on the minimized panel, on all its buttons. So **over the real game, presses on the minimized window don't reach it**, although the window was told to take the mouse. Why isn't known. It doesn't happen over the stand-in on GitHub's Windows computers. The expanded window does get them, and a difference between the two is `setFocusable(false)`. Since 0.18.1 the panel is moved by following the mouse's place and button (`followPress` in both `src/main.js` and `renderer/app.js`), and each lost press is logged with what Windows says is under the mouse, in front and holding the mouse (`explainPress`).
- On 0.18.1 the owner reported no problems with dragging the minimized bar over the map, and that the expanded panel "minimizes on its own" after 5 to 10 seconds of moving around the map. The log showed why: the map wasn't recognised for 2 seconds while the mod still reported a menu, and that counted as closed. Since 0.18.2 it stays open until the mod says the menu closed (`mapGone`). Without the mod, 2 seconds still count. The log of that session has no lost presses, so they come and go.
- Opening the game's map again within 2 seconds of closing it, and holding it still, left the overlay thinking it was closed. Found by a test on 2026-12-28 and fixed in 0.18.0 (`seeGameMap`).

- The owner pressed Ctrl+F9 in five of the game's screens on 2026-12-28. Most widgets call themselves visible all the time, but a few tell the screens apart: `WBP_Inventory_MainPanel_C`, `WBP_Inventory_EquipmentBar_C` and `WBP_HUD_Compass_C` together for the inventory, `WBP_WorldActorInventory_MainPanel_C` also there for a chest, `WBP_Panel_C` (and no compass) for a crafting bench, `WBP_Building_MainPanel_C` for the build menu, and `WBP_DominionMinimap_C` for the map. The map shares its menu with skills, quests, prayers and spells, and those can't be told apart this way, so the overlay goes by whether it recognises the map itself (`mapThere` in `renderer/app.js`). `PARTS` and `whichMenu` in `main.lua` hold the rules, and `mod-log.txt` gets a line "Screen taken for ..." for each combination seen.

- **Dungeon pictures work in the real game** since 0.19.1: "It's working now" (2026-12-28), with a photo that showed rooms, rocks and the line in the right places. The photo's own counter showed 126 frames a second. On 0.19.0 only the line showed. The game overwrites each picture in place in a bigger file, so old data follows the end and the overlay refused it. The camera also looked sideways, because the pitch and roll given to `SpawnActor` seemed swapped. That's why `lookDown` turns it afterwards.
- In one real vault, cores, chests and vents lay at heights from -41,020 to -42,570, mostly in steps of 200 units. So there are no clean numbered floors, and levels are relative to the player.
- The wiki maps no cores or chests inside vaults, and only some vents.
- **Dungeon maps, looked into on 2026-12-28.** The wiki has none: no map tiles, and no floor plans among its 6,854 pictures. The names of the files in the owner's game (read from the index in `RSDragonwilds-Windows.utoc`, nothing was unpacked) show one underground map, `Art/UI/Map/T_Map_Dowdun_Underground`, and none for the vaults. There are blueprints called `Gameplay/World/Dungeon/MiniMap/BP_DungeonMapBackground` and `BP_MiniMapManager`, which may be leftovers. Whether they are ever loaded isn't known: the mod writes what it finds in `mod-log.txt` as "In a dungeon, ...".
- Forum posts about Unreal 5.6 say that pictures exported from a scene capture look black because they're fully see-through. That is why `tidy` in `src/dungeon.js` goes by the colour.

- **Lodestones, looked into on 2026-12-29.** The game's file names have `BP_BaseBuilding_Lodestone` (the one players build) and `BP_WorldLodestone` (the permanent ones). The names in its `global.ucas` include the class `GameplayObjectRegistry` with a function `OnRep_Lodestones`, a `LodestoneComponent` and a `LodestoneData`. The owner's log then confirmed the list `Lodestones` in the registry: 23 entries, all with a place, spread over the whole map. Nothing was unpacked. The wiki maps six permanent lodestones.

- **Enemies, looked into on 2026-12-29.** The index of the owner's game files lists about 240 creatures, nearly all called `BP_AI_<kind>_Character`. `global.ucas` has the class `DominionAICharacter` with `GetAiHealthComponent` and `GetUserReadableName`, and a health component with `IsDead`. Only names were read. The owner's log then confirmed that the class and the names work in the running game.
- Jagex's Dragonwilds modding guidelines, read through a summary on 2026-12-29: single-player cheats are fine, but "using mods to cheat in multiplayer or any shared gameplay is prohibited". They don't mention showing hidden information.

## Owner's decisions

- Offered a check every few hours that asks once they're out of the game, instead of only at the start: "do that then merge" (2026-12-29). Built in 0.22.0.
- "is it possible to have enemies pop up on the mini map as little red dots moving?" (asked 2026-12-29). Built in 0.21.0, on by default. Read as a request to build it.
- "can you have my minimap show my lodestones I have places on the world?" (asked 2026-12-29). Built in 0.20.0, on by default. Only the minimap shows them, because only that was asked for. The blue ring is our choice.
- "Also lodestones that arent built by the player dont show up on the minimap" (2026-12-29, on 0.20.0, which left them out on purpose). Built in 0.22.1 (0.20.1 and 0.21.1 were only test builds). Showing all six, also ones that may not be activated yet, and the gold ring are our choice.

- "Also if you hover over a node icon on the map, tell what it is ... it does for some but not all" (asked 2026-12-28). 0.19.5 fixed part of it. "When I hover over icons still not showing their names" (on 0.19.5, the same day) is what 0.19.6 is for. See "Hovering".
- "before I test this have ore nodes show up in dungeons too" (asked 2026-12-28). Built in 0.19.4. Leaving out plain stone and rune essence is our choice.
- "Can you make it easier to distinguish upper and lower levels of the dungeon?" (asked 2026-12-28). Built in 0.19.3. The colours, arrows and the 250 units are our choice.
- "Any way we can add icons for vault cores and chests and anima vents?" (asked 2026-12-28 about the dungeon map). Built in 0.19.2, on by default.
- "I've noticed you are missing dungeon & agility icons ... If I could toggle them on so I can find them would be awesome" (asked 2026-12-28). They were there, as **Vaults** and **Agility Course** in the middle of **Places**. Since 0.19.1 they are **Dungeons (vaults)** (12) and **Agility courses** (6), at the top of Places under **Dungeons and agility**, and searching for dungeon, cave or a vault's name finds them (`CLEARER` in `renderer/app.js`).
- "Can we get the minimap to work in dungeons? to pull up their map?" (asked 2026-12-28). Built in 0.19.0 as pictures taken in the game, because there are no ready-made maps.

- Ingredients in pinned recipes should open in the recipe window "just like how if you click the main item it brings it up" (asked 2026-12-28). Built in 0.18.2, also while minimized, where the box takes the mouse only on its names.
- "Can we keep the pinned recipes stay open with map and inventory only open? Close it when build or any other menu is opened" (asked 2026-12-28). Built in 0.18.3 with version 3 of the mod, for the minimized overlay. With the list expanded, the box still always shows, so it can be moved.

- Downloads should hold only the installer: "delete the other files with the installer that's unneeded" and "No extra folders" (asked 2026-12-27). Read by the assistant as the test builds' zip, which also had `dist`, `mod` and `shots` folders. Release pages already had only the .exe, next to the source code archives that GitHub adds by itself.
- Dragging the panel and opening recipes should work "in inventory or other screens. not just map" (asked 2026-12-27).

- "Only allow users to minimize, not close it. Combine recipes and minimap toggle with Find on map and always have it on screen just minimized when launched into game" (asked 2026-12-27). Built in 0.17.0. It replaces the parts of the older decisions below about the panel disappearing off the map, opening fully with the map, and the Hide and Open buttons.

- Let the "node search" be moved, and "instead of allowing to hide the entire overlay with 'Play with Overlay' have it disappear when not on the map ingame and a minimize button to easily expand when needed" (asked 2026-12-27).
- Recipes should explain the bonuses of food, gear and other items, if any apply (asked 2026-12-27).

- Markers show a small picture of what they are, such as iron ore for an iron node. Gathered things use the item you get, mobs use their portrait, quests use the game's quest symbols.

- The overlay should only appear in the game, not on the desktop or at the main menu (asked 2026-12-25).
- Open Settings from the menu of the icon near the clock (asked 2026-12-27, with a picture of that menu). Starting the app again with `--settings` does the same.
- Install the app on the computer and delete the old version, if that costs nothing (asked 2026-12-27). It doesn't.
- Compare the app's version with the newest one on GitHub and ask "Theres a new version out, want to update?" (asked 2026-12-26).
- "Always have the overlay open fully in maps first launch", closed with the Hide button or shortcuts, with "an open button or use of shortcut keys to open it back up in top right" (asked 2026-12-26 with a photo of the top bar over the game's map).
- Check whether the mod is installed, and install it automatically for people who don't know how (asked 2026-12-26).
- Resources, mobs, quests and people in the list should have a small button that goes to them and pings them, "just like recipe" (asked 2026-12-26).
- Done should go back to the recipe, starting the app shouldn't show a shortcut error, and the minimap should pop up in Settings to be moved and resized, "Only time for it to pop up" (all asked 2026-12-25).
- Pressing Map should move the map to the place and ping it, instead of only turning markers on. Pinned recipes need an X to remove them, and shortcuts shouldn't be limited to Alt (all asked 2026-12-25).
- Items should say where they are found, gathered or bought, such as mobs, merchants or nodes, and a recipe can be pinned on the main game screen "for remembrance" (both asked 2026-12-25).
- Search recipes in game, in a window like the "Database" one in the screenshot the owner sent on 2026-12-25. Only recipes were asked for, so skills, creatures and other database sections aren't included.
- Have the icons hooked into the game's map so they don't lag, plus a minimap opacity slider, a round option, more editable shortcuts, and the minimap hidden in build mode and any screen that isn't the main HUD (all asked 2026-12-25).
- Use a small game mod so the minimap can follow the player (chosen 2026-12-25). This replaces the assistant's earlier advice against touching the game.
- Be able to use the list while moving the game's map, and have a movable minimap with the icons on it.
- Find resources, mobs and quests first.
- The owner plays on Windows in borderless fullscreen.
- Markers should move with the game's map "to be almost ingame like map". The owner asked about hooking into the game. The assistant chose screen watching instead because hooking could break with updates and might put the account at risk.
- The overlay should stay up during play, like Overwolf apps, without leaving the game (asked 2026-12-25).
- Always leave handover notes for ChatGPT or other AIs.

- "Allow an overlay on the crafting stations. Based on which one you are on show a drop down for input or creation" (asked 2026-12-30, with a picture of the Tannery). The owner saw a picture of the design first and answered "build it".
- On 0.23.0: "Doesn't do compost bins, incense Burner, and blessed vessel. It doesn't know the jeweller's bench automatically like everything else", and "Input a search bar for it as well" (2026-12-30). Built in 0.23.1, with the burner and vessel corrected in 0.23.2.

## Assumptions made by the assistant

- The station box only shows information. It doesn't put anything in the station's slots.

- "Enemies" leaves out animals that the wiki calls not aggressive (chickens, cows, sheep, deer, kebbits, magpies, gyrfalcons, vultures, ravens), pets and training dummies. Rams, goats and chinchompas are aggressive there, so they show.
- Enemy dots could count as a cheat in shared worlds. They aren't switched off there by themselves. The READMEs say to switch them off, and the owner was told.
- "How the wiki on recipes explain the bonuses" was read as "Have the recipes window explain them".
- Five effects that the wiki only names in its stats (Bleed, Burning, Poison, Lightness, Experienced Angler) have a one-line summary written by the assistant from their wiki pages (`EXPLAINED` in `scripts/bonus-parse.mjs`).
- For 0.17.0, "always have it on screen" is taken to mean while in the game. Hiding on the desktop, at the main menu and behind other programs was asked for earlier and is kept.
- The panel is still minimized when the game's map closes, because an expanded one would take clicks and cover the game. It comes back expanded with the map only if the player left it so there.
- Alt+M was dropped, since showing or hiding no longer exists. The view switch, opacity and line-up went into the expanded part, and Quit into the tray menu only, so nothing in the panel closes it.
- The dungeon note doesn't name the dungeon. Since 0.19.0 it only shows until there is a picture.
- Only the squares around the player are taken, so the map fills in while exploring instead of giving the whole dungeon away.
- The game's own art isn't copied into this repository. The pictures are made on the player's computer.
- Our big map doesn't show dungeons, only the minimap does, because only that was asked for.

- The app itself never reads the game's memory or files. Only the optional mod touches the game.
- A menu is taken to be open when the game shows its mouse cursor or ignores looking around. It also looks for yes/no settings on the player whose names mention building, but this game has none.
- The owner's screenshot of a web map was treated as inspiration for the list and toggles.
- True exclusive fullscreen isn't supported. Drawing there needs hooking into the game, as Overwolf does. That was avoided on purpose.
- The game's program is assumed to be called `RSDragonwilds*.exe`, after its folder. If it isn't, the mod's report is used instead and the overlay shows over any program except Explorer.
- Pinned recipes hide in menus and build mode by default, because the owner asked for that with the minimap. The setting is there in case they want them at a crafting bench.
- "Only time for it to pop up" is taken to mean that the minimap doesn't show in the full overlay except in Settings. It still shows while playing.
- A taken shortcut is moved to Ctrl+Alt, Alt+Shift or Ctrl+Shift with the same key, saved, and mentioned in the list and the tray message (`replaceTakenKeys` in `src/main.js`).
- The owner's leftover `dwmapi.dll` is assumed to be UE4SS's own, from deleting only the `ue4ss` folder. The file itself hasn't been seen.
- The owner asked for the old version to be deleted after updating to 0.14.1, which should already have done that. Why it stayed isn't known. It may have been an even older .exe, or a renamed one, which are left alone on purpose.
- The single .exe is no longer offered, so there is only one thing to download.
- For the update check while running, "out of the game" is taken to mean that the game is closed, not just behind another window, because the update restarts the overlay and may bring a new mod. The 4 hours are our choice. If the check at the start finds something, it still asks straight away, even with the game open.
- The SHA-256 check catches damaged downloads. It can't protect against someone who gets into the GitHub account, and nothing is signed.
- "In maps" is taken to mean the game's map screen, not normal play or the main menu. Closing the map also closes an overlay that was opened on it. **On game map** is now the view for new installs, because our own map would cover the game's one when it opens. Saved choices are kept.
- "Automatically" is built as one question at the start, then no more steps, because it adds other people's software to the game's folder and matters in multiplayer. Updates of the overlay's own mod don't ask.
- UE4SS is downloaded when needed instead of being shipped in the app. Its console and cheat mods are switched off in a new install. An existing UE4SS is left as it is.
- Map moves the overlay's own map, not the game's. Whether the mod could move the game's map hasn't been looked into.
- When a source lists the same item more than once, the best chance is shown with "Up to".
- Switching to another program hides the overlay, unless that program is on a different screen.
- The shortcut Alt+L was picked to avoid TH.GL's F5 to F10 keys. It hasn't been checked against the game's own keys.

- The minimap still shows with Settings opened by itself, because the owner asked earlier for it to be arranged there.

## Not tested or unfinished

- **Incense burners and vessels work since 0.23.2.** The owner's log of 2026-12-30 shows "station Incense Burner" and "station Blessed Vessel" several times, and the owner hasn't reported them missing since. 0.23.1 had ruled them out by the other parts on screen. The stand-in for UE4SS that the mod is tried against isn't in the repository.
- **0.23.3's flicker fix:** the owner tried it in the real game on 2026-12-30 and wrote "Works, merge". Opening or closing Recipes from a minimized overlay showed the expanded panel for a moment (reported on 0.23.2): the page heard "not minimized" and "only Recipes" in two messages and could draw in between. `setLocked` in `src/main.js` now sends both in one (`next`), and `showState` in `renderer/app.js` applies them together. The app test failed with 2 such moments before the fix and has none now. Keep any new switch between those states in one message.
- `CurrentCraftingStation` gave nothing at any station in that log, so recognition in other languages than English probably doesn't work.
- The log also has "a press on station-creation didn't arrive" twice. The box then does what the press would have done, a quarter of a second later, like the panel's title.
- Runecrafting has a screen of its own and probably isn't noticed yet. Ask for a Ctrl+F9 file.
- An Advanced Tannery only lists the two recipes that the wiki gives for it. Whether it also makes the Tannery's isn't known. The same goes for other advanced stations.
- **Pinned recipes may hide in the inventory after using the build menu.** The owner's `mod-log.txt` of 2026-12-30 has "Screen taken for menu: build compass gear items", and `WBP_Panel_Building_C` was also listed at the Tannery and Loom. So that part seems to stay visible after building, and the inventory then counts as another menu. Leaving it out of `PARTS` might fix it, since `WBP_Building_MainPanel_C` also stands for the build menu. Not changed, because the owner hasn't reported it.

- **0.21.0's enemy dots:** the owner tried them on 2026-12-29 and wrote "works, merge". Their log showed wolves, rams, vines and Garou under their proper names, sheep, kebbits and gyrfalcons left out, and 7 ms for the slowest search. It also had "couldn't tell whether one is dead" once, and a few creatures briefly under their class name ("Thane Beast" instead of "Garou Thane"). Our guess is that those were being removed or still being set up. Such a creature counts as alive, so if dots of dead enemies ever linger, start in `isDead`. Not seen yet: dungeons, sleeping vault statues (`..Statue_Character`, which do count as enemies), shared worlds, and slower PCs.
- The first release run of 0.22.1 got stuck on 2026-12-29. The lodestone test moved the mouse in quick steps, and Leaflet leaves out a move within 32 ms of another, so the icon's name can fail to come up. Moves at one instant showed no name here, but the failure itself wasn't reproduced with the test's own moves (0 of 40), so this cause is an inference. The tests after it then failed too, and the last one hung until GitHub's 20 minutes were over. The tests now use `hover` in `test/app/app.test.js`, which pauses between moves. Use it for every check of an icon's name.
- **0.22.1's permanent lodestones:** the owner confirmed them in the real game: "I tested and worked" (2026-12-30).
- **0.20.0's lodestones:** the owner tried them on 2026-12-29 and wrote "works, merge". Two things to know if one is missing or wrong. In their list, one lodestone near the Temple of Saradomin is 1,981 units from the wiki's permanent one, just inside the 2,000 in `src/lodestones.js`. It's taken to be the permanent one, which wasn't checked. Two permanent ones, Umbral Sands and Dowdun Reach Entrance, weren't in their list, perhaps because they aren't activated. And in a shared world other players' lodestones show too. The fallback without the game's list has only been tried against a stand-in for UE4SS.

- On 2026-12-28 the "blinks" check in "markers follow the game map" failed once in a full run on a busy Linux machine and passed when run again. It depends on timing, and the code it tests hadn't changed.
- **0.19.7 is released.** After getting the test build, and asked to say so if smoothness and names were both good, the owner wrote "merge" (2026-12-28). They didn't describe what they saw, and nobody has reported from a slower PC. **About the lighter dungeon pictures:** On 0.19.5 the owner's log said 40 ms for the slowest picture, all of it in saving, which waited for the drawing to finish. The owner then asked: "Cut it down a little more due to other pcs not being as powerful" (2026-12-28). Since 0.19.7 a picture is saved half a second after it's drawn, uses simpler shapes (`LODDistanceFactor` 2), and pauses grow with the time saving takes, to stay under about a twentieth of the game's time (`rest` in `main.lua`). `mod-log.txt` says "Saving a dungeon picture took X ms" each time one is slower than all before. If it still stutters, lower `PIXELS`, or switch off light and shadows in the camera's show flags (not tried, a mistake there could crash the game).
- A kept picture is never renewed, so a change in a vault, such as an opened door, doesn't show. Deleting the `dungeons` folder next to `settings.json` starts over. There's no button for that.
- Mined ore: nodes whose `bHidden` is set are skipped, in the hope that mined ones are. Ore that the game places as foliage (`BP_InteractableFoliageISMC_OreNode`: clay, granite and stone) isn't found.
- **Hovering:** Leaflet only tells the topmost canvas about the mouse. From 0.19.2 to 0.19.4 dungeon icons had their own canvas on the minimap, so after one visit to a dungeon the other minimap icons had no names until a restart. They now share one, and a test hovers over each. Names also depend on mouse moves that Windows passes on while clicks go to the game, which don't always arrive on the owner's PC, so `feelMouse` in `renderer/app.js` makes them up from the position the main process reports.
- **Hovering on the game's own map (0.19.6 and 0.19.7):** when the game draws the icons, names come from our unseen markers, which are only there while the overlay recognises the map (`tracking`). The owner's log showed the map open but not tracked while they hovered. With their 805 icons drawn on the real map picture, 0.19.5 placed 0 of 8 moving frames at most zooms, because the icons stand out more than the map and took the places of its features. `crowded` in `src/track.js` looks at more features and wants more agreement: 8 of 8 at all six zooms tried, about 50 to 130 ms a frame instead of 20 to 50. It's only tried when the quick look fails and the mod says a menu is open (`Follow.likely`), so it costs nothing while playing. The owner on 0.19.6: "the names are appearing more often but still not all the time", while the log showed the map tracked all along. What was still wrong is our reading of the code, not seen on the owner's PC: our unseen markers were smaller than the game's icons, so edges didn't count, and Leaflet skips a mouse move within 32 ms of another, which can be the last one. Since 0.19.7 `nameOnGameMap` in `renderer/app.js` looks for the closest icon 16 times a second instead. Not yet tried in the real game. Another way would be the plugin's own `SetIconTooltipText`, but that probably needs `bIconInteractable`, which could take clicks from the game's map.
- **Levels, icons and ore work in the real game** (0.19.4): "Everything works but the floor thing is stuttering my screen" (2026-12-28). The owner's log showed 93 squares, so 186 pictures, in 3.5 minutes. All 33 repeats came out the same within 1%, both in how much was filled and how much was lower. Ore was found through `BP_OreNode_C` and `BP_MiningRock_Base_C`.
- Opened chests, taken cores and empty vents still show, because how the game marks them isn't known.
- Version 4 of the mod, only in the 0.19.0 test build, listens to `dungeon.txt`. The overlay deletes that file, so that a game not restarted yet doesn't send sideways pictures to be kept.
- If dungeon ceilings ever cover the rooms, lower `ABOVE` in `main.lua`.
- Places under the surface map, such as underground Dowdun Reach, still show the surface, because their coordinates fall inside it.
- The wiki has about 375 markers inside dungeons and other places off the surface, which are still left out of `data/markers.json`. They could be shown on the dungeon pictures.

- The owner tried 0.18.3 in the real game on 2026-12-28, said pinned recipes don't stay up in the Esc menu, "which is good", and asked to merge. They had no problems dragging the minimized bar over the map on 0.18.1. Why presses sometimes get lost is still open. The "didn't arrive" lines in the owner's `overlay-log.txt` should now say why the presses get lost. If the game is holding the mouse or is what's under it, fix that and the detour can go.
- Screens the owner didn't show, such as chat and other stations, could look like the inventory to the mod, and pinned recipes would then stay up there. The "Screen taken for" lines in `mod-log.txt` help to find that out. Pinned recipes also stay for up to 4 seconds after going from the map to another page of that menu.
- Versions 2 and 3 of the mod were tried only against a stand-in for UE4SS (not in the repository), where the number of icons never dropped below the old list while a new one was put up. The game must be restarted once to load it.

- **It isn't certain that 0.17.1 fixes the owner's vanishing minimap**, because what the game reported at that moment isn't known. If it happens again, read `%LOCALAPPDATA%\DragonwildsOverlay\overlay-log.txt`. It has a line for each change of what decides whether the minimap shows. "mod menu, pointer no" for a long time while playing would mean that the mod is stuck on "menu" (`menuOpen` in `main.lua`).
- **That lost mouse moves are what the owner ran into is an inference**, from the log and because Alt+L cures it. The hook being dropped was not seen happening, also not when the app was kept busy on purpose.
- The owner tried 0.17.2 in the real game on 2026-12-27: "Works great now". They didn't say whether the minimap has vanished since. Starting minimized again after the game itself is restarted has no test.
- The title was tried with a real mouse over a stand-in for the game, not the game itself (`test/app/mouse.test.js`, Windows only). If the game draws its own pointer and hides Windows' one, only the mod's word counts, as before.
- **0.16.0's screen fix has not been tried with two real monitors.** The test pretends to have two.
- **0.16.0's dungeon note has not been tried in a real dungeon.** Tests use made-up positions outside the map. A dungeon whose coordinates fall inside the surface map's square would still show sea without a note.

- The owner tried 0.3.0 over the real game: the game ran smoothly and markers were accurate but "kinda delayed". For 0.4.0 the owner said "dragging feels better".
- The owner reported the minimap not hiding in build mode, chests or the main menu on 0.7.0. The cause was that the game still ran the 0.5.0 mod. On 2026-12-25 the assistant replaced it on the owner's PC, with their approval, and a game restart was needed. Since 0.7.1 the overlay hides the minimap when the mod has run before but reports no position (main menu), and shows a notice when the mod is the old format. The owner then confirmed that hiding works in build mode too. The player has no building setting (see `mod-log.txt`), so it must be recognised by the mouse cursor or by looking around being ignored.
- **0.8.0's hiding outside the game has not been tried with the real game.** Tests replace what Windows reports, and the Windows build checks that asking Windows works.
- The owner's photos show pinned recipes and item sources working in the real game on 0.9.0. The owner used 0.10.0's Map button there. The owner said 0.11.0 "works great". **0.12.0's mod installer has not been tried with the real game.** Tests use a made-up game folder, with the real UE4SS download. The owner has used 0.13.0's Open and Hide buttons in the real game. **0.13.1's fix for fast clicks has not been tried there.** Tests use a stand-in for the map (`test/app/game.html`).
- In 0.9.0 the minimap showed one piece of map in its corner and no player in the middle. It had been measured while hidden (at the main menu, since 0.8.0 starts there), and Leaflet kept a size of zero. 0.10.0 measures again whenever a map appears or changes size (`refit`), and a test covers it. Leaflet's own `trackResize` is off for that reason.
- Sources are only as complete as the wiki. A few pages have odd text, such as Small Animal Fang, which the wiki redirects to Small Bones.
- 0.7.2 fixes a white arrow in the middle of the screen: the big map's player arrow was showing in **On game map**.
- The mod's code can only be tested here against a stand-in for UE4SS, which isn't in the repository.
- The mod can report `ok` even if the game doesn't show the icons, for instance because of fog or map layers. Turning off **Let the game draw the markers** brings the overlay's markers back.
- On Linux the app test hides the list while following, because only Windows can keep the overlay out of its own screen capture. On Windows it stays open.
- Songstone has no wiki picture and shows a plain dot.
- Markers can draw over the game's own quest panel at the side of its map.
- Following only knows the surface map. The Dowdun Underground map isn't recognised.
- Setting the window's content protection keeps the overlay out of its own screen capture, and so out of the owner's screenshots and recordings.
- There is one surface layer. Underground and vault markers are not separated.
- The .exe is unsigned. Its icon is `build/icon.png`, a larger drawing of the tray icon.

## Suggested next step

The repository has been public since 2026-12-26, and v0.14.1 is its first release. The assistant checked that the release page, the download and its SHA-256, and the app's own update code work with it. The owner decided to go public without contacting Jagex, because the app won't make money (see Confirmed facts for the policy). The app has no GitHub key and must never contain one, so updates stop being found if the repository goes private again. For a separate public repository instead, change `REPO` in `src/update.js` and the `release` job. The owner updated from 0.14.0 to 0.14.1 for real on 2026-12-27: "The update works!"

Everything here is now readable by anyone, so keep personal details out of code, notes, commits and pull requests. The owner merges, or tells the assistant to. Merging a higher version number sends it to everyone who uses the app, so test first.

If someone reports stutter in vaults or icons without names, start there (see "Not tested or unfinished"). If a screen isn't recognised, ask for a Ctrl+F9 file from normal play and one from that screen, and compare their `widget` lines and yes/no values.
