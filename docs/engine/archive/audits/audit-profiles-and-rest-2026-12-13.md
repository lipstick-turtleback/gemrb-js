# Profile and rest reference audit, 2026-12-13

Baseline 288a9e63. Documentation review only. No engine patch.

- ARE entity sizes and section 3.9 describe 196 bytes. The pointer actually includes a 32-byte label. GemRB seeks past it on read, reserves 0xE4 bytes, and pads both ends on write (AREImporter.cpp lines 1525–1526, 1692–1693, 2536–2555). The JS serializer already writes the full size. Correct both documentation entries.
- The rest section of the simulation chapter still references the retired simulation tree. Keep the time interface there. Put the conditional algorithm with rest encounters and describe the actual presentation service in Map.js.
- The default GemRB path uses one probability draw per attempt. IESDP and some NearInfinity field names suggest an hourly draw. Keep the disagreement explicit. The installed ARE records contain no executable test of the roll cadence.
- The port treats offset zero as absent while the upstream load path seeks to 32. Seventeen indexed BG:EE areas have zero offsets. A zero offset gives no evidence that bytes in the file header encode intentional encounters. Preserve this distinction when documenting malformed or absent records.
- The EE extension bytes deserve separate coverage. Twenty-two gated records across BG:EE and BG2:EE carry mask 0x0400. NearInfinity supplies a label, while both GemRB and GemRB.js ignore that tail during encounter resolution. Validating retail behavior requires an independent observation.

The feature comparison used the 91 enum entries in globals.h, keys from Interface.cpp, six unhardcoded profiles and the port's IWD:EE composition. Replaying all seven through parseIni and loadGemRBFeatures matched the derived 637 Boolean values. The IWD rest flag and SpawnIni vary independently. Evidence and reproduction steps belong in the maintained chapters.

## Follow-up probes

- PRST-1. Set CHAPTER to 0 and DREAM to 1, stub rand to count draws and invoke Game.textDream. One draw was consumed in JS even though the greater-than test fails. GemRB Game.cpp lines 1716–1741 tests the chapter first and consumes none. TextScreen still becomes drmtxt2 in both paths.
- PRST-2. An indexed BG:EE ARE scan found 17 zero offsets at byte 192. AREFormat.js returns a null rest header. GemRB's unconditional seek would instead start at file byte 32. The intended behavior on absent data needs review. Reading unrelated header bytes is not a recommended repair.
- PRST-3. Synthetic INI value 16777217 returned 16777217 in JS. Conversion to IEEE binary32 as in DataFileMgr.h lines 120–128 rounds it to 16777216. No gameplay impact established.
- PRST-4. The port tests table loadability in playRestDream. The C++ expression checks the size of the resource stream. Test with an empty file and a nonempty invalid table independently of the TextDream roll.
- PRST-5. A three-slot synthetic party with the middle actor dead ran pre-rest scripts for indices 2 and 0 in the port. C++ starts at index 1 and dereferences the filtered result. The ordinary JS recovery loop separately visited only index 0. No claim is made about a successful C++ result for a null actor.
- PRST-6. The partial-rest detox code uses a port-only fallback on a nonpositive rate. The four installed INTOXCON tables each supplied 25 rows at rate 12. Malformed or out-of-range data needs a documented failure policy.

The [party rest chapter](../../mechanics/world/party-rest.md) records each branch. The current [BCS chapter](../../mechanics/scripting/bcs-interpreter.md) previously contradicted its own first-linked rule in the historical action notes. The explicit RestPartyEx exception in ScriptTables.js is already covered by r2065. Headless checks covered the seven encounter examples, all living and three single-dead rosters, the healing sequence, the default chapter roll and INI numeric precision. No retail executable was run.
