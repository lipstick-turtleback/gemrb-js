# Effects, stats pipeline, magic item / spell application

[Executable tests](../../test/magic/effects.test.js) · [Record layout](../../test/magic/effects.records.test.js) · [Decode key set](../../test/magic/effects.keys.test.js) · [Standalone .eff](../../test/magic/effects.records-standalone.test.js) · [Timing tables](../../test/magic/effects.timing.test.js) · [SPECIAL_UNDO reversal](../../test/magic/effects.undo.test.js) · [Remove-by-resource](../../test/magic/effects.remove.test.js) · [Opcode-name parity](../../test/magic/effects.names.test.js) · [Opcode coverage](../../test/magic/effects.coverage.test.js) · [Documented opcodes](../../test/magic/effects.opcodes.test.js) · [Item usability](../../test/magic/effects.item-usability.test.js) · [Opcode usage census](../../test/magic/effects.usage.bg2ee.test.js) · [Per-id census page](opcode-census.md) · [Spell pipeline](../../test/magic/effects.spell-pipeline.test.js) · [Contingency effects](../../test/magic/effects.contingency.test.js) · [Protection setters](../../test/magic/effects.immune.test.js) · [Protection setters on retail data](../../test/magic/effects.immune.bg2ee.test.js) · [Colour, 296 and 141](../../test/magic/effects.colour.test.js) · [Colour/296/141 on retail data](../../test/magic/effects.colour.bg2ee.test.js) · [Specification](../index.md) · [Spellcasting](spellcasting.md)

Ground truth: `core/Effect.h`, `core/EffectQueue.cpp`,
`core/Scriptable/Actor.cpp` (`RefreshEffects`), `core/Spellbook.cpp`, `docs/en/Engine/Effects.txt`
(GemRB — IESDP mirror). Opcode _implementations_ (~200) live in the
FXOpcodes plugin: one table row per opcode with flags + a function pointer
(registered via `EffectQueue_RegisterOpcodes`, `core/EffectQueue.h:186`).
The original engine has a switch in the executable; the structure is the
same — a dispatch table keyed by opcode.

When applying an effect to targets, `EffectQueue::AddEffect` first copies the
explicit sender's global ID and position into the effect, or the queue owner's
when no sender was supplied. If the effect's caster level is zero, it resolves
the resulting ID through `Game::GetActorByGlobalID` and uses that actor's
`GetAnyActiveCasterLevel`; an unresolved ID leaves zero. A nonzero caster level
is kept without a lookup (`EffectQueue.cpp:458–486`, `EffectQueue.h:83`).

On a successful magic-resistance check, the queue displays the named
`HCStrings::MagicResisted` message in white and logs the resisted effect
(`EffectQueue.cpp:984–992`). Boot supplies the engine's `DisplayMessage`
service to effect queues so the message reaches the normal feedback path.

## 1. The effect record (the universal effect struct)

