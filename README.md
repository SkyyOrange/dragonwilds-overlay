# Dragonwilds Overlay

A Windows overlay for RuneScape: Dragonwilds that shows where resources, mobs and quests are. It draws on top of the screen and can watch the screen to see where the game's map is. The app doesn't read or change the game itself, and screen pictures are never saved or sent anywhere. An optional [game mod](mod/README.md) lets the minimap follow you and the game draw the markers on its own map.

## Use it

1. Download `DragonwildsOverlay-0.17.2.exe` from the [newest release](https://github.com/SkyyOrange/dragonwilds-overlay/releases/latest) and run it. It isn't signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**. It installs for your Windows account only, needs no administrator password, and opens by itself. Later, start **Dragonwilds Overlay** from the desktop or the Start menu.
2. With more than one monitor, the overlay stays on the one the game is on. Set the game to **borderless** or **windowed** mode. Overlays can't draw over exclusive fullscreen.
3. Load your world. The minimap appears, and at the top left a small bar called **Find on map**. That is the whole panel, minimized. It is always there while you play.

   - **Expand**, or **Alt+L**, opens the list. **Minimize**, Alt+L or Esc makes it small again. It can't be closed.
   - **Recipes** opens the recipe window and **Minimap on** or **Minimap off** switches the minimap, also while it's minimized. In menus the minimap is hidden even when it's on.
   - Drag its title to move it. It remembers the place.

   It starts minimized each time you start the game. If you leave it expanded on the game's map, it's minimized when you close the map, so it isn't in the way, and expanded again the next time you open the map.

   Minimized, only the bar takes clicks. Everything else goes to the game. The bar works whenever the game shows a mouse pointer, such as in the inventory, while building or on the map. While you're walking or fighting, it lets clicks through too.

   The overlay stays hidden on the desktop, at the game's main menu (with the [mod](mod/README.md)) and while another program is in front. To open it there anyway, click its icon near the clock. Right-click that icon for **Settings**, which opens by itself, and **Quit**. To always show it, turn off **Only show while I'm in the game** under Settings.

   The first time, it offers to install the optional [game mod](mod/README.md) for you.

4. Search, or pick from Resources, Mobs, Quests or Places. Hover over a marker to see what it is. The small target button on each row moves the overlay's map to the nearest one and pings them all. Under a quest's **Details**, each person and place can be found the same way.

An internet connection is needed for the map picture. The marker locations are built in.

### Updates

When it starts, and every 4 hours while it runs, the overlay asks GitHub whether a newer version is out. If there is one, it asks whether you want to update. While it runs, that question waits until the game is closed. **Update** downloads it, checks that the download is complete, and installs it in place of the old version. Settings and shortcuts are kept. You can also look for a new version, or turn this off, under **Settings**, **Updates**.

Version 0.14.1 and older were a single .exe that wasn't installed. Updating from 0.14.0 or 0.14.1 installs the new version and deletes that .exe. Delete older ones yourself.

### Uninstall

First choose **Remove** under **Settings**, **Game mod**, if you also want the mod out of the game. Then uninstall **Dragonwilds Overlay** in Windows' own settings, under **Apps**. Your overlay settings stay in `%APPDATA%\Dragonwilds Overlay` unless you delete that folder.

### Two ways to view

- **Overlay map** shows a full map of Ashenfall over the game.
- **On game map** puts the markers on the game's own map. Open the map in the game. The markers appear on it, follow as you drag and zoom, and disappear when you close it. You can leave the list open: the mouse works on the list when it's over it, and on the game everywhere else.

If following doesn't work, turn off **Markers follow the game's map** under Settings and use **Line up** to place the markers by clicking two places on both maps. The panel then no longer expands and minimizes with the game's map.

Windows leaves the overlay out of screenshots and recordings, because the overlay hides itself from screen capture so it doesn't see its own markers.

Minimized, **Overlay map** leaves only the bar and the minimap. **On game map** leaves the markers too.

### Crafting stations

With the [optional mod](mod/README.md), opening a crafting station brings up a box with that station's recipes. Under **Input**, pick something you have to see what it makes there. Under **Creation**, pick something to see what it needs. Click **Search** to type a name, and press Enter to take the first one. Incense burners and vessels show what works in them and how much Prayer experience it adds. Click its name to choose another station, drag its top edge to move it, and switch it off under Settings if you don't want it. It only shows information: you still put the items in yourself.

### Minimap

The minimap shows the same markers as the big map while you play. To arrange it, open **Settings** from the list (Alt+L) or from the icon near the clock: the minimap appears, and you can drag its title to move it, drag its gold corner to resize it, and use the mouse wheel over it to zoom. With the list expanded it only shows there. **Minimap** at the top of the panel turns it on or off for playing. It hides itself while the game's own map is found on screen.

With the [optional mod](mod/README.md) installed, the game itself draws the markers in **On game map**, so they can't lag behind it. The overlay keeps drawing them if there are more than 1,500 or the game can't. If no markers appear, turn off **Let the game draw the markers** under Settings. Also, an arrow shows where you are and which way you face, and the minimap follows you. Dragging the minimap's picture stops it following. **Follow me** starts it again.

The minimap also shows the game's six permanent lodestones, with a gold ring, whether or not you've activated them. With the mod it shows the ones placed in your world too, with a blue ring. In a shared world that includes other players' ones. You can switch them off under Settings.

With the mod, living enemies near you show on the minimap as red dots that move. Peaceful animals are left out. Settings has a switch for this. Jagex doesn't allow mods that cheat in shared worlds, so switch it off before you play with others.

In a dungeon there is no ready-made map, so with the mod the minimap draws one while you explore: it takes pictures of the rooms around you from above and keeps them for next time. A gold line shows where you've walked. Vault cores, chests, anima vents and ore nodes near you show as icons, including ones you've already used. Your own level shows in normal colours, lower levels in dark blue and higher ones pale, and icons on other levels have an arrow up or down. To stop this, turn off **Draw dungeons as you explore them** under Settings.

Under Settings you can make the minimap round or see-through. With the mod it also hides in menus, at the game's main menu, and in build mode if the mod can recognise it.

### Recipes

**Recipes** at the top of the panel, or **Alt+R** at any time, opens a searchable list of about 1,750 recipes. While you play, Alt+R opens only that window, and pressing it again or Esc closes it. Search by name or by ingredient. Select something to see where it's made and what it needs, and select an ingredient to see how to get it and what else uses it.

**Bonuses** says what a thing does for you, when the wiki knows: health, hunger and thirst from food and drinks, perks and how long they last, damage, block and defence, special effects and attacks, what each extra piece of an armour set adds, and Prayer XP.

Each item also shows where it comes from: what to gather it from, which mobs drop it, who sells it and for how much, and which chests or rewards hold it, with the chance of getting it. **Map** moves the overlay's map to the nearest one and pings every location. **Next place** goes to the next group, **Keep on map** ticks it in the list, and **Done** goes back to the recipe. The **Found or bought** category lists the things that have no recipe.

**Pin to screen** keeps a recipe's ingredients on screen while you play. You can pin several. With the list open (Alt+L), drag the title of the box to move it, or **×** next to a recipe to remove it. Click the recipe or an ingredient to open it in the recipe window, also while minimized if the game shows a mouse pointer. **Alt+P** hides and shows the box. With the mod it hides in build mode and in menus other than the map and the inventory, which you can turn off under Settings.

### Shortcuts

Every shortcut can be changed under Settings to any key, alone or with Ctrl, Alt or Shift. If another program already uses one when the overlay starts, it switches to a free one and tells you. AMD's and NVIDIA's own overlays both use Alt+R, for example. A key used alone stops working in the game while you play. The shortcuts are expand or minimize, switch between the two maps, and the minimap's on or off, follow and zoom, recipes, and pinned recipes. While choosing one, Backspace turns it off, except for the first one.

## Develop

Needs Node.js 22 or newer.

| Command | What it does |
| --- | --- |
| `npm ci` then `npm start` | Run the app |
| `npm test` | Quick tests |
| `npm run test:app` | Drive the real app (on Linux: `xvfb-run -a -s "-screen 0 1920x1080x24" npm run test:app`) |
| `npm run update-data` | Refresh locations from the wiki after a game update |
| `npm run update-icons` | Rebuild the marker icons after `update-data` adds new types |
| `npm run update-recipes` | Refresh recipes and item pictures from the wiki after a game update (about 1.5 minutes) |
| `npm run update-stations` | Refresh what goes in compost bins, incense burners and vessels, after `update-recipes` |
| `npm run update-sources` | Refresh where things come from, after `update-recipes` |
| `npm run update-bonuses` | Refresh what things do for the player, after `update-sources` |
| `npm run update-map` | Rebuild map recognition data if the game's map picture changes |
| `npm run dist` | Build the Windows installer into `dist/` |

Picking this up, as a person or an AI assistant? Read [HANDOVER.md](HANDOVER.md) first.

## Credits and licence

Marker locations in `data/markers.json` are adapted from the [RuneScape: Dragonwilds Wiki](https://dragonwilds.runescape.wiki) contributors, [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). That file stays under the same licence, so this project must not be sold. The recipes in `data/recipes.json` the sources in `data/sources.json` and the bonuses in `data/bonuses.json` come from the same wiki under the same licence. The icons in `data/icons.png` and `data/items.png` are game pictures from it. The map picture is loaded from the wiki while the app runs, and `data/map-index.bin` is computed from it.

Created using intellectual property belonging to Jagex Limited under the terms of Jagex's Fan Content Policy. This content is not endorsed by or affiliated with Jagex.
