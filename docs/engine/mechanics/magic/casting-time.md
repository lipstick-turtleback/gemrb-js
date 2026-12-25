# Casting time (mental speed + CastingSpeedModifier) — BG2

[Executable tests](../../../tests/magic/casting-time.test.js) · [Round-size pin](../../../tests/magic/casting-time.rounds.test.js) · [Aura cooldown](../../../tests/magic/casting-time.aura.test.js) · [Shipped op-189 census](../../../tests/magic/casting-time.corpus.test.js) · [keepStance is the silence switch](../../../tests/magic/casting-time.keepstance.test.js) · [Corpus counts](../../../tests/magic/casting-time.corpus.test.js) · [Spellcasting](spellcasting.md) · [Specification](../index.md)

Oracle: `core/Scriptable/Scriptable.cpp:1346–1414` (`Scriptable::SpellCast`),
`core/Scriptable/Scriptable.cpp:1626–1642` (`Scriptable::AuraPolluted`),
`plugins/FXOpcodes/FXOpcodes.cpp:5557–5564` (`fx_castingspeed_modifier`),
`core/EffectQueue.h:101` (`STAT_MOD`), `core/Interface.cpp:896–916`
(`Interface::ReadGameTimeTable`). Status: ported round 238 (pass-3 recheck); the duration
arithmetic is pinned by `packages/engine/test/batch80-spellcast.test.js` (which takes the
90-tick round as its fixture) and the non-actor header path by
`r1767-nonactor-cast-getspell.test.js`. The two clocks are `round_size` =
**90** and `attack_round_size` = **100** on BG2:EE. **The retail install ships no `gametime.2da`** — both numbers are GemRB's own, from the
vendored `unhardcoded/bg2/gametime.2da` that boot mounts as a resource source
(`Interface.cpp:421–422`): the round is derived (`ROUND_SECONDS` 6 × the hardcoded 15 Hz,
`Interface.h:100–107`) and the attack round is copied straight from `ATTACK_ROUND`
(`Interface.cpp:905,907`). Earlier revisions of this page called them "re-measured on the retail
install"; [`casting-time.rounds.test.js`](../../../tests/magic/casting-time.rounds.test.js) shows
the retail `chitin.key` indexes no such table and pins the derivation. The branch this page
describes — the `CastingSpeedModifier` cap arm and its mental-speed alternative — is also pinned
as a chapter test: [`spellcasting.cast.test.js`](../../../tests/magic/spellcasting.cast.test.js).

## The law (`Scriptable::SpellCast`, Scriptable.cpp:1346–1414)

The block below is the duration half of the function (`:1360–1383`); the tail (`:1384–1414`)
adds the casting glow, applies the spell's feature block and clears the one-shot force-surge —
that half is [spellcasting.md](spellcasting.md)'s pipeline.

```
casting_time = (int) header->CastingTime                      # :1360
if actor:
    fx  = fxqueue.HasEffectWithParam(CastingSpeedModifier, 2)   # :1365 param2==2
    max = fx ? (int) fx->Parameter1 : 1000                      # :1366–1369
    if max < 10 && casting_time > max: casting_time = max       # :1371–1372
    else: casting_time -= (int) Modified[IE_MENTALSPEED]        # :1374 signed
    casting_time = Clamp(casting_time, 0, 10)                   # :1376
duration = uint32(casting_time * round_size) / 10               # :1380
if instant: duration = 0                                        # :1381–1383
```

- **Mental speed** (`IE_MENTALSPEED`, stat 77, `ie_stats.h:301`) is subtracted **signed**: a
  positive value shortens the cast, a negative value lengthens it. Slow sets
  `MENTALSPEED −2` (`fx_set_slowed_state`, `FXOpcodes.cpp:2247,2268`), so a slowed caster takes
  longer.