Two sizes, both fixed: **48 bytes** for a V1 (BG1-era) record and
**264 bytes** for a V2 body — GemRB hard-codes the 264 where it sizes a CRE
(`CREImporter.cpp:1936`) and the V1 reader's reads add up to exactly `0x30`
bytes (`EFFImporter.cpp:84–109`); the port names the two
`CRE_EFFECT_V1_SIZE` / `CRE_EFFECT_V2_SIZE`
(`packages/formats/src/plugins/EFFImporter/EFFImporter.js`). The very same V2
body is embedded in ITM feature blocks, SPL effect blocks, CRE effect lists
and projectile impact effects, and a standalone `.eff` file holds one behind
its own 8-byte `EFF V2.0` signature — 8 + 264 = **272** bytes, the port's
`EFF_V2_FILE_SIZE`; the body itself opens with another 8-byte signature, so
add `0x08` to every offset below to get a file offset. Upstream never checks a
file's size: `GetEffectV20` reads through `SecondaryType` and seeks over 60
bytes of padding (`EFFImporter.cpp:182–183`), so a file short only in that
padding (BG:EE's 271-byte `SPANDEAD`) is whole. The port decodes any file of at
least `EFF_V2_FIELDS_END` (212) bytes the same way, zero-filling and logging the
missing padding, and refuses a shorter one
([census audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ee-resource-census-2026-12-14.md), EE-RES-2). The in-memory struct is
`Effect` (`core/Effect.h:87`); the reader order is
`EFFImporter::GetEffectV1`/`GetEffectV20` (`plugins/EFFImporter/EFFImporter.cpp:77–115,117–195`,
full V1→V2 diff in `docs/en/Engine/Effects.txt`). Area _variables_ are not
effect records — they are their own ARE struct — and the effect-name table
is `effects.ids`, read through `Globals::Init` (`EffectQueue.cpp:65–122`); a 2da
stores no records.

**Legacy opcode numbers.** The V2 reader rewrites five opcode numbers that
pre-0.9.5 writers emitted, and only when the stored value is `>= 396`
(`plugins/EFFImporter/EFFImporter.cpp:186–192`): 458 → `0x24`, 459 → `0x25`,
511 → `0xc0`, 396 → `0x76`, 398 → `0x79`; every other value — including a
`>= 396` one that is not in that set — is kept as written. The block lives in
`GetEffectV20` alone: the V1 reader has no equivalent (`:77–115`), and the
rewrite lands on the `Effect` the reader returns, so it covers a standalone
`.eff` and the ITM/SPL/CRE records that share the reader alike. The port splits
the same step in two — the raw record keeps what the file said, and the
five-entry table is applied in the record→`Effect` import
(`importEffect`, `packages/formats/src/plugins/EFFImporter/EFFImporter.js:108–109`)
— pinned with a non-remapped control and a V1 control in
[`effects.records-standalone.test.js`](../../test/magic/effects.records-standalone.test.js).

V2 writes the 8-byte signature (blank in non-3E records), so its fields start
at `0x08`; V1 has no signature and packs the small fields:

| V1 off | V2 off | Size  | Field                                                                                                                                                                                                                                       |
| ------ | ------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0x00   | 0x08   | 2 / 4 | opcode — `fx.ids`/hard-coded id → dispatch (`2` bytes in V1, 4 in V2)                                                                                                                                                                       |
| 0x02   | 0x0c   | 1 / 4 | target: **1 self, 2 preset, 3 party, 4–9 the area families** (`FX_TARGET_*`, `Effect.h:20–30`); 0 is `FX_TARGET_UNKNOWN`, normalized to preset                                                                                              |
| 0x03   | 0x10   | 1 / 4 | power — spell power for saving throws                                                                                                                                                                                                       |
| 0x04   | 0x14   | 4     | parameter1                                                                                                                                                                                                                                  |
| 0x08   | 0x18   | 4     | parameter2                                                                                                                                                                                                                                  |
| 0x0c   | 0x1c   | 1 / 2 | timing mode (§2 below); V2 has a second spare word at `0x1e`                                                                                                                                                                                |
| 0x0d   | 0x54   | 1 / 4 | resistance flags (`FX_NO_RESIST_NO_DISPEL 0`, `FX_CAN_DISPEL 1`, `FX_NO_RESIST_BYPASS_BOUNCE 4`, `Effect.h:49–55`)                                                                                                                          |
| 0x0e   | 0x20   | 4     | duration — **seconds** unless the mode's `0x1000` bit makes it an absolute GameTime, or mode 10 counts ticks                                                                                                                                |
| 0x12   | 0x24   | 1 / 2 | probability **max** (the maximum is read first)                                                                                                                                                                                             |
| 0x13   | 0x26   | 1 / 2 | probability **min**                                                                                                                                                                                                                         |
| 0x14   | 0x28   | 8     | resource (resref); V2 also carries `resource2` at `0x68` and `resource3` at `0x70`                                                                                                                                                          |
| 0x1c   | 0x30   | 4     | dice thrown                                                                                                                                                                                                                                 |
| 0x20   | 0x34   | 4     | dice sides                                                                                                                                                                                                                                  |
| 0x24   | 0x38   | 4     | saving throw type (bitmask, §"Saving throws")                                                                                                                                                                                               |
| 0x28   | 0x3c   | 4     | saving throw modifier (unsigned here, signed at the comparison)                                                                                                                                                                             |
| 0x2c   | 0x40   | 2     | IsVariable — the EEs' "Special" field; PST also uses it as an onset override                                                                                                                                                                |
| 0x2e   | 0x42   | 2     | save-for-half damage                                                                                                                                                                                                                        |
| —      | 0x44   | 4     | primary type — the spell school                                                                                                                                                                                                             |
| —      | 0x48   | 4     | `JeremyIsAnIdiot` — no consumer of its own: it is copied and compared as part of an effect's identity (`Effect.cpp:52,106`), and `Effect.h:122` notes real IWD1 data uses it                                                                |
| —      | 0x4c   | 4     | minimum affected level                                                                                                                                                                                                                      |
| —      | 0x50   | 4     | maximum affected level                                                                                                                                                                                                                      |
| —      | 0x58   | 4 × 4 | parameter3…parameter6 (`parameter6` is the apply-time GameTime in ticks)                                                                                                                                                                    |
| —      | 0x78   | 4 × 2 | source position (x, y) — the caster's                                                                                                                                                                                                       |
| —      | 0x80   | 4 × 2 | effect position (x, y)                                                                                                                                                                                                                      |
| —      | 0x88   | 4     | source type: 1 item, 2 spell                                                                                                                                                                                                                |
| —      | 0x8c   | 8     | source ref — the item/spell resref                                                                                                                                                                                                          |
| —      | 0x94   | 4     | source flags — the spell's own `SF_*` bits; a damage effect from a hostile caster also gets `SF_HOSTILE` 0x400 (`Spell.h:27`, set at `Spell.cpp:233–238`)                                                                                   |
| —      | 0x98   | 4     | projectile                                                                                                                                                                                                                                  |
| —      | 0x9c   | 4     | inventory slot (signed; `0xffff` when not an item effect)                                                                                                                                                                                   |
| —      | 0xa0   | 32    | variable name — read only when `isVariable` is set **or** the opcode is 187, the `FAKE_VARIABLE_OPCODE` (`EFFImporter.cpp:169–173`); otherwise the reader seeks over the 32 bytes and the name is empty. A union with `resource4` in memory |
| —      | 0xc0   | 4     | caster level — dispel-check strength                                                                                                                                                                                                        |
| —      | 0xc4   | 4     | first apply (GameTime; re-read as `parameter5` in library mode)                                                                                                                                                                             |
| —      | 0xc8   | 4     | secondary type                                                                                                                                                                                                                              |
| —      | 0xcc   | 60    | padding, uninterpreted                                                                                                                                                                                                                      |

Note the trap the old table fell into: the **in-memory** `Effect` is an
`ieDword`-aligned struct with four resrefs, but the **record** keeps 8-bit
target/power/timing in V1 and only three resrefs in V2. Read offsets off the
importer, never off the struct. Pinned field by field in
[`effects.records.test.js`](../../test/magic/effects.records.test.js), and the
one-body/two-sizes law — 48 vs 264, and 272 for a standalone file — in
[`effects.records-standalone.test.js`](../../test/magic/effects.records-standalone.test.js).

There is no second offset list to consult. The port decodes a record into one
plain object per effect (`decodeCreEffect`,
`packages/formats/src/plugins/EFFImporter/EFFImporter.js`), so the table above is
the only place the offsets exist; the names it produces (`parameter1`,
`timingMode`, `isVariable`, …) are the ones quoted throughout this page. The key
set itself is now a literal: `decodeCreEffect` returns **18** names for a V1 entry
and **44** for a V2 one, and
[`effects.keys.test.js`](../../test/magic/effects.keys.test.js) asserts both
lists as sorted arrays, so a renamed or dropped field fails there instead of
surviving as a silently-undefined property. That pin matters because the older
"transitive" story was much weaker than it read: a name search over `packages/engine-docs/test/**`
and `packages/engine/test/**` finds nearly all 44, but a fixture that _writes_ the
name into its own bytes, or into an `Effect` it builds, protects nothing. Measured
as reads of a **decoded** object, only `variableRaw` and `variableName` are
exercised outside this page's two records tests
(`packages/engine/test/cre-decode.test.js:348–349`); every other name rests on
[`effects.records.test.js`](../../test/magic/effects.records.test.js) for its
offset and
[`effects.records-standalone.test.js`](../../test/magic/effects.records-standalone.test.js)
for the high half of the timing-mode dword at `0x1e` (`EFFImporter.cpp:128–129`),
the `0x48` dword (`:143`), the 32-byte window the reader parses **or seeks over**
(`:169–173`), the name it decodes there, and the sixty uninterpreted bytes at
`0xcc` (`:183`). Two earlier revisions of this paragraph counted the unprotected
names wrongly — first as none, then as five that included `variableRaw` and
`variableName`, which `cre-decode.test.js` does read.

## 2. Timing modes (`core/Effect.h:33–46`)

```
0  INSTANT_LIMITED               apply now, expire after `duration` (→11 at expiry)
1  INSTANT_PERMANENT             apply now, never expire
2  INSTANT_WHILE_EQUIPPED        apply/expire with equipped item; never saved
3  DELAY_LIMITED                 onset delay == duration; becomes 0 on fire
4  DELAY_PERMANENT               → becomes 1 on fire
5  DELAY_UNSAVED                 → becomes 8 on fire; never saved
6  DELAY_LIMITED_PENDING         absolute onset GameTime; →0 on fire
7  AFTER_EXPIRES                 absolute onset too; →11 on fire
8  PERMANENT_UNSAVED             permanent, also item-tracked; never saved
9  INSTANT_PERMANENT_AFTER_BONUSES  kept by the non-permanent sweep
10 INSTANT_LIMITED_TICKS         like 0 but duration unit = ticks; →11 on first pass
11 JUST_EXPIRED                  internal tombstone for removal; never saved
mode |= 0x1000 (FX_DURATION_ABSOLUTE): duration field is absolute GameTime
```

Three upstream labels are traps rather than law. `Effect.h:37` says mode 4
"transforms to 9 (i guess)"; `fx_triggered[4]` is 1, and 9 is what
`fx_prepared` calls a permanent. And "unsaved" names **savegame**
persistence, not a saving throw: `Effect::Persistent`
(`core/Effect.cpp:150–178`) returns false for modes 2, 5, 8 and 11, and for
an ABSOLUTE effect whose `Duration` is `gameTime + 1` — the continuously
re-applied instant bg1's helm04 carries. Nothing in `core/` orders mode 9
after the others; the sweep below simply keeps it.

### The static timing tables (all in `core/EffectQueue.cpp`)

The state machine is driven by six compile-time arrays — indexed with three
DIFFERENT masking rules, which is the subtlest part of the law:

| Table                      | Line         | Index rule                                                                                                                                                                                                            | Values                                                                                                                                                                                                             |
| -------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fx_relative`              | :259         | **full** mode word, out-of-range → `false` (`NeedPrepare` :261–265 — so `0x1000` ABSOLUTE is NOT relative)                                                                                                            | `T F F T T T F F F F T F` (0,3,4,5,10 relative)                                                                                                                                                                    |
| `fx_prepared` (TimingType) | :274–276     | `DelayType` (:278–282); the apply switch masks `& 0xff` (:1201) while `RemoveExpiredEffects` passes the full word on purpose (:1639), so an ABSOLUTE-flagged mode is `Invalid` there and falls into the duration test | Duration: 0,10 · Delayed: 3–7 · Permanent: 1,2,8,9,11                                                                                                                                                              |
| `fx_triggered`             | :294–299     | `TriggeredEffect()` takes an **ieByte** (:301–305) → the 0x1000 flag is silently dropped on transition                                                                                                                | `[11,1,2,0,1,8,0,11,8,9,11,11]` → 3→0, 4→1, 5→8, 6→0, 7→11, 10→11                                                                                                                                                  |
| `fx_removable`             | :285,287–291 | full mode word, out-of-range → **true**                                                                                                                                                                               | `T T F T T F T T F F T T`; read only by `RemoveAllNonPermanentEffects` (:1647–1654), i.e. opcode 17's `0x20000` limb (`FXOpcodes.cpp:1624`)                                                                        |
| `fx_equipped`              | :251,253–257 | full mode word, out-of-range → **false**                                                                                                                                                                              | `F F T F F T F F T F F F` (2,5,8): never resisted (`CheckMagicResistance` :965) and swept by `RemoveEquippingEffects` (:1403–1412); opcode 321's `+1` limb reads the mode word itself, not this table (:1489–1493) |
| `fx_live`                  | :1306–1311   | `IsLive` takes an **ieByte** (:1307–1311) → the same 0x1000 truncation                                                                                                                                                | live: 0,1,2,8,9,10                                                                                                                                                                                                 |

`Effect::PrepareDuration` (`core/Effect.cpp:181–184`): `Duration = (Duration ?
Duration*tps : 1) + GameTime` — the `+1`/`? :1` makes a 0-duration effect
live exactly one tick, i.e. apply exactly once, and the product is an
`ieDword` multiply that wraps before the addition (tps = `Interface.h:102`,
15).

### Whole-block immunity and reflection

Whole-block immunity uses the first queued effect and checks projectile
immunity before level, source, school, and secondary-type defenses. Source
immunity can still apply to a self-cast. An effect carrying secondary type
4 pierces the school and specified decrementing level gates. Explicit
bypass skips reflection and the specified level and Spell Trap gates.
Decrementing resource reflection tests the incoming effect's Resource
field, with a nonempty SourceRef as its gate
(`EffectQueue.cpp:777–952,2280–2306`).

A matching Spell Trap record adds the incoming power to its unsigned
absorbed-level field. The target's effect queue decrements each live
charge pool for that opcode. The next refresh tries to recharge one
depleted spell of the recorded level, clears the recorded level, then
checks whether the trap still has charges. Recharge uses the original
exact-level query. A miss can end the lookup because the spellbook query
is read-only and the level argument never changes
(`EffectQueue.cpp:865–878,1826–1851`, `FXOpcodes.cpp:7256–7270`,
`Actor.cpp:9364–9386`, `Spellbook.cpp:814–836`).

On reflection the target's active bounce overlay marks the bounce-hit
overlay. Projectiles redirect to the original caster or drop the payload
if the caster is missing. Direct effect application drops reflection
onto a non-actor caster (`EffectQueue.cpp:2300–2306`,
`Projectile.cpp:340–380`, `Interface.cpp:3699–3717`).

Spell and item self effects enter through the same whole-block check.
The three-argument call keeps the effect's own position through the
`(-1, -1)` sentinel (`Spell.cpp:273–287`, `Item.cpp:80–93`,
`Interface.cpp:3689–3717`).

### Dispel and scripted expiry

Opcode 58 checks the temporary magic weapon before the effect queue.
Its low mode selects unconditional dispel, the caster's level, or an
explicit level. Chance-based dispel skips the dispeller's own record
and rolls only on records marked dispellable. The signed level delta
adds 5 points per higher level or subtracts 10 per lower level from
the threshold of 50. The roll must be strictly below that threshold,
except that 1 always fails and 100 always succeeds
(`FXOpcodes.cpp:2657–2692`, `EffectQueue.cpp:1700–1732`).

Level-based removal uses unsigned power and type limits. School and
secondary-type variants can lock onto the first matching nonempty
source resref and continue through the rest of that spell's records.
Each record still has to pass the mode's filters. Scripted expiry
uses the game clock plus the unsigned duration, capped at the maximum
32-bit tick — the cap is a wrap test: when `GameTime + futuretime` comes
out _smaller_ than `GameTime`, the deadline is pinned to `0xffffffff` so a
guaranteed-expiry request expires everything instead of nothing
(`EffectQueue.cpp:1629–1634`, pinned in
[`effects.remove.test.js`](../../test/magic/effects.remove.test.js)) —
and expires nonpermanent modes whose duration has elapsed
(`EffectQueue.cpp:1626–1698`, `Actions.cpp:5602–5621,6794–6803`).

`RemoveAllEffects(resref)` (`EffectQueue.cpp:1424–1473`) first expires every
live record whose `SourceRef` is that resref. It then **reverses** the source
spell, because a `FX_PERMANENT` returner never enters the queue and so cannot
be found by scanning it (the documented case is Oozemaster's charisma penalty
in its CLAB). The reversal is narrow and literal:

- actor owners only — a non-actor queue stops after the expiry pass;
- `GetSpell(resref, true)`; a missing spell returns (an unimplemented IWD2 CLAB),
  and more than one extended header only warns: _"removing only first!"_;
- header **zero** only, and no header at all returns (an IWD2 marker CLAB);
- per feature: `TimingMode == FX_DURATION_INSTANT_PERMANENT` (1) **and** the
  opcode carries `EFFECT_SPECIAL_UNDO` — `32`, `EffectQueue.h:152`. The flag is
  on the stat/resistance/tohit/hp modifiers (`FXOpcodes.cpp:405–645`), not on
  state setters, which are idempotent anyway;
- the reversal is a _copy_ (`CreateEffectCopy`, so the cached spell is never
  mutated) with `Parameter1 = 0xffffffff − Parameter1` — the bitwise NOT;
  over/underflow is intentional, which is why a `+2` applies a `−3`;
- `ApplyEffect(owner, fx, first_apply = 1, resistance = 0)` — the reversal is
  **not** resisted, and the argument is the same 32-bit subtraction even when
  `Parameter1` was a mode word rather than an amount;
- the spell lookup is released last, and the port also releases it for a
  headerless marker so repeated removals keep the cache reference count stable
  (`GameData.cpp:179–209`).

Pinned in [`effects.undo.test.js`](../../test/magic/effects.undo.test.js).

### `RemoveAllEffects(resref, timing)` — opcode 321's selector

The two-argument overload is `fx_remove_effects` (`FXOpcodes.cpp:8231–8236`,
opcode **0x141**). It passes `MAX_TIMING_MODE + Parameter2` into an `ieByte`
parameter, so the number is truncated to its low byte before the mode is
chosen — `Parameter2 = 250` selects mode 6, not "everything"
(`EffectQueue.cpp:1476–1503`). `MAX_TIMING_MODE` is
`FX_DURATION_JUST_EXPIRED + 1` = 12 (`Effect.h:45`):

| `timing` after truncation | Removes                                             |
| ------------------------- | --------------------------------------------------- |
| `< 12`                    | only records whose `TimingMode` is that exact value |
| `12`, `15` and above      | every record of that `SourceRef`, whatever its mode |
| `13`                      | only mode 2 (`INSTANT_WHILE_EQUIPPED`)              |
| `14`                      | every mode **except** 2 and 9 (`…_AFTER_BONUSES`)   |

The `+1` limb compares `TimingMode` against mode 2 **directly**, and the
upstream comment says why: _"IsEquipped excludes too many to match ee's opcode
321"_ (`:1482–1486`). So "remove equipping effects" in opcode 321 is not
`fx_equipped`'s `{2,5,8}` — a mode-5 or mode-8 record of the same spell
survives, which is the behaviour the original engine's 321 has. Removal is a
tombstone (`TimingMode = JUST_EXPIRED`), never an erase: the record stays in
the queue until a sweep drops it. The `SourceRef` match is exact, so the
foreign-spell records of a shared resource are untouched.

Pinned in [`effects.remove.test.js`](../../test/magic/effects.remove.test.js).

### `ApplyEffect` — the state machine (`EffectQueue.cpp:1130`)

Per effect, per pass (`firstApply=1` only at application; `RefreshEffects`
→ `ApplyAllEffects` re-runs every live effect with `firstApply=0`):

```
first_apply:
  FirstApply=1; SetPosition(target->Pos)
  ProbabilityRangeMin==100 → roll vs stat (:1152–1154, stat-gated)
  CheckResistances (:1158); SF_HOSTILE → AttackedBy (:1166)
  if NeedPrepare(full mode):                      # :1172–1198
    SecondaryDelay = Duration                     # onset kept for re-prepare
    # TWO INDEPENDENT if-chains — mode 0 → ABSOLUTE at :1176 still falls
    # through to PrepareDuration below. Get this structure wrong and
    # 0-duration effects never prepare (found in round-3 testing).
    if mode == 0: mode = ABSOLUTE                 # :1176–1177
    if mode == 10: mode = ABSOLUTE; inTicks = true  # :1184–1186
    inTicks ? Duration = (Duration?:1) + GameTime : PrepareDuration(GameTime)
# Two PST-only arms ride the same block and are omitted above: DELAY_LIMITED with
# `IsVariable` set replaces the onset with that value in ticks (:1178–1182), and
# pstflags with no SF_SIMPLIFIED_DURATION makes every other mode tick-based (:1187–1192).
# trigger/expire switch, DelayType(mode & 0xff)     # :1198–1226
Delayed:   if Duration > GameTime: return FX_NOT_APPLIED   # :1203–1205 no tombstone!
           if NeedPrepare: Duration = SecondaryDelay; PrepareDuration  # :1207–1212
           mode = TriggeredEffect(mode)                     # :1213
Duration:  if Duration <= GameTime: mode = JUST_EXPIRED     # :1215–1219
           # handler STILL runs this pass (comment there: "add a return here
           # if 0-duration effects shouldn't work")
Permanent: pass
ed = globals.Opcodes[fx->Opcode]                            # :1234–1237 (unknown → FX_ABORT)
if !target && !(ed.Flags & EFFECT_NO_ACTOR): return NOT_APPLIED  # :1239–1242, no tombstone
res = ed(owner, target, fx)                                  # :1255
switch res:                                                  # :1259–1284
  FX_ABORT(0) / FX_NOT_APPLIED(3) → mode = JUST_EXPIRED      # "instant, pending removal" — the fx_damage law, FXOpcodes.cpp:1419
  FX_INSERT(4)    → push at queue FRONT (all inserts are permanent)
  FX_PERMANENT(2) / INSERT, and mode == INSTANT_PERMANENT(1) → JUST_EXPIRED   # "don't stick around", :1279–1285
  FX_APPLIED(1)   → keep as-is
```

A `SF_LIMIT_EFFECT_STACKING` effect that already has a live record of the same opcode and
source is kept but not run (`:1255–1257`), and the first-apply display string is gated on a
live `Protection:FromDisplayString` record (`:1248–1252`). Both gates, the targetless refusal
and the result switch are pinned by `packages/engine/test/effectqueue-apply.test.js`
("targetless … NO_ACTOR", "SF_LIMIT_EFFECT_STACKING skip", "opcode dispatch + result handling").

FX_RESULT codes (`EffectQueue.h:31–40`): ABORT 0, APPLIED 1, PERMANENT 2,
NOT_APPLIED 3, INSERT 4 — note NOT_APPLIED from the _Delayed_ pre-check
returns before the result switch, so a not-yet-due effect is NOT tombstoned.

**Round 234 realignment (pass-2 recheck):** the code had drifted from this
spec — a keep-alive deviation let ABORT/NOT_APPLIED on repeating modes stay
queued, mis-citing the Slow two-pass cancellation. Upstream (and this spec)
tombstone unconditionally; the Slow survival actually rides on `FX_PERMANENT`
(see stat-modifiers.md). Restored, plus the two `ApplyEffect` entry gates the port
lacked: a `JUST_EXPIRED` record returns `FX_NOT_APPLIED` before anything else
(`EffectQueue.cpp:1132–1134`), and `Opcode >= MAX_EFFECTS (512)` is tombstoned

- refused (`:1138–1141`, `EffectQueue.h:194`). `Map::UpdateEffects` also
  iterates actors in **reverse** (`while (i--)`, `Map.cpp:1584–1590`) — the order
  is load-bearing for the shared RNG stream. Pins:
  `packages/engine/test/effectqueue-apply.test.js` (the `ApplyEffect` entry
  gates and result handling, `EffectQueue.cpp:1132–1286`).

### Spell duration and periodic area effects

Duration preparation multiplies seconds by ticks per second modulo
2³² and then adds the clock modulo 2³². A zero duration contributes one
tick. Simplified spell duration uses the same width and reads
`ROUND_SECONDS` from the game time table. The legacy type-3 branch reads
the first live `SpellDurationModifier` with parameter 2 equal to 2 from
the caster's effect queue. The PST override
narrows the base plus the per-level product before applying its maximum.
The caster's stat modifier narrows the product before integer division
by 100 (`Effect.cpp:181–184`, `Interface.cpp:896–906`,
`Spell.cpp:137–161,220–258`, `EffectQueue.cpp:1787–1794`).

IWD AreaEffect converts its interval from seconds on first application,
using one second for a zero interval. It only pulses once the clock
strictly exceeds the stored deadline. Both interval conversion and
next-deadline addition use unsigned 32-bit values. The port releases each
borrowed spell reference after cloning the cached spell
(`IWDOpcodes.cpp:2431–2483`, `GameData.cpp:179–209`).

### `Cleanup` / persistence / per-tick passes

- `Cleanup` (`EffectQueue.cpp:446–455`) is **only** a tombstone sweep — it
  erases effects already marked `FX_DURATION_JUST_EXPIRED`. Nothing else.
- Application copy: `Interface::ApplyEffectQueue` (`Interface.cpp:3699–3717`)
  runs the whole-block immunity check, then `AddAllEffects`
  (`EffectQueue.cpp:657–687`) copies every record with the Effect copy
  constructor and hands it to `AddEffect`. A record already marked
  `JUST_EXPIRED` is turned away at `ApplyEffect`'s first line
  (`:1132–1134`), so only live records stick — `CreateEffectCopy`
  (`:369–387`) is the _handler_ utility, not this path. Direct queue pushes
  set absolute times themselves, e.g. `Actor.cpp:4312–4313` (insert-front,
  absolute Duration).
- Per-tick driver order: `Map::UpdateScripts` (Map.cpp:424) → per active
  actor `fxqueue.Cleanup()` (:502; dead/display-queue actors too, :548);
  `Map::UpdateEffects` (Map.cpp:1584–1590) → `Actor::RefreshEffects` →
  `fxqueue.ApplyAllEffects` re-applies every live effect. **Therefore every
  persistent handler must be idempotent** (GemRB stat bonuses work off a
  reset baseline for exactly this reason).
- `ApplyAllEffects` (:432) on game load re-applies ALL effects
  (`EFFECT_REINIT_ON_LOAD` → pretend `firstApply=1`) — relevant when saves land.
- Probability gate (`CheckProbability`, :721): `RandomValue` 0–99 must
  satisfy `ProbabilityRangeMin ≤ v ≤ ProbabilityRangeMax` else the effect
  is dropped on add. The roll stays in the spell layer (RNG-stream parity).

### Parameter-based effect queue operations

- `HasEffectWithParamPair` resolves the `EffectRef` in place and yields null
  when its opcode is unresolved. The lookup returns the first live record
  with the resolved opcode and exact `Parameter2`. A zero query `Parameter1`
  is a wildcard (`EffectQueue.cpp:125–135,1799–1823`).
- `RemoveAllEffectsWithParam1` resolves the reference and marks every live
  record with the matching opcode and exact `Parameter1` as `JUST_EXPIRED`.
  Zero matches zero. The tombstones stay in the queue until `Cleanup`
  (`EffectQueue.cpp:446–453,1575–1588,1597–1601`).
- `DecreaseParam3OfEffect` spends `Parameter3` across live records matching
  the opcode and exact `Parameter2`, in queue order. Each match absorbs up to
  its stored amount and loses the same amount from `Parameter3`. The result
  is the damage left after absorption, returned as a signed 32-bit `int`.
  Depletion leaves the record in the queue with `Parameter3` zero. The
  `EffectRef` overload skips absorption when resolution fails
  (`EffectQueue.cpp:1853–1886`, PST Cloak of Warding).

### Weapon immunity, damage reduction, taming

- `WeaponImmunity` has two overloads (`EffectQueue.cpp:1991–2021`). The
  three-arg form scans live effects of a given opcode; the two-arg form first
  resolves `fx_weapon_immunity_ref = "Protection:Weapons"` (`:178`) and returns
  false if unresolved. For each live match, `Parameter1` is read as a **signed**
  enchantment threshold: `0` blocks only non-enchanted weapons (`magic==0 &&
enchantment` skips), a positive value blocks while `enchantment <= magic`,
  and a negative value (e.g. `0xffffffff`) ignores enchantment entirely. The
  weapon-type gate is `(weapontype & Parameter3) == Parameter4`. The JS port
  merges the overloads by arity.
- `SumDamageReduction` resolves the reference and sums `Parameter1` over live
  matches (`EffectQueue.cpp:2046–2069`). Both accumulators narrow to signed
  32-bit integers. `total` accumulates every match;
  `remaining` only those whose `Parameter2` is `0` (ignores enchantment) or
  `> weaponEnchantment`. With no live match the return is `-1`. The upstream
  `int& total` out-param becomes a returned `{ remaining, total }` object; the
  caller is `Actor::GetDamageReduction` (`Actor.cpp:7734–7760`), which adds
  `remaining` to the signed stat resistance. A `remaining` value of `-1`
  leaves only the stat resistance, even when a live sum narrows to that value.
- `IsTamingOpcode` is static upstream and returns the bound descriptor's
  `EFFECT_TAMING` flag (`EffectQueue.cpp:2357–2361`, `EffectQueue.h:153` = 64).
  The port reads it through the injected `svc().opcodeFlags`. `Spell.js`
  `containsTamingOpcode` already accepts an `isTamingOpcode` service injection
  (legacy fallback: a hardcoded opcode set).

Ported round 653 (Batch 276), pinned headlessly by
`batch276-effectqueue-immunity.test.js` on a bound `OpcodeRegistry`.

### Reference resolution, target override, effect point

- `ResolveEffect` resolves the `EffectRef` in place and returns its opcode — a
  thin wrapper over the registry resolver (`EffectQueue.cpp:2268–2272`).
- `OverrideTarget` is a whole-block check on the first effect: true when its
  opcode carries `EFFECT_PRESET_TARGET` (=16, `EffectQueue.h:151`). The upstream
  comment advertises `1/0/-1` returns, but the body is a plain flag test
  (`EffectQueue.cpp:2335–2341`); a null effect yields false.
- `ModifyEffectPoint` (two overloads, `EffectQueue.cpp:340–347,2246–2254`) sets
  the **first** effect of the opcode to `Point(x,y)` and zeroes its
  `Parameter3`, then returns. It uses `MATCH_OPCODE` **only** — no live-effect
  filter, so an expired first match is still modified, and later matches are
  left untouched. The ref overload resolves first and bails on a negative
  opcode. The JS port merges the overloads by first-arg type.

Ported round 654 (Batch 277), pinned headlessly by
`batch277-effectqueue-resolve.test.js`.

### An item made inside an applied effect (NESTED-ITEM-1)

`Item:CreateMagic` (111) ends by turning its own record into the `Item:Remove` that takes the item away when the
time is up (`MaybeTransformTo`, `FXOpcodes.cpp:3715–3725`). Under `ApplyEffect` (177) or its curse form (283) that
record is a copy upstream throws away (`:5455`). The parent then makes the item again on every refresh, equipping it
refreshes the actor, and the two call each other without end; upstream escapes only when the item has no equipping
effects (`:3748–3752`). In BG2:EE the squirrel and rabbit forms (`PLYSQUWE`, `PLYRABWE`, used by `SPIN538`, `SPIN623`
and `SPWM183`) hit this. **Port deviation (rule 25):** the queue keeps the transformed record in the parent's place
(`keepItemRemoval`), as it does for a direct opcode 111. The form gets its weapon once, and the own weapon returns.

### An effect with a number and a spell (UNIONCOPY-1)

Upstream keeps the name of a variable and the four resources in the same bytes, and a copy takes the one or the other by
`IsVariable` (`Effect.cpp:26–88`); in C++ both are the same copy. The Enhanced Editions put a plain number in that field (the
"special" of opcodes 12, 232, 283, 333 and others) beside a resource. **Port deviation (rule 25):** a copy has both, and a
saved effect writes both places. Else `CDIWDTR1`, which a troll casts on itself below 10 hit points, was never cast.

### Skins of stone (STONEDICE-1)

`fx_stoneskin_modifier` (FXOpcodes.cpp:6298–6336) keeps the number of skins in the amount of the effect; each physical hit takes one
away (Actor.cpp:7804–7819). In the Enhanced Editions the amount grows by the dice of the effect when it asks for them. Port
deviation (rule 25): the dice fall when the effect is first applied. Upstream rolls them at every refresh, so the skins never end.

### An item for one slot (CREATESLOT-1)

Opcode 143 has the slot in its first parameter, in all 47 places where the three games use it (IESDP agrees). What is there is
destroyed, and a worn item is put on, so that its effects work. Putting it on applies every effect of the creature again,
so this effect is over, or has become its `Item:Remove`, before that.

Together they make a troll of Icewind Dale: `REG1HP2` keeps it at 1 hit point, it falls asleep, immune to all but fire and acid,
for 40 seconds, then it stands up with new strength and a new `REG1HP2`. Pinned by `tests/integration/iwdee-play.test.js`.

### Detrimental-effect removal and iteration

- `RemoveAllDetrimentalEffects` (two overloads, `EffectQueue.cpp:1538–1569`)
  expires live effects of the opcode whose `Parameter1` is a penalty, judged by
  `Parameter2` (the stat-modifier mode), comparing as **signed** ints:
  mode `0/3` → detrimental when `Parameter1 < 0`; mode `1/4` → when
  `Parameter1 < current`; mode `2/5` → when `Parameter1 < 100`; any other mode →
  always detrimental. Matches are marked `JUST_EXPIRED` (swept by `Cleanup`).
  The ref overload resolves first. Used by restoration / remove-curse family
  effects to strip only the harmful portion of a stat-modifier block.
- `GetNextEffect` (`EffectQueue.cpp:2202–2211`) is the upstream iterator
  accessor `return &(*f++)`. The port renders it as an index-based step
  returning `{ effect, next }` (null at end), matching `getNextSavedEffect`;
  JS `for…of` covers most upstream call sites.

Ported round 655 (Batch 278), pinned headlessly by
`batch278-effectqueue-detrimental.test.js`.

### Saving throws (EffectQueue.cpp, around ApplyEffect:1127)

If `saveType != 19`: save vs spell/breath/pellet/staff with `-saveBonus`
modifier and the caster level; on success the mode transitions
(4→9, 5→8) or damage halved depending on game flags. `FX_CAN_DISPEL`
marks it removable by dispel magic (opcode 108/100 family).

### An effect that stays may not write the base (DRAIN-SAVES-1)

A handler answers `FX_PERMANENT` when it has written the base value of a permanent effect; the record then
expires and the change stands. A handler that answers `FX_APPLIED` keeps its record, and the record runs again on
every refresh. Upstream mixes the two in five handlers: they pass the timing to `HandleBonus` or `HandleFxBonus`
(`FXOpcodes.cpp:883–898`), which write the base for timing 1, and then stay in the queue.

| Effect (opcode)         | What grew on every refresh | Upstream lines         | In BG2:EE with timing 1             |
| ----------------------- | -------------------------- | ---------------------- | ----------------------------------- |
| Level drain (216)       | all five saving throws     | `:6244–6248`           | 39 items: vampires, wights, Bodhi … |
| Blindness (74)          | armor class and to-hit     | `:3109–3113`           | `SPPR704`                           |
| Invisibility (20)       | all five saving throws     | `:1786–1790`           | `SWORDI`, `SPIN672`                 |
| Aid (129) · Bless (130) | saving throws, to-hit      | `:4242–4249` · `:4273` | none found                          |

One hit of a vampire carried the saves to their worst value within seconds, and Restoration, which removes the
record, could not bring them back. **Port deviation (rule 25):** a kept effect moves only the current value
(`handleHeldSaves`, `HandleFxBonus(…, false)`), so it counts once and ends with its record. IESDP describes the
drain as lasting while the effect does (op 216). The same holds for `IWDOpcodes`
(HELD-IWD-1): only its armor class by damage type answers `FX_PERMANENT`, and only that one writes the base.

### `Actor::RefreshEffects` (Actor.cpp:2743 — read verbatim, the real

pipeline)

Runs every tick for every actor, regardless of scripts. Single ordered
pipeline over one stats array (`BaseStats` holds the CRE-derived base,
`Modified` the result; hooks read both):

```
RefreshEffects(first, previous):
  # previous = snapshot of Modified[]; ResetStats(first) rebuilds
  # BaseStats from the CRE when first, else keeps current Base
  deactivation: 'effect_owned' visual effects (VVC) switched off
  petrified/frozen palettes from STATE bits
  fxqueue.ApplyAllEffects(this)          # THE effect pass: for each active
                                         # effect in queue order, call the
                                         # opcode's ApplyFunc which does
                                         # SetStat(IE_X, bonus, MOD) etc.
  re-check puppet/charmed (attackedby trigger snaps charm back to EA_ENEMY/PC)
  AC.SetWisdomBonus / SetDexterityBonus  # armor class recompute inputs
  if HasPlayerClass: RefreshPCStats()    # class abilities, THAC0, APR…
  appearance/sex animation fixups
  delayed HP adjust hack (checkHP timers)
  HASTE: IE_NUMBEROFATTACKS boost (normal/improved/weak variants)
  for stat in MAX_STATS:                 # post-change hooks (pcf_*)
      if Modified[stat] != previous[stat]: post_change_functions[stat](...)
  sanctuary overlay sync
  AddBonusSpells()                       # spellcasting-boost effects
  iwd2 barbarian speed; portrait-icon state diff
```

`stats_t` = `std::array<stat_t, MAX_STATS>` (`core/Scriptable/Actor.h:448`);
`MAX_STATS` is **256** (`Actor.h:41`), ids from `includes/ie_stats.h`
(IE_HITPOINTS 0 at `:217`, IE_STATE_ID 206 at `:503`). `post_change_functions[]` are the original engine's
`pcf_*` callbacks (HP clamping, morale, color pulses) — port as a small
dispatch table.
`IE_STATE_ID` (206) holds `STATE_*` bits (sleep, helplessness, stun, …) —
states are themselves effects (opcodes 3/18/…), which is how
`STATE_HELPLESS` halts scripts (§ tick-loop spec).

## 4. Magic item / spell → effect application

1. **ITM decoding and equipping:** `plugins/ITMImporter/ITMImporter.js`
   decodes the header (`flags`, `Enchantment`) and both feature blocks into
   `Item.equipping_features` (`core/Item.js`, the oracle's `Item.h:163`) and per-header
   `features` (the shared fx record); `Inventory.addSlotEffects` (`core/Inventory.js`)
   pushes the equipping block onto the actor queue while the item is worn
   ([equipment effects](../items/equipment-effects.md)).
2. **SPL → cast:** the cast ends in `Scriptable::CastSpellEnd` and
   `Scriptable::CastSpellPointEnd` (`Scriptable.cpp:1024`, `:944`). Both call
   `Scriptable::CreateProjectile` (`:800`); there is no immediate-apply branch in this path. A
   spell with no projectile animation still travels as whatever
   `seh->ProjectileAnimation` names, with the effect block attached to that projectile
   (`Spell::GetProjectile`, `Spell.cpp:291–303` — `GetProjectileByIndex` at `:299`,
   `pro->SetEffects(...)` at `:302`), and a header past the ext list returns null so the cast
   ends silently (`:294–298`, `Scriptable.cpp:834–836`).
3. **Projectile impact:** `Projectile::Payload` (`core/Projectile.cpp:411`) runs the per-target
   pass and hands each target to `ProcessEffects` (`:495`): `PRESET`/`ORIGINAL` records stay in
   the caller's queue, everything else goes into a fresh queue applied through
   `core->ApplyEffectQueue` (`:503–515`). The area radius is the PRO extension's
   `ExplosionRadius` (`:1213`, halved to an ellipse axis at `:1159`); `areapro.2da` supplies
   only the explosion animation rows ([projectiles](projectiles.md)). **Area spells** = the
   same per-target pass once per explosion cell of the extension.
4. **Casting timing:** the fire tick is the countdown computed from the SPL ext header's
   `CastingTime` — `Scriptable.cpp:1363` reads it and `:1382` turns it into
   `casting_time * round_size / 10` ticks ([casting time](casting-time.md)). No
   `spstate`/`spell`/`casting` table is loaded for this anywhere in the tree.
5. **Powers:** GemRB has no separate spell-like-ability path. A CRE's spell records load into
   the actor's spellbook (`plugins/CREImporter/CREImporter.cpp:1153,1632`) and are cast through
   the ordinary `Spell` / `ForceSpell` / `ReallyForceSpell` actions (`GameScript.cpp:1029`,
   `:705`, `:879`).

[`effects.spell-pipeline.test.js`](../../test/magic/effects.spell-pipeline.test.js) pins the
two load-bearing halves of this pipeline: the block is attached to the projectile (and a missing
header yields null), and impact routes `PRESET`/`ORIGINAL` to the caller while applying the rest
through the `ApplyEffectQueue` seam, without mutating the payload.

## 5. Port mapping

| GemRB                                        | GemRB.js (status)                                                                                                   |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `fx V2` record                               | `core/Effect.js`; decoded by `plugins/SPLImporter` (SPL), `plugins/ITMImporter` (ITM), `plugins/CREImporter` (CRE)  |
| opcode table (`Opcodes[]` + `effectnames[]`) | `core/OpcodeRegistry.js`; handlers from `plugins/FXOpcodes/handlers.js`, `plugins/IWDOpcodes`, `plugins/PSTOpcodes` |
| `EffectQueue`                                | `core/EffectQueue.js` — tables, PrepareDuration, ApplyEffect state machine, Cleanup, per-tick refresh               |
| `Actor::RefreshEffects`                      | `refreshEffects()` in `core/Scriptable/Actor.js`, driving the stat array and the `pcf_*` hooks                      |
| spellbook / casting                          | `core/Spell.js` (GetEffectBlock, ability selection) + `core/Spellbook.js` (pages, memorisation, depletion)          |
| `Projectile` / `ProjectileServer`            | `core/Projectile.js` (`update`/`impact`) + `core/ProjectileServer.js` (data table, `getProjectileByIndex`)          |

### Opcode registration law — a handler is not ported until it is _named_

Upstream binds opcodes by name: `Globals::Init` walks the game's `effects.ids` and looks each
symbol up in the sorted `effectnames[]` table built from the `EffectDesc(name, fn, flags, -1)`
rows of the three opcode plugins (`core/EffectQueue.cpp:65–122`). A function that exists in C++ but
has no `EffectDesc` row is **unreachable**, and the port inherits that exactly: a JS handler that
`buildFxOpcodes`/`buildIwdOpcodes`/`buildPstOpcodes` never names can never be bound, so the effect
silently does nothing.

Reachability therefore has to be measured on the _registered name set_, not on the handler list:

- every `EffectDesc` name in `FXOpcodes.cpp` / `IWDOpcodes.cpp` / `PSTOpcodes.cpp` must appear in
  the matching builder, with the same `EFFECT_*` flags;
- names upstream _comments out_ are correct to omit — currently `Cure:ImprovedInvisible`
  (`FXOpcodes.cpp:496`) and `PreventAISlowDown` (`IWDOpcodes.cpp:260`);
- the port must not invent names upstream never declares — the port's name set is the _same_ set
  upstream declares for each of the three plugins, not a subset, and the `EFFECT_*` flag word
  agrees name for name. The fixture measures the sets; the generated report carries the counts
  ([effect-opcode coverage](../../../../docs/engine/port-status.md)).

[`effects.names.test.js`](../../test/magic/effects.names.test.js) measures all three arms from
the vendored files — every live `EffectDesc(...)` row against the builder's name and `flags`, with
the `EFFECT_*` numbers written as literals from `EffectQueue.h:145–154` so a renumbered port
constant cannot make it agree with itself. `test/r1514-iwdopcodes-registration.test.js` remains the
narrower binding pin: four IWD2 names bound through `OpcodeRegistry.init`, the real path, which
`error()`s on an unregistered name. The last two PST names landed in r1516/r1517: `TintScreen` (0xc3,
`PSTOpcodes.cpp:447–598`) and `Overlay` (0xc9, `:745–1020`), pinned by
`test/r1516-pst-tint-screen.test.js` and `test/r1517-pst-overlay.test.js`.

**Name parity is therefore complete for all three plugins**: the only upstream `EffectDesc` rows the
port does not register are the two upstream itself comments out (`Cure:ImprovedInvisible`,
`FXOpcodes.cpp:496`; `PreventAISlowDown`, `IWDOpcodes.cpp:260`). What remains in the effect system is
behavioral — each handler's _depth_ against its C++ body — not reachability.

### Measured dispatch and documentation coverage

The oracle's extent and the port's are different questions. NearInfinity ships **442** Java files
under `src/org/infinity/resource/effects/` — 440 zero-padded `OpcodeNNN` classes (`Opcode000`…
`Opcode457`, with holes) plus `BaseOpcode`/`DefaultOpcode` — but GemRB never switches on a class: it binds _names_ to
numbers from the game's own `effects.ids`, so the dispatchable set is whatever that file names.

Bound to BG2:EE's `unhardcoded/bg2ee/effects.ids`, the FX table's **375** descriptors fill **354**
opcode ids (0…367). The other **22** names have no symbol in that file — IWD/PST-only names
(`State:Sleep`, `UncannyDodge`, `SpellResistance`, …) and the `Unknown` placeholder — so they bind
only on a game whose ids file names them.

PST:EE is the case where the ids file is the port's own (PSTEE-6, 2026-12-14): the game ships no
`EFFECTS.IDS`, and classic PST's file numbers PST's effects, while PST:EE numbers 355 of its 384
opcodes exactly like BG:EE (IESDP gives them the BG:EE page). The composed `pstee` file
([`data/unhardcoded/pstee.js`](../../../engine/src/data/unhardcoded/pstee.js)) is
bg2ee's without the line GemRB adds as its own extension (PST:EE uses that number for Move View), plus sixteen of PST:EE's own
opcodes bound to the PST handlers they mirror (347 MoveView … 383 TransferHP), nineteen in all
since 354 FlashScreen, 357 SetStatus and 375 Overlay joined ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pstee-opcodes-2026-12-14.md),
PSTEE-10). Only 358 Incite Berserk Attack is unbound: GemRB has no handler for it even in classic
PST (PSTEE-12). One of PST:EE's 2 802 shipped effect uses is left without a handler.

One descriptor, `*Crash*`, fills two ids (260 and 312)
because the file lists the symbol twice (`unhardcoded/bg2ee/effects.ids:262,314`); that is why 353
bound names produce 354 ids.

- **Tests**: **351** of the 354 ids have a fixture that names the handler (346) or the id (302).
  The three that do not: `312 *Crash*`, `317 State:Haste2`, `361 CastSpellOnCriticalMiss`
  (pinned by [`effects.coverage.test.js`](../../test/magic/effects.coverage.test.js)).
- **Docs**: **249** are named on a mechanics page — 126 through their descriptor name, 226 through
  their id. The other **105** are implemented, dispatched and never described. The per-id census with
  usage counts is [Opcode census](opcode-census.md), whose own walker splits the undescribed half by
  shipped-data usage (74 used ids, 875 effect records, 31 never used); that walk reads the same 105
  ids this paragraph quotes, and [`opcode-census.split.test.js`](../../test/magic/opcode-census.split.test.js)
  re-derives the intersection, so a count that moves on either page fails there rather than ageing.

- **Documented but unimplemented: none.** Only two ids are named numerically on a mechanics page
  without a bound handler — 322 and 446 — and neither is an effect opcode the port owes: 322 is
  `Evade Area of Effect`, which upstream declines to bind (`FXOpcodes.cpp:8238`, "0x142 (322)
  unused in ees, see \"Evade Area of Effect\" on IESDP") and the ids file skips (0x141 → 0x143);
  446, in `scripting/variables.md`, is a BCS scripting opcode, not an effect.

The measurement is
[`effects.coverage.test.js`](../../test/magic/effects.coverage.test.js): it builds the FX table,
binds it through the real `OpcodeRegistry.init` against the vendored ids file, then greps
`packages/engine/test/**` + `packages/engine-docs/test/**` (a name match, or the word `op`/`opcode` followed by the
id, or `0xNN`) and `packages/engine-docs/mechanics/**` the same way. Re-run it with
`npm run mem:guard -- --limit 4G --label magic-cov -- node --test packages/engine-docs/test/magic/effects.coverage.test.js`.
A name-only match is the weak half of the docs arm on purpose, and the counts above are pinned as
literals there, so adding a sentence about an opcode is a deliberate two-line change. The walk
excludes [Opcode census](opcode-census.md) by name: that page lists every used id and says in its own
header that a row is not a description, so counting it would report zero undocumented ids by
construction.

### Eight opcodes derived from the shipped data

The list above is ordered by id, which says nothing about which opcodes the game actually uses.
[`effects.usage.bg2ee.test.js`](../../test/magic/effects.usage.bg2ee.test.js) walks all **4515**
`SPL ` and `ITM ` rows of the BG2:EE `chitin.key` — casting features and extended headers for spells,
equipping features and abilities for items — decodes every one of them through the real importers and
counts the effects: the shipped data uses **293 distinct opcodes**. Each row below carries its use as
`records / distinct resrefs`; the census file pins those sixteen numbers, the 4515 and the 293, so a
transposed digit fails rather than drifts.

The eight were chosen as the top four undescribed ids by use (`142`, `61`, `328`, `169`) plus four
whose handler is a self-contained branch a fixture can drive end to end (`318`, `81`, `161`, `119`).
Four more ids sit between them in the usage order and are _not_ derived here: `9 Color:PulseRGB`
(495 records), `324 Protection:Spell3` (436), `50 Color:BriefRGB` (243), `111 Item:CreateMagic` (233).
Naming them in this sentence is enough to satisfy the census's name arm — the weakness the bullet
above admits — so **116 is a floor, not a promise**: it counts a mention as a description, and none
of those four has one.

| id  | BG2:EE | IDS name          | handler                                                                                           | fields                                                                           | observable effect                                                                                                                                                                                                                                                                                                                                                             | use        |
| --- | ------ | ----------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 142 | 0x8e   | `Icon:Display`    | `fx_display_portrait_icon` (`FXOpcodes.cpp:4670–4682`)                                            | `Parameter2` = icon                                                              | `AddPortraitIcon(Parameter2)` unless a live `Icon:Disable` carries the same `Parameter2`; `FX_APPLIED` either way                                                                                                                                                                                                                                                             | 1875 / 593 |
| 169 | 0xa9   | `Icon:Disable`    | `fx_disable_portrait_icon` (`FXOpcodes.cpp:5253–5257`)                                            | `Parameter2` = icon                                                              | `DisablePortraitIcon(Parameter2)`; `FX_APPLIED`                                                                                                                                                                                                                                                                                                                               | 870 / 137  |
| 328 | 0x148  | `State:Set`       | `fx_set_state` (`FXOpcodes.cpp:8359–8376`)                                                        | `Parameter2` = spell state (or a HoW extstate index), `IsVariable` on the record | `IsVariable \|\| RULES_3ED` → `SetSpellState(Parameter2)`; else `Parameter2 < 11` → `EXTSTATE_SET(0x40000 << Parameter2)`; `Parameter2 == SS_KAI` (64) also writes `Modified[IE_DAMAGELUCK] = 255`; `FX_APPLIED`                                                                                                                                                              | 1182 / 106 |
| 318 | 0x13e  | `Stat:SetStat`    | `fx_set_stat` (`FXOpcodes.cpp:8163–8187`)                                                         | `Parameter2` low word = stat, high word = `NewStat` type; `Parameter1` = value   | refuses stat 256…386 and > 400 (`FX_NOT_APPLIED`); 400 → `IE_ENCUMBRANCE` (71); 387…399 → `damage_mod_map` and the record is retargeted at `DamageBonusModifier2`; otherwise `NewStat(stat, Parameter1, type)`                                                                                                                                                                | 198 / 63   |
| 61  | 0x3d   | `AlchemyModifier` | `fx_alchemy_modifier` (`FXOpcodes.cpp:2748–2763`)                                                 | `Parameter1` = value, `Parameter2` = mode                                        | mode 0 `STAT_ADD(IE_ALCHEMY)` (115), 1 `STAT_SET`, 2 sets 100 and ignores `Parameter1`, other modes touch nothing; `FX_APPLIED` always                                                                                                                                                                                                                                        | 1548 / 362 |
| 81  | 0x51   | `Cure:Deafness`   | `fx_cure_deaf_state` (`FXOpcodes.cpp:3311–3315`)                                                  | none                                                                             | `RemoveAllEffects("State:Deafness")` (0x50); `FX_NOT_APPLIED`                                                                                                                                                                                                                                                                                                                 | 81 / 41    |
| 161 | 0xa1   | `Cure:Panic`      | `fx_cure_panic_state` (`FXOpcodes.cpp:5142–5147`)                                                 | none                                                                             | `BASE_STATE_CURE(STATE_PANIC)` (0x4) and `RemoveAllEffects("State:Panic")` (0x18); `FX_NOT_APPLIED`                                                                                                                                                                                                                                                                           | 137 / 121  |
| 119 | 0x77   | `MirrorImage`     | `fx_mirror_image` `FXOpcodes.cpp:3900–3932`, `fx_mirror_image_modifier` `FXOpcodes.cpp:5106–5126` | `Parameter2 != 0` = one reflection                                               | images = caster level / 3 + 2 capped at 8 (`GetCasterLevel(IE_SPL_WIZARD)`, else `GetAnyActiveCasterLevel`); a live `MirrorImageModifier` is raised to the larger count and promoted to permanent instead of re-applied; otherwise the record is rewritten into op 0x9f, which sets `STATE_MIRROR`, `SS_MIRRORIMAGE` (66) or `SS_REFLECTION` (63) and `IE_MIRRORIMAGES` (254) | 79 / 7     |

Three laws fall out of the table that no single row states:

- **The icon pair is order-independent, not a switch.** `AddPortraitIcon`/`DisablePortraitIcon`
  write one state bit each (`Actor.cpp:2610–2624`), so a `Icon:Disable` that lands after a display
  hides it and one that lands before suppresses the add — the same net result either way. Both
  handlers return `FX_APPLIED`, so both records stay in the queue until they expire; the suppression
  is a property of the _add_, never a retroactive scan.
- **`State:Set`'s number is per-game.** One descriptor named `State:Set` binds to `0x148` on
  `bg2ee`/`bgee` and to `0x120` on `how`/`iwd`/`iwd2` `effects.ids` (`unhardcoded/*/effects.ids`);
  the handler is the same and the branch it takes is decided by `IsVariable` and `RULES_3ED`, not
  by the id.
- **Two frequently used ids have no handler of their own.** `219 ACVsCreatureType` and
  `296 Protection:Animation` are `fx_generic_effect` (`FXOpcodes.cpp:3570–3573`, an `FX_APPLIED` no-op);
  their
  law lives in the consumer — `Actor::GetDefense`'s
  `fxqueue.BonusAgainstCreature(...)` (`core/Scriptable/Actor.cpp:7356`) and the animation-change
  handler's `HasEffectWithResource(fx_protection_from_animation_ref, ...)` suppression
  (`FXOpcodes.cpp:6166`). A page that documents only the handler table would call them
  unimplemented; they are implemented as queries.

The behaviour above is driven through the real descriptor table by
[`effects.opcodes.test.js`](../../test/magic/effects.opcodes.test.js): it builds
`buildFxOpcodes()`, binds `resolveEffect` to the BG2:EE ids, and calls each handler against a
recording target — including the suppressed-add path, the three `State:Set` arms, all thirteen
`damage_mod_map` entries, the `MirrorImage` upgrade path and the zero-count refusal. Not pinned, and
not pinnable headlessly today: what an enabled icon looks like — `PCStats->EnableState(UnderType(icon))`
(`Actor.cpp:2610–2616`) writes a GUI state word and the strip that reads it lives in the presentation
layer — and every consumer of a spell state set by `State:Set` (`STATE_MIRROR` is read by the renderer,
`SS_*` by the protection handlers). The handler's own call is what the fixture can see.

#### The next eight (the tail of the actionable list)

Same rule as above: each row was re-derived from the handler and, where the handler only sets a
marker, from its consumer. Usage is `records / distinct resrefs` from the census.

| id  | BG2:EE | IDS name                  | handler                                                  | fields                                                                                      | observable effect                                                                                                                                                                                                      | use       |
| --- | ------ | ------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| 197 | 0xc5   | `Bounce:Projectile`       | `fx_bounce_projectile` (`FXOpcodes.cpp:5827–5832`)       | none                                                                                        | `STAT_BIT_OR_PCF(IE_BOUNCE, BNC_PROJECTILE)` — the bit **only**; no portrait icon, unlike its siblings (`FXOpcodes.cpp:5835–5887`)                                                                                     | 186 / 6   |
| 171 | 0xab   | `Spell:Add`               | `fx_add_innate` (`FXOpcodes.cpp:5272–5282`)              | `Resource` = spell, `Parameter2` = extra `LS_*` flags                                       | `LearnSpell(Resource, Parameter2 \| LS_MEMO, 1 << IE_SPELL_TYPE_INNATE)`, or `(1 << IE_IWD2_SPELL_INNATE) \| (1 << IE_IWD2_SPELL_SHAPE)` on an IWD book; `FX_NOT_APPLIED`                                              | 180 / 41  |
| 23  | 0x17   | `MoraleModifier`          | `fx_morale_modifier` (`FXOpcodes.cpp:1857–1874`)         | `Parameter1` = delta, `Parameter2` = type                                                   | berserk → `FX_NOT_APPLIED`; `FIXED_MORALE_OPCODE` → `BASE_SET(IE_MORALE, 10)` and `FX_NOT_APPLIED`; else `ShouldModifyMorale()` gates `STAT_MOD(IE_MORALE)`; `FX_APPLIED`                                              | 133 / 117 |
| 319 | 0x13f  | `Usability:ItemUsability` | `fx_item_usability` (`FXOpcodes.cpp:8194–8228`)          | `Parameter1` = value, `Parameter2` = IDS type (10 name, 11 script name), `Power` = polarity | sets the internal marker `Parameter3 = 1` when `Power == 0 && match` or `Power == 1 && !match`; `FX_APPLIED` always — the item check reads the marker later                                                            | 123 / 123 |
| 326 | 0x146  | `ApplyEffectsList`        | `fx_add_effects_list` (`FXOpcodes.cpp:8308–8319`)        | `Resource` = spell, `Parameter1/2` = IWD targeting                                          | `CheckIWDTargeting` gate, then `ApplySpell(Resource, target, …)`, or `ApplySpellPoint(…, fx.Pos, …)` when `Target == FX_TARGET_SELF`; `FX_NOT_APPLIED`                                                                 | 89 / 20   |
| 151 | 0x97   | `ReplaceCreature`         | `fx_replace_creature` (`FXOpcodes.cpp:4964–5007`)        | `Resource` = CRE, `Resource2` = summon, `Parameter2` = removal mode                         | 0 destroy silently (emulating the kill variables when the actor is half-dead), 1 chunky death + party removal + `~MC_KEEP_CORPSE`, 2 plain `Die`; then `SummonCreature(…, false)` — never unsummoned; `FX_NOT_APPLIED` | 87 / 87   |
| 65  | 0x41   | `State:Blur`              | `fx_set_blur_state` (`FXOpcodes.cpp:2820–2846`)          | `SourceType` = 2 is the PST non-cumulative case                                             | dead → `FX_NOT_APPLIED`; PST + already blurred + `SourceType == 2` removes the old `SourceRef` first; `INSTANT_PERMANENT` → base state else state; `ENHANCED_EFFECTS` → `PI::BLUR` icon; **`FX_PERMANENT`**            | 86 / 43   |
| 97  | 0x61   | `StrengthBonusModifier`   | `fx_strength_bonus_modifier` (`FXOpcodes.cpp:3479–3486`) | `Parameter1` = delta                                                                        | `INSTANT_PERMANENT` → `BASE_MOD(IE_STREXTRA)`, else `STAT_MOD(IE_STREXTRA)` (37); `FX_APPLIED`                                                                                                                         | 69 / 7    |

Three laws come out of this batch:

- **`Bounce:Projectile` is half a law.** The handler only sets bit 1 of `IE_BOUNCE` (253); the
  decision is the block-level gauntlet `check_type`/`CheckImmunity` (`EffectQueue.cpp:894–896`,
  `:2279–2315`), which needs the bit **and** a live `Bounce:Projectile` record whose `Parameter2` is
  the incoming projectile id, and returns `-1` (bounced) as distinct from `0` (resisted). The
  consequence is one line of `Projectile::GetTarget` (`Projectile.cpp:356–370`): a bounced projectile
  is re-pointed at its **caster**, and dropped when the caster is gone. There is no bounce target
  list, and no reflect animation in the handler.
- **`Spell:Add` is the only opcode that writes the spellbook from an effect.** Its `Parameter2` is
  not a type but extra `LS_*` bits (`:5245`, "param2 handling is a gemrb extension"), and the
  `| LS_MEMO` is load-bearing: without it `Actor::LearnSpell` returns `LSR_KNOWN` for a spell the
  actor already has (`Actor.cpp:6447–6451`). The book mask is what decides innate vs shape, and on an
  IWD book the two-bit mask forces the `FindSpellType` lookup instead of taking the single-bit short
  path (`Spellbook.cpp:475–549`).
- **Op 319's name comparison is not a deviation.** The oracle compares `fx->Resource` (a `ResRef`
  storing 8 bytes) with `GetScriptName()` (an `ieVariable` storing 32) through
  `FixedSizeString::operator==(StringView)`, which requires **equal lengths** and compares with
  `strnicmp` (`ie_types.h:103–104`, `CString.h:187–193`). The port uses `variableEquals`, which
  slices both sides to 32 and lowercases them. Those rules can only disagree for a `Resource` longer
  than 8 characters, and no record path can carry one: the field is `ReadRTrimString(8)` in EFF and
  in SPL/ITM features alike. `packages/engine-docs/test/magic/effects.item-usability.test.js` pins the reachable
  vectors (case-insensitive, length-strict) and decodes a 12-byte resource field to eight characters,
  so the equivalence argument is checked rather than asserted. Nothing to fix; the sentence exists so
  the question is not re-opened.
- **Op 319 and op 326 are markers, not actions.** Both only decide _whether_ the block applies
  (`Parameter3 = 1`, `FX_APPLIED`) or hand off to another spell. A page that reads their handler and
  stops would say they do nothing; the consumer is the item-usability check and the spell pipeline
  respectively.

The bounce and the spellbook halves are pinned:
[`effects.bounce.test.js`](../../test/magic/effects.bounce.test.js) drives the handler, the
`check_type` triad (bit without record, record without bit, matching pair), the bypass/self arms and
`Projectile::getTarget`'s re-point; [`effects.spell-add.test.js`](../../test/magic/effects.spell-add.test.js)
drives the mask law, `Parameter2 | LS_MEMO`, and a real `Spellbook` gaining one innate with a slot.
The other six rows are prose-only: three of them (`MoraleModifier`, `State:Blur`,
`StrengthBonusModifier`) would need an actor whose `Modified` book-keeping and spell-state set are
real, which the port does have — the honest reason they are not pinned yet is that their observables
are the same stat/state writes the `State:Set` and `Stat:SetStat` fixtures already cover, so a fourth
near-copy would add lines, not law; `ReplaceCreature` and `Usability:ItemUsability` need a live map or
an item, and `ApplyEffectsList` needs the spell pipeline.

#### The four that were table-only

- **`ApplyEffectsList` (326).** A handoff, not an application: `CheckIWDTargeting(Owner, target,
Parameter1, Parameter2, fx)` (`EffectQueue.cpp:2382–2435`) runs the IWD "spell protection" IDS
  table and, on a match, `ApplySpell(Resource, target, …)` — or `ApplySpellPoint(Resource, area,
fx.Pos, …)` when `Target == FX_TARGET_SELF`, which is the demon-summoning form whose payload must
  land at the effect's point rather than on the actor. Both arms return `FX_NOT_APPLIED`: the list-op
  never stays in the queue. Unpinned: the two-arm choice is only observable through a `Game`
  (`ApplySpell`/`ApplySpellPoint`); a fixture here would be a mock of the handoff. The nearest pin is
  [`effects.spell-pipeline.test.js`](../../test/magic/effects.spell-pipeline.test.js), which
  drives the payload path this op delegates to.
- **`ReplaceCreature` (151).** `gamedata->Exists(Resource, IE_CRE_CLASS_ID)` gates it (`:4941–4943`).
  Mode 0 destroys silently, and because `DestroySelf` bypasses `CheckOnDeath` it emulates the death
  variables itself when the actor is `IF_REALLYDIED` without `STATE_DEAD` (`:4946–4956`). Mode 1 is a
  chunky death: `DAMAGE_CHUNKING`, HP set to −100, `Die(Owner)`, and for a party member a real
  `LeaveParty` + `DelNPC` + `SetPersistent(-1)` plus clearing `MC_KEEP_CORPSE` so no corpse is left
  (`:4957–4971`). Mode 2 is a plain `Die`. Then the replacement is summoned with the last argument
  `false` — never unsummoned (`FXOpcodes.cpp:5015–5016`). Unpinned: every arm needs a live `Map` (destroy, die,
  leave-party, summon) and `fx.Pos` is only meaningful inside an area; the harness that would close
  it is a two-actor map fixture, not a stub.
- **`State:Blur` (65).** Dead → `FX_NOT_APPLIED`. On PST only, a re-cast with `SourceType == 2`
  removes the previous blur of the same `SourceRef` first (`:2828–2836`) — the source overload, not
  the opcode one. `INSTANT_PERMANENT` sets the base state, else the temporary one; EE adds the
  `PI::BLUR` icon. It returns **`FX_PERMANENT`**, not `FX_APPLIED`: that is what tells the queue the
  record folds into the base state when it expires.
- **`StrengthBonusModifier` (97).** `INSTANT_PERMANENT` → `BASE_MOD(IE_STREXTRA)`, else
  `STAT_MOD(IE_STREXTRA)` (`:3479–3486`); `IE_STREXTRA` is 37 (`ie_stats.h:258`). It is the
  exceptional-strength _bonus_, not `IE_STR` — a detail a reader copying the row as "strength" would
  get wrong.

#### The next six by use

The census order continues with ids that other sections already derive (op 102 on
[Spell protection](spell-protection.md#op-102-protectionspelllevel-minor-globe--fxopcodescpp3583),
op 215 and op 321 on this page's own sections). The six below had no section of their own
(`PlaySound` and `DisplayString` do appear elsewhere, but as the BCS action and as display helpers —
not as these opcodes):

| id  | BG2:EE | IDS name                 | handler                                                    | fields                                                                                                               | observable effect                                                                                                                                                                                                                                                                                                                                                    | use        |
| --- | ------ | ------------------------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 174 | 0xae   | `PlaySound`              | `fx_playsound` (`FXOpcodes.cpp:5326–5342`)                 | `Resource` = WAV                                                                                                     | a dead target is skipped; otherwise `Play(Resource, Spatial, Hits, target->Pos)`, and `ScreenAction` when there is no target; `FX_NOT_APPLIED`                                                                                                                                                                                                                       | 3040 / 727 |
| 7   | 0x07   | `Color:SetPalette`       | `fx_set_color_gradient` (`FXOpcodes.cpp:1302–1308`)        | `Parameter1` = gradient, `Parameter2` = colour location                                                              | `HackColorEffects` first (`EffectQueue.cpp:2176–2185`): a shield-slot effect whose location nibble is `0x10` is rewritten to `0x20` (off-hand); then `SetColor(Parameter2, Parameter1)`; `FX_APPLIED`                                                                                                                                                                | 2537 / 780 |
| 139 | 0x8b   | `DisplayString`          | `fx_display_string` (`FXOpcodes.cpp:4543–4577`)            | `Parameter1` = strref, `Resource` = `.src` or a 2DA                                                                  | dead → `FX_NOT_APPLIED`; a `.src` list yields a random strref (`IsVariable` plays only its sound block), else a 2DA row supplies it; a live `Protection:String` (267, `FXOpcodes.cpp:830`) holding that strref in `Parameter1` and 0 in `Parameter2` suppresses the text (`:4573`, the same gate as `EffectQueue.cpp:1245`); `DisplayStringName(…, SOUND \| SPEECH)` | 1562 / 338 |
| 240 | 0xf0   | `Icon:Remove`            | `fx_remove_portrait_icon` (`FXOpcodes.cpp:6985–6989`)      | `Parameter2` = icon                                                                                                  | removes every `Icon:Display` carrying that `Parameter2`; `FX_NOT_APPLIED`                                                                                                                                                                                                                                                                                            | 485 / 102  |
| 12  | 0x0c   | `Damage`                 | `fx_damage` (`FXOpcodes.cpp:1379–1519`)                    | `Parameter1` = amount, `Parameter2` high word = damage type, low two bits = mod type, `Parameter3` = set last hitter | `IsVariable & FistOnly` with an empty fist slot → `FX_ABORT`; `Parameter3` adds the `hitby` trigger and `LastHitter`; 3ED invulnerable targets are skipped; then `Damage(amount, type, caster, modtype, …)`; `FX_NOT_APPLIED`                                                                                                                                        | 687 / 273  |
| 0   | 0x00   | `ACVsDamageTypeModifier` | `fx_ac_vs_damage_type_modifier` (`FXOpcodes.cpp:987–1042`) | `Parameter1` = bonus, `Parameter2` = type bitmask (0 generic, 16 natural AC), `IsVariable` = "ranged only" guard     | `IsVariable` bails out (returning `FX_APPLIED`) when a shield or a two-handed weapon is held; type 0 → `AC.HandleFxBonus` and `FX_PERMANENT`; type 16 → natural AC, `FX_INSERT`; otherwise one `HandleBonus` per bit and `FX_PERMANENT`                                                                                                                              | 724 / 324  |

Three notes that the rows cannot carry:

- **`Icon:Remove` closes the icon pair.** 142 adds, 169 disables, 240 removes every _display_ record
  with the same `Parameter2` — so a spell that wants to take an icon away for good uses 240 (which
  deletes the record) where 169 only hides it while its own record lives. That asymmetry is now three
  handlers, one law, and it is pinned.
- **`Damage`'s `Parameter2` is two fields.** The damage type is the high word and the mod type the
  low two bits; `3` means "save for half" and is masked off before the call (`:1383–1387`) because
  the flag has to be set on the effect, not the call. `Parameter3` is a GemRB extension, not an EE
  field.
- **`ACVsDamageTypeModifier` has three return codes.** `FX_INSERT` for the natural-AC arm means the
  record is inserted ahead of the queue rather than appended — a reader who assumes every AC opcode
  returns `FX_PERMANENT` would lose that ordering.

### Opening effects on the BG2 demo disc

Opcode 124, Dimension Door, uses the effect's position in mode 0.
Modes 1 and 3 move the caster to the target or exchange their positions.
Mode 2 reads `IE_SAVEDXPOS`, `IE_SAVEDYPOS` and `IE_SAVEDFACE`
(`FXOpcodes.cpp:4041–4073`, `Orientation.h:63–66`). Point casting
passes the destination through to the delayed effect (`Spell.cpp:273–275`).
The shared teleport path clears movement and updates the searchmap
stamp. Searchmap fitting and the action that writes the saved position
remain pending. The demo's `SPWI402` uses mode 0 with a two-second delay.
The opening sends Irenicus to (3036, 3443).

Opcode 238, Disintegrate, checks `IE_DISABLECHUNKING` and the IDS filter
(`FXOpcodes.cpp:6933–6946`, `EffectQueue.cpp:180–238`). The demo's
`SPWI056` uses value 0, which matches any creature. GemRB rewrites the
effect to Death with type `0x200` (`FXOpcodes.cpp:1481–1483`). The engine's
`fxDisintegrate` (`plugins/FXOpcodes/handlers.js`) makes the same rewrite, the
Death handler maps `0x200` to `DAMAGE_DISINTEGRATE`, and
`Actor.checkOnDeath` destroys destructible items above Core difficulty before
the loot drop (`Actor.cpp:5834–5849`).

### Radiant Mephit casting pause

The route past the Waste Golem reaches the Radiant Mephit's `SPIN937`.
Its extended header applies opcode 165 to the caster (target 1),
with parameters 0/0, timing mode 0 and duration 2 seconds.
`PauseTarget` promotes a zero
modifier to 1, applies `STAT_MOD(IE_CASTERHOLD)` and returns
`FX_PERMANENT` (`FXOpcodes.cpp:5182–5193`). `Actor::Immobile` reads the
stat (`Actor.cpp:6702–6718`), and `Scriptable::ExecuteScript` skips
script evaluation while it is set (`Scriptable.cpp:309–310`).
The action queue still advances (`Scriptable.cpp:180–184`).
`Map::DoStepForActor` keeps a paused actor's path in place
(`Map.cpp:660–669`, `Actor.cpp:6722–6727`), and `AttackCore` resets
round timing and releases an attempted attack (`GSUtils.cpp:1549–1552`).
The expiry pass reasserts the modifier and the next refresh clears it
(`EffectQueue.cpp:1215–1219/1275–1280`). GemRB also skips its
auto-deselection test during the hold (`Actor.cpp:7926–7930`); the engine's
`Actor.updateActorState` (`core/Scriptable/Actor.js`) makes the same
`IE_CASTERHOLD` check.

## 6. What the fixtures pin

Each law above has a fixture; this page carries no progress list of its own.

- delayed-effect transitions at onset GameTime, duration expiry and NOT_APPLIED / ABORT
  tombstoning — `packages/engine/test/effectqueue-apply.test.js` (`EffectQueue.cpp:1199–1286`).
- every V2 and V1 record offset of §1 and all six timing tables of §2 (their values, the
  out-of-range answers and the `0x1000` byte truncation) as literal vectors —
  [`effects.records.test.js`](../../test/magic/effects.records.test.js) and
  [`effects.timing.test.js`](../../test/magic/effects.timing.test.js).
- opcode 321's four `timing` selectors (mode 2 alone for `+1`, all but 2 and 9 for `+2`), the
  `ieByte` truncation of `Parameter2`, and the `GameTime + futuretime` clamp —
  [`effects.remove.test.js`](../../test/magic/effects.remove.test.js).
- the `SPECIAL_UNDO` reversal of §"Dispel and scripted expiry" (mode-1 and flagged only,
  `0xffffffff - Parameter1`, resistance 0, the spell object untouched, one release) —
  [`effects.undo.test.js`](../../test/magic/effects.undo.test.js).
- target expansion: recipient order, the affiliation fallbacks, the stored ALL copies —
  [`effects.test.js`](../../test/magic/effects.test.js).
- the save roll and its school rewrite —
  [`spellcasting.saves.test.js`](../../test/magic/spellcasting.saves.test.js); and
  `DispelEffects` expiring only dispellable effects —
  `packages/engine/test/effectqueue.test.js` ("DispelEffects expires dispellable effects",
  `EffectQueue.cpp:1700–1714`).

**Not pinned by any fixture on this page.** The `RefreshEffects` ordering snapshot described in
§`Actor::RefreshEffects` — a synthetic CRE, `stats[IE_*]` at tick 0/N, two same-opcode effects
swapped — does not exist: the refresh is exercised incidentally by
`packages/engine/test/{boot,summon-creature,r1707-gap-audit-pins}.test.js`, which assert end
state, not order. The opcode-11 feedback-immunity pair is likewise unpinned. Neither is a known
defect; both are the next pins this page owes.

### PlayVisualEffect (opcode 215)

GemRB makes mode 0 a one-shot area cell at the target's position plus the
cell offset. The effect returns `FX_NOT_APPLIED` so the effect queue immediately
marks it for removal and later refreshes cannot spawn another copy
(`FXOpcodes.cpp:6150–6220`, `EffectQueue.cpp:1261–1268`). Mode 2 uses the
effect source when present and suppresses a duplicate at that source. Without
a source it uses the effect point (`Map.cpp:2496–2515`).

Mode 1 attaches a cell to the actor and marks it as effect owned. The actor
clears its active flag before reapplying effects. Opcode 215 reactivates an
existing cell, and the drawing-state update moves an inactive cell into its
release phase (`Actor.cpp:2745–2748,8608–8636`). The VVC hold duration uses
game ticks, and individual BAM frames advance on the animation clock.
The area removes the cell when its phases end
(`ScriptedAnimation.cpp:434–505`, `Map.cpp:1082–1088`). For blended VVCs the
canvas uses screen blending, which matches GemRB's source contribution scaled
by one minus the destination color (`SDL20Video.cpp:50–52`).

### Dimension Door visuals and PlaySound

Opcode 141 reads the first column of SHTABLE by row index and creates a
blended one-shot spell-hit cell
(`FXOpcodes.cpp:4630–4667`, `GameData.cpp:620–639`). Upstream puts all of them 45 pixels above their position. Port
deviation (rule 25; SPELLHIT-1): only the plain pictures of rows below 32 get that; a VVC record brings its own height,
and the later pictures stand on the ground. Upstream's table has no picture for kinds 32, 33, 34 and 37. Port deviation (rule 25;
HITPUFF-1): `correctHits` in `ee-creatures.js` names them for BG1:EE and BG2:EE as IESDP does (`op141-bgee`): a puff in gold, dark
grey or green, and the white swirl `SHAIR`. The puffs' colors are in the records `SPBOOM1` to `SPBOOM3` alone, so a row that names a
record and no picture is drawn by that projectile, without effects. In the game's files 38 spells and items use the puffs, among them the
touch of a ghast and of the mists and what slimes and goblins leave; three use the swirl, among them Clairvoyance. Parameter1 chooses
the target position when nonzero and the effect point otherwise.
SPWI402 emits two events for row 38, `SPDIMNDR`. The browser reads its VVC
frame rate, offsets and phase cycles (`ScriptedAnimation.cpp:192–270`).
Its canvas uses additive blending for these hits. Oriented VVC phases
and the palette variant for SHTABLE rows below 32 are pending.

Opcode 174 dispatches the original resource once and suppresses the
cue for dead targets (`FXOpcodes.cpp:5325–5342`). The browser plays
RIFF/WAV and Interplay ACM through Web Audio after a user gesture.
Positional playback is pending.

`decodeAcm` reads a bare ACM stream or skips the 28-byte WAVC wrapper
(`ACMReader.cpp:11–63`). The header's sample count includes all channels.
The decoder reads the least-significant bit first, unpacks each band's
linear, sparse or grouped coefficients into signed 16-bit amplitudes
(`unpacker.cpp:62–429`), then reconstructs PCM through the inverse
subband passes (`decoder.cpp:23–175`). The first pass keeps signed 16-bit
history and adds one to column zero. Later passes keep signed 32-bit
history. Output truncates to the declared sample count and shifts by
the level count (`ACMReader.cpp:66–94`).

GemRB supplies zero bytes past EOF (`unpacker.cpp:62–87`). The decoder
permits one final zero byte and rejects further truncation. Both
`EFF_M09` and `EFF_M08` require that padding. The real-data test compares
every PCM sample against hashes from GemRB's original unpacker and
subband decoder. Chromium verifies that Dimension Door starts a
stereo Web Audio source for the original cue.
The demo census decoded all 4,112 WAVC/ACM resources.

### A creature arrives, then acts (SUMMON-HOLD-1)

`SummonCreature` plays an arrival animation and hides the creature for nine tenths of it (`Interface.cpp:1800–1816`).
Upstream's reference is called `fx_summon_disable_ref` but asks for `AvatarRemovalModifier`, which only hides. The
creature's scripts ran on, and since a hidden creature stops nobody (`Actor.cpp:10889–10894`), a pack ran unseen
through each other and appeared three seconds later on one and the same spot.

Port deviation (AGENTS.md rule 25): it asks for `SummonDisable`, opcode 271, with mode 1. That hides the creature and
also sets `IE_SUMMONDISABLE`, which pauses its scripts (`FXOpcodes.cpp:7428–7437`, `Scriptable.cpp:309–310`). IESDP
describes the mode the same way. The creature now stands where its arrival played and moves off afterwards.

### A draining hit (DRAIN-CAP-1)

`Damage` (opcode 12) can feed what it takes to somebody. The flags are in the "special" field (IESDP opcode 12, BGEE):

| Bit     | Meaning                                                                  |
| ------- | ------------------------------------------------------------------------ |
| 0       | The target loses, the attacker gains                                     |
| 1       | The same with the sides swapped: the attacker loses, the target gains    |
| 3 and 4 | As bits 0 and 1, but extra hit points from several drains do not add up  |
| 6       | Takes no more than the drained side has left, keeping its `MINHITPOINTS` |
| 7       | Takes no more than the fed side is missing                               |

The port differs from upstream in three places (rule 25):

- Upstream swaps bits 6 and 7 (`Actor.cpp:4495–4515`). All of BG2:EE's drains carry bit 6, so Larloch's Minor Drain,
  Vampiric Touch, the two powers of Bhaal like them, the Sword of Chaos and the vampires' blows did nothing while the
  attacker was unhurt.
- With the sides swapped, upstream adds the points to the target and takes them away again (`:4558`, `:4566`). The
  Vampire's Revenge (SW1H19) says that it "heals the target", and now it does.
- Points beyond the attacker's normal maximum were lost ("TODO: drains currently ignore desired non-cumulativeness",
  `:4554`). They now stay as a `MaximumHPModifier` (opcode 18) for the duration of the damage effect: 60 seconds for
  Larloch's Minor Drain ("after 1 turn"), 300 for Vampiric Touch ("for 1 hour"). A drain without a duration does not
  heal beyond the maximum, as the Sword of Chaos says.

With bit 3 the extra points use type 6 of opcode 18, which only the Enhanced Editions have: several such effects can sit
side by side, and only the largest counts. IESDP's example is pinned as a test: a mage at 3 of 4 hit points who drains
4 has 7 of 7, then 8 of 8, and never more. Tests: `r2337-bolts-drains-dice.test.js`, `tests/integration/spell-damage.test.js`.

## ChangeWeather — op 320 (re-verified r1472)

`fxChangeWeather` (`plugins/FXOpcodes/handlers.js`) ports `fx_change_weather`
(FXOpcodes.cpp:8092, effects.ids 0x140): `Game::StartRainOrSnow(false, Parameter1 &
WB_TYPEMASK)`. Weather types (Game.h:78–82): 0 normal / 1 rain / 2 snow / 3 fog;
`WB_TYPEMASK = 3` is named beside the handler the way the EAM_* allegiance modes are,
because the rest of the word is not a type (rain/wind/lightning intensity lives in bits
2–8).

`Game.startRainOrSnow(conditional, w)` (`core/Game.js`) ports `Game::StartRainOrSnow`:

- the conditional arm skips a rain/snow request when `WeatherBits` already has
  rain/snow. Note `WB_FOG=3` carries both rain/snow bits, so a conditional fog
  request is skipped too (GemRB parity).
- `WeatherBits = w | WB_HASWEATHER(0x200)`.
- the lightning/snow/rain default sounds go through `getAudioPlayback()` (the audio
  contract), and the particle type/phase/colour go through `Particles`; there is no
  host seam for the weather itself — the engine owns both.

EFFECT_NO_ACTOR (no target needed); FX_NOT_APPLIED (:8063). Pinned by
`fxopcodes.test.js` (the handler's mask) and `game-weather.test.js` (the game side).

## CastingGlow — op 140 (re-verified r1472)

`fxCastingGlow` (`plugins/FXOpcodes/handlers.js`) ports `fx_casting_glow`
(FXOpcodes.cpp:4582, effects.ids 0x8c). The casting-glow VVC uses
`gamedata.castingGlows[Parameter2]` (or `castingHits[Parameter2]` in the Parameter4
SpellCastEffect mode); an out-of-table Parameter2 falls back to a Sparkle copy
(`ApplyEffectCopy(fx_sparkle_ref, …)`, :4611). The animation is offset by
`Projectile::GetStartOffset(target)` and its Z by `ProHeights` (dragon when the target is
`GA_BIGBAD`, `None` for PST), blended, given `Duration − GameTime` (or 10000), flagged
`IE_VVC_STATIC` and attached to the target. The termination sound plays when
`Duration − GameTime == 1 && Resource` (:4622). FX_NOT_APPLIED (:4627) — the VVC is not a
queue effect.

`gamedata.castingGlows/castingHits/castingSounds` come from
`GameData.initCastingGraphics()` (`core/GameData.js`), the port of the SPLImporter
`Initializer` (SPLImporter.cpp:16–40: cgtable.2da columns glow/sound/hit, `*` = empty, for the sound −1).
Upstream runs it at plugin init only because the table manager is not alive earlier; the
port runs it on first use, which is the same table read. Pinned by `fxopcodes.test.js`.

## Effect ownership: AddEffect copies (round 1505)

`EffectQueue::AddEffect(std::unique_ptr<Effect> fx, bool insert)` takes a **unique_ptr** and
then copies the pointee into the deque (`EffectQueue.cpp:407–414`):

```cpp
if (insert) effects.push_front(*fx);
else        effects.push_back(*fx);
```

The unique_ptr is the part that matters: a caller cannot hand over an `Effect` it still holds,
so the queue is the only owner and the in-place mutations the queue performs on a queued effect
(`TimingMode` on every ApplyEffect branch, `Duration` in the absolute/secondary-delay arms,
`Parameter1..3` in the modifier and decrease-key opcodes) can never reach the resource the effect
came from.

The port stored the caller's object. That is invisible for effects built by `CreateEffect`, but
`Spell`/`Item` keep their decoded `effects` array on the cached resource
(`GameData` caches by resref), so a queued effect that pointed into it rewrote the spell or item
for **every later cast**: a second cast inherited the first cast's expired timing, decremented
parameters and rewritten points. `addEffect` now copies (`Effect#clone`, the port of
`Effect.cpp:26–88`) and keeps a non-`Effect` stand-in by reference with a logged WARNING (rule 12
— only an `Effect` knows how to copy itself, and a host/test seam value must not crash a cast).

