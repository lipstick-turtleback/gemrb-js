# Round 21 audit — audio and music, fog of war, the modal stances

Branch `truthfulness-sweep`, UTC 2026-12-16 (r2111). Port = `packages/engine/src`, oracle =
`_refs_/gemrb-master/gemrb` (GemRB wins every behaviour dispute — AGENTS.md rules 1/11). Raw lane
reports and probes: `grb-tmp/round21/{audio21,fog21,laneC-modal}/` (rule 16: never committed).

All three briefs had to be corrected before reading: upstream has no `core/MusicManager.cpp` (the
interface is `core/MusicMgr.h`, the implementation and the `.mus` parser are
`plugins/MUSImporter/MUSImporter.cpp`), no `Map::Explore` (the fog grid is
`Map::FogMapSize` + `core/FogRenderer` over the `Explore` struct), Ctrl+J is teleport — the fog
reveal is **Ctrl+7** — and only six `Modal` members exist (detect-illusions, pickpocket, search and
the thieving skills are not modal states).

## Totals

| lane                                   | assertions  | matched   | mismatched | findings                           |
| -------------------------------------- | ----------- | --------- | ---------- | ---------------------------------- |
| `audio21` — music, playlists, channels | 241         | 231       | 10         | 1 × P2, 1 × P3, 2 × P4             |
| `fog21` — fog, exploration, visibility | **249,119** | 249,113   | 6          | 1 × P2, 1 × P3, 1 × P4             |
| `laneC` — modal stances                | 4,594       | **4,594** | 0          | 2 × P3, 1 × P3 (bar shell), 1 × P4 |
| **total**                              | **253,954** | 253,938   | 16         | 2 P2, 4 P3, 4 P4                   |

## Lane A — `audio21`: music, playlists and the channels

241 assertions across four probes: a 41-step area/combat/load script driving `MusicMgr` against a
hand transliteration of the C++ (145), the volume chain end-to-end through the real
`AudioSettings`→`Playback`→`SDLAudio`/`ChannelManager` (54), `PlayAreaSong`/`ShouldChangeSong` with
the real `MUSImporter` (28), and the named-channel `PlaySound` dispatch (14).

The six player-visible questions all answered clean: the area song switches on an area change and
survives a save/load, combat music stops at combat end, a soft switch to the same track is a no-op
(even with `restart=true` — an upstream quirk the port keeps), every channel volume applies (54/54),
a repeated area sound does not re-trigger, and the ambient loop does not outlive its area.

| id     | prio   | port location                                                                                              | oracle cite                                                                                                         | finding                                                                                                                                                                                                                                                                                                                                      | disposition                                            |
| ------ | ------ | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| AUD-F1 | **P2** | `boot.js` `playSound` (the named-channel arm of `GemRB.PlaySound`)                                         | `GUIScript.cpp:3752–3777` — `ConfigPresetScreenAction(channel)` / `ConfigPresetByChannel(channel, pos)` then `Play` | The port ran the **speech** source with the **Dialog** preset and handed the raw object into a channel-name parameter, so `getChannelByName("[object Object]")` → `COUNT` and the volume collapsed to the fallback: measured `Mix_Volume` 89 where the oracle is 128 at `Volume Voices`=70. `GUICG19.js` also dropped the `SND_SPEECH` flag. | **fixed** — `play` with the channel's own preset, pins |
| AUD-F2 | P3     | `plugins/MUSImporter/MUSImporter.js` `IsCurrentPlayList`/`PlayMusic` dispatch; `core/Map.js` `silentAreas` | `MUSImporter.cpp:264–270` (`strnicmp`)                                                                              | Case-sensitive `startsWith` where the oracle is `strnicmp`: six measured divergences, latent on all 307 shipped `.mus` files / 2542 entries surveyed (no `mx*` tokens, `SPC` always upper).                                                                                                                                                  | **fixed** — folded case at all four sites              |
| AUD-F3 | P4     | `MUSImporter.js` (truncated playlist)                                                                      | `MUSImporter.cpp` keeps the old buffer on a failed `ReadLine` and fabricates the remaining entries                  | The port stops with a warning (documented `r1626 MP-D2`).                                                                                                                                                                                                                                                                                    | **open** — documented deviation; record stands         |
| AUD-F4 | P4     | `WindowManager.js` (two cites), `MUSImporter.js` (two cites)                                               | real oracle lines                                                                                                   | Citation defects only (open/close lines swapped; `isCurrentPlayList`/`isPlaying`/`IE_AMBI_LOOPING` off).                                                                                                                                                                                                                                     | **open** — a comment pass with the next audio round    |

## Lane B — `fog21`: fog of war, exploration and visibility

