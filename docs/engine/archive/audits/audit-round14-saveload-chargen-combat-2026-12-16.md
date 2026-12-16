# Round 14 audit — save/load windows, character generation, combat damage

Three read-only sweeps against the oracle (`_refs_/gemrb-master/gemrb`, GemRB master — behavior wins,
rule 11), run 2026-12-16. Probe scripts and the per-audit reports stay in
`grb-tmp/round14/{saveload,chargen,combat}/` (rule 16); this page is the consolidated record, written
before the fixes landed (rule 20). The per-audit reports are the primary evidence and were complete
when the first edit was made.

Totals: **841 assertions, 833 matched, 8 mismatches** — 7 findings (2 P3, 5 P4) plus one unrecorded
deviation and two disproven candidates.

## 1. The save and load windows (`SVL-`)

Oracle read whole: `GUIScripts/GUISAVE.py`, `GUIScripts/GUILOAD.py`, plus the C++ they call
(`core/SaveGame.cpp`, `SaveGameIterator.cpp`, Interface's save/load entry points and the GUIScript
bindings). Port read: `GUIScripts/GUISAVE.js`, `GUIScripts/GUILOAD.js`, `core/SaveGameIterator.js`,
`core/SaveGame.js`, the boot save seams. 156 assertions, 6 mismatches.

| id        | pri | port location                                                                 | oracle cite                                                             | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | state     |
| --------- | --- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| **SVL-1** | P3  | `GUIScripts/GUILOAD.js` `bindLoadWindow` (the load button) + `openLoadWindow` | `GUILOAD.py:112–114,135–138`; `Interface.cpp:819–838`                   | `openLoadWindow` derives `loadConfirmation` and `loadReplacesSession` from the same `inGame` probe, so inside the confirmation branch the ternary always picked `onLoad` and `abandonGame` was unreachable: a mid-game load ran inline, skipping `Interface::QuitGame`'s teardown (music/ambient/musicLoop, `game.reset()`, `worldmap.reset()`). Upstream's confirmation Load button is **always** AbandonGame — `GemRB.QuitGame()` then the timer-deferred LoadGamePress. | confirmed |
| SVL-2     | P4  | `GUIScripts/GUISAVE.js`, `GUIScripts/GUILOAD.js` (portrait block)             | `GUISAVE.py:76–79,145–146`; `GUILOAD.py:55–56,95–97`; `GameCheck.py:13` | The portrait block used a constant 6-wide stride where upstream strides by `min(6, MAX_PARTY_SIZE)` from the `MaxPartySize` variable, so with a party cap of 1–5 every row's portraits landed in the wrong CHU cells (a 2-cell shift per row at 4).                                                                                                                                                                                                                        | confirmed |
| SVL-3     | P4  | `GUIScripts/GUISAVE.js` (the IWD2 resize)                                     | `GUISAVE.py:80–82`; `GUIClasses.py:112–116`                             | The IWD2 arm used `setFrame(new Region(0,0,21,21))` — a new frame at the window **origin** instead of `SetSize`, which keeps x/y — and applied it to the area preview, which upstream never resizes; on IWD2 all 30 portrait cells and the previews collapsed into a 21×21 stack in the corner.                                                                                                                                                                            | confirmed |

Clean, with counts: `ParseGameDate` 21, save-date `fmt` 3, the slot-name `sscanf` matcher 14, the
GUISAVE window (TopIndex/rows/new-row law) 39, GUISAVE date+chapter 10, the GUILOAD window
(TopIndex/rows/BG1 date/delete rebind) 42, quicksave aging 16. One candidate was disproven before
filing (the facade does install the whole `PY_BINDINGS` table, so `GetGameVar` resolves).

## 2. Character generation (`CGR14-`)

Oracle read: `GUIScripts/Start.py` (whole file, all game arms), the `GUICG*` chapter, the chargen
bindings and the C++/Python they call. Port read: `GUIScripts/Start.js`, the `GUICG*.js` modules,
`core/CharGen.js`. 402 checks, 1 divergence.

