# PST:EE — classic PST's gemrb.ini and effect numbering against the data (PSTEE-6), 2026-12-14

Follow-up to the [first-boot audit](audit-pstee-boot-2026-12-14.md). `pstee` took classic
`pst`'s `unhardcoded` set whole. This round checks which of its settings PST:EE's own data
contradicts. Probes: `grb-tmp/pstee6-facts.txt`, `grb-tmp/pstee-opcodes.txt`,
`grb-tmp/pstee-op-pairs.txt` (throwaway, rule 16). Rows are in [`found-issues.md`](../../found-issues.md).

## gemrb.ini: 63 keys differ between pst and bg2ee

Each key the data can decide was checked against the install:

| Key                                                                                        | pst   | Evidence in PST:EE                                                                                                                                                                                                                                                    | Verdict        |
| ------------------------------------------------------------------------------------------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| HasEEEffects                                                                               | 0     | EE file layouts that upstream reads only under this flag: PVRZ-backed TIS (1 676 PVRZ pages; `TISImporter.cpp:45`), a `GAMEV2.0` starting save with the EE fields (`GAMImporter.cpp:146`), and EE effect parameters (355 of 384 opcodes are BG:EE's own IESDP pages). | **1**          |
| MaxFXOpcode                                                                                | 212   | Items and spells use opcodes up to 383. Upstream's own note: `MaxFXOpcode = 367 ; 383 in pstee` (bg2ee/gemrb.ini:64). The value only gates save compatibility (`EffectQueue.cpp:84–96`).                                                                              | **383**        |
| WindowTitle                                                                                | PST   | cosmetic; `engine.lua:1` names the EE game                                                                                                                                                                                                                            | changed        |
| HasKaputz                                                                                  | 1     | 14 of 2 222 BCS scripts use `KAPUTZ` variables                                                                                                                                                                                                                        | keep 1         |
| OneByteAnimationID                                                                         | 1     | the 1 093 V1.0 CREs use 96 animation ids, all ≤ 0xFFFF and PST-style (`0xF000`–`0xF101`, `0x2000`, `0xD300`), with matching `F0xx.INI` files                                                                                                                          | keep 1         |
| HasResDataIni                                                                              | 1     | `RESDATA.INI` is in the KEY                                                                                                                                                                                                                                           | keep 1         |
| HasDPLAYER                                                                                 | 0     | no `DPLAYER*` script in the KEY                                                                                                                                                                                                                                       | keep 0         |
| TextFont, ButtonFont, MovieFont, TooltipFont, TextCursorBAM, Palette32, GroundCircleBAM1–3 | PST's | `TRMTFONT`, `FONTDLG`, `EXOFONT`, `CARET`, `PAL32`, `WMPICKL`/`WMPICKR` are all present; bg2ee's `FLOATTXT`, `TOOLFONT`, `STONESML`, `CAROT`, `TOOLSCRL` are absent                                                                                                   | keep pst's     |
| HasBeastsINI                                                                               | 1     | no `beast.ini` (PSTEE-7)                                                                                                                                                                                                                                              | open, PSTEE-7  |
| PSTStateFlags                                                                              | 1     | PST:EE's STATE.IDS has the BG bit layout (`STATE_DEAD 0x800`, `STATE_REALLY_DEAD 0xFC0`). What the flag remaps upstream has not been checked against it.                                                                                                              | open, PSTEE-11 |
| HasSongList                                                                                | 0     | PST:EE ships `SONGLIST.2DA` and `SONGLIST.IDS`                                                                                                                                                                                                                        | open, PSTEE-11 |
| the remaining behaviour keys (StepTime, ProperBackstab, …)                                 | PST's | no data evidence either way; PST rules are the default                                                                                                                                                                                                                | keep pst's     |

## Effect numbering — the large finding

PST:EE ships no `EFFECTS.IDS`, so the effect table binds from the profile's
`unhardcoded/…/effects.ids` (`EffectQueue.cpp:65–123`). Classic PST's file numbers PST's
effects. PST:EE numbers them like BG:EE:

- IESDP marks **355 of 384** PST:EE opcodes with the BG:EE page itself (`_opcodes/opNNN.html`,
  `pstee: 1` with `bgee: 1`).
- **29** are PST:EE pages of their own: 41, 347–358 and 368–383. Sixteen of them say they mirror a
  classic PST opcode, or carry its exact parameters: 347 MoveView (pst 205), 352 ChangeBackground
  (GemRB's pst 199), 353 TintScreen (195), 355 Soul Exodus → HostileImage (209), 356 StopAllAction
  (207), 369 PlayBAM1 (187), 370–373 PlayBAM2–5 (188–191, the same 0x1000/0x30000/0x100000 Method
  bits plus a new BIT0), 374 SpecialEffect (196), 376 DetectEvil (210), 377 SpeakWithDead (GemRB's
  pst 212), 378 Prayer (204), 379 Curse (203), 380 Embalm (206), 381 Induce Hiccups → JumbleCurse
  (211), 382 IronFist (208), 383 TransferHP (192).
- Unbound for now (PSTEE-10): 348–351 (Cloak of Warding, Pain Mirror, Guardian Mantle, Armor —
  new SPLSTATE-based effects), 354 (flashes white; classic 194 takes an RGB), 357 Set State (not
  classic 186's parameters), 358 Incite Berserk Attack (GemRB binds pst 82 as `SetAIScript`), 368
  and 375 (BAM spell states). 41 keeps bg2ee's `Sparkle` (its PST:EE page differs: parameter 1 is
  an amount, not a colour).

Measured on every effect in PST:EE's ITM and SPL files (2 802 uses, 110 opcodes):

|                         | uses unbound                                | uses bound to the wrong handler   |
| ----------------------- | ------------------------------------------- | --------------------------------- |
| classic pst effects.ids | 864 (30 opcodes)                            | 114 (4 opcodes with a BG:EE page) |
| composed pstee          | 104 (4 opcodes: 354 ×80, 375 ×22, 357, 358) | 0                                 |

The composed file is bg2ee's `effects.ids` without its GemRB-extension line
`0x15B Protection:Spell2` (PST:EE uses 347 for Move View), plus the sixteen bindings.

## Decisions

`data/unhardcoded/pstee.js` derives `gemrb.ini` (three keys) and `effects.ids` from the vendored
pst and bg2ee files at module load, each edit asserting that its anchor line occurs once. New
rows: PSTEE-10 (the four unbound opcodes in use, and the other unbound PST:EE pages) and
PSTEE-11 (PSTStateFlags and HasSongList against PST:EE's data). PSTEE-6 is closed.
