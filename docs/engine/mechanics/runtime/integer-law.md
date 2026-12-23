# The integer law — one rule for signedness and overflow

[Executable law](../../../../packages/engine/test/r2086-integer-law.test.js) · [Chapter](../../../tests/runtime/integer-law.test.js) · [Gate test](../../../../scripts/check-ie-numbers.test.js) · [Audit 1](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-signed-unsigned-2026-12-15.md) · [Audit 2](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-integer-law-2026-12-15.md)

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
  new compound fields must use `readPoint`/`readSize`/`readRegion`;
- a line reads an integer field (`Parameter1`/`Parameter2`/`IsVariable`,
  `getBase`/`getStat`/`getSafeStat`/`getBaseStat`, `BaseStats[…]`, `Modified[…]`),
  multiplies, and then divides by an integer without the narrowing C++ writes
  there — `Math.imul(a, b)` for an `int`/`ieDword` product, `(…) >>> 0` for an
  unsigned one.

All three are ratchets: they may only shrink. The product one sits at **zero**
since round 33, which measured eight float-written products (68 of 148 probe
points divergent, 148/148 after the fix —
[audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round33-stat-products-2026-12-16.md), rows
`SP33-1`…`4`): a "_reduce_ max HP by 100%" effect that instead **adds** 42 949 673
HP, a `HPPercentLT` threshold of 42 949 673 where the oracle has 0, a wing buffet
that teleports an actor to x = −1 073 740 824, and a blur box **six billion
pixels** wide when the movement rate's sign bit is set. The _comparison_ rule needs
no gate because storage already makes it correct.

## 4b. Where the value is wider than the field

Four shapes recur once the cast is at the right seam; each is C++'s own rule, not a
convenience:

- **A narrow field truncates on store.** `Item.Usages[k]` is an `ieWord`
  (`Inventory.h:152`), `Actor.Timers.lastRested` is a `tick_t` (`unsigned long`,
  `Actor.h:319`) and `slot.Weight` is an `int` (`Inventory.h:156`). A write to each
  keeps exactly what C++ keeps: `& 0xffff` for the first, zero-extension of an
  unsigned-32 estimate for the second, a sign for the third (UI-INT-6/7). A field
  that is _narrower_ than its source is where a "harmless" missing mask shows up.
- **A cast placed before an operator is not the same cast.** `-(int) GetStat(x)` is
  not `-(GetStat(x))`: the first is a small negative number, the second is a
  4.29 e9 one, and a later `if (x < 0) x = 0` clamp turns the second into the
  _maximum_ of the range (UI-INT-1, `Actor.cpp:7020`).
- **An `int&` out-parameter is a cast site for every add into it.** `Actor::GetCombatDetails`
  takes `int& damageBonus` (`Actor.cpp:6985`), so its `+= GetStat(IE_DAMAGEBONUSLEFT/RIGHT)`
  and `+= GetStat(IE_DAMAGEBONUS)` adds (`:7001–7019`) are signed even though
  `GetStat` returns `ieDword`; the accumulator then reaches `LuckyRoll`'s `int add`.
  Adding the raw pattern turned `BRAC11.ITM`'s −5 into +4294967291 and a 4-point hit
  into a chunking blow (M-12). Read the out-parameter's declared type before writing
  the add — the cast belongs there, not on a downstream clamp.
- **A local declared `int` is a cast site, even when nothing about the source looks
  signed.** `int Slottype = core->QuerySlotType(Slot)` (`GUIScript.cpp:9485`, `:9499`)
  turns the `ieDword` `-1` of every backpack row of the shipped `slottype.2da` into
  `-1`; keeping `0xFFFFFFFF` made `slottype == -1` false, so three downstream arms
  took the wrong branch — the cursed-weapon gate at `:9530` (skipped for `-1`),
  `Slottype == SLOT_ITEM` at `:9543`, and `Interface::CanUseItemType`'s
  "inventory takes anything" shortcut (`Interface.cpp:2929–2931`). No potion or misc
  item could be dragged between backpack slots at all (DRAG22-F1, a measured P1).
  The port writes the cast once at the assignment (`| 0`, the same shape as
  `getSlotType` at `:1134` ↔ `GUIScript.cpp:5673`), never per use.
