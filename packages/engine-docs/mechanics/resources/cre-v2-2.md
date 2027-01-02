# CRE V2.2 (IWD2) — the record, as three sources describe it

[Offset chain + decode test](../../test/resources/cre-v2-2.test.js) · [Oracle + NI chain](../../test/resources/cre-v2-2.oracle.test.js) · [Every row against the oracle's read stream](../../test/resources/cre-v2-2.strides.test.js) · [Slot-count law](../../test/resources/cre-v2-2.inventory.test.js) · [CRE V1.0](cre-v1.md) · [Specification](../index.md)

**Status: 2a (this spec), 2b (the reader) and 2c (the writer) are done, but unverified against real IWD2 files: no install is available.** Phase 7 item 2
splits into three sub-items (see [the older plan](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/remaining-parts-plan.md) §10):
2a this document, 2b the reader (stat block + section tables + `importCreature` wiring), 2c the
writer. §6 describes the port's reader and §7 its writer.

Written 2026-12-07 under rule 10: the digging is done once, here, with cites. Later rounds
read this file and must not re-derive it from the C++.

## 1. Where the version sits

`CRE V2.2` is IWD2's signature. `CREImporter.cpp:460–462` maps the eight signature bytes to
`CREVersion::V2_2` (22 — the port's `core/versions.js` mirrors `includes/versions.h`);
`CREImporter.cpp:891–908` then dispatches on it:

| Step           | V2.2 behaviour                                                                                                                    | Cite                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| signature      | `"CRE V2.2"`                                                                                                                      | `CREImporter.cpp:460`               |
| slot counts    | quick weapons 8, quick spells 9, quick items 3                                                                                    | `:490–493`                          |
| XP value       | **read into `ignoredFields.iwd2XPValue`, not `IE_XPVALUE`** — IWD2 has no XP value stat                                           | `:830–836`                          |
| portrait fill  | an empty portrait is **left empty** (no `"NONE"` fill)                                                                            | `:883–888`                          |
| inventory size | **50 slots** (not bytes): `ReadInventory(act, slotCount)` takes a count and calls `SetSlotCount(slotCount + 1)` for the fist slot | `CREImporter.cpp:906`, `:1092–1094` |
| body           | `GetActorIWD2`                                                                                                                    | `:1467–1685`                        |

The first 60 bytes after the signature are read by `GetActor` before the dispatch and are therefore
**identical to every other version**: long/short strref, MC flags, XP, gold, state, hp, max hp, anim id,
7 colours, TotSCEFF, small/large portrait (`:817–875`). Everything after byte 60 is V2.2-specific.

## 2. The fixed part (byte 60 → 946)

Two independent sources agree on every offset in this range: GemRB's sequential reads
(`CREImporter.cpp:1467–1644`) and NearInfinity's field table (`CreResource.java:1200–1395`,
`readIWD2`). The single offset column is what both produce (see §4 — this page used to carry
two). Each of the 56 rows below is also checked against the byte boundary where `GetActorIWD2`
performs its own read, not just against its neighbour
([strides test](../../test/resources/cre-v2-2.strides.test.js)), so a row that chains
correctly but sits between two oracle reads fails. Offsets are relative to the start of the CRE
body — the first byte after the eight-byte signature, or after any `CHR ` header — so
[the V1.0 page](cre-v1.md), which numbers from the signature included, prints every shared field
exactly eight higher (this page's 60 is its `0x44`). `u8`/`s8`/`u16`/`u32`
are the field widths; `skip` marks bytes GemRB seeks past.

| Off | Size               | Field                                                  | Notes                                                                                                                                                          |
| --- | ------------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 60  | u8                 | reputation                                             | `IE_REPUTATION`                                                                                                                                                |
| 61  | u8                 | hide in shadows                                        | `IE_HIDEINSHADOWS`                                                                                                                                             |
| 62  | s16                | natural AC                                             | `AC.SetNatural`                                                                                                                                                |
| 64  | 4×s16              | AC mods                                                | crushing, missile, piercing, slashing                                                                                                                          |
| 72  | s8                 | base attack bonus                                      | `ToHit.SetBase`                                                                                                                                                |
| 73  | u8                 | attacks per round                                      | **not** the BG ×2/`>10→−11` fold                                                                                                                               |
| 74  | 3×s8               | Fortitude / Reflex / Will                              | stored in the three BG save slots                                                                                                                              |
| 77  | 12×s8              | resistances                                            | fire, cold, electricity, acid, magic, magic-fire, magic-cold, slashing, crushing, piercing, missile, magic damage                                              |
| 89  | skip 4             | —                                                      |                                                                                                                                                                |
| 93  | u8                 | fatigue                                                |                                                                                                                                                                |
| 94  | u8                 | intoxication                                           |                                                                                                                                                                |
| 95  | s8                 | luck                                                   |                                                                                                                                                                |
| 96  | skip 34            | turn undead + unknowns                                 | GemRB recalculates turn undead                                                                                                                                 |
| 130 | 12×u8              | level sum, then 11 class levels                        | barbarian, bard, cleric, druid, fighter, monk, paladin, ranger, thief, sorcerer, mage                                                                          |
| 142 | skip 22            | —                                                      |                                                                                                                                                                |
| 164 | 64×u32             | sound strrefs                                          |                                                                                                                                                                |
| 420 | 8                  | script (SPECIFICS slot)                                |                                                                                                                                                                |
| 428 | 8                  | script (AREA slot)                                     |                                                                                                                                                                |
| 436 | u8 (+3 skip)       | DR level                                               | `ignoredFields.iwd2DRLevel`                                                                                                                                    |
| 440 | 3×u32              | feats 1/2/3                                            | `IE_FEATS1..3`                                                                                                                                                 |
| 452 | skip 12            | —                                                      |                                                                                                                                                                |
| 464 | 26×u8              | proficiencies                                          | `IE_PROFICIENCYBASTARDSWORD + i` (IWD2's own weapon order)                                                                                                     |
| 490 | skip 38            | —                                                      |                                                                                                                                                                |
| 528 | 16×u8              | skills                                                 | alchemy, animals, bluff, concentration, diplomacy, traps, hide, intimidate, lore, stealth, lockpicking, pickpocket, search, spellcraft, magic device, tracking |
| 544 | skip 50            | —                                                      |                                                                                                                                                                |
| 594 | u8                 | challenge rating                                       | `IE_CR`                                                                                                                                                        |
| 595 | 8×u8               | hated races                                            | `IE_HATEDRACE` + 7 more                                                                                                                                        |
| 603 | u8 (+1 skip)       | subrace                                                |                                                                                                                                                                |
| 605 | u8                 | gender                                                 | `ignoredFields.IgnoredGender`                                                                                                                                  |
| 606 | 6×u8               | STR, INT, WIS, DEX, CON, CHR                           | **no `STREXTRA`** in V2.2                                                                                                                                      |
| 612 | u8                 | morale                                                 |                                                                                                                                                                |
| 613 | u8                 | morale break                                           |                                                                                                                                                                |
| 614 | u8 (+1 skip)       | morale recovery                                        | written as a word; GemRB keeps the byte, `×60` → `IE_MORALERECOVERYTIME`                                                                                       |
| 616 | u32                | kit                                                    | **no word-order swap** for IWD2                                                                                                                                |
| 620 | 5×8                | scripts                                                | override, class, race, general, default                                                                                                                        |
| 660 | 3×u8 (+1)          | avatar removal, set death var, inc kill count, unknown |                                                                                                                                                                |
| 664 | 5×u16              | internal stats                                         | `IE_INTERNAL_0 + i`                                                                                                                                            |
| 674 | 32                 | KillVar                                                |                                                                                                                                                                |
| 706 | 32                 | IncKillVar                                             |                                                                                                                                                                |
| 738 | u16                | autosave location                                      | `ignoredFields.IWDAutoSaveLoc`                                                                                                                                 |
| 740 | 3×u16              | saved x, saved y, saved facing                         | `IE_SAVEDXPOS`/`Y`/`FACE`                                                                                                                                      |
| 746 | 15                 | unknowns                                               | `ignoredFields.IWDUnknowns`                                                                                                                                    |
| 761 | u8                 | translucency                                           | `IE_TRANSLUCENT`                                                                                                                                               |
| 762 | u8                 | fade speed                                             | discarded                                                                                                                                                      |
| 763 | u8                 | special flags                                          | `IE_SPECFLAGS`                                                                                                                                                 |
| 764 | u8                 | invisibility                                           | discarded                                                                                                                                                      |
| 765 | u16                | one unknown word                                       | read by `str->ReadScalar(tmpWord)` (`:1600`); the older two-word reading is gone                                                                               |
| 767 | u8                 | unused skill points                                    | `IE_UNUSED_SKILLPTS`                                                                                                                                           |
| 768 | 124                | unknowns                                               |                                                                                                                                                                |
| 892 | 6×u8               | EA, general, race, class, specific, sex                |                                                                                                                                                                |
| 898 | skip 5             | object.ids references                                  |                                                                                                                                                                |
| 903 | u8                 | alignment                                              |                                                                                                                                                                |
| 904 | u16                | global id                                              |                                                                                                                                                                |
| 906 | u16                | local id                                               |                                                                                                                                                                |
| 908 | 32                 | scripting name                                         | `SetScriptName` + `origScriptName`                                                                                                                             |
| 940 | u16, u16 (+2 skip) | class, class mask                                      | the two trailing bytes are unknown; `Seek(6)` from 940 covers all three fields (`:1625`)                                                                       |

## 3. The offset table and the sections (GemRB `CREImporter.cpp:1630–1685`)

From **946** — immediately after the 6-byte class/class-mask skip, and the same offset in both
sources — the eight spell-book arrays are stored as **four runs, not two**: the seven classic books'
offsets (63 dwords, 946–1197), their counts (63 dwords, 1198–1449), the domain book's 9 offsets
(1450–1485), then its 9 counts (1486–1521) (`CREImporter.cpp:1633–1647`, the read run inside this
section's 1626–1681 span). NearInfinity prints the
same split (`CreResource.java:1399–1401` bard offsets at `946 + i*4` and counts at `1198 + i*4`,
`:1494–1496` domain at `1450`/`1486`). The arrays are indexed `[type × 9 + level]`, so the domain
entries occupy slots 63–71 of the same array; a file with 72 offsets and then 72 counts would put
the first domain offset where the oracle reads the first classic count, which is why the §2b reader
must copy the oracle's order. Then six dwords from **1522** for the innate / song / shape pages
(offset + count each), then `ItemSlotsOffset` (1546), `ItemsOffset` (1550), `ItemsCount` (1554),
`EffectsOffset` (1558), `EffectsCount` (1562), then the dialog resref at **1566**.
A spell page is `count × 16` bytes (`Iwd2Spell`: index, total count, memorised count, 4 bytes skipped —
`GetIWD2Spellpage`, `CREImporter.cpp:1405–1465`) plus two trailing dwords (slot counts). An item entry is
**20 bytes** on disc — `ItemsOffset + index × 20`, upstream's own `//20 is the size of CREItem on disc
(8+2+3x2+4)` (`CREImporter.cpp:1129–1132`) — and the `50` the page's §1 table quotes is the V2.2 _slot
count_, not an item size: `ReadInventory(Actor*, size_t slotCount)` (`:1092`) allocates
`SetSlotCount(slotCount + 1)` (`:1094`), so BG/PST/IWD2 read 38/46/50 slots of 2-byte indices
(`:897`, `:902`, `:906`) followed by that many 20-byte entries. The slot region is therefore
`slotCount × 2 + 4` bytes — the indices, then the signed equipped slot and its header word (`:1111–1113`):
**80 B** for classic BG2's 38 (the number [CRE V1.0](cre-v1.md) prints) and **104 B** for IWD2's 50.
Effects are the generic V1/V2 effect blocks.

`GetIWD2Spellpage` resolves each index through `ResolveSpellIndex(spellindex, level, type, kit)`; an
unresolved index is a **logged error** (`CREImporter.cpp:1420–1423`), not a silent skip. The port
already carries the six spell tables (`getSpellTable`/`getKitSpell`,
`plugins/CREImporter/CREImporter.js:214,239`) and the name-based half of this (`findSpell`/`findSpellLevel`,
`:165–174`, and `findSpellType`, `:332–379`), but not the index resolver, so 2b inherits only that
one function.

## 4. The tail: one word, not two (settled 2026-12-13)

An earlier revision of this page recorded a **two-byte disagreement**: GemRB reading two `u16`s at
765 and 767, landing EA at 894, against NearInfinity's 892. That reading is stale.
`CREImporter.cpp:1603–1605` reads one byte (invisibility), **one** `u16` (`tmpWord`, `:1604`), then
`IE_UNUSED_SKILLPTS`; and `ignoredFields.saveGlobalID`/`savelocalID` are `ieWord`
(`core/Scriptable/Actor.h:350`), so the ids after alignment are 2+2 bytes, not 4+4. Summed from byte
60 the fixed part therefore lands EA at **892**, the global/local ids at **904/906**, the scripting
name at **908**, class and class mask at **940/942**, and — after `Seek(6)` (`:1625`, class + class
mask + two unknown bytes) — the section table at **946**, exactly where NearInfinity's
`CreResource.java:1380–1395` puts them. The §2 table is therefore one column again: the two sources
agree, and this page no longer claims an open question it does not have.

What this changes for 2b: nothing structural (the offsets are the ones §2 lists), but the record no
longer needs a real IWD2 sample to _settle_ the tail. A future master that adds or removes a read in
`GetActorIWD2` will break the §2 offset chain: the [oracle chain
test](../../test/resources/cre-v2-2.oracle.test.js) re-sums `GetActorIWD2`'s own read statements
(including the 63/63/9/9 section runs) and then checks that NearInfinity prints the same bytes, so
these numbers are not the page grading itself.

## 5. What V2.2 must NOT inherit (rule 15)

- the BG ×2 / `>10 → −11` fold into `IE_NUMBEROFATTACKS` (`CREImporter.cpp:1306–1309`, inside
  `GetActorBG` from 1286 — the oracle never has an `ATTACKSPERROUND` symbol; the IWD2 and IWD1
  bodies read the byte straight into the same stat at `:1484` and `:1707`);
- `STREXTRA` (V2.2 stores six ability scores, not seven);
- the kit word swap (`swapKitWords`, the BG2 `0x243` quirk);
- the `"NONE"` portrait fill;
- the BG2 word-order save/load of the ignored tail (`ignoredFields.altName` is ARE-side, not CRE-side).

Each of those is a BG-only branch in the current port that the V2.2 reader must bypass explicitly; the
pins for 2b must therefore include a "V2.2 does not take the BG branch" case per item, not just the
happy path.

## 6. The port's reader (PST-SAVE-2, 2026-12-19)

`parseCre` (`plugins/CREImporter/CREImporter.js`) accepts the `CRE V2.2` signature and hands
everything after the shared 60 bytes to `parseIwd2Body`, which reads in `GetActorIWD2`'s order
(`CREImporter.cpp:1467–1685`). The oracle writes straight into `BaseStats`; the port's record keeps
each `[stat, value]` pair in read order (`cre.iwd2.stats`) and `importCreature` replays them after the
shared part, so a stat read twice keeps the second value (`IE_HIDEINSHADOWS`: byte 61, then the
skill byte at 534). Three rules the pins hold:

- **None of §5's BG branches.** No APR fold (`IE_NUMBEROFATTACKS` is the stored byte), no
  `STREXTRA`, no kit word swap, no `"NONE"` portrait fill (`:883–888`). The header's XP-value dword
  goes to `ignoredFields.iwd2XPValue` (`:830–836`); `IE_XPVALUE` is the same stat as `IE_CR`
  (`ie_stats.h`), so it ends up holding the CR.
- **The class-level stats are not contiguous.** The 11 bytes at 131 land in barbarian 240, bard 241,
  cleric 242, druid 243, fighter 34, monk 244, paladin 245, ranger 246, thief 69, sorcerer 247 and
  mage 68. The pins caught a `IE_LEVELBARBARIAN + i` loop that would have scattered them.
- **Spell pages resolve on import.** Each of the 75 pages (72 class pages, then innate, song and
  shape) is read as `count` 16-byte records plus two slot dwords. `importCreature` resolves every
  index through `resolveSpellIndex` (`ResolveSpellIndex`, `:241–328`) against the actor's kit, so
  the import calls `initSpellbook` first, as the importer's constructor does (`:424–426`). `getIWD2Spellpage` then builds known
  and memorised spells (`:1401–1461`). A listed domain page always gets one slot (`:1446–1451`).
  An unresolved index is logged and skipped, as upstream does. Upstream's fatal
  `error("Doing extra mage spell lookups!")` (`:328`) is logged at FATAL and the port returns empty.

- **The equipped slot is stored doubled.** `ReadInventory` halves a stored equipped slot of 1–6
  back to its weapon-set index (`:1110–1113`), and `PutInventory` doubles 1–3 on the way out
  (`:1966–1968`).

- **`CHR V2.2` headers.** `importCharacter` reads 8 weapon and 9 spell quick slots, the book types,
  the innate and song slots that share the spell slots, `QSlots`, the sound set and the modal feat
  settings (`:477–501`, `:619–700`).
- **The modal-feat skip is dead upstream.** `ReadEffects` skips V2.2 effects listed in `modalFeats`
  (`:1216`), but the constructor fills that set only when `version` is already V2.2 (`:427`), and it
  still holds its `GemRB` default there (`CREImporter.h:21`). The set is always empty, so the port
  keeps every effect.

Port deviations, both logged (rule 12):

- **Seek, not assert.** The oracle reads the 72 class pages back to back and asserts each starts
  at its stored offset (`CREImporter.cpp:1671–1676`). The port seeks to the stored offset, which is the same read
  whenever the assert would hold.
- **Truncated bodies are refused.** A body shorter than the fixed part (signature + 1566 + 8 = 1582
  bytes) is refused with a named `BinaryFormatError` before any field is read. Upstream's short
  reads would leave zeros and then trip the assert.

Pins: `packages/engine/test/r2188-cre-v2-2-reader.test.js` (offsets, apply, spell pages, resolver
fallbacks), the decode test in [`cre-v2-2.test.js`](../../test/resources/cre-v2-2.test.js), and the
truncation refusal in `r1963-cre-version-signature.test.js`.

## 7. The port's writer (PST-SAVE-2, r2189)

`exportCreature` handles `CREVersion.V2_2`. `putIwd2Fixed` writes body 60..946 from the actor
(`PutHeader`'s V2_2 arms, `CREImporter.cpp:2063–2241`, then `PutActorIWD2`, `CREImporter.cpp:2398–2436`) and `putIwd2Spellpages`
builds the 75 pages (`PutIWD2Spellpage`, `CREImporter.cpp:2595–2627`). `serializeCre` then writes the page table, the
pages, the inventory and the effects (`CREImporter.cpp:2683–2791`).

- **What is not a mirror of the reader.** The first hide byte is filled with 0 (`CREImporter.cpp:2064–2065`); the
  specifics and area scripts are written as `None` when unset (`CREImporter.cpp:2166–2167`, `GetScript` without
  `empty`); the header's XP dword is `iwd2XPValue`, not the CR (`CREImporter.cpp:2029–2030`).
- **Slot dwords.** A domain page stores 0 and 0. Only sorcerer, bard and shape pages store the second
  dword, as `min(bonus, slots)`; every other page stores 0 there (`CREImporter.cpp:2614–2623`).
- **Spell indices** come from `ResolveSpellName` (`CREImporter.cpp:210–238`), which takes the **first** match in
  `listspll`. `GetKitSpell`'s lookup takes the last. A spell in no list is written as `0xffffffff`, as
  upstream does; the port also logs it (rule 12).
- **Effects** are always V2 (`CREImporter.cpp:1853`), and items keep the flag bits below `ACQUIRED` (`CREImporter.cpp:2007–2008`).
- **Unedited records round-trip byte for byte.** The reader keeps the fixed part verbatim, including
  the bytes the oracle skips. A record exported from an actor has zeros there, like upstream's.
- **Weapon sets in `CHR V2.2` (port deviation, CHRSETS-1).** The eight quick weapon words are four pairs: main hand, off hand. The
  shipped `llchar1.CHR` has `43, −1, 45, −1`, a mace and, in the second set, a staff. Upstream reads the eight in a row, so the staff
  went to the third set: the action bar showed it there, and the inventory marked the wrong set as chosen. Its own reader of saved
  games takes them in pairs (`GAMImporter.cpp:360–369`).
- **`CHR V2.2` (port deviation, CHR22-HDR-1).** Upstream declares a `0x21c`-byte header (`CREImporter.cpp:531–535`) and
  then writes `0x224` bytes, so its own export cannot be read back. The port stores `0x224`, which is also
  where IESDP's CHR V2.2 page puts the CRE.

Pins: `packages/engine/test/r2189-cre-v2-2-writer.test.js` (byte round trip, live actor, page rules, CHR
export, and an IWD2 save that carries a V2.2 party member out and back).
