# Script variables and quest state

[Executable tests](../../../tests/scripting/variables.test.js) · [GAM record fixture](../../../tests/persistence/save-files.variables.test.js) · [Signed min/max](../../../tests/scripting/variables.maxmin.test.js) · [Word examples](../../../tests/scripting/variables.words.test.js)

[Specification](../index.md) · [Script compiler](bcs-interpreter.md) · [Dispatch](action-queue.md) · [Timers](script-timers.md) · [Save files](../persistence/save-files.md)

To reproduce a quest flag, keep three facts separate. **Where does the instruction address the value? Does the key exist? How does this instruction interpret its bits?** A missing key in a loaded area compares equal to zero. An unavailable area fails the same comparison. A stored zero also compares equal to zero but can satisfy a presence test. No read in these examples should create a key.

## From script text to a storage address

GemRB `core/GameScript/GameScript.h:89`, `core/GameScript/GSUtils.h:21,108,119`, `core/GameScript/ParseText.cpp:162–168,262–322,340–346,395–450`, `core/GameScript/GSUtils.cpp:1753–1860`.

For example, the source statement `SetGlobal("DoorOpen","AR1234",1)` writes a **map** variable. The instruction name alone cannot identify the store.

1. Select the [registered handler and flags](registrations.md). A source pair supplies name first, context second. The GemRB text compiler reserves six asterisks before the name for each merged pair, copies the lowercased name up to a total of 40 bytes including that prefix, then overwrites up to six prefix bytes with lowercased context. The example produces `ar1234dooropen` in string slot zero and 1 in integer slot zero. A context of AB leaves `ab****`. A context of AR123456 contributes only `ar1234`. Check the expected adjacent string argument in the prototype. The action parser can leave a final unpaired string separate. A compiled BCS already carries the result.
2. At dispatch, first check whether the handler supplies a separate nonempty context. If so, use that ResRef (up to eight bytes) and the original name. No prefix or colon is removed. An explicit GLOBAL plus the name `localsX` addresses a global literally named localsX.
3. Otherwise take the first six bytes of the string parameter as the context. Start the key at offset six, advancing exactly one additional byte if that byte is a colon. Thus `LOCALS:a` and `localsA` alias. `locals::a` addresses the key `:a`. The colon is optional in this position only. The C++ parameter buffer has capacity 64. Use bounded reads even for short input. The [port resolver](../../../../packages/engine/src/core/GameScript/GSUtils.js) slices a short string into its available prefix and an empty key.
4. Retain up to 32 bytes of key after the split. Compare case-insensitively. A 32-byte name and the same prefix followed by another byte alias. Preserve embedded whitespace at this step. The GAM exporter has an additional conversion below. Examples use single-byte ASCII keys. The port slices JavaScript strings by UTF-16 code unit. Equality of those two operations for multibyte names is unverified.

### Resolve the owner

Use the sender at execution, including a recipient selected by [ActionOverride](action-queue.md). Resolve each operand separately. Game and map are themselves scriptables. Their own LOCALS can therefore alias GLOBAL and MYAREA respectively.

| Context                | Store                                     | Lifetime and failure                                                                                                         |
| ---------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| MYAREA                 | Current area of sender, locals            | Resolve at each call. C++ assumes an area. The port treats a missing area as invalid.                                        |
| LOCALS                 | Sender's locals                           | Two actors in one map have independent stores. All script slots of one actor share it.                                       |
| KAPUTZ with HAS_KAPUTZ | Game kill variable map                    | Distinct from ordinary globals. With feature off continue to named lookup.                                                   |
| GLOBAL                 | Game locals                               | Shared across maps and party changes.                                                                                        |
| Remaining context      | Loaded map whose script reference matches | Search from last loaded slot to first. Failure gives index −1 and no map. No resource load, area creation or deferred write. |

See `core/Game.cpp:665–683` and `core/GameScript/GameScript.cpp:1734–1741` — the `1734–1741` span is a slice: the two flag tests at the head of `InitializeIEScript`. Both HAS_KAPUTZ and NO_NEW_VARIABLES are off in the [seven target configurations](../runtime/game-features.md). These switches remain independent for other configurations.

### Distinguish invalid scope, absence and zero

Use a case-insensitive map of unsigned 32-bit words plus an insertion-order list (`includes/ie_types.h:103–190`). The underlying map also has an indexing operation that creates missing entries. Use find for script reads.

