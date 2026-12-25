# SPL spell resources

[Byte fixtures](../../../tests/resources/spl-format.test.js) · [Four-install archive census](../../../tests/resources/spl-format.census.test.js) · [BG2:EE archive test](../../../tests/resources/spl-format.bg2ee.test.js) · [Casting](../magic/spellcasting.md#script-casting-and-impact) · [Effect layout](../magic/effects.md#1-the-effect-record-the-universal-effect-struct)

Read the resource as a fixed header plus two independently addressed tables. An ability (extended header) selects a range of effect records. The spell also owns a casting feature block. Its effects run during preparation even when the chosen ability's payload will arrive later. The same effect index can occur in both blocks.

## Fixed header

All offsets below are hexadecimal **byte offsets from the start of the file**; the ability table in
§2 is the one exception, and it says so — its rows count from their own base `A`. Read unsigned
little-endian integers unless a consumer explicitly reinterprets them. R8 denotes an eight-byte resource reference. A strref is a 32-bit [talk table](talk-tables.md) reference. The resource name comes from the lookup key. GameData.cpp:179–204 rejects the empty name, checks the spell cache, opens the stream and sets the name before decoding. The importer needs that name for target corrections and source attribution.

| Offset         |      Width | GemRB field or operation                                           |
| -------------- | ---------: | ------------------------------------------------------------------ |
| 00             |          8 | ASCII SPL V1 followed by two spaces, or SPL V2.0                   |
| 08, 0c         |     4 each | Generic and identified name strrefs                                |
| 10             |         R8 | Completion sound                                                   |
| 18             |          4 | Flags, normalized below                                            |
| 1c, 1e, 20, 22 |     2 each | Spell type, exclusion school, priest type, casting graphics index  |
| 24, 25, 27     |    1, 2, 1 | Unknown byte, primary type, secondary type                         |
| 28, 2c, 30     |     4 each | Three preserved positions, first two supply V1 simplified duration |
| 34, 38         |       4, 2 | Spell level and unknown word                                       |
| 3a             |         R8 | Spellbook icon                                                     |
| 42, 44, 48, 4c | 2, 4, 4, 4 | Unknown values in this reader                                      |
| 50, 54         |     4 each | Generic and identified description strrefs                         |
| 58, 5c, 60     |     4 each | Unknown values in this reader                                      |
| 64, 68         |       4, 2 | Absolute ability table offset A and count N                        |
| 6a             |          4 | Absolute effect table offset E                                     |
| 6e, 70         |     2 each | First casting effect index and casting count                       |
| 72, 73, 74     |   1, 1, 14 | V2 only, time per level, constant and opaque tail                  |

The [byte fixtures](../../../tests/resources/spl-format.test.js) write one distinct value at each exposed offset of this table and read it back through parseSpl, so a shifted field fails even when the total length still adds up. The three preserved-but-unexposed positions are pinned only by the offsets of the fields that follow them.

V1 occupies 114 bytes, V2 occupies 130. In V2 move the two flag bits by computing (flags OR ((flags >> 8) AND 0xc0)) AND 0xffff3fff. For V1 with flag 0x40 read the low bytes at 0x28 and 0x2c as time per level and constant. Otherwise both V1 values are zero. With SPELLBOOKICONHACK and a nonempty icon, replace the last character with lowercase c. The icon hack is SPLImporter.cpp:109–113; the V2 tail, the flag move and both V1 duration paths are :131–149.

The casting graphics index selects a cgtable.2da row. Columns 0, 1 and 2 provide glow resource, signed sound number and hit resource. Star resources become empty. A casting-graphics index past the table returns −1 before either flag is read; the byte fixtures' three-row table and index 3 pin that boundary. With both CASTING_SOUNDS flags off or only the first on, use the number directly. With both on OR it with 0x100. With only CASTING_SOUNDS2 on return −1 (SPLImporter.cpp:17–62). Port deviation (NOCASTSOUND-1): a star in column 1 is −1, no sound; upstream reads it as sound 0 and asks for CHA_MM00, which BG2:EE does not have.

## Ability table and feature ranges

Read ability i at A + 40 × i for 0 ≤ i < N. Preserve physical order. Widths here refer to GemRB's reader, including its four-byte casting time. The table need not immediately follow the fixed header.

| Relative offset |  Width | Meaning                                            |
| --------------- | -----: | -------------------------------------------------- |
| 00, 01, 02, 03  | 1 each | Form, PST hostility flags, location, unknown       |
| 04              |     R8 | Memorized icon                                     |
| 0c, 0d          | 1 each | Ability target and target count                    |
| 0e, 10          | 2 each | Range and required caster level                    |
| 12              |      4 | Casting time, later interpreted as signed          |
| 16, 18, 1a, 1c  | 2 each | Dice sides, dice count, damage bonus and type      |
| 1e, 20          | 2 each | Effect count and first effect index, in this order |
| 22, 24, 26      | 2 each | Charges, depletion mode and projectile number      |

1. For ability target 1 only, look up splspec.2da by resref. Flag 64 changes the target to 3 (dead), else 32 changes it to 4 (area). A zero target count becomes one. GemRB's missing table path returns 0 on first failure and −1 on subsequent calls, which satisfies the dead-target bit. An absent row in a loaded table returns 0 (GameData.cpp:717–747).
2. Normalize projectile number once. Raw 0 and 1 map to index 0. Otherwise subtract 1. In GemRB.js parseSpl retains the raw word and importSpell decrements it.
3. For each range, read count records at E + 48 × (first + j), j starting at zero. The casting pair in the fixed header puts first before count. The ability pair reverses them. Check each range against the buffer length using wide arithmetic before reading. An index is never a byte offset.
4. Instantiate independent effects for each reference, including overlaps. Stamp SourceType 2, SourceRef equal to the spell resref and both type fields from the spell. For the casting block only, change effect target PRESET (2) to SELF (1) during import. This conversion is unconditional across profiles despite the PST rationale. Keep the ability target separate from the effect target (SPLImporter.cpp:151–169,221–230).

The port rejects truncated ability or effect ranges. The signature is compared as the eight raw bytes GemRB compares (`strncmp(Signature, "SPL V1  ", 8)`, `SPLImporter.cpp:76–79`), so a tab or any other padding is a bad signature; and the minimum length is the version's own header — 114 for V1, 130 for V2, whose 16-byte simplified-duration tail is read at `:134–136` — so a shortened V2 header is `BinaryFormatError: truncated header` rather than a seek inside the field reads (SPL-1, fixed 2026-12-14). `SPL V3` is still refused by name as a marked port addition, since upstream knows only the two signatures. Native recovery from a truncated stream is unverified.

## Selecting an ability

For ordinary spells scan forward starting with header zero. Stop before the first **next** requirement strictly greater than the supplied level. Header zero remains eligible even when its own requirement is higher. Equal requirements can advance through several headers. Never sort or deduplicate the list. An unsorted suffix can be unreachable until an earlier, higher boundary is crossed (Spell.cpp:62–75).

```js
function select(required, level, simplified = false) {
  if (level < 0 || !required.length) return -1;
  if (simplified) return level;
  let i = 0;
  while (i + 1 < required.length && required[i + 1] <= level) i++;
  return i;
}
console.assert(select([], 2) === -1);
console.assert(select([5], 1) === 0);
console.assert(select([1, 3, 5, 7, 9], 6) === 2);
console.assert(select([1, 5, 5, 9], 5) === 2);
console.assert(select([1, 9, 3], 8) === 0);
console.assert(select([1], 17, true) === 17);
```

With simplified duration (flag 0x40) the returned number is a duration input. GetExtHeader maps it to physical ability zero. A negative block passed directly to GetEffectBlock selects casting features. Keep the no-ability error separate from that intentional request. GetExtHeader returns no header for an out-of-range physical index. The JS scripted cast clears SpellResRef, sets SpellHeader to −1, restores READY for actors and returns −1 on a missing header. The native cast path immediately dereferences it (Spell.h:136–149, Scriptable.cpp:1346–1361).

GetCastingDistance independently selects using the actor's current caster level for the spell type, floored at 1. Non-actors use 1 here. A missing header returns zero. Dead-target abilities return 0x7fffffff. Otherwise take the smaller of the selected range and sender visual range. An explicitly supplied casting level can therefore select a different payload from the one used for range (Spell.cpp:330–354).

## Archive observations

The [scan](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-spell-loading-2026-12-13.md) uses indexed V1 resources and counts references before target normalization. Multi means more than one ability. First > 1 counts spells whose first requirement exceeds 1. Zero count refers to the ability target count byte.

| Installation | Spells | Abilities | Multi | First > 1 | Zero count | Casting references | Ability references |
| ------------ | -----: | --------: | ----: | --------: | ---------: | -----------------: | -----------------: |
| BG2 demo     |    965 |      2703 |   187 |         2 |       2701 |                 24 |              17955 |
| BG:EE        |   1206 |      3537 |   235 |         5 |       3535 |                 33 |              26144 |
| BG2:EE       |   1648 |      4184 |   263 |         1 |       4183 |                 50 |              31481 |
| IWD:EE       |   1225 |      6252 |   285 |         0 |       6252 |                 45 |              56479 |

Every casting reference in all four installations used SELF (24, 33, 50 and 45 of them). IWD:EE had 99 ability references with target zero. The other three had none. BG2:EE OHBWI302 index 0 and OHBWI304 index 1 occur in both casting and ability ranges. Thus 31481 + 50 references address 31529 distinct records, consistent with the [saving throw census](../combat/saving-throws.md#tests).

No sampled requirement exceeded 255. No list was empty, descending or tied, and none used the simplified flag. All four installations gave SPWI112 requirements [1,3,5,7,9] and SPWI304 [1,6,7,8,9,10]. BG2:EE SPWI999 starts at 5.

### Field width disagreement

GemRB Spell.h:68–69 and SPLImporter.cpp:196–197 read a 16-bit level and 32-bit casting time. IESDP _data/file_formats/spl_v1/extended_header.yml:76–96 distinguishes standard low-byte level use from explicit casting levels and labels +0x14 times per day. NearInfinity src/org/infinity/resource/spl/Ability.java:94–95 reads a word at +0x12 for speed and labels the next word unused. WeiDU src/tph/include/g_macros.tpa:178–192, the ADD_SPELL_EFFECT macro, confirms ability stride, count, index and effect spacing but does not choose a timer interpretation.

Three IWD:EE abilities had a nonzero upper word. These are calculated delays for a hypothetical actor with no modifiers using the [casting time contract](../magic/casting-time.md): Clamp(CastingTime, 0, 10) × round_size / 10. round_size is 15 ticks per second times gametime.2da's ROUND_SECONDS (Interface.h:101, Interface.cpp:905), so it is 90 on BG2:EE and BG:EE but 105 under the IWD profile, which ships 7-second rounds (unhardcoded/iwd/gametime.2da). The fixture uses the observed words with a controlled clock; retail execution was not measured.

| Ability 0 | Low word | High word | Signed dword | GemRB ticks (105) | Low-word-only ticks (105) |
| --------- | -------: | --------: | -----------: | ----------------: | ------------------------: |
| GASP      |        4 |        10 |       655364 |               105 |                        42 |
| HOLDFST   |        0 |     65535 |       −65536 |                 0 |                         0 |
| TALONGF   |        1 |         4 |       262145 |               105 |                        10 |