Pinned in `packages/engine/test/r1505-addeffect-copies.test.js`. Consequence for tests: a pin
that drives a queued effect (expiry, parameter decrease, `ModifyEffectPoint`, say) must assert on
`queue.effects[i]`, never on the object it passed in — 19 older pins did the latter and were
updated in the same round.

## Stored spells: CastSpellOnCondition (op 232) and CreateContingency (op 234)

The contingency family is **one payload and one editor**: op 234 raises the editor, and the record
it writes — op 232 `CastSpellOnCondition` — is what fires (`FXOpcodes.cpp:6756`, the effect name at
`:827`). The same handler is also Fire Shield's ("cast a spell when a trigger is true"), so
"contingency" is a _mode_ of op 232 and not an opcode of its own: `Parameter3 != 0` is the mode
(`:6486–6500`), and it does three things — on first apply the four spell slots are spent from the
spellbook (`HaveSpell(…, HS_DEPLETE)`, `:6502–6516`), the `PI::CONTINGENCY` icon goes up
(`:6519–6521`), and a firing removes the effect instead of leaving it queued (`:6731–6734`).

| field          | meaning                                                                                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Parameter1`   | cast target: 0 = myself, 1 = `LastHitter` (abandoned when that is the owner itself, `:6534–6537`), 2 = nearest enemy, 3/anything else = nearest (`:6527–6547`)             |
| `Parameter2`   | the condition, `COND_*` 0…21 (`includes/opcode_params.h:44–65`)                                                                                                            |
| `Parameter3`   | non-zero = stored contingency (the three effects above); 0 = a persistent Fire-Shield-style trigger                                                                        |
| `IsVariable`   | the extra operand of the parametric conditions (`:6603–6627`); the EEs overload the same word as a feature bitfield, which this code does **not** interpret (`:6632–6634`) |
| `Resource`…`4` | up to four spells, cast in that order                                                                                                                                      |
| `Power`        | the level all four are cast at (`:6689`)                                                                                                                                   |

The condition table (`:6562–6670`), one row per `Parameter2`:

| #   | IDS name        | what the code evaluates                                                                                                     | checked every round? |
| --- | --------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 0   | `GOTHIT`        | a queued `HitBy([ANYONE])` trigger (`trigger_hitby`, `TEF_PROCESSED_EFFECTS`)                                               | no — every frame     |
| 1   | `NEAR`          | `GetNearestEnemyOf(map, target, ORIGIN_SEES_ENEMY) != null`                                                                 | yes                  |
| 2   | `HP_HALF`       | `GetBase(IE_HITPOINTS) < GetStat(IE_MAXHITPOINTS) / 2` (integer division)                                                   | yes                  |
| 3   | `HP_QUART`      | the same against `/ 4`                                                                                                      | yes                  |
| 4   | `HP_LOW`        | the same against `/ 10`                                                                                                     | yes                  |
| 5   | `HELPLESS`      | `IE_STATE_ID & STATE_CANTMOVE` — the comment says `STATE_HELPLESS`, the code tests `CANTMOVE` (`:6548–6550`)                | yes                  |
| 6   | `POISONED`      | `IE_STATE_ID & STATE_POISONED`                                                                                              | yes                  |
| 7   | `ATTACKED`      | a queued `AttackedBy([ANYONE])` trigger                                                                                     | no                   |
| 8   | `NEAR4`         | `GetNearestOf(…, ORIGIN_SEES_ENEMY)` non-null **and** the selected cast target within 4 feet of the _target_ (`:6561–6567`) | yes                  |
| 9   | `NEAR10`        | the same with 10                                                                                                            | yes                  |
| 10  | `EVERYROUND`    | `true`                                                                                                                      | yes                  |
| 11  | `TOOKDAMAGE`    | a queued `TookDamage()` trigger                                                                                             | no                   |
| 12  | `KILLER`        | a queued `Killed()` trigger (BGEE: Dorn's sword)                                                                            | no                   |
| 13  | `TIMEOFDAY`     | `GameScript::TimeOfDay` with `int0 = IsVariable`, and only when the cast target _is_ the target (`:6588–6594`)              | yes                  |
| 14  | `NEARX`         | nearest-of seen non-null **and** within `IsVariable` feet — this row uses `nearest`, rows 8/9 use `actor` (`:6592–6596`)    | yes                  |
| 15  | `STATECHECK`    | `IE_STATE_ID & IsVariable`                                                                                                  | yes                  |
| 16  | `DIED_ME`       | a queued `Die()` trigger — **never fires, see below** (`FXOpcodes.cpp:6635–6639`)                                           | no                   |
| 17  | `DIED_ANY`      | `GameScript::EvaluateString(target, "Died([ANYONE])")` — **never fires, see below** (`:6640–6643`)                          | no                   |
| 18  | `TURNEDBY`      | a queued `TurnedBy([ANYONE])` trigger — **never fires, see below** (`:6646`)                                                | no                   |
| 19  | `HP_LT`         | `GetBase(IE_HITPOINTS) < IsVariable`                                                                                        | yes                  |
| 20  | `HP_PERCENT_LT` | `GetBase(IE_HITPOINTS) < IsVariable * GetStat(IE_MAXHITPOINTS) / 100`                                                       | yes                  |
| 21  | `SPELLSTATE`    | `HasSpellState(IsVariable)`                                                                                                 | yes                  |

Three of those rows are dead, and not by accident of the port: rows 16, 17 and 18 assign their
result to `condition` (`:6637`, `:6642`, `:6646`) while the other trigger rows assign to `entry`, and
the per-frame arm then _overwrites_ `condition` with `entry != nullptr` (`:6687`) — so a stored
contingency on `Die()`, `Died([ANYONE])` or `TurnedBy([ANYONE])` can never fire, however true the
trigger is. All three are kept verbatim (the port matches at `handlers.js:4748–4758`); the pin below
asserts the silence rather than the intent, so "fixing" it shows up as a failing test.

"Every round" is a **modulo on the caster's own clock**, not a timer: an actor uses
`Ticks % GetAdjustedTime(round_size)` and a non-actor `AdjustedTicks % round_size` (`:6636–6652`),
so a stored contingency added mid-round waits for the next tick where the modulo is zero. The
frame-rate arms are debounced instead: the same cast target may not fire again within
`defaultTicksPerSec / 2`, remembered in `Parameter4` (the actor id) and `Parameter5` (the GameTime),
`:6655–6661`.

Firing casts the stored spells with `Owner->DirectlyCastSpell(actor, ref, fx->Power, true, false)`
(`:6689`) — the upstream comment above it spells the four flags out: _no casting animation, no
deplete, instant, no interrupt_. The `COND_GOTHIT` row alone adds a range check first: the spell's
own distance is compared with `WithinPersonalRange`, and a failure displays
`HCStrings::ContingencyFail` and skips that one spell (`:6678–6687`). `GOTHIT`'s screenshot-worthy
quirk is in rows 8/9 above: they compute `nearest` and then range-test `actor`, the _selected_ cast
target, while row 14 tests `nearest`. Both are kept verbatim in the port
(`plugins/FXOpcodes/handlers.js:4714–4745`), because "fixing" either silently changes when a
contingency fires.

Op 234 (`:6722–6745`) is the editor trigger, in this order: cutscene mode refuses
(`if (core->InCutSceneMode()) return FX_NOT_APPLIED`, `:6727`); a duplicate source
(`HasEffectWithSource(fx_contingency_ref, fx->SourceRef)`) displays `HCStrings::ContingencyDupe`
and refuses (`:6729–6732`); a party member sets `P0/P1/P2` in the GUI dictionary, raises
`EF_SEQUENCER` and records `objects.LastSpellOnMe` so the window can find the spell
(`FXOpcodes.cpp:6769–6776`). It always returns `FX_NOT_APPLIED` — it is an action, never a queued effect.

The sequencer trio mirrors it with two asymmetries worth knowing:

- op 256 `Sequencer:Store` (`FXOpcodes.cpp:7187–7207`) is the payload carrier: `PI::SEQUENCER` icon, the same
  `FirstApply && Parameter3` depletion block, and **`FX_APPLIED`** — it stays queued so op 258 can
  find its resrefs.
- op 257 `Sequencer:Create` (`:7210–7228`) has **no cutscene veto** (op 234 does), guards on
  `fx_spell_sequencer_active_ref` with `HCStrings::SequencerDupe`, and writes
  `P2 = Parameter2 | (2 << 16)` — the tag that tells the shared window this is a sequencer, not a
  contingency. The window half is [the casting window](casting-window.md)'s.
- op 258 `Sequencer:Activate` (`FXOpcodes.cpp:7231–7252`) needs an actor owner and a live `Sequencer:Store`
  record, casts its four resrefs at `fx->CasterLevel` with `keepStance = false` (`:7245–7248` —
  audible, unlike op 146's nested casts), then marks the store record
  `FX_DURATION_JUST_EXPIRED` (`:7251`).

**Port deviation (rule 25; SEQUENCER-1).** Op 258 names in its resource the sequencer it belongs to, and the port releases
that one; upstream takes the first of the queue. In the Enhanced Editions op 260 does the same at a place. GemRB keeps the
crash of BG2 under that number, so the port's tables rename the row (`data/unhardcoded/rows.js`). When every stored spell
is cast at a place, the window teaches `SPWI420P`, else `SPWI420D` (IESDP ops 257, 260).

### Seven Eyes (SEVENEYES-1)

**Port deviation (rule 25).** IWD:EE casts seven effects of op 335, one for each eye, and one of op 336 for the picture.

| Field of op 335 | Meaning                                                          |
| --------------- | ---------------------------------------------------------------- |
| Parameter1      | spell state, 48–54                                               |
| Parameter2      | row of `7EYES.2DA`; −1 keeps the eye for its whole time          |
| Special         | group of the picture, 0 in the game's spell                      |
| Resource        | the ability it grants, `SPIN107`–`SPIN113`, which spends the eye |

Upstream shifts the state bit by `special`, so all seven were the Eye of the Mind, and it looks for the effects of the older
games when an eye is used up, so none went out (`FXOpcodes.cpp:8554–8565`). In the port the row decides. An effect that
passed every resistance and save meets `7EYES.2DA`: a cell is an opcode, `12*<damage type>`, or a spell. The first eye
that names it blocks it, says so, and ends with its ability (`core/SevenEyes.js`). Weapon hits and elemental damage reach
the eye where upstream asks for it, in the attack and in `Actor::Damage`.

Op 336 draws `#7EYES1<letter>` behind the head and `#7EYES2<letter>` in front; G is seven eyes, A is one.

