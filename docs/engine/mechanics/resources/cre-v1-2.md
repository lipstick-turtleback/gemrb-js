# CRE V1.2 (PST creature files)

[Executable tests](../../../tests/resources/cre-v1-2.test.js) · [CRE V1.0](cre-v1.md) · [CRE V2.2](cre-v2-2.md) · [Specification](../index.md)

Ground truth: GemRB `plugins/CREImporter/CREImporter.cpp`. The reader is `GetActorPST`
(`:934–1086`). The writer is `PutActorPST` (`:2314–2359`) plus `PutHeader`'s `V1_2` branches
(`:2039–2044`, `:2122–2126`, `:2263–2265`). Offsets were cross-checked against IESDP
(`_refs_/iesdp-master/file_formats/ie_formats/cre_v1.2.htm`) and NearInfinity
(`src/org/infinity/resource/cre/CreResource.java`). The port reads and writes it in
`packages/engine/src/plugins/CREImporter/CREImporter.js` (`parseCre`, `serializeCre`,
`importCreature`, `exportCreature`).

## 1. Layout

V1.2 shares every byte with [V1.0](cre-v1.md) up to the end of the five script resrefs at
**0x270**, but three of those bytes mean something else:

| offset | V1.0 (BG)                      | V1.2 (PST)                                           |
| ------ | ------------------------------ | ---------------------------------------------------- |
| 0x2c   | 7 colour bytes → `IE_COLORS+i` | 7 colour bytes kept aside as `pstBG1colors` (`:850`) |
| 0x64   | `IE_DETECTILLUSIONS`           | `IE_FREESLOTS`, unspent proficiency points (`:970`)  |
| 0x244  | kit dword, words swapped       | kit dword as stored (`:1007`)                        |

From 0x270 on, PST has its own block, then the same tail as BG, 0xa4 bytes later:

| offset | field                                                                  |
| ------ | ---------------------------------------------------------------------- |
| 0x270  | 36 bytes kept for the writer (`pstDwords`)                             |
| 0x294  | overlay offset, overlay size                                           |
| 0x29c  | `IE_XP_MAGE`, `IE_XP_THIEF`                                            |
| 0x2a4  | `IE_INTERNAL_0…9`, words                                               |
| 0x2b8  | death counters: good, law, lady, murder (signed bytes)                 |
| 0x2bc  | 32-byte kill variable → `KillVar` through `MakeVariable` (`:1069`)     |
| 0x2dc  | `IE_DIALOGRANGE`, personal space, unknown, `IE_COLORCOUNT`             |
| 0x2e0  | `AppearanceFlags`                                                      |
| 0x2e4  | 7 colour words → `IE_COLORS+i`, keeping `IE_COLORCOUNT` (`:1037–1046`) |
| 0x2f2  | 10 palette bytes, 16 unknown, two words, 1 unknown                     |
| 0x311  | `IE_SPECIES`, `IE_TEAM`, `IE_FACTION`                                  |
| 0x314  | EA, general, race, class, specific, sex, 5 special, alignment, ids     |
| 0x324  | script name (32 bytes)                                                 |
| 0x344  | section table (11 dwords)                                              |
| 0x370  | dialog resref                                                          |
| 0x378  | end of the fixed header                                                |

The item table holds **46** slots plus the equipped slot and header (`:892–894`). PST's dialog
range is read after the voodoo constants are set (`:827–828`), so it replaces them.

## 2. Writing

`GetStoredFileSize` gives V1.2 a 0x378 header, 46 slots and V1 effects unless the actor has
locals (`:1841–1844`, `:1928–1930`). `PutHeader` writes the kept colour bytes back, the free-slot
count in the first skill byte, and the kit unswapped. `PutActorPST` writes the overlay size as
the fresh writer's member, so 0, and writes the seventh colour word as 0, because
`IE_COLORCOUNT` shares `IE_HAIR_COLOR`'s stat (`:2334–2337`). `PutSpellPages` skips the wisdom
bonus for V1.2, as for V1.1 (`:2468`). A dialog is written as `NONE` only for V1.0.

## 3. PST:EE's `CRE V1.1` — port deviation

PST:EE ships 1,089 creatures as `CRE V1.0` and four as `CRE V1.1`: `3PLANEA`, `ARMOIRE`, `SPLINT`
and `THORNCO`. Three of them are placed in AR0601, AR0603 and AR0605. GemRB refuses the signature
(`CREImporter.cpp:452–474`), so those creatures would never appear. Each file has V1.2's 888-byte
header, with its section table at 0x344, and an 80-byte item table: 38 slots plus the equipped
words. NearInfinity reads it the same way, with V1.2's header (`CreResource.java:568`, `:759`,
`:1643`) and the 38-slot table PST:EE's own V1.0 creatures use (`:1972` vs `:2005`).

The port follows NearInfinity, as `Port deviation (owner directive 2026-12-14, AGENTS.md rule 25)`.
A `CRE V1.1` is read with the V1.2 header and 38 slots, with a warning naming the file. The actor
is `CREVersion.V1_2`, and it is written back as `CRE V1.1` with 38 slots, the form it came in. Its
kit dword follows V1.2's unswapped rule; PST has no kits, so the value is never consulted. Found
issue EE-RES-1; [census audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ee-resource-census-2026-12-14.md).
