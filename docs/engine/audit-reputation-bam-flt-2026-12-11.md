# Reputation, happiness and BAM frame-table audit — 2026-12-11

Gameplay pass after r2277. Each JS body was compared line by line with the
oracle. Live boots: BG:EE AR3300 (Beregost) and IWD:EE AR2000.

## Verified clean

| Area            | Port                                                              | Oracle                                                             |
| --------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| reputation      | `Game.setReputation` (unsigned clamp, min 10, FT_MISC `/10`)      | `Game.cpp:1391–1403`, `Game.h:426`                                 |
| party happiness | `GSUtils.getHappiness` (unset alignment → neutral, signed read)   | `GSUtils.cpp:100–119`                                              |
| BG:EE AR3300    | boots clean; every warning is already listed in `known-issues.md` | missing `BD*` projectiles and strrefs ≥ 34000 are SoD-only (BGE-1) |

## Findings

| id    | severity | port location                                  | oracle                                                                            | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----- | -------- | ---------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BFT-1 | P1       | `plugins/BAMImporter/BAMImporter.js` `readFlt` | `BAMImporter.cpp:233–247`, `MemoryStream.cpp:31–45`, `AnimationFactory.cpp:26–41` | IWD:EE `MGO2SDE.BAM` (goblin archer, AR2000) has five empty cycles with `FirstFrame = 0xFFFF`, so `CacheFLT` sizes the FLT at 65535 entries. Upstream's `ReadArray` past EOF fails without a partial copy, leaving a zero-filled vector, so every cycle shows `frames[0]`. The port returned `null` for a short FLT and fell back to an 83-entry identity table. Cycle 6 (`FirstFrame 90`, 90 frames) then built an Animation of 90 `null` sprites. `CharAnimations.maybeUpdateMainPalette` threw `Cannot read properties of undefined (reading 'version')` from `Palette.equals` on every frame, from the draw loop. |

### Fix

`readFlt` keeps upstream's sizing. When the table would run past the end of the
data, it returns a zero-filled `Uint16Array(count)`, which is upstream's
value-initialised vector after the failed read. It also logs a marked port
warning, because upstream's failed read is silent (rule 12).
