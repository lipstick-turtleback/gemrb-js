# Variable addressing and arithmetic audit

## Findings before revision

The interpreter notes still describe a separate simulation store for area variables and a separate dialogue format. GemRB uses the loaded map list, the runtime script compiler and the same scope resolver. The current port also uses loaded maps. Consolidate the rules and preserve the interpreter anchor.

- GemRB `core/GameScript/Actions.cpp:3428–3434` increments through the general variable resolver. IESDP `_data/actions/109.yml` excludes locals while `109-bgee.yml` omits this restriction. The local demo and three EE archives all contain such calls. This evidence supports implementing GemRB semantics. Whether a particular classic executable ignores the instruction remains open.
- In `core/GameScript/Actions.cpp:3527–3541` the local receiving CheckVariable is a signed int. The port’s ActionLinks.js:2548–2576 compares the unsigned word directly. For 0xffffffff and a zero operand, attach a counting setter. GemRB on a two’s complement 32-bit int target should make zero GlobalMax writes and one GlobalMin write. The port made one and zero. Both write back the existing bits. This is a dispatch and tracing difference with no observed change to a previously stored value. See SVAR-1 in the [ledger](../../found-issues.md).
- The old bit operation notes gave only part of the handler family. In particular, the scalar GlobalMin and GlobalMax do not apply a new bound. The two-variable versions can change the first operand.

## Reproduction

Use the [profile installations](../../mechanics/runtime/game-profiles.md) and their unmodified KEY paths. Read physical BCS records from BIFF type 0x03EF. Remove CR, identify LF then decimal opcode 30, 109 or 446 immediately followed by OB and LF. Consume five object lines, then extract the first quoted string from the numeric line. Count the first six bytes case-insensitively. Include all KEY entries, even unused resources. Two demo entries lacked an SC prefix. This is a record-pattern census and excludes dialogue text, loose overrides and alternative whitespace encodings.

Independently wrap each matched six-line body in the [BCS fixture](../../mechanics/scripting/bcs-interpreter.md) with an empty condition and weight 100. ParseBCS returned the same opcode and aggregate prefix counts for all 27,970 bodies. With an isolated sender, synthetic object layout, base IDS and no GEMACT overlay, seed each LOCALS destination with 0xffffffff. Call the bound handler directly. Verify int0 modulo 2³² for 30 and int0 minus one modulo 2³² for 109. All 14,948 local cases passed. This bypasses actor selection, trigger eligibility and queue timing.

With each installation, compare Global, GlobalGT and GlobalLT for stored words 0, 1, 0x7fffffff, 0x80000000 and 0xffffffff against −1, 0 and 1, then repeat against an unloaded area. Checked the optional colon, case folding, 32-byte collision, MYAREA aliasing, KAPUTZ and no-create behavior. The EE opcode 446 test aliased both operands, obtaining three from zero with delta two and three again on repetition. No matching 446 body was found in the four scans.

The [chapter](../../mechanics/scripting/variables.md) records the counts, source disagreements and profile boundaries. No game files or proprietary script text are included.

## Save record checks

Ran the chapter’s JavaScript examples and compared complete serialized records for 0, 1, 0x7fffffff, 0x80000000 and 0xffffffff. Use KEY0 through KEY4 in order. Supply a Map to serializeGam, a variables array to serializeAre and lowercase actor locals to the BG2 fixture from cre-write.test.js. Read the GAM V2.0 global offset at 0x38, use the ARE parser’s variablesOffset and skip the fixture’s first existing CRE effect. All ten 84-byte records and five 264-byte records matched zero-filled buffers populated at the chapter offsets. Parsed values agreed. The CRE fixture lacks game assets and logs unrelated inventory and animation diagnostics. This checks serialization and decoding, not live effect application.

- SVAR-2. Serializing global keys A B and AB with values 3 and 4 through serializeGam and reparsing produced two keys. GemRB calls MakeVariable on each global before output. Both names should become AB. No ASCII whitespace occurred after the six-byte prefix in the 27,970 matched records. Dialogue and mod input remain outside that sample.
- SVAR-3. In a GAMEV1.1 fixture with a KAPUTZ entry named DICTIONARY_GITHZERAI_HJACKNIR the port inserted a space before HJACKNIR. Native PutKillVars never applies the global-only exception. This is a synthetic out-of-profile edge case.

## Trigger replay and arithmetic matrix

Read normalized LF, TR, LF followed by a decimal trigger row in the same archive inputs. Filter IDs 0x400f, 0x4034, 0x4035 and 0x4098 through 0x409d inclusive. Wrap the row unchanged in a synthetic BCS condition with a neutral object. Compare the parser's masked ID, integer zero and case-folded strings to the source fields. Feed the parsed trigger to evaluateTrigger with the base dispatch tables. Replace named-map resolution with absent and present cases. Apply the [comparison recipe](../../mechanics/scripting/variables.md#comparison-records). Each fixed-scope row gets one trial.

| Input    | Matched rows | Negated packed rows | Additional absent-map trials | Total evaluations |
| -------- | -----------: | ------------------: | ---------------------------: | ----------------: |
| BG2 demo |        6,798 |                 319 |                        1,660 |            22,048 |
| BG:EE    |       12,483 |                 207 |                          293 |            37,742 |
| BG2:EE   |       20,278 |                 883 |                        3,820 |            64,530 |
| IWD:EE   |        7,356 |               2,107 |                           60 |            22,126 |

All 146,446 expectations agreed. This isolates predicate evaluation from original object selection, OR grouping and campaign state.

For each ordered pair from {0, 1, 10, 12, 30, 31, 32, 33, 0x7fffffff, 0x80000000, 0xffffffff} call the following handlers directly, regardless of retail binding. Use packed GLOBAL a and LOCALS b as labels with an injected read function returning the corresponding word. Use signed32(b) as integer zero. Collect exact writes, including the destination. Compute the expected results in arbitrary precision and reduce to a 32-bit word on write.

- 19 actions per pair. Copy, add, subtract, two unsigned extrema, two logical combinations, BitClear, BitSet and both immediate and variable forms of left shift, right shift, AND, OR and XOR.
- 11 conditions per pair. BitCheck and its exact form, Xor, two-variable mask and exact mask, logical AND and OR, signed packed GT and LT, unsigned fixed-global GT and LT. Require no writes.
- 28 additional calls per pair. For modes −1 through 5 exercise action and trigger forms of BitGlobal and GlobalBitGlobal. Expect the action to write even with an unknown mode, and the trigger to leave storage alone.

All 121 × 58 = 7,018 checks passed. Scalar GlobalMax and GlobalMin are separate counting-setter probes above. The matrix bypasses scope lookup and does not determine which alternate names are reachable.

## IWD signature probe

Supplied synthetic ACTION 248 and TRIGGER 0x40a6 IDS rows using the IESDP four-string, one-integer prototype. Both port text compiler paths put 3 in int0 with zero in int1. Dispatch consumed mode zero, consistent with the C++ field selection. Moving 3 to int1 manually selected XOR. The short and long SetGlobal contexts AB and AR123456 also produced the documented prefixes. These are compiler and dispatch checks independent of a native IWD installation.
