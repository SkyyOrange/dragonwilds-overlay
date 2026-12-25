# The game mod

This optional mod connects the overlay to the game:

- It tells the overlay where your character is, so the minimap can follow you.
- It puts the markers you choose on the game's own map, so they move exactly with it.
- It tells the overlay when a menu is open, so the minimap can hide.

It works through small files in `%LOCALAPPDATA%\DragonwildsOverlay` on your computer. It doesn't change the game's files and sends nothing over the internet. The overlay works without it.

It needs UE4SS, a free tool made by other people that loads mods into Unreal Engine games.

## Update

Close the game and replace the `DragonwildsOverlay` folder in `Win64\ue4ss\Mods` with the new one. UE4SS itself can stay.

## Install

1. Close the game. Run the overlay (0.6.0 or newer) once, so that it makes the folder the mod writes to.
2. In Steam, right-click RuneScape: Dragonwilds, then **Manage**, **Browse local files**. Open `RSDragonwilds`, `Binaries`, `Win64`.
3. From the [UE4SS releases page](https://github.com/UE4SS-RE/RE-UE4SS/releases), download version 4.0.0 or newer. Under **Assets**, take the zip whose name starts with `UE4SS_v`, not `zDEV` or the source code. Versions before 4.0.0 don't support this game's engine.
4. Extract everything in that zip into `Win64`. You should now have `dwmapi.dll` and a `ue4ss` folder there.
5. Copy the `DragonwildsOverlay` folder that sits next to this file into `Win64\ue4ss\Mods`.
6. Start the game and load your world. A white arrow appears on the minimap.

## If the minimap stays visible in build mode or a menu

Press **Ctrl+F9** once while just playing and once on that screen. Each press writes a `screen-` file to `%LOCALAPPDATA%\DragonwildsOverlay` listing which parts of the game's interface are showing. Those files show how to recognise the screen in a later version.

## If something doesn't work

`mod-log.txt` in that same folder says what the mod found and what failed.

Look for `[DragonwildsOverlay]` in `Win64\ue4ss\UE4SS.log`. If it isn't there, the mod didn't load. If the game crashes after a game update, remove the mod loader as below until UE4SS is updated.

## Remove

Delete `dwmapi.dll` and the `ue4ss` folder from `Win64`. If you use other UE4SS mods, delete only `ue4ss\Mods\DragonwildsOverlay`.

## Playing with others

Jagex's modding guidelines allow interface mods but not unfair advantages in multiplayer. Showing markers and your own position is meant to stay on the right side of that, but the decision is Jagex's. To be careful, remove it before joining other people's servers.
