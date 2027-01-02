# Debug saves — start a test from any moment

Port addition, host tooling: GemRB has no counterpart. Owner request, 2026-12-23.

A debug save is an ordinary save. The engine's own writer makes it
(`SaveGameIterator.cpp:387–450`) and the ordinary load path opens it. A check that starts from one
therefore tests saving and loading too.

The 37 prepared moments are committed as recipes in
[`debug-save-recipes.js`](../../../packages/scenarios/src/debug-save-recipes.js): the place, time, party, levels,
items, effects, gold, reputation, variables and journal. The saves themselves hold game data, so
rule 2 keeps them out of git. Each machine builds its own from the local install, in about half a
second each.

## Use

| Where               | How                                                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Browser, by address | `?game=/game&scenario=slums` builds the moment, saves it in browser storage and reloads on that save                           |
| Browser, by hand    | **Settings → Debug tools** on, then **Debug → World → Test scenes**: a link for each moment, in a new tab; **Save now**        |
| Browser console     | `__grbSaves.list()`, `.open(id)`, `await .capture(name)`, `.snapshot()`                                                        |
| Command line        | `npm run saves -- list`, `npm run saves -- build slums tavern`, `npm run saves -- show slums`                                  |
| Node test or probe  | `bootOnSaves(root)` then `loadDebugSave(eng, root, "slums")` from [`debug-saves.mjs`](../../../packages/scenarios/src/node.js) |

The command line reads BG2:EE, or the folder in `GRB_DEV_GAME`, and writes under
`_tmp_/debug-saves/`. The install is only linked there. The player's own `save` folder is neither
read nor written.

**Save now** works during combat, dialogue and cutscenes. It passes `force`, upstream's own
parameter, which skips the refusal. The log still prints the refusal text, as upstream's `CanSave`
does. Building the same moment again replaces its slot. A snapshot from the browser has no picture
in the load window.

`fight-<number>` is not in the list: the number makes a random fight, the same one each time (`?scenario=fight-7`).
The [release check](../../../tests/pictures/README.md) photographs scenes that start from these saves.

## Add a moment

Add a recipe with an `id`, what it is for (`about`), an `area` and a `party`. Name members of the
debug party, or `npc:Minsc` for a companion of the campaign. An unknown area, item, stat, effect or
companion stops the build with its name, so a recipe cannot quietly miss its point.

The moments were made for BG2:EE. Its files decide which areas and items exist. The other games have lists of their own, which the
menu does not show: `BG1_RECIPES`, `IWDEE_RECIPES` and `IWD2_RECIPES`. The debug party does not know the rules of Icewind Dale II, so there
`ready:llchar1` names a hero of a party that the game has ready (`SPParty.py:116–124`). Its saves need `template`, `saveVersion`
and the folder `mpsave`, which `captureSave` chooses as the game's own save window does (`GUISAVE.py:86`).

## What is checked

[`debug-saves.test.js`](../../../packages/scenarios/test/debug-saves.test.js) builds, saves and loads every
recipe on one engine, then compares the place, time, party, items, spells, effects and variables.

One difference is expected: poison hurts at each refresh on a whole second
(`FXOpcodes.cpp:2026–2034`), and loading refreshes. A poisoned member comes back a little weaker.

An effect must enter through `Interface::ApplyEffect`. Put straight into the actor's queue, a timed
effect keeps a duration that was never turned into an end time, and it is gone after loading.