`ContingencyFail`, `ContingencyDupe` and `SequencerDupe` are the three messages this family owns;
the port keeps all three (`handlers.js:4803`, `:4804`, `:4070`).

[`effects.contingency.test.js`](../../test/magic/effects.contingency.test.js) pins the 22
`COND_*` ids as literals, the `Parameter1` selector, the three HP thresholds with a `maxhp` that
makes the integer division visible, the per-round/per-frame split, the debounce, the `Parameter3`
mode (depletion, icon, self-destruct), the `DirectlyCastSpell` arguments, and op 234's cutscene,
duplicate and dictionary arms, and the three dead rows above (a queued `Die()` or
`TurnedBy()` trigger and a true `Died([ANYONE])` all leave the spell uncast). What it cannot see is the map geometry — rows 1, 8, 9 and 14 ask
`Map` for neighbours and personal-space distances, and `COND_GOTHIT`'s range check needs a real
`SPL ` with a projectile distance — so those rows are pinned by name and number only until a
`Map`-bearing fixture exists (the missing scene: a `Map` with two actors whose personal-space
distance is known, and one `SPL ` whose extended header carries a projectile distance).

## The protection setters — opcode 101, 206, 267 and 324

The next four undescribed ids by shipped records are one shape, and a table of their _fields_ would
mislead: each is a marker whose meaning lives in a consumer, not in its handler. The four handler
bodies are one-liners (`FXOpcodes.cpp:3577–3581`, `:5917–5925`, `:7366–7370`, `:8251–8297`); the
behaviour is in the queue scans that read the records (`EffectQueue.cpp:746–764`, `:789–807`,
`:1244–1249`) and, for op 324, in the IWD ids gate in front of them.

