# Spell disruption on damage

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
before dispatching the mode when the table exists. The Constitution
bonus is half the signed stat truncated toward zero, minus five.
IWD2 grants four for Combat Casting and ten for the Driven flag
(`Actor.cpp:4156–4198`).

## Consuming the result

On a pass that allows interruption, `SpellCore` checks the flag and
aborts. Party members receive Spell Disrupted and other casters receive
Spell Failed with their name. Both paths play the Spell Disrupted
verbal response. The separate target check can abort on a dead actor
when header zero does not target corpses. It excludes petrified and
frozen targets. The scriptable update clears the interrupt flag
(`GSUtils.cpp:2191–2233,2378–2391,2496–2510`, `Scriptable.cpp:184`).

`ConcentrationCheck` is a separate IWD2 check when casting within
five feet of an enemy. It rolls before borrowing the spell, reads
the level as a signed int, and releases the borrow before giving
feedback. A missing spell passes the check. The roll plus
Concentration and the Combat Casting bonus must meet or exceed
`15 + spell level` (`Actor.cpp:11582–11619`).

## Spell action resolution

The action resolver prefers its explicit resource reference, or
decodes the numeric spell type and ID. It checks the resulting SPL
source before the action proceeds. The caller that needs the parsed
record performs its own lookup and release
(`GSUtils.cpp:151–165,2236–2263`).

## Miscast chance and Spellcraft

The priest and wizard miscast chances use unsigned 32-bit addition.
Deafness and domination modify both. For wizard spells, armor and shield
penalties are added at five percentage points per point remaining after
Armored Arcana. A stored negative modifier and an equal positive penalty
therefore yield a chance of zero (`Actor.cpp:2339–2361`).

IWD2 Spellcraft checks controllable actors who have a positive
Spellcraft skill. The DC is the spell level plus 15. The raw skill stat
plus the d20 and the adjusted spell level each narrow to signed int
before the Intelligence modifier is applied to the check. The first
detective whose result exceeds the DC identifies the spell
(`Scriptable.cpp:1182–1215`).
