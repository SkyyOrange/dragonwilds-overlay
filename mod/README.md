# The game mod

This optional mod connects the overlay to the game:

- It tells the overlay where your character is, so the minimap can follow you.
- It puts the markers you choose on the game's own map, so they move exactly with it.
- It tells the overlay when a menu is open, so the minimap can hide.
- It tells the overlay where the lodestones in your world are, so the minimap can show them.
- It tells the overlay where the living enemies near you are, so the minimap can show them as red dots.
- It tells the overlay which crafting station is open, by reading the words on that screen, so it can show the station's recipes.
- In dungeons it takes pictures of the rooms around you from above, which become the minimap's picture, and says where vault cores, chests, anima vents and ore nodes are.

It works through small files in `%LOCALAPPDATA%\DragonwildsOverlay` on your computer. It doesn't change the game's files and sends nothing over the internet. The overlay works without it.

It needs UE4SS, a free tool made by other people that loads mods into Unreal Engine games.

## Install

The overlay does it for you. When it starts and finds the game without the mod, it asks whether to install it. Choose **Install**, then start the game, or restart it if it was open. You can also install or remove the mod under **Settings**, **Game mod**.

It downloads UE4SS 4.0.0 from its own release page, checks that it's exactly the expected file, and puts it and the mod in the game's folder. The console and cheat mods that come with UE4SS are switched off. It never replaces another mod loader, or an existing UE4SS and its settings. If only UE4SS's `dwmapi.dll` is left from an earlier install, it replaces that.

Later versions of the overlay update the mod by themselves.

## Install by hand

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

**Remove** under Settings, **Game mod**, takes out this mod and leaves UE4SS, because other mods may use it. To take out UE4SS too, delete `dwmapi.dll` and the `ue4ss` folder from `Win64`. If you use other UE4SS mods, delete only `ue4ss\Mods\DragonwildsOverlay`.

## Playing with others

Jagex's modding guidelines allow interface mods but not unfair advantages in multiplayer. Showing markers and your own position is meant to stay on the right side of that, but the decision is Jagex's. Enemy dots go further than that, so switch off **Show enemies near you** in the overlay's Settings before you play in a shared world. To be careful, remove the mod before joining other people's servers.
