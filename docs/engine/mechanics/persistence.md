# 8. Saving and restoring a campaign

[Gameplay index](index.md)

## When a save is allowed

GemRB's save iterator checks dialogue, the current store, combat, area
permissions and party conditions. The BG2 opening requests slot 0 after
Imoen joins. Whole-party travel also requests an autosave before the
party leaves the area, provided the destination permits saving.
The browser captures the live state at the request and publishes the
complete slot to storage afterward.

[Save eligibility and autosave rules](../specs/savegame.md#8-scripted-bg2-autosave)

## Slots and files

In the browser, **Save game** shows four rows with their saved game dates,
previews and portraits. The empty row opens the name dialog for a new
save. An existing row can be overwritten or deleted after confirmation.
**Load game** includes the saves made in the browser and native saves
found in the mounted installation. Browser writes go to the origin-private
filesystem keyed by the installation's `chitin.key`.

The default keymap binds **Q** to quicksave. The browser can retain earlier
quicksaves when launched with `multipleQuickSaves=1`.

Each slot contains native GAM and SAV files and its preview. Classic BG2
keeps the world map alongside them. BG2:EE stores it inside the archive.
GAM holds campaign and party records. SAV holds changed areas and other
resources.

[Native save formats and slot flow](../specs/savegame.md)

## State that survives reload

The GAM carries party positions and selection, XP, gold, inventory,
the whole-second game clock, journal and globals. Saved AREs carry
resident actors, area locals, doors, containers, region flags and
exploration. Party and persistent actors live in the GAM. Equipment
effects are rebuilt from worn items after loading.

The SAV also carries saved stores and unchanged areas retained from an
earlier load. Check effect contributions after the next effect refresh.

[Serialization and archive carry-forward](../specs/savegame.md#2-save-flow-dosavegame-savegameiteratorcpp387-verbatim)
