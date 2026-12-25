# Handover notes

Last updated: 2026-12-25

## Goal

In the owner's words: "I want to have an ingame overlay over the map of Runescape Dragonwilds to help find things i'm looking for and other features."

## Current state

- The repository holds documentation only. There is no app code, build or test setup.
- Nothing has been researched or tested yet about how an overlay would work with the game.

## Decisions so far

- Handover notes for ChatGPT or other AIs are always left with the work (owner's request).
- The repository is private and named `dragonwilds-overlay`. The assistant suggested both; they are easy to change.

## Reference material

The owner supplied a screenshot of an existing web-based "Runescape Dragonwilds Map". It isn't stored here. It was given without comment, so treating it as inspiration is an assumption. It shows:

- A marker search box, with Show All and Hide All buttons.
- Marker categories that toggle on and off with counts, including Quests (by quest name) and Points of Interest (such as Lore Notes, Lodestones, Anima Vents and Dragon Tooth).
- Two map layers: Surface and Dowdun Underground.

## Open questions

- What should the first version help find, and which "other features" matter most?
- Which platform and display mode does the owner play on (for example Windows, borderless window)?
- Where will marker data and map images come from, and does their licence allow reuse?
- Do the game's terms or any anti-cheat restrict overlays? Check before choosing an approach.
- How should the overlay line up with the in-game map: manual calibration, screen capture or something else?

## Suggested next step

Answer the open questions, then choose a tech stack and build a small prototype: a transparent, click-through window showing a few markers over the game map.
