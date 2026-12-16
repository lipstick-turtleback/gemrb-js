# Round 53 audit — the options window (GUIOPT / GUIOPTControls)

One read-only lane on the options surface: the three pages a player reaches from the main menu
(Video, Audio, Gameplay), the character-sounds and feedback sub-pages, the Hotkeys page and the
quit-confirmation dialog — `GUIScripts/GUIOPT.py`, `GUIOPTControls.py` and `GUIOPTExtra.py` in the
oracle (`_refs_/gemrb-master/gemrb`) against `packages/engine/src/GUIScripts/GUIOPT.js`,
`GUIOPTControls.js` and the seams they reach in `boot.js`. The lane drove the port's real exports on a
real BG2:EE install and compared against a transcription of the Python in which every function carries
its `GUIOPT.py:NNNN` cite. It modified no tracked file; its probes and logs stayed under
`grb-tmp/round53/options/`.

## Totals

| probe           | subject                                                                     |  points | matched | mismatched |
| --------------- | --------------------------------------------------------------------------- | ------: | ------: | ---------: |
| `probe3-chu`    | the `ee` CHU pack: control ids, states and labels per page                  |      85 |      85 |          0 |
| `probe1-pages`  | page wiring — strrefs, multipliers, bits and `1 << AUTOPAUSE` values        |     355 |     342 |         13 |
| `probe2-store`  | the option store, the difficulty clamp, `SaveConfig`, the live scroll speed |      87 |      80 |          7 |
| `find-defaults` | the engine-resolved `defaults.ini` against the oracle's (155 keys)          |     155 |     155 |          0 |
| **total**       |                                                                             | **682** | **662** |     **20** |

The 20 mismatched points are the four faces of `OPT53-1` (4), the two of `OPT53-2` (2), the twelve
window statements of `OPT53-3`/`OPT53-4` (12), and `OPT53-7` (1) and `OPT53-5` (1).

## Findings

### OPT53-1 · P3 · `UpdateActorConfig` never wrote `Difficulty Level` back into the dictionary