- **CastingSpeedModifier cap**: an op-189 effect with `Parameter2 == 2` caps the
  casting time at `Parameter1`; on that branch mental speed is NOT subtracted — the
  `if`/`else` is in `Scriptable.cpp:1371–1375`, and the handler only points at it
  (`FXOpcodes.cpp:5561–5563`). **The cap never fires on shipped data**: a full decode of both
  installed discs — every one of BG2:EE's 1 648 SPL and 2 867 ITM records, and the demo's 965 SPL
  and 1 941 decodable ITM records — finds **fifteen** op-189 effects (eight on BG2:EE, seven on the
  demo) and **all fifteen carry `Parameter2 == 0`** (type 1: zero; type 2: zero). The carriers are `MARW201` (four headers,
  +1…+4), `SPWM104` (−2, i.e. `0xfffffffe`), `AMUL21` (+1), `DWCHAN01` (+1) and `WA2ROBE` (+4);
  the demo has the same spell-side five and the first two items. The census, its method and the
  command that reprints it are
  [`casting-time.corpus.test.js`](../../../tests/magic/casting-time.corpus.test.js). The arm
  therefore exists for mods and for EE content the two discs do not carry — it is code the discs
  never exercise.
- The clamp is `[0, 10]`; `round_size` comes from `gametime.2da` (the vendored
  `unhardcoded/bg2` copy) — **90** ticks on BG2:EE (6 s × 15 Hz), so casting time
  N → `N × 9` ticks. Non-actors use the signed header time directly, unclamped.
  **90 is BG's data, not an engine constant**: the same table gives IWD and IWD2
  7 s (105 ticks) and PS:T 5 s (75), so one casting-time unit costs 10.5 and 7.5
  ticks respectively before the integer truncation
  (`Interface.cpp:896–916`, pinned per game by `casting-time.rounds.test.js`).
  The product narrows to 32 unsigned bits before integer division
  (`Spell.h:69` types `CastingTime` as an `ieDword`; `round_size` is an
  `unsigned int`, so the `int × unsigned` product at `Scriptable.cpp:1380` is
  evaluated in 32 unsigned bits before the `/ 10`).

### The base: level → header → `CastingTime`

`header->CastingTime` is not one field read: **the level integer selects the extended header** whose
`CastingTime` becomes the base, and only then does the mental-speed/cap fold run
(`Scriptable.cpp:1352–1360`):

```
if (!level) level = GetCasterLevel(spl.SpellType)   # :1353 — level 0 means "the caster's level"
SpellHeader = GetHeaderIndexFromLevel(level)         # :1354 (a non-actor gets 0, :1356)
header = GetExtHeader(SpellHeader)                   # :1359
casting_time = header->CastingTime                   # :1360
```

`GetHeaderIndexFromLevel` (`Spell.cpp:62–75`) is a **threshold scan**, not a lookup: it returns the
first index whose _successor_ has `RequiredLevel > level`, i.e. the last header the level has
reached — ties included, so two headers at `RequiredLevel 5` make level 5 pick the second. A negative
level or no headers gives `-1`, and `SF_SIMPLIFIED_DURATION` bypasses the scan entirely and returns
`level` **as the index**.

That last branch does not survive the next call: `GetExtHeader` (`Spell.h:136–147`) forces
`which = 0` whenever `Flags & SF_SIMPLIFIED_DURATION`, so a simplified-duration spell keeps the level
as its `SpellHeader` (the effect block uses it later) but always takes the **base casting time from
header 0**. Two values, one line apart, and they disagree on purpose.

Worked example — headers `RequiredLevel` 1 / 5 / 9 with `CastingTime` 3 / 5 / 2, `round_size` 90
(so `duration = 9 × casting_time`), mental speed 0, no op-189 record:

| `level` argument | header | base | ticks |
| ---------------- | ------ | ---- | ----- |
| 1                | 0      | 3    | 27    |
| 4                | 0      | 3    | 27    |
| 5                | 1      | 5    | 45    |
| 9                | 2      | 2    | 18    |