| id  | IDS name            | handler                       | what the handler does                                                            | what reads the record                                               | records / resrefs |
| --- | ------------------- | ----------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------- |
| 101 | `Protection:Opcode` | `fx_protection_opcode`        | `IE_IMMUNITY \|= IMM_OPCODE` (2, `EffectQueue.h:64`); no field is read           | `CheckOpcodeImmunity`, `EffectQueue.cpp:754`                        | 2329 / 247        |
| 206 | `Protection:Spell`  | `fx_resist_spell`             | resref test; unequal → `IE_IMMUNITY \|= IMM_RESOURCE`, equal → `FX_ABORT`        | the source-resref scan, `EffectQueue.cpp:797`                       | 2346 / 207        |
| 267 | `Protection:String` | `fx_protection_from_string`   | `fx->Parameter2 = 0`, `FX_APPLIED` — nothing else                                | the display gate, `EffectQueue.cpp:1245` and `FXOpcodes.cpp:4573`   | 2275 / 225        |
| 324 | `Protection:Spell3` | `fx_resist_spell_and_message` | IWD ids gate → rewrite own opcode to `Protection:Spell2` → resref test → message | the source-resref scan at `EffectQueue.cpp:801`, after that rewrite | 436 / 70          |

**The `IMM_*` bits are a summary, not the mechanism.** Upstream says so itself: "normal immunities;
usually checked against the opcode directly, ignoring IE_IMMUNITY" (`EffectQueue.h:62`). Nothing in
`core/` blocks an effect by testing `IE_IMMUNITY`; the only readers are the guardian bit
(`Triggers.cpp:4161`, `Actor.cpp:7774`) and the any-immunity trigger `HasImmunityEffects`
(`Triggers.cpp:4179–4187`). Every refusal below is a scan of the target's queue, which is why a
handler that only sets a bit still has teeth.

