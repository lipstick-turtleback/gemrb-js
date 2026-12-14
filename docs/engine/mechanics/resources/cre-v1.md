# CRE V1.0 (classic BG2/BG1 creature files)

[Layout fixtures](../../../tests/resources/cre-v1.test.js) · [Shipped records](../../../tests/resources/cre-v1.demo-record.test.js) · [BG2:EE census](../../../tests/resources/cre-v1.bg2ee.test.js) · [Oracle offset walk](../../../tests/resources/cre-v1.oracle.test.js) · [Effect record layout](../../../tests/resources/cre-v1.eff-layout.test.js) · [V2.2/IWD2 records](cre-v2-2.md) · [Specification](../index.md)

Ground truth: GemRB `plugins/CREImporter/CREImporter.cpp` (master) —
`GetActorBG` starts at `CREImporter.cpp:1286` — cross-checked against IESDP
(`_refs_/iesdp-master/file_formats/ie_formats/cre_v1.htm`) and re-measured on
two installed sets: the classic BG2 demo (**3155** CRE rows: 3154 in
`data/Creature.bif` plus one in `data/Default.bif`) and stock **BG2:EE**
(**4735** CRE rows across 14 archives). Every record parses; **3152 of 3155** and
**4733 of 4735** re-serialize byte-identically, and the remaining five differ
only where `ReadResRef`'s rtrim law drops a space that padded a fixed-size field
(§5) — see [the demo test](../../../tests/resources/cre-v1.test.js) and
[the BG2:EE census](../../../tests/resources/cre-v1.bg2ee.test.js).

The classic layout is version-tolerant: BG1 `CRE V1.0` with `TotSCEFF==1`
(0x33) is read as "V1.1" by GemRB (`CREImporter.cpp:861-866`) — same layout,
264 B instead of 48 B effect entries. We branch on the flag, not the
signature. `CRE V1.2` (PST) is read and written by the same codec on its own
page, [CRE V1.2](cre-v1-2.md). The other signatures (`CRE V2.2` = IWD2,
`CRE V9.0` = IWD1, `CHR ` = saved character) are not supported by this
codec and throw `UnsupportedFormatError`.

## 1. Top-level layout

```
0x0000  fixed header           724 bytes (0x2d4)
0x02d4  sections, in file order — contiguous, last ends at EOF
```

Two coordinate systems appear in this page and each says which it is: §2 and §3 print
**absolute byte offsets from the start of the file, signature included**, while §4's `12 B each` /
`48 B` are **record sizes** inside a section, not offsets. Only the 60 bytes that `GetActor` reads
before it dispatches on the version are shared with the IWD2 record — file bytes 0x08–0x43, ending
at 0x44, the reputation byte both pages start their own table from.
[V2.2](cre-v2-2.md) numbers from the first byte _after_ the signature, so its offsets are these
minus eight: its `60` is this page's `0x44`. Everything past that shared prefix belongs to one
page or the other, and V2.2 never inherits these offsets.

