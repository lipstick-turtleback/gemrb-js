# CRE V2.2 (IWD2) — the record, as three sources describe it

**Status: spec only — the reader is not ported yet.** Phase 7 item 2 splits into three sub-items
(see [`../remaining-parts-plan.md`](../../remaining-parts-plan.md) §10): 2a this document, 2b the reader
(stat block + section tables + `importCreature` wiring), 2c the writer. The reason the split exists is
in §4 below: two of the three sources disagree by two bytes in the record's tail, and settling that
needs one real IWD2 CRE.

Written 2026-12-07 (r1963) under rule 10: the digging is done once, here, with cites. Later rounds
read this file and must not re-derive it from the C++.

## 1. Where the version sits

`CRE V2.2` is IWD2's signature. `CREImporter.cpp:461–464` maps the eight signature bytes to
`CREVersion::V2_2` (22, `core/versions.js`); `:874–906` then dispatches:

| Step           | V2.2 behaviour                                                                          | Cite                  |
| -------------- | --------------------------------------------------------------------------------------- | --------------------- |
| signature      | `"CRE V2.2"`                                                                            | `CREImporter.cpp:461` |
| slot counts    | quick weapons 8, quick spells 9, quick items 3                                          | `:479–489`            |
| XP value       | **read into `ignoredFields.iwd2XPValue`, not `IE_XPVALUE`** — IWD2 has no XP value stat | `:829–834`            |
| portrait fill  | an empty portrait is **left empty** (no `"NONE"` fill)                                  | `:878–886`            |
| inventory size | **50** bytes per item (`ReadInventory(act, 50)`)                                        | `:898–904`            |
| body           | `GetActorIWD2`                                                                          | `:1463–1683`          |

The first 60 bytes after the signature are read by `GetActor` before the dispatch and are therefore
**identical to every other version**: long/short strref, MC flags, XP, gold, state, hp, max hp, anim id,
7 colours, TotSCEFF, small/large portrait (`:813–874`). Everything after byte 60 is V2.2-specific.

## 2. The fixed part (byte 60 → 944)

Two independent sources agree on every offset in this range: GemRB's sequential reads
(`CREImporter.cpp:1463–1640`) and NearInfinity's field table (`CreResource.java:1200–1420`,
`readIWD2`). Offsets are relative to the start of the CRE (after any `CHR ` header). `u8`/`s8`/`u16`/`u32`
are the field widths; `skip` marks bytes GemRB seeks past.