A high-level caster therefore casts the _same_ spell faster because the level picked a different
header, not because of any speed stat. [`casting-time.test.js`](../../../tests/magic/casting-time.test.js)
drives those four vectors through the real `spellCast` and adds the simplified-duration split (the
index reports the level while the base stays header 0's); the index function itself, with ties and
unsorted headers, is pinned by [`spellcasting.test.js`](../../../tests/magic/spellcasting.test.js).

## CastingSpeedModifier, op 189 (`0xbd`, effects.ids:191)

`fx_castingspeed_modifier` (FXOpcodes.cpp:5557–5564) is `STAT_MOD(IE_MENTALSPEED)` =
`NewStat(MENTALSPEED, Parameter1, Parameter2)` (EffectQueue.h:101) and returns
`FX_APPLIED`. **`Parameter2` is not a bespoke enum here — it is the shared `NewStat` modifier
type** (`MOD_ADDITIVE` 0, `MOD_ABSOLUTE` 1, `MOD_PERCENT` 2, `Actor.h:62–64`; the switch is
`Actor.cpp:3408–3420`), which is why the same field both rewrites `IE_MENTALSPEED` and selects the
casting-time cap. IESDP documents the three types from the player's side
(`_opcodes/op189.html`): 0 increments the stat, 1 sets every spell's casting time to the value,
2 caps a casting time that is above it. Two deviations follow, and neither is on the discs:
GemRB only ever looks at the `Parameter2 == 2` record — a type-1 record changes
`IE_MENTALSPEED` and nothing else, so IESDP's "set every spell" is not implemented as such — and
the cap arm additionally requires `max < 10` (`Scriptable.cpp:1370`), a guard IESDP does not
state. The `param2==2` casting-time cap is handled "in the user"
(SpellCast above), not in the handler. Port: `fxCastingSpeed`
(`plugins/FXOpcodes/handlers.js:1594`, registered under the descriptor name
`"CastingSpeedModifier"` at `:6056`) calls `STAT_MOD(target, IE_MENTALSPEED, fx)`,
which is `target.newStat(IE_MENTALSPEED, fx.Parameter1, fx.Parameter2)`
(`core/EffectQueue.js:186`), and returns `FX_RESULT.APPLIED`. (The function is
not called `fxCastingSpeedModifier`; the op-189 constant and the descriptor keep
the IDS name.)

## The other clock: `attack_round_size` and the aura cooldown

`attack_round_size` is **100** ticks — the _attack_ round, not the 90-tick spell round. It drives
the to-hit cadence (`Actor::PerformAttack` measures its round with it and divides it by
`attacksperround` for `nextAttack`, `Actor.cpp:7367,7465`; the attack-round override check reads it
at `:4023`) and it is also what arms the **aura cooldown**, the delay before the caster may start
another spell.

- `CastSpellPoint` and `CastSpell` set `AuraCooldown = core->Time.attack_round_size` when the
  cast is neither instant nor `noInterrupt` (`Scriptable.cpp:1274`, `:1314`). A forced cast goes
  through `DirectlyCastSpell(Point)`, which passes `instant = true, noInterrupt = true`
  (`:1231`, `:1253`), so op 146 and the other internal casts never dirty the aura.
- Item use arms the same cooldown (`Actor::UseItemPoint` `:9513,9525`, `Actor::UseItem`
  `:9852,9876`; the port's `UI_NOAURA` flag is honoured at `Actor.js:11239,11235,11312,11326`).
- `Scriptable::Update` decrements it once per tick while it is non-zero (`:165`), so the recovery
  is 100 ticks — a different number from the 90-tick round the casting time uses.
- `Scriptable::AuraPolluted` (`:1626–1642`) reports `false` for a non-actor and for a clean aura;
  with `IE_AURACLEANSING` (Improved Alacrity) set it **clears the cooldown** and reports `false`;
  otherwise it reports `true`.
- `SpellCore`'s `SC_AURA_CHECK` arm (`GSUtils.cpp:2352`, and `:2473` for the point variant)
  returns without starting the cast while the aura is dirty **and the cast has not started
  yet** — `int2Parameter` is that marker, set to 1 on the action's first pass
  (`:2265–2267`) and cleared to 0 once `CastSpell` has returned a duration (`:2378`), so a
  cast already in flight is never cancelled by it; the arm does not release the action, so
  the cast is retried next tick until the cooldown expires.
  [`casting-time.aura.test.js`](../../../tests/magic/casting-time.aura.test.js) drives the
  real `spellCore` with the same aura on both sides of the marker.

Port: `Scriptable.js:1914,1956` (assignment), `:478` (decrement), `:1037–1048`
(`auraPolluted`), `GSUtils.js:1900,2015` (`SC.AURA_CHECK`). `casting-time.aura.test.js` pins the
chain, including that the assignment reads `attack_round_size` and not `round_size`.

## Port mapping

`Scriptable.spellCast` (`Scriptable.js:1307–1411`) computes the delay for both actor- and
point-targeted casts. It resolves the cap from the caster's effect queue and reads mental speed as
signed. `Spell.addCastingGlow` (`Spell.js`, called at `Scriptable.js:1343`) uses the resulting
delay as the glow's duration (`Scriptable.cpp:1384–1391`).

### Spell lookup during scripted casts

`SpellResRef` names the spell; the cached `Spell` is a borrowed handle and every reader returns
it. The lifetimes differ per site, and one of them leaks:

- **Cast start** clones the record before touching it: `const Spell* splBase =
gamedata->GetSpell(SpellResRef);` then `Spell spl(*splBase)` (`:1348–1349`), because
  `Spell::GetEffectBlock` rewrites feature fields in place — `Effect& fx = features->at(i)`, then
  `fx.CasterLevel`, `fx.Duration`, `fx.Target` (`Spell.cpp:216–284`). The clone is released at the
  end of the function (`:1411`), so the next cast of the same spell starts from the pristine
  cached record rather than from one an earlier cast already rewrote.
- **Cast completion** re-reads the record only for its `SpellType` and its completion sound, and
  drops its reference immediately (`:943–948` point, `:1023–1028` actor). The drop is a refcount
  decrement on the cache, not a destruction (`GameData.cpp:206–209`), and it happens _before_ the
  validity gates (`:963–979` point, `:1043–1059` actor): a cast that fails a gate fires no
  `spellcast*` trigger and plays no completion sound. The sound itself is played later and only
  when the second argument is false (`:989`, `:1065`).
- The second argument is named `keepStance` but `SpellCore` feeds it the `SC_INSTANT` flag
  (`GSUtils.cpp:2394,2397`), so an instant cast keeps the caster's stance and stays silent;
  `DirectlyCastSpell(Point)` forwards its own `keepStance` argument (`:1232`, `:1254`), so the
  silence is decided by the caller: op 146's handler passes `true` literally
  (`FXOpcodes.cpp:4774,4779`), while the sequencer activation passes `false`
  (`:7211–7214`) and is therefore audible. That split is pinned by
  [`casting-time.keepstance.test.js`](../../../tests/magic/casting-time.keepstance.test.js).
- **The resource checks are existence probes**, not lookups: `DirectlyCastSpell(Point)` refuses a
  resref that `gamedata->Exists(..., IE_SPL_CLASS_ID)` does not know (`:1221`, `:1243`), and the
  surge handler probes the replacement spell the same way before substituting it (`:1477`).
- **The surge check** fetches the record once (`:1444`) and frees it on the HLA/trigger early
  return (`:1447`) and at the end (`:1491`) — but **not** on the taming-opcode early return
  (`:1451–1453`), which is an upstream leak, not a law. The port does not reproduce it: its
  clone/free pair is a `try/finally` (`Scriptable.js:1783–1786`) and releases on that arm too.

The `SpellResRef` value itself outlives the cast that set it; that lifetime is
[spellcasting.md](spellcasting.md)'s, not this page's.
