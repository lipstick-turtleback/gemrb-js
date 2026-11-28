# Spec: saving throws — CheckSaves, GetSavingThrow, and the dice cache

Port of GemRB's saving-throw pipeline: CRE save-byte seeding, the
`EffectQueue::CheckSaves` gate inside spell application, and the
`Actor::RollSaves` / `Actor::GetSavingThrow` dice cache. Cites are against
`_blobs_/gemrb-master/gemrb/`.

## Where it runs

`EffectQueue::AddAllEffects` applies a spell's `fxf` block per target:
roll the shared probability d100 **first** (`EffectQueue.cpp:659`), fan the
shared `RollSaves` dice **once** (`:662–664`), then run each effect through
`CheckResistances` → `CheckSaves` in this order
(`:1078–1113`): probability, level/dice, antimagic, immunity, MR, saves.
Our `applyEffect` in `packages/sim/src/spells.js` mirrors that order.

## The stat slots (CRE import seeding)

BG2 CREs carry their saves at `0x54–0x58` and luck at `0x6d`, both read
`ieByteSigned` (`CREImporter.cpp:1306–1310`, `:1331`; IESDP labels them
unsigned — the GemRB read governs, see `stat-mods.md` deviation 10). The
bytes land in stats in the file's own order:

| byte | CRE stat     | id  | GemRB stat                                             |
| ---- | ------------ | --- | ------------------------------------------------------ |
| 0x54 | SAVEVSDEATH  | 9   | IE_SAVEVSDEATH                                         |
| 0x55 | SAVEVSWANDS  | 10  | IE_SAVEVSWANDS                                         |
| 0x56 | SAVEVSPOLY   | 11  | IE_SAVEVSPOLY                                          |
| 0x57 | SAVEVSBREATH | 12  | IE_SAVEVSBREATH                                        |
| 0x58 | SAVEVSSPELL  | 13  | IE_SAVEVSSPELL                                         |
| 0x6d | LUCK         | 32  | IE_LUCK (`ie_stats.h:252`, decoded as `cre.skills[9]`) |

The importer writes these into `BaseStats` directly (bypassing
`SetBase`/`ClampStat`), so we seed them raw via `StatTable.seedBase` at ARE
boot (`area-boot.js`) — same as the resistance bytes (round 43). Save maxes
are 25 (`maximum_values` row `0f`, idx 9–13), already encoded in our
`RAW_MAXIMUM_VALUES`.

