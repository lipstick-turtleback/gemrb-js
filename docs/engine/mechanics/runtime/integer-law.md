# The integer law — one rule for signedness and overflow

[Executable law](../../../../packages/engine/test/r2086-integer-law.test.js) · [Chapter](../../../tests/runtime/integer-law.test.js) · [Gate test](../../../../scripts/check-ie-numbers.test.js) · [Audit 1](../../archive/audits/audit-signed-unsigned-2026-12-15.md) · [Audit 2](../../archive/audits/audit-integer-law-2026-12-15.md)

Every signed/unsigned and counter-overflow defect this port has had came from the
same three places, and each now has exactly one home. The rule is not "everything
is signed" or "everything is unsigned": **the bits are the data, the type is in
the declaration, and the cast is written down where C++ writes it.**

## 1. Storage holds the bit pattern

`Actor::stat_t`/`stats_t` are `ieDword` (`Actor.h:448–452`), and C++ wraps on
assignment. So the port stores stats in a `Uint32Array`
([`statArray`](../../../../packages/engine/src/core/ie_types.js)): writing `-10`
lands `0xFFFFFFF6`, and every reader sees what C++ would see.

- **Writes** go through `setStat`/`setBase`/`newStat`/`newBase` (which clamp and
  wrap in `clampStat`, `Actor.cpp:2505–2522`) or through a named `Actor` helper.
  A raw `BaseStats[...] =` outside `Actor`/`CombatInfo` is a gate failure.
- **Reads never normalize.** `getStat`/`getBase` hand back the pattern.
- **Comparisons are therefore C++'s for free.** `getStat(IE_HITPOINTS) <= 0` is
  true only at exactly 0, `> 0` is true for a downed member: no per-site fold and
  no way to "forget" one. This is what retired the SIGN-5 family and the four
  sites the second audit found behind it.
- **A negative number appears only where C++ writes `(int)`, `(signed)`,
  `ieXSigned` or `int x = GetStat(...)`** — and there it says so with
  `signedStat(value)` (`= v | 0`). About twenty such sites exist in the oracle;
  each was enumerated from the source, not guessed.

Consequence for numbers a player reads: a stat that went below zero prints through
`GemRB.GetPlayerStat`'s rule (`GUIScript.cpp:6132–6136`), i.e. `getPlayerStat()`
narrows anything above `0x80000000` back to int32 — so a downed member shows
`-10`, never `4294967286`. A label that prints a raw `getStat` where upstream
calls `GetPlayerStat` is a defect (GUIPST-1 was one).

## 2. Importers name the C++ type

The wire format is bits; the _struct_ says how to read them, and the oracle's
`ReadScalar<T>` is that declaration. So a format module reads numbers through a
helper whose name _is_ the type:

| C++                                               | port                                                          | note                        |
| ------------------------------------------------- | ------------------------------------------------------------- | --------------------------- |
| `ieByte` / `ieWord` / `ieDword`                   | `readByte()` / `readWord()` / `readDword()`                   | unsigned                    |
| `ieByteSigned` / `ieWordSigned` / `ieDwordSigned` | `readByteSigned()` / `readWordSigned()` / `readDwordSigned()` | sign-extended               |
| `ReadPoint`                                       | `readPoint()`                                                 | two **signed** words        |
| `ReadSize`                                        | `readSize()`                                                  | two **unsigned** words      |
| `ReadRegion`                                      | `readRegion(region, asPoints)`                                | point + size, `w -= x` fold |

**Never hand-roll a compound field.** `{ x: rd.readWordSigned(), y: rd.readWordSigned() }`
is how SIGN-1…3 (an ARE bbox corner read signed where `ReadRegion` reads a
`ReadSize`) and SIGN-4 (a `.pro` `tileCoord` read unsigned where `ReadPoint` is
signed) happened: two sites each chose a sign by hand and chose differently. The
gate keeps the hand-rolled pairs at their current count and only lets it fall.

Writers need no law: `ByteWriter`/`DataStream` mask to the field width exactly as
`WriteScalar<T>` does, so any JS number writes the C++ bit pattern — including a
negative one. A writer can only be wrong in width or value, which the persistence
audit checked field by field.

## 3. A signed C++ parameter is cast at the port's entry

When the oracle's function signature is `int`/`signed`, the ported function casts
its parameter once, on the first line:

```js
HandleFxBonus(mod, permanent) {
	mod = signedStat(mod); // CombatInfo.h:42 — `int mod`
	…
}
```

This is ATTR-1: shipped BG2:EE data authors penalties as bit-31 parameters
(`BLUN20.ITM`'s `-4` THAC0 is `0xFFFFFFFC`; 37 of 146 opcode-54 effects and 41 of
182 opcode-0 effects are negative). Without the cast the port computed
`±4.29e9` THAC0/AC — an attacker who never misses, or a carrier nothing can hit.
The same shape, same fix: `HandleMainStatBonus`'s `int bonus`
(`FXOpcodes.cpp:900`), the gold arm's `int gold` (`:3617`), and the
`GetStat × Parameter1` products that C++ computes in `ieDword` (use
`Math.imul(...) >>> 0` before the `/100`).

## 4. What the gate checks

[`scripts/check-ie-numbers.mjs`](../../../../scripts/check-ie-numbers.mjs) (row 31
of the gate table, in `npm run check`) fails when:

- a stat array is written outside the two owner files, or a file exceeds its
  recorded count — new writes must use a setter;
- a `plugins/**` file grows its hand-rolled `{ x: read…(), y: read…() }` pairs —
  new compound fields must use `readPoint`/`readSize`/`readRegion`.

Both lists are ratchets: they may only shrink. The _comparison_ rule needs no
gate because storage already makes it correct.

## 5. What is deliberately **not** the law

- **"Convert everything to signed on import."** That is not C++'s behaviour and
  would create a second, larger family: three of the five first-round defects were
  the _opposite_ direction (signed where the oracle is unsigned), and the unsigned
  fields are load-bearing — `ieStrRef` INVALID is `0xFFFFFFFF` and is tested
  against `-1` in some places and `>= 0` in others (`Item::GetItemName`,
  `Item.cpp:19–29`), flags and usability bitmasks are shifted across bit 31, and
  offsets/counts are compared with `count >= 0 && count < n`. Signing them would
  break the sentinels and the bounds checks while fixing nothing.
- **"Normalize on read."** A reader that folds hides the difference from the next
  reader; only the storage and the explicit cast are allowed to change a value.
