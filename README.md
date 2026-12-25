# Dragonwilds Overlay

A Windows overlay for RuneScape: Dragonwilds that shows where resources, mobs and quests are. It only draws on top of the screen. It doesn't read, change or send anything to the game.

## Use it

1. Run `DragonwildsOverlay-0.2.0.exe`. It isn't signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway**.
2. Set the game to **borderless** or **windowed** mode. Overlays can't draw over exclusive fullscreen.
3. Press **Alt+M** to show or hide the overlay.
4. Search, or pick from Resources, Mobs, Quests or Places. Hover over a marker to see what it is.

An internet connection is needed for the map picture. The marker locations are built in.

### Two ways to view

- **Overlay map** shows a full map of Ashenfall over the game.
- **On game map** puts only the markers over the game's own map. Open the map in the game first, then choose **Line up** and click two places on both maps. If you move or zoom the game's map, drag or scroll the markers to match, or line up again.

**Alt+L** keeps the overlay up while you play, and all clicks and keys go to the game. **Overlay map** shrinks to a small map in the corner, showing whatever was in the middle of the big one. **On game map** leaves the markers in place. Press Alt+L again for the full overlay. The corner and size are under Settings. Both shortcuts can be changed under Settings.

## Develop

Needs Node.js 22 or newer.

| Command | What it does |
| --- | --- |
| `npm ci` then `npm start` | Run the app |
| `npm test` | Quick tests |
| `npm run test:app` | Drive the real app (on Linux: `xvfb-run -a -s "-screen 0 1920x1080x24" npm run test:app`) |
| `npm run update-data` | Refresh locations from the wiki after a game update |
| `npm run dist` | Build the Windows .exe into `dist/` |

Picking this up, as a person or an AI assistant? Read [HANDOVER.md](HANDOVER.md) first.

## Credits and licence

Marker locations in `data/markers.json` are adapted from the [RuneScape: Dragonwilds Wiki](https://dragonwilds.runescape.wiki) contributors, [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). That file stays under the same licence, so this project must not be sold. The map picture is loaded from the wiki while the app runs.

Created using intellectual property belonging to Jagex Limited under the terms of Jagex's Fan Content Policy. This content is not endorsed by or affiliated with Jagex.