Ground truth on the demo disc: every AR0601 mephit is
`[13, 15, 14, 16, 16]` luck 0; RIBALD.CRE is `[3, 1, 6, 6, 4]` luck **20**
(the disc's full BG2 set rides its KEY, 31,024 resources).

## The SavingThrowType word and the bit map

The fx `savingThrowType` word (fx V1 offset `0x24`/V2 `0x24`; vendored
IESDP `_blobs_/iesdp-master/file_formats/ie_formats/spl_v1.htm`, saving-throw
word) is a
**bitmask**, not an enum, and GemRB maps bits through the array

```
savingThrows = { IE_SAVEVSSPELL, IE_SAVEVSBREATH, IE_SAVEVSDEATH,
                 IE_SAVEVSWANDS, IE_SAVEVSPOLY }              // Actor.cpp:3276
```

so bit 0 is spells, bit 1 breath, bit 2 death, bit 3 wands, bit 4 poly —
**not** the sequential DEATH..SPELL order the stat ids suggest. A value of
`1` (the BG2 default) means "save vs spells". Bits 0–4 are checked in
order; the first passing roll wins (`:1026–1038`). Our
`SAVE_STATS_BY_BIT` in `scriptable.js` encodes the same array.

## CheckSaves (`EffectQueue.cpp:994–1076`)

For an effect with a save type (bitmask ≠ 0):

1. `bonus = fx->SavingThrowBonus` plus matching `SpellResistance`,
   `ACVsCreatureType`, caster `SpellFocus`, specialist-save and IWD druid
   terms (`:1000–1027`). The IWD2 branch subtracts `SavingThrowBonus` again
   when calling `GetSavingThrow` (`:1032–1037`).
2. Loop bits 0–4: `if (savingThrowType & (1 << i))` → `GetSavingThrow(i,
bonus)`; **break on the first success** — one pass is enough.
3. If saved:
   - `saveForHalf = fx->IsSaveForHalfDamage || (damageFx && fx->IsVariable &
DamageFlags::SaveForHalf)` (`:1044`; `Actor.h:375` `SaveForHalf = 0x100`);
   - IWD2 with thief level > 1 or any monk level is **evasion**: set
     `Parameter1 = 0`, display `Evaded2` when the source ref is empty or the
     source type is not spell, otherwise resolve the source spell, replace the
     `RESOURCE` token with its name and display `Evaded1`; return
     `FX_NOT_APPLIED` (`:1045–1059`);
   - other save-for-half → unsigned `Parameter1 /= 2` (`:1060–1062`);
   - not save-for-half → the effect is dropped entirely (`:1063–1065`).
4. If failed: `DamageFlags::FAIL_FOR_HALF = 0x200` (`Actor.h:376`) on a
   damage effect halves `Parameter1`; IWD2 `ImprovedEvasion` also halves an
   explicit save-for-half effect (`:1066–1073`).

Both SaveForHalf variants are EE-only data (BG2 shipped spells: all 1,980
save-bit effects on the demo disc are `half 0 isVar 0`); our original-BG2
spells therefore only ever take the "saved → dropped" path. The port
carries both for EE data anyway.

## The dice cache: RollSaves / GetSavingThrow

`Actor::RollSaves` (`Actor.cpp:3233–3243`) fills
`lastSave.savingThrow[0..4]` with five fresh `RAND(1,20)` — but **only if
`InternalFlags & IF_USEDSAVE`** is set, then clears the flag. The array is
declared with `{ 0 }` default (`Actor.h:302`), but a fresh actor is primed
with **real dice**: the `Scriptable` ctor gives `ST_ACTOR`
`IF_VISIBLE | IF_USEDSAVE` (`Scriptable.cpp:52`), so the `RollSaves` call from
`Actor::Actor()` (`:287`) rolls five fresh throws at construction and clears
the flag. A fresh Actor's first `GetSavingThrow` therefore consumes
construction-time dice, not zeros — and any application that has saves arms
`IF_USEDSAVE` on each pass, re-rolling on the next. (Corrected r1217: the
earlier wording said the ctor primed zeros — it cannot, the flag is armed by
the base-class ctor.)

`Actor::GetSavingThrow` (`:3277–3312`), in strict order:

1. `assert(type < 5)`;
2. **`InternalFlags |= IF_USEDSAVE` — before anything else**, including
   the dead check: a dead target arms the cache and consumes the set
   (`:3281`);
3. dead (`STATE_DEAD` or `STATE_DIED`) → return false (`:3283–3285`);
4. `ret = lastSave.savingThrow[type]` (our `saveDice[type]`);
5. BG2 (not `third`): `ret += modifier + GetStat(IE_LUCK)` (`:3062`);
6. success iff `ret >= (int) GetStat(savingThrows[type])` (`:3100`) —
   i.e. roll + bonus + luck must reach the CRE save number.

We use our `Scriptable.dead` getter (REALLYDIED|JUSTDIED flags,
`Scriptable.cpp:199`) instead of the two state bits — a flag-model
deviation consistent with the rest of the port.

**Deviation — lazy priming.** Upstream primes the five d20s at
construction; we prime at the first fan-out that has saves
(`rollSaves` called from `applySpellEffects` right after the shared
1d100, per `EffectQueue.cpp:659–664`). Total draws per save pass are
identical (5 d20s after the 1d100); the stream _offset_ differs from
upstream because we skip the constructor draw.

**Unported (documented, not stubbed):** `AdjustSaveVsSchool` /
specialist-save bonuses, PlanSideTouch litany/`SpellSave` hooks, the
feedback string plumbing (`prevType`/`prevRoll` → `DisplayString`), PGEE's
`third` (D20-style `1d20+dex` "save") branch. Plain-object targets (no
`getSavingThrow`) never save — zero blast radius on hosts that pass raw
objects.

## Tests

- `packages/sim/test/saving-throws.test.js` — 15 tests: save 0 always
  saves, save 21 + luck 0 never, +20 luck/bonus boundaries; bit 0 →
  SAVEVSSPELL and bit 2 → SAVEVSDEATH (kills the naive sequential order);
  multi-bit OR + first-success break; save-for-half 25 → 12 (unsigned
  truncate), `isVariable & 0x100`, FailForHalf `0x200` on a failed damage
  roll, untouched 25 without the flag; one shared 5-d20 set per
  application; dice re-roll only after a pass that consumed a save
  (IF_USEDSAVE); RNG order 1d100 → 5×d20; dead auto-fail still arms
  IF_USEDSAVE.
- `packages/sim/test/area-boot-real-disc.test.js` — mephit save block
  seeded to stats 9–13; RIBALD.CRE raw bytes (saves `[3,1,6,6,4]`, luck
  20).