| Before read         | Returned word | Valid | Key present | Global equal zero | Write 7 with NO_NEW_VARIABLES |
| ------------------- | ------------: | ----- | ----------- | ----------------- | ----------------------------- |
| Unloaded map        |             0 | no    | no          | false             | ignored                       |
| Loaded, key absent  |             0 | yes   | no          | true              | ignored                       |
| Loaded, stored zero |             0 | yes   | yes         | true              | replaces with 7               |
| Loaded, stored 9    |             9 | yes   | yes         | false             | replaces with 7               |

- CheckVariable returns zero on invalid scope and clears the optional validity flag. A successful read leaves the supplied flag alone. Initialize it to true before a fresh comparison. In GemRB.js null represents invalidity. A caller ignoring validity uses zero for arithmetic. A negated trigger inverts the resulting predicate afterwards.
- SetVariable on an invalid scope has no effect, with a warning under variable debugging. On a valid scope update existing entries in place. If absent and creation is allowed, append to order and store the word even when zero. Assigning zero never deletes an entry. Raw Create appends unconditionally even for an existing key. CreateIfNew and normal script writes avoid duplicate order entries.
- VariableExists is a distinct, literal-name, cross-store search (`core/GameScript/GSUtils.cpp:1863–1887`). See [GlobalTimerStarted](script-timers.md#variables-that-store-deadlines). A zero in another store can satisfy this test even when the addressed deadline is absent.
- SetPointVariable stores the low 16 bits of x and the low 16 bits of y shifted left 16. CheckPointVariable extracts two unsigned halves into int coordinates (`core/Region.h:60–61`). The point (−1, 65538) becomes 0x0002ffff and reads back as (65535, 2). An invalid address yields (0, 0) with validity false if requested.

## Handler contracts

Use [action registrations](registrations/actions.md) and [trigger registrations](registrations/triggers.md) to establish availability. Shared GemRB functions also serve other games. A function listed here can be absent from every sampled base IDS. Use [queue rules](action-queue.md) for insertion, instant flags and release. These scalar operations introduce no travel, wait or repeated processing. Reads and writes occur when the handler executes. An earlier queued action might still be pending at the next condition, as in the [dialogue replay](dialog.md#7-replaying-a-script-interruption).

Let A and B be the addresses from string slots zero and one. Use packed addresses unless specified. Let a and b denote their pre-operation words. Let n and mode be integer slots zero and one. Store results modulo 2³². Interpret a signed word as its unsigned value minus 2³² when bit 31 is set.

### Assignment and arithmetic

GemRB `core/GameScript/Actions.cpp:103–125,3403–3456,3527–3541,3577–3593` and `core/GameScript/GameScript.cpp:735–742,762–764,960–962,1016`.

| Handler or alias                           | Operation in order                                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| SetGlobal, GlobalSet                       | A ← n                                                                                                                         |
| SG                                         | Write n to literal string zero in GLOBAL                                                                                      |
| IncrementGlobal                            | A ← a + n                                                                                                                     |
| AddGlobals                                 | Read both literal names in GLOBAL, write their sum to the first                                                               |
| GlobalSetGlobal                            | **B ← a**. An invalid source reads as zero and can clear a valid destination.                                                 |
| GlobalAddGlobal, GlobalSubGlobal           | A ← a + b or A ← a − b                                                                                                        |
| IncrementGlobalOnce, IncrementGlobalOnceEx | If a is nonzero return. Otherwise write 1 to A, **then read B**, add n and write B. The Ex registration lacks the merge flag. |
| GlobalMax, GlobalMin                       | Compare signed a with n. Max rewrites a if a > n. Min rewrites a if a < n. Otherwise skip the write. Neither assigns n.       |
| GlobalMaxGlobal, GlobalMinGlobal           | Compare unsigned words. Max copies b to A only for a < b. Min copies b only for a > b.                                        |

The once operation has no transaction or rollback. For A = B initially zero and n = 2, the first invocation gives 3 and the second leaves 3. If A is an unavailable map and B a valid counter, repeated invocations can each increment B. If A is writable and B unavailable, the latch still becomes 1. The source converts B to int before addition, so signed overflow in that intermediate has no portable C++ guarantee. The port wraps at storage.

The scalar bound checks can create a **present zero** when an absent key compares greater than −1 for GlobalMax or less than 1 for GlobalMin. The port compares the same signed way, so the redundant write lands in the same branch ([fixture](../../../tests/scripting/variables.maxmin.test.js)).

For SetGlobalRandom and its Plus alias, nonzero integer slot two selects a dice roll with count n, sides mode and bonus slot two. Otherwise use the shared script random value modulo (mode − n + 1), then add n. A nonpositive span gives zero. Supply the handler's resref1 context to the resolver. See [random draws](../runtime/random-draws.md#script-visible-randomness) for shared state and StuffGlobalRandom, and [script timers](script-timers.md) for deadline arithmetic.

### Boolean, mask and shift operations

GemRB `core/GameScript/Actions.cpp:3458–3525,3543–3575,3595–3616,3765–3778`, `core/GameScript/GSUtils.cpp:139–142` and `includes/globals.h:219–249`. Each action below writes A.

| Handler                                            | Result                                                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| GlobalAndGlobal, GlobalOrGlobal                    | Return integer 0 or 1 for logical AND or OR of nonzero operands. Both variables are read before combining. |
| GlobalBAndGlobal, GlobalBOrGlobal, GlobalXorGlobal | Bitwise AND, OR or XOR of a and b                                                                          |
| GlobalBAnd, GlobalBOr (BitSet), GlobalXor          | Bitwise AND, OR or XOR of a and n                                                                          |
| BitClear                                           | a AND complement(n)                                                                                        |
| GlobalShL, GlobalShR                               | Unsigned left or logical right shift by unsigned32(n). Count above 31 produces zero.                       |
| GlobalShLGlobal, GlobalShRGlobal                   | Same shifts with b as the count                                                                            |
| BitGlobal, GlobalBitGlobal                         | Apply the mode below with operand n or b respectively. Both read mode from integer slot **one**.           |

Mode 0 replaces, 1 intersects, 2 unions, 3 toggles and 4 clears the operand bits. GemRB calls mode 4 NAND, implementing a AND complement(operand). Modes 0 and 4 are GemRB extensions. An unknown mode leaves a unchanged. The helper's failure return is ignored, so the action still writes. With a = 10 and operand 12 the results for modes 0 through 5 are 12, 8, 14, 6, 2 and 10.

### Classic IWD mode placement

A compiler and an interpreter can agree on the two names but disagree about the mode. IESDP `_data/actions/248-iwd1.yml` and `scripting/triggers/totltriggers.htm:430–434` give GlobalBitGlobal four strings and **one** integer. NearInfinity `resource/bcs/ScriptInfo.java:173–176,345–360` and WeiDU `src/bcs.ml:668–672,702–706` describe two combined pairs with colon separators. For six-byte scopes GemRB reads either spelling. Those packing tables alone cannot settle which integer the game uses.

GemRB `core/GameScript/ParseText.cpp:194–205,366–378` assigns the first integer to int0. The untouched int1 defaults to zero (`core/GameScript/GameScript.h:150,191`). Both GlobalBitGlobal handlers consume **int1**. Preserve both fields on [BCS input](bcs-interpreter.md) even when a text signature only exposes one.

Reproduce with a synthetic classic IWD signature and `GlobalBitGlobal("a","GLOBAL","b","LOCALS",3)`. Start GLOBAL a at 10 and LOCALS b at 0. The port text compiler emits globala and localsb with integers (3, 0). The trigger returns false without writing, then the action replaces a with 0. Reset a to 10 and change the decoded integers to (3, 3). The trigger now returns true and the action leaves 10 after XOR. This distinction follows the GemRB handlers. Original IWD execution remains unverified.

### Conditions and side effects

GemRB `core/GameScript/Triggers.cpp:507–622,666–777,3753–3764,4881–4886` and `core/GameScript/GameScript.cpp:153–174`. Except where noted, each predicate fails if a required address is invalid. No second read is needed after a failed first address.

| Predicate                               | Test                                                                                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Global, GlobalGT, GlobalLT              | Signed a equals, exceeds or falls below n                                                                                                                      |
| G, GGT, GLT                             | Same comparisons with literal name in GLOBAL                                                                                                                   |
| GlobalGTGlobal, GlobalLTGlobal          | Signed comparison of packed a and b                                                                                                                            |
| GlobalsEqual, GlobalsGT, GlobalsLT      | Unsigned comparison of two literal GLOBAL names                                                                                                                |
| LocalsEqual, LocalsGT, LocalsLT         | Unsigned comparison of two literal LOCALS names                                                                                                                |
| GlobalEqualsGlobal                      | Registered with merged strings but points to GlobalsEqual. The handler uses both supplied strings literally in GLOBAL, including any prefixes already present. |
| BitCheck (GlobalBAnd), BitCheckExact    | Test (a AND n) against nonzero or equality to unsigned32(n) respectively                                                                                       |
| GlobalBAndGlobal, GlobalBAndGlobalExact | Same pair of tests with mask b. An exact zero mask succeeds for any valid a.                                                                                   |
| GlobalOrGlobal, GlobalAndGlobal         | OR succeeds immediately on valid nonzero a. AND fails immediately on zero a. Otherwise require valid nonzero b.                                                |
| BitGlobal, GlobalBitGlobal              | Apply the action's mode to a temporary copy and test for nonzero. No write, even on an unknown mode.                                                           |
| Xor                                     | True if the bitwise XOR of a and n is nonzero                                                                                                                  |

Three trigger handlers modify state during evaluation. TriggerSetGlobal writes n to A and returns true. Its registration comment calls it `iwd2, but never used` (`GameScript.cpp:465`). This documents the GemRB implementation only. StuffGlobalRandom writes the shared random result and returns true. Switch reads with string one as explicit context, sets the sender's weightsAsCases to the low byte, then returns false. Port deviation (owner directive, SWITCH-1): `Switch` returns true here, and case 0 counts as a case. Both shipped uses end their condition with it, so upstream never runs them: `CUTSKIP2.BCS`, and `OH4101.BCS` with 2000 experience for each party member. Negation changes the logical result after these side effects.

## Reproducible word examples

This JavaScript fragment uses the standard unsigned conversion and explicitly handles shift counts before invoking JavaScript shifts. Run with Node or reproduce the comparisons using native fixed-width types.

```js
function shift(word, count, left) {
  count = count >>> 0;
  if (count > 31) return 0;
  return left ? (word << count) >>> 0 : word >>> count;
}

const top = 0xffffffff;
const cases = [
  [(top + 1) >>> 0, 0],
  [(top | 0) < 1, true], // GlobalLTGlobal
  [top < 1, false], // GlobalsLT
  [shift(0x80000000, 0, false), 0x80000000],
  [shift(0x80000000, 31, false), 1],
  [shift(1, 31, true), 0x80000000],
  [shift(1, 32, true), 0],
  [shift(1, -1, false), 0],
  [(10 & ~12) >>> 0, 2],
];
for (const [actual, expected] of cases) {
  if (actual !== expected) throw Error("word mismatch");
}
```

## Crossing a save boundary

### Game and map records

GemRB `plugins/GAMImporter/GAMImporter.cpp:202–240,727–763`, `plugins/AREImporter/AREImporter.cpp:1582–1594,2328–2338`, `core/Streams/DataStream.h:36–37,142–147` and `includes/ie_types.h:198–211`.

GAM global and kill-variable sections and ARE map variables use the same **84-byte** scalar record. Locate the section via the appropriate version's offset and count. Verify offset ≤ file length and count ≤ floor((length − offset) / 84) before iterating. Offsets below are relative to one row. The importer skips fields that may have other meanings to editors.

| Offset | Bytes | Read                        | GemRB output          |
| -----: | ----: | --------------------------- | --------------------- |
|   0x00 |    32 | Right-trimmed variable name | Uppercase fixed field |
|   0x20 |     8 | Skip                        | Zero                  |
|   0x28 |     4 | Unsigned little-endian word | Current value         |
|   0x2c |    40 | Skip                        | Zero                  |

A zero count requests initial values for GLOBAL, the map's reference or enabled KAPUTZ respectively. Read rows in order and assign through the creating indexer. A repeated key updates its original position. When new variables are allowed, create CHAPTER with 0xffffffff only if missing. The first increment by one wraps to zero. A zero value and a missing record therefore behave differently on reload.

Write using the order list and the current value for each key. The GAM global writer first removes whitespace from up to 32 source bytes via MakeVariable. It restores a space for the special PST dictionary key in GAMImporter.cpp:749–753. ARE and kill-variable output skip that conversion. For example, two distinct global keys `A B` then `AB` with values 3 then 4 serialize as two AB rows. Reading both rows assigns 4 to a single key. This collision is derived from GemRB source. The port writer runs the same whitespace-stripping conversion before the uppercase field, and KAPUTZ names skip both the strip and the anomaly ([fixture](../../../tests/persistence/save-files.names.test.js)).

**Binary fixture.** Take five keys KEY0 through KEY4 with words 0, 1, 0x7fffffff, 0x80000000 and 0xffffffff. Write a GAMEV2.0 with those globals. Read the section pointer at 0x38 and count 5 at 0x3c. Expect 420 bytes at the pointer. Relative bytes 292 through 295 hold 00 00 00 80 for KEY3. The same five ARE variables in order give an identical 420-byte block. Compare the entire block, including zero padding. An advertised fifth row with only 419 available
bytes fails the bounds check. The [GAM record fixture](../../../tests/persistence/save-files.variables.test.js)
writes exactly this five-key block and reads it back.

### Actor locals

GemRB `plugins/CREImporter/CREImporter.cpp:33,1904–1936,2541–2582,2721–2722,2774–2783`, `plugins/EFFImporter/EFFImporter.cpp:128–174`, `plugins/FXOpcodes/FXOpcodes.cpp:5538–5546`.

Save actor locals as long effect records. Count existing variable effects (opcode 187). When locals are nonempty the sizing code asserts that there are at least as many locals as variable effects and subtracts that count from the number of new records. A dead actor can have an unexecuted effect and no corresponding local. Either existing variable effects or new records require the 264-byte format. Emit saved effects first, then iterate actor locals. Skip synthesis only when an existing effect matches **opcode, value and name**. The sizing pass uses a count while emission checks identity. A stale effect with the same key and different value can violate the sizing assumption. Keep that case in round-trip tests.

For a new synthetic record start with 264 zero bytes and write these fields relative to the beginning of the embedded CRE effect, including its initial eight unused bytes.

| Offset | Encoding          | Meaning                               |
| -----: | ----------------- | ------------------------------------- |
|   0x08 | u32 little-endian | 187                                   |
|   0x14 | u32 little-endian | Parameter1, the stored word           |
|   0x1c | u32 little-endian | Timing 1, needed by HoW               |
|   0x40 | u32 little-endian | 1, setting IsVariable in the low word |
|   0xa0 | 32 bytes          | Uppercase variable name               |

For the same five keys on a creature with one saved non-variable long effect, expect six records. Identify synthesized records by name because native map iteration need not follow insertion order. The record for KEY4 contains bb 00 00 00 at 0x08, ff ff ff ff at 0x14 and 4b 45 59 34 followed by 28 zeros at 0xa0. With the marker cleared and opcode unchanged the decoder still recovers KEY4.

Read the variable field when IsVariable is set **or** the opcode equals 187. Applying the variable effect assigns Parameter1 to the target’s local map and returns FX_NOT_APPLIED. Distinguish parsing the record from executing it. An actor yet to process the effect can lack the value. Compare [CRE writer tests](../../../../packages/engine/test/cre-write.test.js) and [decoder tests](../../../../packages/engine/test/cre-decode.test.js). The port writer shown there accepts V1.0 and V1.1. A fixture with short effects and no locals does not establish classic retail behavior with locals.

### A creature's own variables across saves

Port deviation (owner directive 2026-12-23, LOCALS-1). A variable effect is spent once it has run
(timing 11), but `Effect::Persistent` still keeps it (`Effect.cpp:152–158`). `PutEffects` writes it
with the spent timing, and the next load refuses to apply it (`EffectQueue.cpp:1129`). A creature
that was stored twice before its map removed spent effects (`Map.cpp:501,570`) lost all its variables.
The port does not write a spent variable effect. It writes the creature's own variable instead, so
a changed value also wins. A spent record in an older save is made active again on load.

Cross-check IESDP `_opcodes/op187.html` and `op187-bg1.html`, NearInfinity `resource/effects/Opcode187.java:19–37` and `resource/Effect2.java:137,168–181`. The external EFF has an additional file header. Never transfer its absolute offset directly into the embedded record. NearInfinity also identifies a different PST meaning for 187. Use the profile's effect registry before dispatch.

## Profile evidence and disagreements

IESDP `appendices/variables.htm`, `_data/actions/30.yml`, `109.yml`, `109-bgee.yml` and `scripting/triggers/{bg1,bg2,totl,bgee}triggers.htm` describe source arguments and comparisons. NearInfinity `resource/bcs/ScriptInfo.java:51–56,166–175,345–360` and WeiDU `src/bcs.ml:632–709` agree on combining name and area for Global (0x400f), GlobalGT (0x4034), GlobalLT (0x4035), SetGlobal (30) and IncrementGlobal (109). WeiDU uses a colon for classic IWD BitGlobal and two colon-separated pairs for GlobalBitGlobal. Its EE rule distinguishes the two spellings of opcode 446 when combining arguments. Check the [winning registration](registrations.md) for runtime flags.

Classic IESDP excludes LOCALS for IncrementGlobal. The EE entry omits this qualification. GemRB allows a local increment. The following counts are static occurrences from the [archive scan and handler replay](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-script-variables-2026-12-13.md). Each pair gives **SetGlobal / IncrementGlobal**. Other includes every remaining prefix, with no assumption that the referenced map is loaded.

| Base data | BCS entries inspected |      GLOBAL |        LOCALS |    MYAREA |       Other |
| --------- | --------------------: | ----------: | ------------: | --------: | ----------: |
| BG2 demo  |                 2,725 |  1,262 / 58 |   1,226 / 203 |    1 / 16 |  1,154 / 60 |
| BG:EE     |                 1,116 |  1,059 / 21 |    3,852 / 28 |    10 / 0 |     243 / 3 |
| BG2:EE    |                 4,358 | 3,259 / 283 |   4,338 / 561 | 270 / 151 | 2,589 / 116 |
| IWD:EE    |                 1,367 | 1,403 / 126 | 3,413 / 1,327 |  879 / 12 |      41 / 6 |

The calls establish authored use. Dispatching the extracted operations establishes port behavior. To disambiguate a classic executable, start with a fresh actor, set a local to 3, increment it by −1, then on a later pass branch on local 2 versus 3 and publish the result to distinct global flags. Check that the same actor performs both operations. No such retail execution is claimed here.

### Comparison records

The four base TRIGGER tables agree on these IDs. For the packed tests the integer following the ID is the signed target and bit zero of the next field negates the predicate. The fixed-scope family uses two literal names. See also IESDP `scripting/triggers/bg2triggers.htm:465–480` and `bgeetriggers.htm:1010–1044`.

| Raw ID | Condition    | BG2 demo | BG:EE | BG2:EE | IWD:EE |
| ------ | ------------ | -------: | ----: | -----: | -----: |
| 0x400f | Global       |    6,382 | 9,594 | 18,608 |  6,791 |
| 0x4034 | GlobalGT     |      183 | 2,815 |    754 |    300 |
| 0x4035 | GlobalLT     |      230 |    74 |    854 |    264 |
| 0x4098 | GlobalsEqual |        0 |     0 |      0 |      0 |
| 0x4099 | GlobalsGT    |        0 |     0 |     59 |      1 |
| 0x409a | GlobalsLT    |        0 |     0 |      0 |      0 |
| 0x409b | LocalsEqual  |        2 |     0 |      2 |      0 |
| 0x409c | LocalsGT     |        0 |     0 |      0 |      0 |
| 0x409d | LocalsLT     |        1 |     0 |      1 |      0 |

In the 46,849 packed comparisons the second string was always empty. The first held a six-byte prefix followed by a nonempty key no longer than 32 bytes. None used the optional colon. Negative targets occurred eight times in BG:EE and 24 times in IWD:EE. The installed examples therefore exercise signed operands but leave some legal input shapes untested.

**Replay recipe.** For each packed comparison write target − 1, target and target + 1 in separate trials. Interpret each stored result as signed32 before comparison. At target −1 the three words are 0xfffffffe, 0xffffffff and 0. GlobalLT succeeds only on the first, Global only on the second and GlobalGT only on the third. Invert each answer when negated. For a named area add a fourth trial with the area unloaded. All three raw comparisons fail there, even at target zero. For each fixed-scope comparison write 0xffffffff to the first name and 1 to the second. Resolve aliases after the writes. For distinct names expect GT true, LT and Equal false before negation.