**101 — the blocked opcode sits in `Parameter2`.** The gate is
`HasEffectWithParam(101-ref, fx->Opcode)` (`EffectQueue.cpp:754`), which is `HasOpcodeWithParam`
(`:1774–1784`) — it matches the record's `Parameter2` (`MATCH_PARAM2`, `:1317`), and only on a live
timing mode (`IsLive`, `:1303–1307`). `Parameter1` is never read. The shipped data agrees: all
**2329** BG2:EE records carry `Parameter1 == 0` and **58 distinct `Parameter2`** values (1, 3, 5, 6,
10, 12, 13, 15, 16, 19, 20, 23, 24, 25, 38, 39, 40, 43, 44, 45, 49, 55, 74, 76, 78, 80, 93, 94, 106,
109, 115, 116, 126, 128, 134, 135, 137, 151, 154, 157, 158, 165, 168, 175, 185, 209, 210, 211, 213,
216, 217, 222, 224, 235, 238, 241, 246, 299) — the blocked opcodes. Three consequences worth
knowing: a hit refuses **that effect** (`FX_NOT_APPLIED` plus a MESSAGE-level log, `:754–756`) and not
the rest of the spell; there is no self and no `MagicAttack` exemption here (the TODO at `:749` asks
for one), unlike the level and school scans which both test `!self` and the school scan `!pierce`
(`:789`, `:816`); and `Protection:Opcode2` is the same handler (`FXOpcodes.cpp:647`) behind a
**fatal** scan — `FX_ABORT` (`EffectQueue.cpp:758–763`, kept for the totlm `spin166` case) kills the
whole incoming block rather than one effect, which is the IWD half of the family.