Sections live in the order their offsets appear in the file (ascending),
**not** in table order, and the order is per file — the codec keeps the decoded
order in `cre.layout`. Measured on the 4735 stock BG2:EE records: 4123 are
`known, memorization, memorized, effects, items, itemSlots`, 607 are `…,
memorized, items, effects, itemSlots`, 3 are `…, effects, items, itemSlots,
memorized` and 2 are `…, effects, memorized, items, itemSlots` (the odd ones put
an empty section's untouched offset last). On every one of them the first
non-empty section starts exactly at **0x2d4**, the non-empty sections are
contiguous, and the last ends exactly at EOF. Empty sections share the next
non-empty section's offset (a 0-count section is a 0-byte region; `fxOff ==
itemsOff` when `fxCnt == 0`). `serializeCre` re-derives all offsets from the
decoded layout order, so edits that grow a section re-flow the rest
automatically while keeping bytes stable.

## 2. Fixed header (0x0000–0x02d3)

Field order is GemRB's; offsets/sizes are the verified on-disk ones (IESDP
agrees except where noted). The [oracle offset
walk](../../../tests/resources/cre-v1.oracle.test.js) sums `GetActorBG`'s own read statements on
every run and checks each row below lands where the code reads it, so a widened read or a cite that
slipped onto the neighbouring field fails there. All strings are ResRef(N) NUL-padded, all
numbers little-endian. "signed" = GemRB treats it as signed (storage is the
same bytes).

| Off   | Size  | Field                                                                                                                                                   | Cite / notes                                                                                                          |
| ----- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 0x00  | 8     | signature `CRE V1.0`                                                                                                                                    | `:813`                                                                                                                |
| 0x08  | 4     | long name strref                                                                                                                                        | `:817`                                                                                                                |
| 0x0c  | 4     | short name strref                                                                                                                                       | `:821`; GemRB replaces `-1` with the long name (`:822-823`) — engine-side, codec keeps the raw `-1`                   |
| 0x10  | 4     | flags (MC_FLAGS)                                                                                                                                        | `:829`                                                                                                                |
| 0x14  | 4     | XP value (negative = hostile → STATE_DEAD when HP≤0)                                                                                                    | `:832-844`; dead derivation is engine-side                                                                            |
| 0x18  | 4     | XP                                                                                                                                                      | `:837`                                                                                                                |
| 0x1c  | 4     | gold (loot on kill)                                                                                                                                     | `:838`                                                                                                                |
| 0x20  | 4     | permanent state flags (STATE.IDS)                                                                                                                       | `:839`                                                                                                                |
| 0x24  | 2     | current HP (signed)                                                                                                                                     | `:841-845`                                                                                                            |
| 0x26  | 2     | max HP                                                                                                                                                  | `:846`                                                                                                                |
| 0x28  | 4     | animation ID                                                                                                                                            | `:847`                                                                                                                |
| 0x2c  | 7     | colours: metal, minor, major, skin, leather, armor, hair                                                                                                | `:849`; engine applies RANDCOLR.2DA (`SetupColor`, `:761`) — not the codec                                            |
| 0x33  | 1     | TotSCEFF: effect entry format (0 = 48 B V1, 1 = 264 B V2)                                                                                               | `:861-866`                                                                                                            |
| 0x34  | 8     | small portrait resref                                                                                                                                   | `:870`                                                                                                                |
| 0x3c  | 8     | large portrait resref                                                                                                                                   | `:871`                                                                                                                |
| 0x44  | 1     | reputation (**unsigned** `ieByte`)                                                                                                                      | `:1288` (`ReadScalar<stat_t, ieByte>`; a `0xfa` byte is 250, not −6)                                                  |
| 0x45  | 1     | hide in shadows                                                                                                                                         | `:1289`                                                                                                               |
| 0x46  | 2     | **last computed AC — read and discarded** (signed)                                                                                                      | `:1291` (the first `ReadScalar(tmpWord)`; upstream calls it "probably just the last computed value and thus useless") |
| 0x48  | 2     | AC natural (signed) → `AC::SetNatural`                                                                                                                  | `:1293–1294`                                                                                                          |
| 0x4a  | 8     | AC mods: crushing, missile, piercing, slashing (signed)                                                                                                 | `:1295-1298`                                                                                                          |
| 0x52  | 1     | THAC0                                                                                                                                                   | `:1300-1301`                                                                                                          |
| 0x53  | 1     | attacks/round (signed byte) — the engine doubles it and subtracts 11 when the result exceeds 10                                                         | `:1303–1305`; codec keeps raw                                                                                         |
| 0x54  | 5     | saves: death, wands, polymorph, breath, spells                                                                                                          | `:1306–1310`                                                                                                          |
| 0x59  | 11    | resistances: fire, cold, electricity, acid, magic, magic fire, magic cold, slashing, crushing, piercing, missile                                        | `:1311–1321`                                                                                                          |
| 0x64  | 10    | thief skills + luck (luck signed): detect illusions, set traps, lore, lockpicking, move silently, find traps, pick pockets, fatigue, intoxication, luck | `:1322–1331`                                                                                                          |
| 0x6e  | 20    | weapon proficiencies                                                                                                                                    | `:1332-1334` (see quirk below)                                                                                        |
| 0x82  | 1     | turn undead                                                                                                                                             |                                                                                                                       |
| 0x83  | 1     | tracking skill                                                                                                                                          | `:1336`                                                                                                               |
| 0x84  | 32    | reserved (BG1 "tracking target"; raw-preserved)                                                                                                         | `:1337` (GemRB `Seek(32)`)                                                                                            |
| 0xa4  | 4×100 | creature strref block (sounds etc.); `0xffffffff` = unset                                                                                               | `:1338-1340`                                                                                                          |
| 0x234 | 3     | levels (class 1/2/3, multi/dual split)                                                                                                                  | `:1341-1343`                                                                                                          |
| 0x237 | 1     | sex byte (ignored; `:1345`)                                                                                                                             | engine uses 0x275 for SEX                                                                                             |
| 0x238 | 10    | STR, STR% (extra), INT, WIS, DEX, CON, CHR, morale, morale break, racial enemy                                                                          | `:1346–1355`                                                                                                          |
| 0x242 | 1     | morale recovery time (byte)                                                                                                                             | `:1356`                                                                                                               |
| 0x243 | 1     | reserved ("MageSpecUpperWorld"; raw-preserved)                                                                                                          | `:1357-1358`                                                                                                          |
| 0x244 | 4     | **kit — stored word-swapped**                                                                                                                           | `:1359-1361`; see quirk below                                                                                         |
| 0x248 | 5×8   | scripts: Override, Class, Race, General, Default                                                                                                        | `:1362-1366` (`ReadScript`, `:732`)                                                                                   |
| 0x270 | 6     | EA, general, race, class, specific, sex (IDS values)                                                                                                    | `:1368-1373`                                                                                                          |
| 0x276 | 5     | SpecialCase bytes (raw-preserved)                                                                                                                       | `:1374`                                                                                                               |
| 0x27b | 1     | alignment                                                                                                                                               | `:1375`                                                                                                               |
| 0x27c | 2     | global ID                                                                                                                                               | `:1376`                                                                                                               |
| 0x27e | 2     | local ID                                                                                                                                                | `:1377`                                                                                                               |
| 0x280 | 32    | script name (area-script identity; NUL-terminated + trailing garbage possible; raw kept, string is the NUL-truncated prefix)                            | `:1378–1381`                                                                                                          |
| 0x2a0 | —     | section table (below), then dialog ResRef at 0x2cc                                                                                                      | `:1385-1396`, `:1398` (`ReadDialog`, `:802`)                                                                          |

### Quirks ported into the codec

- **KIT word swap**: GemRB swaps the two 16-bit words on read
  (`CREImporter.cpp:1360-1361`) and again on write, so the swap is
  self-inverse; the codec normalises to the logical kit value in
  `cre.kit` and restores the swapped form on serialize (`swapKitWords`).
  IESDP confirms: "the values of this offset are written in big endian
  style" (cre_v1 table, 0x244).
- **Proficiencies: 20 bytes, not 21.** GemRB's loop reads 21 bytes
  (`:1332-1334`); its 21st "proficiency" slot lands on the turn-undead byte
  at 0x82, and the subsequent tracking read lands correctly at 0x83 only by
  absorption. On disk it is 20 proficiency bytes (0x6e–0x81) + turn undead
  (0x82); the codec models that directly.

## 3. Section table (0x2a0, eleven dwords)

| Off   | Field                                                      |
| ----- | ---------------------------------------------------------- |
| 0x2a0 | known spells offset                                        |
| 0x2a4 | known spells count                                         |
| 0x2a8 | spell memorization pages offset                            |
| 0x2ac | page count                                                 |
| 0x2b0 | memorized spells offset                                    |
| 0x2b4 | memorized spells count                                     |
| 0x2b8 | item slots region offset (always 80 B, no count)           |
| 0x2bc | items offset                                               |
| 0x2c0 | items count                                                |
| 0x2c4 | effects offset                                             |
| 0x2c8 | effects count                                              |
| 0x2cc | dialog file ResRef(8) — `NONE` unless a `.DLG` is attached |

GemRB reads exactly this sequence (`:1385-1398`); the fixed block ends at
0x2d4 = start of the first section.

Two shipped records keep this table honest from the data side:
[the demo records test](../../../tests/resources/cre-v1.demo-record.test.js)
reads `DSTHIEF` (1 176 B, V1.1) and `GNOLLSU` (1 116 B) through the real KEY and
BIFF readers and checks the eleven dwords above literally —
`[724, 0, 724, 17, 996, 0, 1096, 996, 5, 996, 0]` for the first — so a moved
column or a wrong stride fails there without any fixture being consulted.

A new `Cre` uses GemRB's classic write order of known spells, spell
pages, memorized spells, inventory slots and items, then effects
(`CREImporter.cpp:2749–2775`). Empty sections still receive offsets.
Decoded records keep their input order for the round trip.

## 4. Section entries

### Known spells — 12 B each (`GetKnownSpell`, `:721`)

| Off  | Size | Field                                                |
| ---- | ---- | ---------------------------------------------------- |
| 0x00 | 8    | spell ResRef                                         |
| 0x08 | 2    | spell level − 1                                      |
| 0x0a | 2    | type: 0 = priest (priest list), 1 = mage, 2 = innate |

### Spell memorization pages — 16 B each (`GetSpellMemorization`, `:739`)

| Off  | Size | Field                                            |
| ---- | ---- | ------------------------------------------------ |
| 0x00 | 2    | spell level − 1                                  |
| 0x02 | 2    | slots memorizable at this level                  |
| 0x04 | 2    | slots after spell-slot bonuses (unused by GemRB) |
| 0x06 | 2    | spellbook type (0 priest, 1 mage, 2 innate)      |
| 0x08 | 4    | index into the memorized-spells array            |
| 0x0c | 4    | count of entries belonging to this page          |

Pages address the flat memorized-spells array by (index, count); real
files (MONTARS: 17 pages, 970 memorized) stay in bounds.

### Memorized spells — 12 B each (`GetMemorizedSpell`, `:711`)

| Off  | Size | Field        |
| ---- | ---- | ------------ |
| 0x00 | 8    | spell ResRef |
| 0x08 | 4    | flags        |

GemRB's comment: "was split into flags word and two alignment bytes" —
treated as an opaque dword.

### Item slots region — exactly 80 B (`ReadInventory`, `:1088`)

`inventorySize = 38` classic BG2 (`:898`): 38 slot-index words (0xffff =
empty, else index into the items array) at 0x00–0x4b, then equipped slot
(signed word: 0–3 weapon slots, 1000 = fist, −24…−21 quiver, −1 = plain
slot) at 0x4c, and equipped header (selected ability of the equipped slot)
at 0x4e. GemRB resets equipped slot 0xffff/−1 and lets `EquipBestWeapon`
decide (`:1139-1145`) — engine-side.

### Items — 20 B each (`Interface::ReadItem`, `Interface.cpp:3229`; size

comment `CREImporter.cpp:1125`)

| Off  | Size | Field                                                                   |
| ---- | ---- | ----------------------------------------------------------------------- |
| 0x00 | 8    | item ResRef                                                             |
| 0x08 | 2    | expiry days (0 = permanent)                                             |
| 0x0a | 2    | charge / usage 1                                                        |
| 0x0c | 2    | charge / usage 2 (gold: extra loot roll — engine-side)                  |
| 0x0e | 2    | charge / usage 3                                                        |
| 0x10 | 4    | flags: bit0 identified, bit1 unstealable, bit2 stolen, bit3 undroppable |

Slot indices may reference the same item entry more than once (GemRB reads
by index, `:1123-1133`) — the codec keeps indices and entries independent.

### Effects — 48 B (TotSCEFF=0) or 264 B (TotSCEFF=1), opaque in the codec

The codec stores each entry as exact bytes and exposes `decodeCreEffect`
as a typed view: V1 per `EFFImporter::GetEffectV1` (`EFFImporter.cpp:77`),
V2 per `GetEffectV20` (`:117`). V2 = 8 B signature echo + 152 B of fields
through `inventorySlot` = **160 B**, a **conditional** 32 B variable name
— present iff `isVariable || opcode == 187` (the fake variable opcode),
otherwise the 32 B are raw filler (`EFFImporter.cpp:169-173`) — then
caster level at 0xc0, first-apply at 0xc4, secondary type at 0xc8, and
60 B padding (`:174-183`). This is what makes the entry
264 B = 8 + 152 + 32 + 4 + 4 + 4 + 60; anything less (the oft-quoted
192/144) breaks the stride — measured stride 264 holds for all 3154 demo
CREs. The offsets are IESDP's EFF V2 _body_ table
(`_refs_/iesdp-master/file_formats/ie_formats/eff_v2.htm`, `#effv2_Body`)
minus its 8-byte file header: the table's `0x08` echo is the entry's
`0x00`, so `opcode` sits at `0x08`, `inventorySlot` at `0x9c` and the
variable name at `0xa0`. A standalone `.EFF` file is that body with the
header in front of it (272 B), which is why `Open` rewinds after sniffing
it (`:35`) and `GetEffect` skips it before `GetEffectV20` skips the echo
(`:72`, `:122`).
Every offset above is written by hand in [the effect-record
test](../../../tests/resources/cre-v1.eff-layout.test.js), V1's 17 fields and
V2's 40.

Engine-side only: the opcode ≥ 396 legacy fix (`:186-192`), save-flag
fixes, `ResolveRandomItem`/`SanitizeCharges` on items, gold loot roll.

## Live actor state at area load

`CREImporter.cpp:829–844` copies MC flags, XP value, XP, gold and the stored
state bitmask into BaseStats. Positive HP does not mean an actor is alive:
the demo's `DSTHIEF` has HP 5 and `STATE_DEAD` (0x800), used by six AR0602
hallway corpses. The live importer now preserves that state instead of dropping
it. The existing `InitStatsOnLoad` selects TWITCH, deactivates the actor and
sets REALLYDIED for dead actors; sleeping actors select SLEEP
(`Actor.cpp:6177–6210`). HP <= 0 with signed XP value < 0 additionally sets
the dead bit (`CREImporter.cpp:841–844`). These transformations belong to the
actor importer, preserving the decoder's byte-for-byte round-trip contract.

Synthetic tests pin dead/sleep poses and the signed sentinel; a real-disc test
checks all six DSTHIEF area actors before any world tick. The stored effect
blocks and the spellbook are imported, not just decoded: `importCreature`
appends every saved effect to the actor's own queue in file order with its
timing intact (`CREImporter.js:616–628`; upstream `CREImporter.cpp:915–923`),
and `readSpellbook` rebuilds the pages, then the known and memorized lists —
refusing a duplicate page and an out-of-range memorized index, and logging a
dangling entry (`CREImporter.js:63–123`, called at `:683`; upstream
`ReadSpellbook`, `CREImporter.cpp:1147`) — with `GetSpellMemorization` reading
`Number2` and then deliberately storing `Number` in both counts (`:739`,
`:755–756`), as the codec does. Both are pinned by
[the runtime suite](../../../../packages/engine/test/cre-runtime.test.js):
page stock, reverse known order and spent memorized flags (`:34`), effect order
and timing (`:92`), and a real creature's counts plus one restored effect
(`:185–189`).

The importer restores all 100 entries of the BG2 verbal string table into
the actor's `StrRefs`. The actor uses `-1` for the unset `0xffffffff` value.
The decoded record retains the original unsigned word for serialization.
Biography uses slot 74 alongside the speech slots used for dialogues and
feedback (`CREImporter.cpp:1339–1342`, `Actor.h:432`,
`plugins/GUIScript/GUIScript.cpp:6090–6105`).

## 5. Round-trip contract

`serializeCre(parseCre(x)) === x` byte-for-byte, with **one documented
exception**: a fixed-size string field whose bytes pad the value with spaces
before the NUL (`"None  \0\0"`, a memorized-spell resref `"06 \0…"`, a resref
that is a single space). `ReadResRef`/`ReadVariable` rtrim those bytes
(`DataStream.h:142`, `String.h:89–98`), so the decoded value cannot carry them
and re-encoding writes NULs where the file had 0x20 — which is what upstream's
`WriteResRef` does too, so the codec cannot be "fixed" without breaking the
reader's own law. The first shape is real: `GNOLLSU`'s General script at 0x260
is the bytes `None  \0\0` and re-serializes as `None\0\0\0\0`, the only two
bytes of that record that move ([shipped records
test](../../../tests/resources/cre-v1.demo-record.test.js)). Measured: 3 demo
records (`GNOLLSU`, `PPSHAD01`, `SEVPAT02`) and 2 stock BG2:EE records
(`GNOLLSU`, `PPSHAD01`) differ **only** by that rewrite; every other byte of
every other record matches.

Guarantees: every uninterpreted byte region (0x84 block, 0x243 byte, 0x276
bytes, script-name trailing bytes, effect filler) is kept verbatim; sections
re-flow in decoded layout order with recomputed offsets; edits (add spell, change
flags, …) are legitimate and re-serialize deterministically, and the rewrite is a
fixpoint (`serialize(parse(out)) === out`). The codec never applies engine
transforms, so a save→load→save loop in the engine layer stays stable only as
long as the engine layer is likewise pure — transforms belong to the actor/fx
code, not here.
