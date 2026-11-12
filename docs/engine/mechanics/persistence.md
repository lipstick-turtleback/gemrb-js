# 8. Saving and restoring a campaign

[Gameplay index](index.md)

## When a save is allowed

GemRB's save iterator checks the active game's state before writing a
slot. Its checks cover dialogue, store interactions, combat, area
permissions, and party conditions. BG2's `SaveGame` action can request
a numbered slot. The demo opening requests slot 0 after the original
recruitment sequence. grb-js captures at the script action boundary,
then compresses and writes the snapshot asynchronously. Its capture
requires the whole roster in the current area. Browser session checks
cover dialogue, cutscene, travel, and combat. Full GemRB eligibility
is still pending. `core/SaveGameIterator.cpp:387–547`,
`core/GameScript/Actions.cpp:6194–6212`.
[Autosave contract](../specs/savegame.md#8-scripted-bg2-autosave)

## Slot and file formats

- GemRB uses a save directory with `BALDUR.GAM`, `BALDUR.SAV`,
  map and preview assets as applicable. GAM contains campaign fields
  and actor records. SAV archives changed areas and other resources.
  `core/SaveGameIterator.cpp:387–438`, `core/Interface.cpp:3904–3937`.
- grb-js uses browser IndexedDB keyed by the installation's KEY
  fingerprint, with native GAM/SAV payloads committed together.
  Slot 0 is autosave. Browser quicksave and quickload use slot 1
  (F2/F3).
- The portable ZIP carries GAM and SAV plus a browser manifest.
  Import validates against the mounted installation and stages the
  destination before switching the live game. It leaves the
  existing autosave available.

[Save formats and browser file contract](../specs/savegame.md) ·
[Browser slot storage](../../../apps/web/autosaves.js)

## State that survives reload

The live snapshot carries party positions, selection, XP, gold,
inventory and equipped slots, the native whole-second game
clock, journal, globals, actor and area locals, and saved
effect records. Saved AREs carry resident actors, doors,
container inventories and region flags. Persistent NPCs and
party records go in GAM. Equipment effects are rebuilt from
the worn ITMs when restoring the party.
`plugins/GAMImporter/GAMImporter.cpp:1026–1080`,
`plugins/AREImporter/AREImporter.cpp:2208–2258,2266–2311`,
`core/Effect.cpp:150–175`.
[Capture and restore implementation](../../../packages/sim/src/save.js)

Active movement and action queues, projectiles, explored fog,
WMP progression, store changes, and live reputation changes
are outside the current persisted state. The GAM codec has a
reputation field, but capture does not write the sim's live
reputation and restore constructs a game with its default
value. The real-data browser route exercises reload after
recruitment and after the Waste Golem quest.
[Snapshot and reload coverage](../specs/savegame.md#9-browser-save-files) ·
[Browser integration tests](../../../e2e/viewer.spec.js)

Check saved effects after one refresh, when their stat contributions
are visible again. The save adapter keeps admitted live timed
effects and stores the remaining delayed onset in EFF Parameter6.
Equipment effects are derived from worn items, so verify one
application after restoring. Untouched previously saved areas are
carried forward into a subsequent SAV. Compare an area changed
in the current session with one carried forward from an older
archive. `core/Effect.cpp:150–175`, `core/Interface.cpp:3904–3937`.
[Serialization and archive carry-forward](../../../packages/sim/src/save.js)