**249,119 assertions, 6 mismatches.** Walking reveals bit-identical footprints (19
`exploreMapChunk` scenarios × `SMALL_FOG`, the radius edges including the ±30 clip, borders,
negative/outside `SMPos`, walls, `NO_SEE`, outdoor doors, the whole 176-ray × 30 mask table); the
blind/dead/non-explorer/circle-size/formation laws match; `UpdateFog`'s cadence matches at all four
oracle call sites; the fog blit matched op-for-op over 2,758 assertions (black unexplored, grey
shrouded, nothing visible, coalescing and mirror bits); explored bits round-trip byte-exact through
`putArea`/`parseAre`/`importArea`, including on real AR0602; and the 1-bit `Bitmap` layout matches.

| id       | prio   | port location                                                                                               | oracle cite                                                          | finding                                                                                                                                                                                                                                                                                                              | disposition                                                               |
| -------- | ------ | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| FOG21-F1 | **P2** | `core/GameScript/ActionLinks.js` `enablefogdither`/`disablefogdither`                                       | `Actions.cpp:7345–7353`; `GameControl.h` (a **static** `DebugFlags`) | The actions wrote a per-instance `gc.debugFlags` while every reader (`mapDebugFlags()`, boot's `getDebugFlags`, `Map.isVisible/isExplored`) reads the static `GameControl.DebugFlags`: measured static 0, instance 0x1800, unexplored point still invisible. The Ctrl+7 fog cycle was therefore inert from a script. | **fixed** — both actions write the static too, pinned                     |
| FOG21-F2 | P3     | `boot.js` hands `AreaMap` an empty `TileMap`; `Map` then falls back to the searchmap size for the fog masks | `Map.cpp:711–717` (`FogMapSize`); `AREImporter.cpp:1620–1624`        | `ExploredBitmap.GetSize() != FogMapSize()`: 7 of 16 sampled BG2:EE areas drift one row, AR0602 masks 155×114 (2209 bytes) against the oracle's 155×113 (2190), and `exploreTile(FogPoint(5,113))` answers true where `Map::ExploreTile` answers false.                                                               | **open** — the fix is the empty-TileMap boot seam, not the fog arithmetic |
| FOG21-F3 | P4     | `plugins/FXOpcodes/handlers.js` ExploreModifier comment                                                     | `effects.ids`; `FXOpcodes.cpp:320`, `:7338`                          | The comment said "op 0x126"; it is 0x10c (0x126 is ExistanceDelayModifier). Dispatch is name-keyed, so only the cite was false.                                                                                                                                                                                      | **fixed** (comment)                                                       |

## Lane C — `laneC`: the modal stances

**4,594 assertions, 0 mismatched**, including a 20-scenario × 220-tick replay of
`Actor::UpdateModalState`/`ModalSpellSkillCheck`/`ApplyModal`/`GetAdjustedTime` (4,501 assertions on
state, spell, `LastApplyTime`, `FirstApply`, the lingering count, applied spells, messages and the
`detect` cadence). The modal core matches tick-for-tick, including the `LastApplyTime` phase quirk,
hasted/slowed round sizes, the immobile/`STATE_HELPLESS` gates, the `"*"` spell fallback and the
two-round `LingeringSong`. The vendored `modal.2da` matched cell-for-cell (42 cells), stealth's
one-Hide-check-per-round cadence and `DisableButton` matched, and a modal does survive save/load on
both sides. Two premises were disproved: attacking does **not** cancel a mode upstream, and bard
song is not stopped by the damage path.

| id    | prio | port location                                                          | oracle cite                                                                                     | finding                                                                                         | disposition                                                          |
| ----- | ---- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| LC-F1 | P3   | `GUIScripts/ActionsWindow.js` `modal()`                                | `ActionsWindow.py:801–806`, `:822–828` — every modal press ends `SetActionLevel (UAW_STANDARD)` | The port left the bar on whichever row the pressed button lived in (a hotkey press especially). | **fixed**                                                            |
| LC-F2 | P3   | `ActionsWindow.js` — the closure `setActionLevel` vs the module export | `ActionsWindow.py` `SetActionLevel`                                                             | Two copies of one upstream function disagreed: only the module export cleared `SettingButtons`. | **fixed** — the closure now clears it too                            |
| LC-F3 | P3   | `ActionsWindow.js` `DancePressed`/`QSpell1-3Pressed`                   | `ActionsWindow.py` leaves those unguarded                                                       | The port applies the `SettingButtons` wrap where upstream deliberately does not.                | **open** — six lines; needs the Python's per-button intent read once |
| LC-F4 | P4   | `ActionsWindow.js` `canUseActionButton`                                | `ActionsWindow.py`                                                                              | The IWD2 arm is missing entirely.                                                               | **open** — needs the IWD2 script's condition                         |