**206 — immunity by source resref, not by parameter.** The scan is
`HasEffectWithResource(206-ref, fx->SourceRef)` (`:797`), skipped entirely when `SourceRef` is empty
(`:795`), and it compares the record's `Resource` field with the incoming effect's source,
case-insensitively over `ResRef`'s 8 characters (`includes/ie_types.h:104`; length first, then
`strnicmp` — `core/Strings/CString.h:184–190`, `HasOpcodeWithResource` at `EffectQueue.cpp:2072–2082`).
No parameter participates, and the data shows it: across 2346 records `Parameter1` is `0xFFFFFFFF` in
1413 of them (an arbitrary actor id in the rest) and `Parameter2` is 0 in 1587. The handler's own `Resource != SourceRef`
test decides something else — whether _this_ record is the effect of the very spell being protected
against. Unequal (the normal case) sets the mirror bit and stays applied; equal returns `FX_ABORT`,
which is how a protection spell stops itself from being resisted (`FXOpcodes.cpp:5923–5924`: "this has effect only
on first apply, it will stop applying the spell").

**267 — a strref mute, not an effect veto.** The handler's whole body is `fx->Parameter2 = 0`
(`:7366–7370`), and that assignment is the law: the display gate looks for the pair
(`Parameter1` = the strref, `Parameter2` = 0) at `EffectQueue.cpp:1245`, and the shipped records carry
a second value there (216, 45, 23, 5, 78, …) that the handler discards. What it suppresses is the
effect's **own descriptor string** on first apply (`ed.Strref`, `:1234–1246`), so it silences any
effect's message, not only `DisplayString` (139) — which reaches the same gate from its own body
(`FXOpcodes.cpp:4573`) and is where the mass-cure spam guard lives.

**324 — 206 plus a message, and a permanent rewrite.** In order: the IWD ids gate
`CheckIWDTargeting(Owner, target, Parameter1, Parameter2, fx)` (`:8253–8255`); the record's own
`Opcode` is replaced by `Protection:Spell2`'s id (`:8259`) so that a record which lingers degrades
into the plain resref check at `EffectQueue.cpp:801`; the 206 resref test follows, with `FX_APPLIED` on
the unequal arm (it is that rewrite, not this handler's return, that keeps the protection alive); and
on the equal arm the resource is resolved to a name — ITM `ItemName`, else SPL `SpellName`, else the
EE-only 7-character truncation of the resref tried as a spell (`:8233–8254`) — the `RESOURCE` token is
set and `HCStrings::ResResisted` is shown at the target, and only then `FX_ABORT`. The gate's grammar
is a 2DA lookup: `Parameter2` indexes the game's `spellprot` table (`gamedata->GetSpellProt(type)`,
`EffectQueue.cpp:2384`), and a row whose value is `0xffffffff` means "anything", taking the value from
`Parameter1` (`:2394–2396`). The shipped data uses both halves: 324's `Parameter2` is the row index —
0, 2, 15, 19, 22, 25, 43, 55, 76, 77, 104, 105, 106, 113 and 144, with row 104 the busiest at 133
records — and `Parameter1` is the operand (120, 132, 175, 250 …).

The per-game numbering is why these four have to be named rather than numbered:
`0xce` (206) is `Protection:Spell` in BG2 and BG2:EE (`unhardcoded/bg2ee/effects.ids:208`) but
`Protection:Spell2` in IWD/HOW/IWD2 (`unhardcoded/iwd/effects.ids:208`); the EEs carry a second,
differently numbered `Protection:Spell2` record and number `Protection:Spell3` themselves (`:350`,
`:325`), while IWD gives its own number to `Protection:Spell3` (`unhardcoded/iwd/effects.ids:294`).
GemRB binds names to numbers through each game's `effects.ids` (`EffectQueue.cpp:65–119`), so one
handler serves different ids per game and the same id means different handlers — the port mirrors that
with per-game tables (`packages/engine/src/data/unhardcoded/{bg2,bg2ee,iwd}.js`), which is also why its
`handlers.js:3756` comment "_op 0xce_ `Protection:Spell2`" is right for IWD and wrong for BG2.

What the display half still cannot show headlessly: the text itself. `DisplayStringName` and
`DisplayConstantStringName` go through the host's message service, so the pin asserts the _decision_
(the gate's boolean and the token write) and not the rendered line.

## `Spell:Remove` — opcode 172

`fx_remove_spell` (`FXOpcodes.cpp:5286–5308`) is a spellbook edit, not an effect: it never touches the
queue and always returns `FX_NOT_APPLIED`, so nothing is left to expire. `Parameter2` picks the arm.

| `Parameter2` | code                                                                          | what it removes                                                                                                                                  | `Parameter1` |
| ------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| 0 (default)  | `onlyknown = Resource.length() == 8`, then `RemoveSpell(Resource, onlyknown)` | every `knownSpells` entry of that resref, in every book type; the flag decides whether the memorised copies go too (`Spellbook.cpp:428–442`)     | unused       |
| 1            | `do {} while (HaveSpell(Resource, HS_DEPLETE))`                               | memorised copies, one per iteration, until none is left (`Spellbook.cpp:280–300`); the known list is untouched; at least one attempt always runs | unused       |
| 2            | `while (fx->Parameter1--) HaveSpell(Resource, HS_DEPLETE)`                    | `Parameter1` memorised copies, or fewer if the book runs out                                                                                     | copies       |

Two traps hide in that table. First, the 8-character test does **not** buy a prefix match: `ResRef`
compares length before content (`core/Strings/CString.h:184–190`), so a truncated `Resource` (say
`SPWI30` for `SPWI304`) equals no `SpellResRef` and arm 0 removes nothing at all — the flag only
chooses whether memorisation follows the known entry. The shipped names are 7 or 8 characters, so both
policies occur: **950** of the 1011 records carry a 7-character resref (`onlyknown` false — known entry
and memorisation go) and **61** an 8-character one (the known entry only). Second, arm 2 writes to the persisted effect: the terminating test is
`fx->Parameter1--`, so the field ends at `0xFFFFFFFF`, and a `Parameter1` of 0 decrements once to
`0xFFFFFFFF` while removing nothing. `HaveSpell(…, HS_DEPLETE)` spends the first memorised copy whose
`Flags` is still set (`DepleteSpell`, `Spellbook.cpp:925–932`) — the slot is used up, not deleted.

The shipped data uses arm 0 (977 records), arm 1 (17) and the value 3 (17 records), which is not a
`case` and therefore falls into `default` — the C++ switch has arms 1 and 2 only, so 3 behaves as 0.
Nothing on this install uses arm 2. The port keeps all three arms (`handlers.js:2876–2929`) with one
deliberate difference: arm 1 is bounded by `countSpells + 1` and a 1024-attempt ceiling (rule 21),
because upstream's `do {} while` trusts `HaveSpell` to go false; arm 2 keeps the `0xFFFFFFFF`
residue. Its comment on that function says "_op 0x93_", which is `Spell:Learn` (147);
`Spell:Remove` is `0xac` (172) — the neighbour's number, not a behavioural defect.

[`effects.immune.test.js`](../../test/magic/effects.immune.test.js) drives all five handlers
through the real FX table and pins the laws above: 101 refuses the effect whose opcode equals the
record's `Parameter2` and keeps the one that only matches `Parameter1`; the `Protection:Opcode2` scan
aborts instead; 206's two arms; 267's `Parameter2 = 0` and the display gate it feeds; 324's rewrite,
its gate and its message decision; 172's three arms, the truncated-resref trap and the `0xFFFFFFFF` residue.
[`effects.immune.bg2ee.test.js`](../../test/magic/effects.immune.bg2ee.test.js) pins the shipped
shapes — 101's all-zero `Parameter1` with 57 distinct blocked opcodes, 206's unused parameters, 267's
discarded second value, 324's type/value split and 172's `{0: 977, 1: 17, 3: 17}` histogram over the
7/8-character split — by
walking the install's own `chitin.key`, so the prose cannot drift from the data.

## The colour writes — opcode 8, 9 and 50

Three opcodes with one shape, and the largest undescribed family left that carries real code: `Parameter1`
is a colour, `Parameter2` a location byte plus (for the pulse forms) a speed byte, and the handler writes
the actor's **renderer state**, not a stat. No refusal paths, no queue scan — the whole law is the field
decode and the two guards inside `Actor::SetColorMod`.

| id  | IDS name         | handler                                        | location            | speed                       | return                                       | records / resrefs |
| --- | ---------------- | ---------------------------------------------- | ------------------- | --------------------------- | -------------------------------------------- | ----------------- |
| 8   | `Color:SetRGB`   | `fx_set_color_rgb` (`FXOpcodes.cpp:1311–1319`) | `Parameter2 & 0xff` | `-1` (steady)               | `FX_APPLIED`                                 | 296 / 87          |
| 9   | `Color:PulseRGB` | `fx_set_color_pulse_rgb` (`:1331–1339`)        | `Parameter2 & 0xff` | `(Parameter2 >> 16) & 0xff` | `FX_APPLIED`                                 | 495 / 140         |
| 50  | `Color:BriefRGB` | `fx_brief_rgb` (`:2503–2512`)                  | `0xff` (global)     | `(Parameter2 >> 16) & 0xff` | `FX_NOT_APPLIED` (one flash, no record left) | 243 / 95          |

The colour is `Color::FromBGRA(Parameter1)` (`includes/RGBAColor.h:73–76`): `r = p >> 8`, `g = p >> 16`,
`b = p >> 24`, `a = p` — so a record's `Parameter1 = 0xAABBGGRR` reads as a low byte of alpha. Every
shipped colour in the samples has that low byte zero, i.e. the writes are pure tints. The one pre-handler
fixup is `EffectQueue::HackColorEffects` (`core/EffectQueue.cpp:2176–2186`): if the record's
`InventorySlot` equals the actor's shield slot, a gradient nibble of `0x10` is rewritten to `0x20`
(off-hand paperdoll colour); otherwise it does nothing.

**61 in the Enhanced Editions (SPELLGLOW-1).** There it is "Creature RGB color fade" (IESDP), with the fields of op 50: the creature is in the
colour at once, and the colour fades over `speed` steps of 40 ms. GemRB has it as a TODO (`FXOpcodes.cpp:2747`) and runs `AlchemyModifier`, which shows
nothing and keeps the record for good. 558 spells and items of IWD:EE use it, 362 of BG1:EE and 505 of BG2:EE: nearly every blessing, cure and curse.
**Port deviation (rule 25):** `fxFadeRGB` starts the global modifier in the middle of its wave, locked, and leaves no record. The classic games keep the skill.

`Actor::SetColorMod(location, type, speed, color, phase = -1)` (`core/Scriptable/Actor.cpp:8160–8195`)
then applies two guards that a reader of the opcode table alone would miss:

- `location == 0xff` selects the **global** modifier (`GlobalColorMod`, `CharAnimations.h:163`), and the
  phase argument is a lock switch, not a timer: `locked = !phase` (`:8128`), so op 50's explicit **phase
  0 locks the slot** and any later call with a nonzero phase is refused while it is locked (`:8127`),
  whereas the pulse ops pass no phase (`-1`) and so write and unlock. A stored phase past `2 * speed`
  wraps to 0 (`:8174`). The port comment at `handlers.js:2649` says "unlocks"; the oracle says lock.
- every other location is refused when `location & 0xffffffc8` is non-zero (`:8140`) — only bits 0–2, 4
  and 5 may be set, i.e. 0…7, 16…23, 32…39 and 48…55 — and a surviving value is remapped
  `00xx0yyy → 000xxyyy` by `(loc & 7) | ((loc >> 1) & 0x18)` (`:8141`) into one of the eight slots per
  [color location](../presentation/avatar-selection.md#color-locations): body, weapon, offhand, helmet.

The type is `RGBModifier::ADD` for all three (`core/Palette.h:19–30`: NONE, ADD, TINT, BRIGHTEN — TINT is
op 0x33's, BRIGHTEN op 0x34's). What the shipped data puts in the two bytes (measured over the same 4515
SPL/ITM records as the census): op 9's locations are 0…6, 16…18, 20 and 21 with **181** records on `0xff`
(global) and its speeds cluster at 20 (145), 30 (42), 40 (39), 45 (33), 50 (34), 55 (24), 65 (24), 90 (24)
and 0 (27, which `SetColorMod` treats like a steady write); op 8 is the steady form and carries speed 0 in
**all 296** records — the field is simply ignored; op 50 always writes the global slot, so its low byte is
meaningless in the record (228 show 0, 14 show 255) and its speeds are 20 (111) and 25 (101) in the main.

What no headless pin can show is the palette substitution itself — `SetupRGBModification`/`applyMod`
(`CharAnimations.cpp`) builds a new palette per frame; the driver applies it. The pin below asserts the
call arguments (`location`, `type`, `speed`, the decoded `Color`), which is where every defect would be.

## `Protection:Animation` — opcode 296

`fx_generic_effect` is the handler (`FXOpcodes.cpp:3570–3574`, descriptor at `:643`), and its body is
`return FX_APPLIED;` — the record exists only so that it _stays in the queue_. The consumer is op 215:
`PlayVisualEffect` drops its VVC when the target holds any live `Protection:Animation` record whose
**`Resource`** equals the VVC's resref (`FXOpcodes.cpp:6166–6169`, `HasEffectWithResource` →
`EffectQueue.cpp:2072–2082`, case-insensitive over `ResRef`'s eight characters). It is therefore the same
resref-scan shape as op 206 and not a stat write, and two consequences follow that the field table alone
does not give:

- `Parameter2` is **not read**. The shipped records carry values anyway — 0, 5, 23, 24, 106, 109, 128, 175
  and 185 — and those are op 101's blocked-opcode vocabulary reused by the EE data, ignored here.
- Suppression is by _name_, and case does not matter: the install's 569 records use 13 distinct resrefs in
  six case pairs (`spmindat`/`SPMINDAT`, `spconfus`/`SPCONFUS`, `cdhorror`/`CDHORROR`, `spflayer`/
  `SPFLAYER`, `spnwchrm`/`SPNWCHRM`, plus `PARALH`, `CONFUSH`, `SPFDEATH`), and either spelling matches.

Where the data sits is the interesting part: **408 of the 569 records come from items** and only 161 from
spells, with timing mode 2 (equipping) on 406 of them, and the resrefs are the mind-affecting VVCs
(`spmindat`, `spconfus`, `cdhorror`, `spnwchrm`, `spflayer`) — the marker is worn by equipment as often as
it is cast.

## `VisualSpellHit` — opcode 141 (display-only)

This is the largest undescribed id by shipped records (**1132**) and it earns a section only to say what
it is not: `fx_visual_spell_hit` (`FXOpcodes.cpp:4631–4667`) spawns **one** scripted animation and returns
`FX_NOT_APPLIED`, so nothing about the actor, its stats or the queue changes. Its fields are a 2DA index
and an anchor flag:

| field        | meaning                                                                                                                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Parameter2` | row into `shtable.2da`, whose column 0 is the VVC resref (`gamedata->spellHits`, `:4633–4635`)                                                                                                 |
| `Parameter1` | non-zero anchors the cell at `target->Pos`; zero anchors it at the effect's own `fx->Pos` (`:4643–4647`)                                                                                       |
| —            | `ZOffset += 45` ("roughly half the target height", `:4648`), a full palette `Parameter2 >> 2` when `Parameter2 < 32` (`:4649–4653`), blend on, play once, then `map->AddVVCell` (`:4654–4657`) |

Three refusals, all silent drops: no current area (`:4638–4640`), a `Parameter2` past the table
(`:4659–4661`, which logs `Unhandled Type` instead of playing), and a resref the animation importer cannot
build (`:4641–4643`). The shipped data uses 32 distinct types over 0…39 — so the palette arm applies to
most of them and the types from 32 up get no palette — and `Parameter1` is 0 in **1131 of 1132** records,
i.e. retail's spell hits play at the _effect point_, not on the target.

The measurement that matters, though, is a negative one with a positive control: BG2:EE ships **no**
`shtable.2da` — the base `chitin.key` holds **611** resources typed 2DA (457 of them with a `2DA `
signature) and none is called `shtable`, nor is any resource of any type called `SHTA*`, and a
case-insensitive `find` over the install directory returns nothing. `ReadResRefTable` therefore logs `Cannot find shtable.2da` once (`GameData.cpp:620–641`) and the
vector stays empty, so on this install **every one of the 1132 records takes the `Unhandled Type` arm and
no spell-hit animation is ever played**. The opcode is live only on a game that ships the table; that
divergence is the game's data, not the port's code — the port mirrors the oracle line for line
(`handlers.js:3122–3166`). A pin can assert the four arms and the spawn arguments with a synthetic table
(it does, below); it cannot assert the art.

## A high word read out of `Parameter2` is a logical shift (r2115)

`Parameter2` is an `ieDword`. Where an opcode's _high word_ is a count, a die size or a stat type, the
oracle writes `ieDword x = fx->Parameter2 >> 16` — an unsigned shift. A JS `>>` sign-extends, so with bit 31
set the port got a **negative** value where upstream got a large positive one: the power-word stun and sleep
durations became `GameTime + negative` and expired the same tick, and `fxSetStat` fed a negative MOD_TYPE
into the stat dispatch (`TIM25-F1…F3`, `FXOpcodes.cpp:6030`, `:6282`, `:8169`). All three now shift with
`>>> 16`. The remaining `>> 16` sites in the file are immune for a reason worth remembering: four mask with
`& 0xff`, and `fxDispelEffects`'s `switch` reaches the same `default` (`case 0`) arm either way.

Reachability, measured over **every effect of every SPL and ITM row in retail BG2:EE** (4,515 records,
43,326 effects): **0** carry bit 31, and **0** carry a timing mode out of range. The family is latent on
shipped data and still wrong; rule 26 asks for the cast where C++ writes it, not for a value that happens
to be small.

The same census is the timing law's denominator: all 31 timing modes against their six static tables
(231/231), the `ApplyEffect` timing block 14,241/14,241, expiry frame by frame for 14 modes × 18 durations
× 2 start times comparing _both_ the gone-frame and the handler-run count (1,008/1,008), save/load
persistence 1,708, the two strip sweeps 224/224 and sequencer/contingency 4,393/4,393 — 66,879 assertions
with **zero** mismatches. Three upstream quirks are reproduced deliberately: the apply switch masks
`& 0xff` while `RemoveExpiredEffects`/`IsLive` do not (so an ABSOLUTE-flagged mode is `Invalid` there), a
Duration-type handler still runs on its expiry frame, and the library un-expire path.
