# Dragonwilds Overlay

A Windows overlay for RuneScape: Dragonwilds that shows where resources, mobs and quests are. It draws on top of the screen and can watch the screen to see where the game's map is. It doesn't read or change the game itself, and screen pictures are never saved or sent anywhere.

## Use it

1. Run `DragonwildsOverlay-0.4.0.exe`. It isn't signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.
2. Set the game to **borderless** or **windowed** mode. Overlays can't draw over exclusive fullscreen.
3. Press **Alt+M** to show or hide the overlay.
4. Search, or pick from Resources, Mobs, Quests or Places. Hover over a marker to see what it is.

An internet connection is needed for the map picture. The marker locations are built in.

### Two ways to view

- **Overlay map** shows a full map of Ashenfall over the game.
- **On game map** puts the markers on the game's own map. Press **Alt+L**, then open the map in the game. The markers appear on it, follow as you drag and zoom, and disappear when you close it.

If following doesn't work, turn off **Markers follow the game's map** under Settings and use **Line up** to place the markers by clicking two places on both maps.

Windows leaves the overlay out of screenshots and recordings, because the overlay hides itself from screen capture so it doesn't see its own markers.

**Alt+L** keeps the overlay up while you play, and all clicks and keys go to the game. **Overlay map** shrinks to a small map in the corner, showing whatever was in the middle of the big one. **On game map** leaves the markers in place. Press Alt+L again for the full overlay. The corner and size are under Settings. Both shortcuts can be changed under Settings.

## Develop

Needs Node.js 22 or newer.

| Command | What it does |
| --- | --- |
| `npm ci` then `npm start` | Run the app |
| `npm test` | Quick tests |
| `npm run test:app` | Drive the real app (on Linux: `xvfb-run -a -s "-screen 0 1920x1080x24" npm run test:app`) |
| `npm run update-data` | Refresh locations from the wiki after a game update |
| `npm run update-icons` | Rebuild the marker icons after `update-data` adds new types |
| `npm run update-map` | Rebuild map recognition data if the game's map picture changes |
| `npm run dist` | Build the Windows .exe into `dist/` |

Picking this up, as a person or an AI assistant? Read [HANDOVER.md](HANDOVER.md) first.

## Credits and licence

Marker locations in `data/markers.json` are adapted from the [RuneScape: Dragonwilds Wiki](https://dragonwilds.runescape.wiki) contributors, [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). That file stays under the same licence, so this project must not be sold. The icons in `data/icons.png` are game pictures from the same wiki. The map picture is loaded from the wiki while the app runs, and `data/map-index.bin` is computed from it.

Created using intellectual property belonging to Jagex Limited under the terms of Jagex's Fan Content Policy. This content is not endorsed by or affiliated with Jagex.
