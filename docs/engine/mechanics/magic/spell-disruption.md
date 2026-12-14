# Spell disruption on damage

[Executable tests](../../../tests/magic/spell-disruption.test.js) · [Spellcraft check](../../../tests/magic/spell-disruption.spellcraft.test.js) · [Miscast chance](../../../tests/magic/spell-disruption.miscast.test.js) · [Slot spent at cast start](../../../tests/magic/spell-disruption.deplete.test.js) · [Specification](../index.md) · [Spell casting](spellcasting.md) · [Casting time](casting-time.md)

`Actor::Damage` calls `GetHit` for positive damage. The hit handler
can set `InterruptCasting` while the actor has a stored spell target
or a valid target point. The disruption check borrows the spell,
copies its level as a signed int, and releases it before rolling.
A missing spell ends the check before the roll
(`Actor.cpp:4116–4138,4144–4156,4489–4496`).

## Damage-time check

| Rules                                     | Condition for disruption                                        |
| ----------------------------------------- | --------------------------------------------------------------- |
| Simple disruption                         | Lucky d20 < damage + spell level                                |
| EE, mode 0, missing table or unknown mode | Always                                                          |
| EE, mode 1                                | Lucky d20 − 1 < spell level + damage                            |
| EE, mode 2                                | Plain d20 − 1 + Constitution bonus < spell level + 15           |
| EE, mode 3                                | Lucky d20 − 1 < spell level + 15                                |
| EE, mode 4                                | Plain d20 − 1 + Constitution bonus < spell level + damage       |
| Classic BG2                               | Always                                                          |
| IWD2                                      | Lucky d20 + Concentration + bonuses ≤ 10 + damage + spell level |

The EE rule reads CHECK_MODE from `concentr.2da`. It always draws
the lucky d20 first after finding the spell, and draws a plain d20
before dispatching the mode when the table exists — so modes 0, 1 and 3
consume a draw they never read, while a missing `concentr.2da` returns
before that second draw. The Constitution
bonus is half the signed stat truncated toward zero, minus five.
IWD2 grants four for Combat Casting and ten for the Driven flag
(`Actor.cpp:4156–4198`).

## Consuming the result

`InterruptSpellcasting` (`GSUtils.cpp:2191–2233`) is what reads the flag:
`SpellCore` calls it twice, once on the duration path and once before the
target dispatch (`:2380,2386`), and `SpellPointCore` does the same
(`:2500,2505`). Party members receive Spell Disrupted and other casters
receive Spell Failed with their name. Both paths play the Spell Disrupted
verbal response. The separate target check can abort on a dead actor
when header zero does not target corpses. It excludes petrified and
frozen targets (the mask test is `state & ~(PETRIFIED | FROZEN) != state`,
so the _presence_ of either bit is what returns early). The scriptable
update clears the interrupt flag after `ProcessActions`
(`Scriptable.cpp:184`).

`ConcentrationCheck` is a separate IWD2 check when casting within
five feet of an enemy. It rolls before borrowing the spell, reads
the level as a signed int, and releases the borrow before giving
feedback. A missing spell passes the check. The roll plus
Concentration and the Combat Casting bonus must meet or exceed
`15 + spell level` (`Actor.cpp:11582–11619`). Two early exits matter and
differ from the disruption rule: a `SPECF_DRIVEN` caster passes outright
(no roll at all), and so does a caster with no enemy inside five feet —
while in `CheckSpellDisruption` the Driven flag merely adds ten
(`Actor.cpp:11586,11590` against `:4189–4191`).

## Does a disrupted cast consume the slot?

Yes — and it was spent before the damage could land, so the interruption cannot
refund it. The order is what makes this a law rather than an accident.

Depletion happens at **cast start**. `Scriptable::CastSpell` calls
`Actor::HandleCastingStance` before it asserts the target
(`Scriptable.cpp:1301–1311`); `HandleCastingStance` (`Actor.cpp:4201–4213`)
passes `HS_DEPLETE` into `spellbook.HaveSpell(spellResRef, HS_DEPLETE)`, and the
ResRef overload `Spellbook::HaveSpell(const ResRef&, ieDword)`
(`Spellbook.cpp:281–301`) **depletes the first matching memorized record as a
side effect of the lookup** — `DepleteSpell(ms.get())` clears `Flags`
(`:950–958`), and a sorcerer book also spends a slot through `DepleteLevel`
(`:294`). The lookup is not a question; it is the charge.

`CastSpellPoint` makes the same call too (`Scriptable.cpp:1264–1272`), although
it has already cleared `objects.LastTargetPos` itself (`:1266–1267`) and only
records the new point after the stance has run (`:1284`), so a cast at a
position spends the slot exactly like a cast at an actor.

The interrupt is decided much later. `SpellCore` calls `CastSpell` (`:2367`) and
only then asks `InterruptSpellcasting` (`:2380`/`:2386`); the disruption branch
(`GSUtils.cpp:2197–2205`) prints Spell Disrupted (party) or Spell Failed (others),
plays the verbal, and returns `true`. The caller zeroes the parameter, calls
`ReleaseCurrentAction()` (`Scriptable.cpp:494–504`) and returns, so `CastSpellEnd`
(`GSUtils.cpp:2394`) never runs: the spell is not delivered and nothing touches
the book. `SpellPointCore` is the same shape one call later — `CastSpellPoint`
`(:2488)`, the two interrupt checks `(:2500,2505)`, `CastSpellPointEnd`
`(:2512)` — so a point cast loses its slot identically.

