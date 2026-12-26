# Debug save transfer (export / load a save file)

Two buttons in the host's Debug drawer (`apps/game`, World tab; the drawer needs **Settings → Debug tools**) move a **running game** off the
machine and back:

| Button         | What it does                                                                                                                                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Export**     | Captures the game at the moment you click — party, actors, area, globals, journal, stores — with the engine's own save writer, and writes one `.zip` to a real file on disk (`showSaveFilePicker`, or the download shelf where that API is missing). |
| **Load file…** | Reads such a `.zip`, installs its slot into browser save storage, and loads it through the host's ordinary load path (`loadFromSlot` → `?save=<slot>`, the browser boundary for `Interface::LoadGame`).                                              |

Both are **port additions** — host tooling with no GemRB counterpart (`rule 1` marks them
`port addition` in code). Nothing about the engine's save format changes: the bytes inside
the ZIP are the files the engine wrote.

## Why it exists

Browser saves live in OPFS and cannot leave the tab, so a state worth debugging — mid-combat,
a broken area transition, a dialog that will not close — could only be looked at by re-playing
to it. This writes the same slot to a file someone can attach to a report, open in
NearInfinity, diff against another export, or hand back for a replay.

## What the file is

`buildSaveBundle` (`apps/game/saves/save-bundle.js`) wraps the captured slot in a ZIP, stored
uncompressed so every unpacker and NearInfinity can read it directly:

```
save/000000012-Export 2026-12-15 07-59-52/BALDUR.gam     # the world state (Game → GAM)
save/…/BALDUR.sav                                        # swapped-out areas + stores
save/…/BALDUR.bmp, PORTRT0.bmp …                         # preview + portraits
debug-export.json                                        # when, where, and every file's CRC
```

That is exactly the directory layout `mechanics/persistence/save-files.md` describes
(`SaveGameIterator.cpp:387–450`, `Interface.cpp:3895–3948`), so `unzip` + NearInfinity reads it
with no further tooling. The container itself comes from `fflate` through
`@gemrb-js/platform-web/zip` — the library the zlib compression seam already uses — not from a
hand-rolled writer.

## How it works

- **Export** (`apps/game/saves/debug-save-transfer.js` → `SaveFilesystem.captureSave`): the engine's
  `saveGame` runs inside a throwaway save draft, so `#writeSlot` → `DoSaveGame` writes its GAM,
  SAV, portraits and preview as usual, and the draft is then **discarded** — browser storage
  keeps its previous revision and the exported slot never appears in the load window. The
  capture hands back only the files the save wrote (the base overlay's files are inherited by
  identity, so the delta is exact).
- **`CanSave` and the one liberty taken.** Upstream refuses a save in combat, in dialog, in a
  cutscene or next to enemies (`SaveGameIterator.cpp:453–548`), which is precisely when a
  capture is interesting. The export first asks the faithful way; if the engine answers with a
  `CanSave` reason it retries once through `force` — upstream's own `CreateSaveGame` parameter
  (`SaveGameIterator.h:28`) — and **logs the refusal and the retry**. A real write failure is
  never retried.
- **Import** (`SaveFilesystem.importSave`): every path is validated first (inside `save/`, a
  full `save/<slot>/<file>` path, real bytes) and a slot folder that already holds a save is
  refused rather than overwritten, so an import cannot destroy a save. `planSaveImport` keeps
  the bundle's own slot folder when it is free and otherwise takes the next free nine-digit
  index with the same name. The installed slot is then looked up through `eng.getSaveGames()`
  — the engine's own scan, `SaveGameIterator.cpp:262–299` — and loaded with `loadFromSlot`, so
  the import takes the same path as picking that slot in the load window.
- The manifest makes an edited bundle visible: a ZIP reader does not check a file's CRC, so a
  GAM edited inside the archive keeps the stale `debug-export.json`. The import still runs and
  logs **which** files changed after the export.

## Using it

```sh
GRB_DEV_GAME="<BG2:EE root>" npm run dev
# http://127.0.0.1:8080/?game=/game&debug=1&area=AR0602   → Debug (`) → World → Export
```

Unzip the result for NearInfinity/IESDP, or hand it back to **Load file…**: it lands as its own
slot (next free index if the name is taken), the page reloads onto it and the game log says
`Imported '<file>' as '<slot>' … loading it`.

## Pinned by

- `apps/game/saves/save-bundle.test.js` — the container: round trip, an outside `unzip` reading it,
  deflated folders from other tools, broken archives refused, an edited bundle reported, and the
  slot-folder planning (free, taken, hand-made name, flat contents, `__MACOSX` junk).
- `apps/game/saves/debug-save-transfer.test.js` — the flow: the engine writer is what captures, the
  `CanSave` retry says so, a failed save writes no file, a bundle whose slot the engine will not
  list is reported instead of loaded, and two transfers never interleave.
- `packages/platform-web/test/save-filesystem-transfer.test.js` — the storage seams: a capture
  publishes nothing, an import lands a listed slot that survives a fresh instance, and refusals
  (outside `save/`, existing slot, no bytes) leave the store untouched.
- `apps/game/saves/save-filesystem-transfer-ee.test.js` — the real thing: a live
  BG2:EE game is exported, the bundle is imported into a fresh store, and a fresh boot loads it
  with the exported party, area and gold intact (`GRB_TEST_EE=1`, on by default in `npm test`).
