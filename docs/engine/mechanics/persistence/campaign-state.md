# 8. Saving and restoring a campaign

[Gameplay index](../index.md) · [Executable tests](../../../tests/persistence/campaign-state.test.js) · [Save files](save-files.md)

This page owns **when a save is allowed, what a slot is to a player and which state survives a
reload**; the on-disk GAM/SAV/WMP layouts and the save flow are
[`save-files.md`](save-files.md)'s (rule 25).

## When a save is allowed

GemRB's save iterator answers one integer, and the _order_ of its checks is
what decides which refusal a player sees
(`SaveGameIterator.cpp:453–549`): cutscene `1`, an open store `1` (with its
own message), in dialog `2`, combat `3`, an active area-of-effect projectile
`10`, an `AF_NOSAVE` area `4`, then the party loop — a member in
`STATE_NOSAVE`/`STATE_MINDLESS` or with `IE_CHECKFORBERSERK` `5`, a member in
another area `6`, an enemy within sight `7`, the EE no-rest/save opcode `9` —
and finally a dialog action about to start near the leader `8`. `-1` means a
seam was missing: no GameControl (`:471`), no Game (`:481`) or no current
area (`:491`). A party with no leader is _not_ such a seam upstream —
`game->GetPC(0, true)->Pos` at `:537` is an unchecked dereference, so the
port's fourth `-1` (`SaveGameIterator.js:173–175`, GEM_ERROR on a null
leader) is its own rule-12 addition, not an oracle branch.
The party loop walks the roster **backwards** (`while (i--)`), so the last
member decides first when two conditions collide.

Whole-party travel (`CT_GO_CLOSER`) requests an autosave _before_ the move,
into slot 0, provided the destination exists and does not carry `AF_NOSAVE`
(`Map.cpp:266–279`). The browser captures the live state at the request and
publishes the complete slot to storage afterward.

[Executable test: the refusal order and its codes](../../../tests/persistence/campaign-state.test.js).

[Save eligibility and autosave rules](save-files.md#8-scripted-bg2-autosave)

## Slots and files

In the browser, **Save game** shows four rows with their saved game dates,
previews and portraits. The empty row opens the name dialog for a new
save. An existing row can be overwritten or deleted after confirmation.
**Load game** includes the saves made in the browser and native saves
found in the mounted installation. Browser writes go to the origin-private
filesystem keyed by the installation's `chitin.key`.

Quicksave writes a rotating slot: `PruneQuickSave` renumbers the `QuickSave*`
slots around a hole and deletes the oldest (`SaveGameIterator.cpp:342–380`),
and the `MultipleQuickSaves` switch (`InterfaceConfig.cpp:181`, host flag
`multipleQuickSaves=1`) decides whether earlier quicksaves survive. The key
itself is a GUI keymap binding, not engine state.

Each slot contains native GAM and SAV files and its preview. Classic BG2
keeps the world map alongside them. BG2:EE stores it inside the archive.
GAM holds campaign and party records. SAV holds changed areas and other
resources.

[Native save formats and slot flow](save-files.md)

## State that survives reload

The GAM carries party positions and selection, XP, gold, inventory,
the whole-second game clock, journal and globals. Saved AREs carry
resident actors, area locals, doors, containers, region flags and
exploration. Party and persistent actors live in the GAM. Equipment
effects are rebuilt from worn items after loading.

The SAV also carries saved stores and unchanged areas retained from an
earlier load. Check effect contributions after the next effect refresh.

[Serialization and archive carry-forward](save-files.md#2-save-flow-dosavegame-savegameiteratorcpp387-verbatim)