- **A product before a division wraps where C++ multiplies two 32-bit integers.**
  `GetSafeStat(IE_HITPOINTS) * fx->Parameter1 / 100` (`FXOpcodes.cpp:1702`),
  `OrientdX[face] * (int) Modified[IE_MOVEMENTRATE] / 20` (`Actor.cpp:8644`,
  `:8783`), `coords[dir][i] * (signed) fx->Parameter1 * ticks / 16`
  (`:6810–6811`) and `IsVariable * GetStat(IE_MAXHITPOINTS) / 100`
  (`:6621`) are all products that wrap first: JS's exact float product disagrees
  with the oracle as soon as the product passes 2^32, which happens at parameters
  the shipped data does not carry today but a mod or an overflowed stat reaches.
  Write `Math.imul(a, b)` (signed) or `Math.imul(a, b) >>> 0` (unsigned) and cite
  the oracle line — the same rule round 30 applied to `AddExperience`'s
  `exp * (100 + bonus)` (`Actor.cpp:8201`).
- **`int` op `unsigned` is unsigned.** `Frame.x / ratio` (`Video.cpp:237–238`),
  `GameTime / hour_sec` (`SaveGameIterator.cpp:74`) and `gameTime - lastRested`
  (`Actor.cpp:3188`) are all unsigned divisions/subtractions even though their
  operands read as "the small number minus the big one". Reading the _declarations_
  of both operands is the only way to know; a probe that assumes `int` will
  "prove" a defect that is not there (the fatigue candidate that way).

A label is the last place this shows: `GemRB.GetPlayerStat` narrows above
`0x80000000` (`GUIScript.cpp:6132`) and every page that prints a stat goes through
it — the six inventory/record labels that read the raw array printed
`4294967290` for a −6 (UI-INT-5), and the PST level-up page added its HP gain to
the pattern instead of the number (UI-INT-3).

## 5. What is deliberately **not** the law

- **"Convert everything to signed on import."** That is not C++'s behaviour and
  would create a second, larger family: three of the five first-round defects were
  the _opposite_ direction (signed where the oracle is unsigned), and the unsigned
  fields are load-bearing — `ieStrRef` INVALID is `0xFFFFFFFF` and is tested
  against `-1` in some places and `>= 0` in others (`Item::GetItemName`,
  `Item.cpp:19–29`), flags and usability bitmasks are shifted across bit 31, and
  offsets/counts are compared with `count >= 0 && count < n`. Signing them would
  break the sentinels and the bounds checks while fixing nothing.
- **"Compare a strref against `-1`."** `ieStrRef` is unsigned, so C++'s `INVALID` is
  `0xFFFFFFFF` and every guard must read the _pattern_: a `strings.2da` cell arrives through
  `Table.queryFieldAsStrRef` = `queryFieldUnsigned` (`TableMgr.h:72–77`) as `4294967295`, a caller
  or a stub may hand back `-1`, and a `=== -1` test sees only the second. One helper,
  `isInvalidStrRef(v)` = `(v >>> 0) === STRREF_INVALID` with `STRREF_INVALID = 0xffffffff`
  (`core/DisplayMessage.js`), sits behind the four guards (`displayStringRef`,
  `displayStringNameRef`, `hasStringReference`, `Game`'s rest summary) — REST30-1: the old `-1`
  comparison let BG2:EE's `-1` rows through and every rest appended a blank line to the message
  window. `CREImporter` normalises the _actor_ verbal-constant table to `-1`
  on import (`CREImporter.js`), which is why `getVerbalConstant`'s own sentinel stays signed.
- **An IDS value with bit 31 keeps its bits (IDS-HIGH-1, round 132, port deviation).** Upstream reads IDS
  numbers with `strtosigned<int>` (`IDSImporter.cpp:41`), which clamps 0x80000000 and `state.ids`' 0x80101FEF
  both to 0x7FFFFFFF. A compiled script holds the full pattern, so `parseIds` keeps it as well.
- **A producer and its guard must spell the sentinel the same way (INV-8, r2140).** `Actor.Disabled`
  (`Actor.cpp:10245–10262`) answers `fx->Parameter1`/`IsVariable` — unsigned words — and
  `Interface::CanUseItemType` compares that answer with `ieStrRef::INVALID`
  (`Interface.cpp:2957–2959`). The port's fallback returned a JS `-1` while the guard tested
  `str !== -1`, so the two spellings disagreed at one seam; both now read `ieStrRef.INVALID` /
  `isInvalidStrRef`. A census of the retail install (4 515 `itm`/`spl`, 35 884 effects) finds no
  effect with opcode 260, 261 or 299 — the three names `HandleDisabled` reads — so the arm is
  latent on BG2:EE and the fix is a law fix, not a behaviour change ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round46-inv8-strref-sentinel-2026-12-16.md)).