- **Port** `boot.js` (`refreshActorConfig`'s `setDictionaryValue`) moved only the port's
  `Game.difficulty` mirror.
- **Oracle** `Actor.cpp:1595` / `:1605` — `vars.Set("Difficulty Level", …)` into the GUI dictionary,
  with the comment "also set it for GUIOPT".
- **Divergence** with Nightmare Mode on the dictionary kept 0 where the oracle holds 4 (the slider
  therefore bound knob 0 of 6, and `SaveConfig`'s dump persisted 0); with Story Mode on it kept 3
  where the oracle holds 0 — and `LUCommon.py:434–436` gates the level-up HP roll on that value, so a
  Story-Mode level-up **rolled** (9 HP over three Mage levels) where upstream guarantees the maximum
  (12).
- **Fixed r2147** — the callback writes both stores; pinned by `r2147-round54-options.test.js`.

### OPT53-2 · P4 · `GemRB.SaveConfig` had lost its `UpdateActorConfig()` call

- **Oracle** `GUIScript.cpp:4294–4298` runs `UpdateActorConfig()` before the dump ("Button doesn't
  trigger this in its OnMouseUp handler where it calls SetVar").
- **Divergence** any writer outside the GUIOPT helpers left `CFGCache` stale until the next write.
- **Fixed r2147** — the seam refreshes first, then dumps.

### OPT53-3 · P4 · the six `SUB_WIN` aliases were missing

- **Oracle** `GUIOPT.py:135` (0), `:212` (0), `:246` (1), `:297` (0), `:346` (1), `:383` (1).
- **Divergence** `GemRB.GetView("SUB_WIN", 0|1)` answered `null` for all six pages while open, where
  `GUIOPTControls.GetWindow` and `GUIOPTExtra` resolve the live page.
- **Fixed r2147** — each opener aliases its window.

### OPT53-4 · P4 · the six sub-pages never set `WF_BORDERLESS`

- **Oracle** `GUIOPT.py:136`, `:213`, `:247`, `:298`, `:347`, `:384` — `SetFlags(WF_BORDERLESS, OP_OR)`.
- **Divergence** the port's windows kept the flag clear, so `drawWindowFrame()` ran (864×710 on a
  1024×768 screen) where the oracle draws no frame.
- **Fixed r2147.**

### OPT53-5 · P4 · 74 invented tooltips

- **Port** four `setTooltip` calls in `GUIOPTControls.js` (slider, checkbox, radio, buddy label).
- **Oracle** `GUIOPT*.py` contains **no** `SetTooltip` at all; the label text comes from the CHU and
  PST gets `SetText(strRef)` (`GUIOPTControls.py:87–88`).
- **Open (kept deviation, r2147)** — the four calls stay for now: four structural pins (`r1657`,
  `r1660` W10-GUISB-10) observe _which_ row a per-game arm bound through that tooltip, so the round
  that removes the invention must first re-point them at the `OPTHELP` text. Recorded on the
  mechanics page and in the ledger.

### OPT53-6 · P4/P5 · the "Mouse Scroll Speed" slider had no action, and the live speed was an invented branch

- **Oracle** `GUIOPT.py:306` binds `DisplayHelpMouseScrollingSpeed` (`:335–338`) →
  `GemRB.SetMouseScrollSpeed` → `Interface.cpp:3541–3544`.
- **Divergence** the port delivered the effect through a name-keyed branch in `setGameplayOption`
  that wrote a boot-private `liveMouseScrollSpeed`; `Interface::mousescrollspd` never moved
  (measured: dictionary 20, store 10).
- **Fixed r2147** — the row has its action, the shadow and the branch are gone, and the getter derives
  `Interface::Main`'s step once (`Interface.cpp:996–1013`) and then reads the canonical store.

### OPT53-7 · P5 · the quit dialog's Save-DISABLED arm cannot fire

- **Port** `boot.js` aliases `GC` at boot, so `svc.getView("GC")` is always a GameControl and
  `GUIOPT.js`'s DISABLED arm is dead (measured state 0 vs the oracle's 3).
- **Oracle** `Interface::StartGameControl` (`Interface.cpp:701–710`) is only reached from the
  `QF_ENTERGAME` pump branch (`:867`), so before a game is entered `GetView("GC")` is `None`.
- **Open** — both engines can only open the dialog with a game loaded, so no reachable state differs.

### OPT53-8 · P5 · `optButton` invented a "disable when the action is falsy" line

- **Oracle** `GUIOPTControls.py:101–107` — nothing of the kind; no port call site passes a falsy action.
- **Fixed r2147** — the line is deleted.

### OPT53-9 · P5 · `showOptionsDialog` focuses Done, where `MakeDefault` only sets the RETURN hotkey

- **Oracle** `GUIOPT.py` never focuses the Done button (measured identically drawn for these pages).
- **Open** — no visible difference measured.

## Disproven premises

- **`ApplyDifficulty` does not exist** in GemRB or in the port.
- **`GetOption`/`SetOption` are not oracle bindings** — the port's fallback table is inert (0 of 32
  disagreements).
- **"Maximum HP" is not missing from `defaults.ini`** — the lane's own first transcription was wrong;
  the engine-resolved file is byte-identical to the oracle's (155 keys, `Maximum HP = 0` on line 56).
- **`PreselectRadioGroup`** is faithfully folded into `optRadio` (measured: exactly one SELECTED).
- The **combat difficulty itself** is right (the mirror measures 4 under Nightmare); only the
  dictionary readers were wrong.

## Could not measure

Every non-EE branch (classic BG2/IWD/IWD2/PST option rows, `openMovieWindow`, PST's own `GUIOPT.py`),
`SetGamma` end-to-end (no video driver headless), and the CHU-rendered frame itself — the borderless
claim is measured on the window flags, not on pixels.