| Off                    | Size         | Field                                                  | Notes                                                                                                                                                          |
| ---------------------- | ------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 60                     | u8           | reputation                                             | `IE_REPUTATION`                                                                                                                                                |
| 61                     | u8           | hide in shadows                                        | `IE_HIDEINSHADOWS`                                                                                                                                             |
| 62                     | s16          | natural AC                                             | `AC.SetNatural`                                                                                                                                                |
| 64                     | 4×s16        | AC mods                                                | crushing, missile, piercing, slashing                                                                                                                          |
| 72                     | s8           | base attack bonus                                      | `ToHit.SetBase`                                                                                                                                                |
| 73                     | u8           | attacks per round                                      | **not** the BG ×2/`>10→−11` fold                                                                                                                               |
| 74                     | 3×s8         | Fortitude / Reflex / Will                              | stored in the three BG save slots                                                                                                                              |
| 77                     | 12×s8        | resistances                                            | fire, cold, electricity, acid, magic, magic-fire, magic-cold, slashing, crushing, piercing, missile, magic damage                                              |
| 89                     | skip 4       | —                                                      |                                                                                                                                                                |
| 93                     | u8           | fatigue                                                |                                                                                                                                                                |
| 94                     | u8           | intoxication                                           |                                                                                                                                                                |
| 95                     | s8           | luck                                                   |                                                                                                                                                                |
| 96                     | skip 34      | turn undead + unknowns                                 | GemRB recalculates turn undead                                                                                                                                 |
| 130                    | 12×u8        | level sum, then 11 class levels                        | barbarian, bard, cleric, druid, fighter, monk, paladin, ranger, thief, sorcerer, mage                                                                          |
| 142                    | skip 22      | —                                                      |                                                                                                                                                                |
| 164                    | 64×u32       | sound strrefs                                          |                                                                                                                                                                |
| 420                    | 8            | script (SPECIFICS slot)                                |                                                                                                                                                                |
| 428                    | 8            | script (AREA slot)                                     |                                                                                                                                                                |
| 436                    | u8           | DR level, then skip 3                                  | `ignoredFields.iwd2DRLevel`                                                                                                                                    |
| 440                    | 3×u32        | feats 1/2/3                                            | `IE_FEATS1..3`                                                                                                                                                 |
| 452                    | skip 12      | —                                                      |                                                                                                                                                                |
| 464                    | 26×u8        | proficiencies                                          | `IE_PROFICIENCYBASTARDSWORD + i` (IWD2's own weapon order)                                                                                                     |
| 490                    | skip 38      | —                                                      |                                                                                                                                                                |
| 528                    | 16×u8        | skills                                                 | alchemy, animals, bluff, concentration, diplomacy, traps, hide, intimidate, lore, stealth, lockpicking, pickpocket, search, spellcraft, magic device, tracking |
| 544                    | skip 50      | —                                                      |                                                                                                                                                                |
| 594                    | u8           | challenge rating                                       | `IE_CR`                                                                                                                                                        |
| 595                    | 8×u8         | hated races                                            | `IE_HATEDRACE` + 7 more                                                                                                                                        |
| 603                    | u8           | subrace                                                | then 1 byte skipped                                                                                                                                            |
| 605                    | u8           | gender                                                 | `ignoredFields.IgnoredGender`                                                                                                                                  |
| 606                    | 6×u8         | STR, INT, WIS, DEX, CON, CHR                           | **no `STREXTRA`** in V2.2                                                                                                                                      |
| 612                    | u8           | morale                                                 |                                                                                                                                                                |
| 613                    | u8           | morale break                                           |                                                                                                                                                                |
| 614                    | u8 (+1 skip) | morale recovery                                        | written as a word; GemRB keeps the byte, `×60` → `IE_MORALERECOVERYTIME`                                                                                       |
| 616                    | u32          | kit                                                    | **no word-order swap** for IWD2                                                                                                                                |
| 620                    | 5×8          | scripts                                                | override, class, race, general, default                                                                                                                        |
| 660                    | 3×u8 (+1)    | avatar removal, set death var, inc kill count, unknown |                                                                                                                                                                |
| 664                    | 5×u16        | internal stats                                         | `IE_INTERNAL_0 + i`                                                                                                                                            |
| 674                    | 32           | KillVar                                                |                                                                                                                                                                |
| 706                    | 32           | IncKillVar                                             |                                                                                                                                                                |
| 738                    | u16          | autosave location                                      | `ignoredFields.IWDAutoSaveLoc`                                                                                                                                 |
| 740                    | 3×u16        | saved x, saved y, saved facing                         | `IE_SAVEDXPOS`/`Y`/`FACE`                                                                                                                                      |
| 746                    | 15           | unknowns                                               | `ignoredFields.IWDUnknowns`                                                                                                                                    |
| 761                    | u8           | translucency                                           | `IE_TRANSLUCENT`                                                                                                                                               |
| 762                    | u8           | fade speed                                             | discarded                                                                                                                                                      |
| 763                    | u8           | special flags                                          | `IE_SPECFLAGS`                                                                                                                                                 |
| 764                    | u8           | invisibility                                           | discarded                                                                                                                                                      |
| 765                    | u16 + u16    | two unknown words                                      | **see §4 — this is the disputed pair**                                                                                                                         |
| 767 (NI) / 769 (GemRB) | u8           | unused skill points                                    | `IE_UNUSED_SKILLPTS`                                                                                                                                           |
| 768 (NI) / 770 (GemRB) | 124          | unknowns                                               |                                                                                                                                                                |
| 892 / 894              | 6×u8         | EA, general, race, class, specific, sex                |                                                                                                                                                                |
| 898 / 900              | skip 5       | object.ids references                                  |                                                                                                                                                                |
| 903 / 905              | u8           | alignment                                              |                                                                                                                                                                |
| 904 / 906              | u16          | global id                                              |                                                                                                                                                                |
| 906 / 908              | u16          | local id                                               |                                                                                                                                                                |
| 908 / 910              | 32           | scripting name                                         | `SetScriptName` + `origScriptName`                                                                                                                             |
| 940 / 942              | u16, u16     | class, class mask                                      | then 2 bytes skipped                                                                                                                                           |

## 3. The offset table and the sections (GemRB `CREImporter.cpp:1640–1683`)

From 946 (GemRB) / 944 (NI) — i.e. immediately after the tail GemRB skips — come **63 dwords** of
spell-page offsets: `[class][level]` for 7 classes × 9 levels, then the 8th class (domain) × 9; then the
same 63 counts. Then six dwords for the innate / song / shape pages (offset + count each), then
`ItemSlotsOffset`, `ItemsOffset`, `ItemsCount`, `EffectsOffset`, `EffectsCount`, then the dialog resref.
A spell page is `count × 16` bytes (`Iwd2Spell`: index, total count, memorised count, 4 bytes skipped —
`GetIWD2Spellpage`, `CREImporter.cpp:1401–1461`) plus two trailing dwords (slot counts). Items are 50 bytes
(`ReadInventory(act, 50)`, `CREImporter.cpp:1088–1146`), effects are the generic V1/V2 effect blocks.

`GetIWD2Spellpage` resolves each index through `ResolveSpellIndex(spellindex, level, type, kit)`; an
unresolved index is a **logged error** (`CREImporter.cpp:1416–1419`), not a silent skip. That resolver is not ported
either, so 2b inherits it.

## 4. The two-byte disagreement (open — blocks 2b)

Counting the fixed part from byte 60, GemRB's reads land the EA/class/scriptname block at **894**; NI's
offset table puts the same fields at **892**. The arithmetic:

- both sources consume 15 unknown bytes at 746, then 4 one-byte fields (761–764);
- **NI** then has one `u16` at 765, unused skill points at 767, 124 unknown bytes, EA at 892;
- **GemRB** reads _two_ `u16`s (765 and 767 — `str->ReadScalar(tmpWord)` twice,
  `CREImporter.cpp:1599–1602`), unused skill points at 769, seeks 124, EA at 894.

IESDP's `cre_v2.2.htm` stops before this region (`_blobs_/iesdp-master/file_formats/ie_formats/cre_v2.2.htm`
documents only the first ~0x62 bytes), so it cannot arbitrate. Two of the three sources disagree and
the third is silent.