Four consequences follow, and each is pinned:

- a disrupted cast **loses the slot** — the spell is gone, undelivered, and no
  path restores `Flags`;
- an uninterrupted cast spends the same slot, so disruption costs the player the
  spell, not an extra slot on top;
- a cast with `SC_DEPLETE` clear spends nothing, because `HaveSpell` returns
  before `DepleteSpell` when `HS_DEPLETE` is not in `flags` (`:291`) — those are
  the engine's own scripted casts;
- `HandleCastingStance`'s guard _refuses_ a depleting cast of a spell the book
  does not have (`CastSpell` returns -1, `Scriptable.cpp:1306–1309`) — unless the
  rules are third-edition, which is the IWD2 exception the oracle's comment
  spells out (`Actor.cpp:4203–4204`).

[`spell-disruption.deplete.test.js`](../../../tests/magic/spell-disruption.deplete.test.js)
pins all of it through the real `Spellbook` and `Actor.handleCastingStance` plus
`interruptSpellcasting` from `GSUtils`: `HS_DEPLETE == 1`, the flag going 1 → 0
at stance time with the spell unfindable afterwards, the `deplete=false` control,
the refused unknown spell and its third-edition exception, the point cast
spending the slot while the old target is already cleared, and the interrupt
leaving the book byte-for-byte as the cast left it.

## Spell action resolution

The action resolver prefers its explicit resource reference, or
decodes the numeric spell type and ID. It checks the resulting SPL
source before the action proceeds. The caller that needs the parsed
record performs its own lookup and release
(`GSUtils.cpp:151–165` is the name resolver; the borrow a caller needs is
`SpellCore`'s own `gamedata->GetSpell`/`FreeSpell` pair at `:2307,2316,2324,2329,2337,2349`,
not inside the `:2236–2263` head).

## Miscast chance and Spellcraft

The priest and wizard miscast chances are `Actor::GetSpellFailure`
(`Actor.cpp:2339–2362`) and use unsigned 32-bit addition throughout.
Domination adds a flat **100** to either base (`:2342`). Deafness adds
**20**, and a further **30 on every engine that is not IWD2** — 50 there,
20 on IWD2, which is what the oracle's own comment says and a per-game
branch worth remembering (`:2346–2349`). Blink is _not_ in this function;
its 20 % is a separate effect, says the comment on `:2344`. For wizard
spells only (`:2349` returns the base untouched otherwise) the total armor
failure is reduced by the Armored Arcana feat — `armor < feat` pins it to
zero, else `armor -= feat` — and added at five percentage points per
remaining point, `return base + armor * 5` (`:2351–2361`). Because both
terms are `ieDword`, a stored negative modifier and an equal positive
penalty wrap to a chance of zero: a base of `0xfffffffb` (−5) plus one
armor point is exactly 0, not −0.

[`spell-disruption.miscast.test.js`](../../../tests/magic/spell-disruption.miscast.test.js)
pins that block through the real `getSpellFailure`: the mage/priest base
pair and the wizard-only armor arm, +100 for domination, the 20/50
deafness split on both sides of `third`, the `armor < feat` threshold and
the `ieDword` wrap.

The [executable test](../../../tests/magic/spell-disruption.test.js) pins the
eight rows of the table above against an independent copy of each formula, the
signed `trunc(con / 2) - 5` term, the draw contract (nothing / one lucky d20 /
lucky plus an always-drawn plain d20), and the `freeSpell` release on every path
that found the spell.

IWD2 Spellcraft is a different check with a different gate
(`Scriptable.cpp:1180–1213`). It runs only when this scriptable is
third-edition, a caster is passed, that **caster** is not party-controllable
(`GetStat(IE_EA) > EA_CONTROLLABLE`, i.e. neutral or hostile — not the same
thing as "hostile") and there is an area. The search is
`caster->Pos` at the caster's own visual range, with
`GA_NO_DEAD | GA_NO_ENEMY | GA_NO_SELF | GA_NO_UNSCHEDULED`; a
neighbour with `EA > EA_CONTROLLABLE` is skipped — the comment says "disallow
neutrals from helping the party", and because `GA_NO_ENEMY` already dropped the
enemies the skip effectively catches the neutrals — and so is
one whose `GetSkill(IE_SPELLCRAFT) <= 0`. Note the two lookups: the
_gate_ reads the skill, the _roll_ reads the stat —
`Roll(1,20,0) + GetStat(IE_SPELLCRAFT)`. The DC is the spell's own
`SpellLevel + 15`, and Intelligence is added to the roll, never to the
DC: `(Spellcraft + IntMod) > AdjustedSpellLevel`, strictly greater. The
first detective to beat it is announced over the head
(`.:Casts <spell>:.`) together with the roll string, and the loop stops;
the spell is borrowed once and released once whatever the outcome.
Upstream `assert`s that the spell exists, the port logs and returns.
[`spell-disruption.spellcraft.test.js`](../../../tests/magic/spell-disruption.spellcraft.test.js)
drives the real `SpellcraftCheck`: the four-part gate, the neutral and
unskilled skips, the caster's visual range as the radius, the
`GetSkill`/`GetStat` split, the strict `>`, the first winner and the
single release.