| id          | pri | port location                                     | oracle cite                   | finding                                                                                                                                                                                                                                                          | state                   |
| ----------- | --- | ------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| **CGR14-1** | P3  | `GUIScripts/Start.js` `runStartBG1EE`             | `GUIScripts/bg2/Start.py:113` | The BG:EE start arm never called `loadMusicPL("oldthm.mus")` — `Start.py` has six `LoadMusicPL` calls, the port five — so the BG:EE start screen (Tutorial/Credits/Main Menu/Exit) played no theme.                                                              | confirmed               |
| CGR14-4     | P4  | `GUIScripts/CharGenEnd.js` (the biography strref) | `CharGenEnd.py:106–110`       | BG:EE chargen writes biography strref 24415 where the oracle writes 33347. Marked in code and in an archived audit, but there is no `decisions.md` entry and no ledger row (rule 25); the `dialog.tlk` text that would settle which is right lives in `_blobs_`. | confirmed (record only) |

Disproven: the proficiency line's `+` string (a byte dump pins it to the oracle's text) and
`GUICG19.js:67`'s dropped `x/y/SND_SPEECH` (the oracle reads `flags` only in the null-ref stop-speech
arm, and a zero pos is the no-position preset). Also unreachable-equivalent: `fillPlayerInfo`'s
`InParty === 1` vs `globalID == 1` (all three shipped callers pass the party slot).

## 3. Combat damage (`CBT14-`)

Oracle read: `core/Actor.cpp`'s `GetHit`/`Damage`/save chain and the type conversions, plus the
`IWDOpcodes` arms that call into them. Port read: `core/Scriptable/Actor.js`, `core/EffectQueue.js`,
`plugins/IWDOpcodes/IWDOpcodes.js`. 283 assertions, 2 mismatches.

| id                                                         | pri | port location                                              | oracle cite                                      | finding                                                                                                                                                                                                                                                                                                                                                                                 | state               |
| ---------------------------------------------------------- | --- | ---------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| CBT14-1                                                    | P4  | `plugins/IWDOpcodes/IWDOpcodes.js` `fx_blinding_orb`       | `IWDOpcodes.cpp:806–810`                         | `damage` is an `ieDword` upstream, so the undead doubling wraps at 2^32 before the save's unsigned `damage / 2`; the port doubled with a raw `*=` and halved the 64-bit value, handing `Damage()` 4294967291 where the oracle hands 2147483643 for `Parameter1 = 0xFFFFFFFB`. Latent, because `EFFECT_DICED` pre-rolls `Parameter1`.                                                    | confirmed           |
| CBT14-2 (IWD + PST fixed; the FX sites split to `CBT14-4`) | P4  | `plugins/IWDOpcodes/IWDOpcodes.js` `fx_harpy_wail`         | `IWDOpcodes.cpp:1894`; `AudioSettings.cpp:76–83` | The effect passed preset/channel **names** (`"spatial"`, `"monster"`) where `getVolumeByChannel` indexes by `SFXChannel`; the channel volume came back `undefined`, the write was refused, and the wail played at full chunk volume (the same hole covered the other seven effect sounds; PST's `magic02` also named a channel that does not exist — `"magic"` for `SFXChannel::Hits`). | confirmed           |
| CBT14-3                                                    | P4  | `core/Scriptable/Actor.js` (the `HEAL_ON_100PLUS` comment) | `bg2ee/gemrb.ini:120` (`HealOn100Plus = 1`)      | The comment claims "BG2 has no HEAL_ON_100PLUS" while the code reads the flag correctly and every shipped profile sets it — the statement of a player-visible heal law is wrong.                                                                                                                                                                                                        | confirmed (comment) |

Clean: 281 of 283 across constants, `ConvertDamageType`, `Damage()`, `CheckSaves`, `fx_damage`,
`GetHit`, stat storage, innocent-reputation/morale, `CheckSpellDisruption`, the arm-level checks and a
`GFFlags` sweep (92). The brief's `ResolveDamage`, `DamageEffect`, `DamageTypeToMask`, `DamageType` as
a function, `core/Scriptable/Stats.js` and `core/EffectQueue.cpp`'s nonexistent `Damage(` calls do not
exist in either tree.