**Why this is not decided here.** GemRB is the behavioural oracle (AGENTS.md), so the naive answer is
"follow GemRB". But a two-byte drift would misread EA, class, alignment and the scripting name of every
IWD2 creature, which cannot be true of an engine that ships IWD2 support — so one of the two readings
of the _preceding_ bytes must be wrong, and the only way to find out which is to look at a real record.
No IWD2 data exists in `_blobs_` (rule 2 forbids shipping it), so the question is recorded, not guessed.

**How to settle it (2b's first step, one byte sample):** open any real IWD2 `.CRE` (a party member is
enough), read the 32 bytes at 908 and at 910: the scripting name sits in a NUL-padded field, and the six
IDS bytes right before it (EA…sex, each a small value like 2/0/1/4/0/1) identify the true offset. Record
the answer here, then implement.

## 5. What V2.2 must NOT inherit (rule 15)

- the BG ×2 / `>10 → −11` attacks-per-round fold (`:1302–1305` is the BG branch only);
- `STREXTRA` (V2.2 stores six ability scores, not seven);
- the kit word swap (`swapKitWords`, the BG2 `0x243` quirk);
- the `"NONE"` portrait fill;
- the BG2 word-order save/load of the ignored tail (`ignoredFields.altName` is ARE-side, not CRE-side).

Each of those is a BG-only branch in the current port that the V2.2 reader must bypass explicitly; the
pins for 2b must therefore include a "V2.2 does not take the BG branch" case per item, not just the
happy path.
