# Spec: spell disruption (damage interrupts casting) — BG2

Oracle: `core/Scriptable/Actor.cpp`, `core/GameScript/GSUtils.cpp`,
`core/Scriptable/Scriptable.cpp`. Status: ported round 237 (pass-3 recheck),
pinned by `packages/sim/test/spell-disruption.test.js`.

## The law

A caster that takes a **damaging hit while casting** loses the spell. On BG2
this is unconditional — there is no concentration roll.

1. **Set the flag on damage.** `Actor::Damage` calls `GetHit(damage, killed)`
   inside `if (damage > 0)` (`Actor.cpp:4489–4496`), before the `tookdamage`
   trigger. `GetHit` (`:4116–4138`) ends with
   `if (CheckSpellDisruption(damage)) InterruptCasting = true;` (`:4135–4137`).
2. **CheckSpellDisruption** (`:4143–4200`): if not casting
   (`!objects.LastSpellTarget && objects.LastTargetPos.IsInvalid()`) → false.
   Otherwise it rolls, but the BG2 branch is `if (!third) return true;`
   (`:4181`) — **always disrupt**. The `SIMPLE_DISRUPTION` / `HAS_EE_EFFECTS`
   (concentr.2da check modes) / IWD2 concentration-skill branches (`:4156–4199`)
   are dead on BG2 and not ported.
3. **Consume the flag in the cast.** `InterruptSpellcasting`
   (`GSUtils.cpp:2191–2205`) runs in SpellCore each pass: if
   `Sender->InterruptCasting` → display `HCStrings::SpellDisrupted` (party) /
   `SpellFailed` (non-party) + `Verbal::SpellDisrupted`, return true (abort the
   cast). The dead/invisible-target limbs that follow are separate (already
   covered by the SpellCore target re-resolution).
4. **Reset every tick.** `Scriptable::Update` ends with
   `InterruptCasting = false` (`Scriptable.cpp:184`), so the flag lives at most
   one tick — set by a hit, consumed by the cast's next pass.

`ConcentrationCheck` (`Actor.cpp:11582`) is the _melee-proximity_ check (casting
within 5' of an enemy); it is `if (!third) return true` (`:11584`) — always
passes on BG2, so it is a no-op and not ported.

## Port mapping

| GemRB                                       | grb-js                                                                                                                                                                       |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `InterruptCasting` flag                     | `Scriptable.interruptCasting` (ctor false; reset in `update()` tail)                                                                                                         |
| `GetHit` disruption limb                    | `spells.js damageActor`: `if (dmg > 0 && target.currentSpell) target.interruptCasting = true` (before the TookDamage/HitBy triggers)                                         |
| "is casting" (`objects.LastSpellTarget`)    | `target.currentSpell != null` (the SpellCore cast state)                                                                                                                     |
| `InterruptSpellcasting`                     | `spells.js spellCorePass` top: if `owner.interruptCasting` → display + `currentSpell = null` + `"done"`                                                                      |
| `HCStrings::SpellDisrupted` / `SpellFailed` | `HC.SpellDisrupted = 6` / `HC.SpellFailed = 156` (strrefs.h:28/178, ordinal = line − 22), resolved via `world.thieving.strings`, shown with `displayStringCore` `DS_CONSOLE` |

## Deviations / scope

- The disruption applies to casts with a **casting window** (the SpellCore
  countdown, `cast.state >= 0`). Instant spellbook casts (`castSpellNow`) resolve
  in one pass and have no window to interrupt — that is the separate casting-time
  gap (gameplay-gap-review.md P0).
- `Verbal::SpellDisrupted` (audio) and the stance change are presentation
  (rule 5), unported; the console string is shown.
- The flag is consumed on the cast's **next** pass after the hit. If the cast
  completes (countdown reaches 0) before the hit lands in the same tick, the
  spell fires — matching upstream ordering.
