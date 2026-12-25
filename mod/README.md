# Show your position on the minimap

This optional mod tells the overlay where your character is. It writes your own position to a small text file on your computer. It changes nothing in the game and sends nothing over the internet. The overlay works without it, but the minimap then can't follow you.

It needs UE4SS, a free tool made by other people that loads mods into Unreal Engine games.

## Install

1. Close the game. Run the overlay (0.5.0 or newer) once, so that it makes the folder the mod writes to.
2. In Steam, right-click RuneScape: Dragonwilds, then **Manage**, **Browse local files**. Open `RSDragonwilds`, `Binaries`, `Win64`.
3. From the [UE4SS releases page](https://github.com/UE4SS-RE/RE-UE4SS/releases), download version 4.0.0 or newer. Under **Assets**, take the zip whose name starts with `UE4SS_v`, not `zDEV` or the source code. Versions before 4.0.0 don't support this game's engine.
4. Extract everything in that zip into `Win64`. You should now have `dwmapi.dll` and a `ue4ss` folder there.
5. Copy the `DragonwildsOverlay` folder that sits next to this file into `Win64\ue4ss\Mods`.
6. Start the game and load your world. A white arrow appears on the minimap.

## If the arrow doesn't appear

Look for `[DragonwildsOverlay]` in `Win64\ue4ss\UE4SS.log`. If it isn't there, the mod didn't load. If the game crashes after a game update, remove the mod loader as below until UE4SS is updated.

## Remove

Delete `dwmapi.dll` and the `ue4ss` folder from `Win64`. If you use other UE4SS mods, delete only `ue4ss\Mods\DragonwildsOverlay`.

## Playing with others

Jagex's modding guidelines allow interface mods but not unfair advantages in multiplayer. Showing your own position is meant to stay on the right side of that, but the decision is Jagex's. To be careful, remove it before joining other people's servers.
