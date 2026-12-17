# Round 9 audit — the melee/ranged attack round: swing → HP loss (2026-12-16, r2098)

Read-only audit of the port (`packages/engine/src`) against the oracle
(`_refs_/gemrb-master/gemrb`, GemRB master — behavior wins, AGENTS rule 11). Written
**before** the fix landed (rule 20). Probe artefacts stay under
`grb-tmp/round9/melee-audit/` (rule 16); this page keeps the findings and the counts.

## 0. Scope and method

In scope: the path a player sees from "the actor swings" to "the target loses HP" —
`Actor::PerformAttack` (`core/Scriptable/Actor.cpp:7353–7668`), `InitRound`
(`:6814–6850`), `GetNumberOfAttacks` (`:6689–6714`), `GetCombatDetails` (`:6985–7060`),
`GetToHit` (`:7070–7160`), `GetTHAbilityBonus` (`:7162–7217`), `GetDefense`
(`:7219–7318`), `LuckyRoll` (`:10866–10920`), `Damage` (`:4296–4726`), `ModifyDamage`
(`:7723–7812`), `HandleDamageTypeMods` (`:7816–7875`), `ModifyWeaponDamage`
(`:9617–9704`), the sneak-attack/backstab multipliers (`:9706–9825`),
`WeaponDamageBonus` (`:7675–7691`), `IsReverseToHit` (`:9973–9976`), `GetHit`
(`:4116–4139`), `pcf_hitpoint` (`:1145–1175`), `pcf_morale` (`:827–868`), `Die`
(`:5613–5753`), `CheckOnDeath` (`:5788–5920`), `DisplayCombatFeedback`
(`:4583–4680`), `CanGetChunked` (`:4282–4295`), `maximum_values` (`:1504–1522`),
`EffectQueue::WeaponImmunity` (`:1988–2018`), and the AI side
(`GSUtils.cpp:1507–1645`, `GameControl.cpp:1255–1280,1450–1470,1802–1807,2010–2060,2552–2648`).
Out of scope (already pinned and documented; not re-audited): `FLAKE-1`, `INV-6`,
`INV-8`, `UI-INT-1…11`.

Method: every declaration read **with its callers**, then the ported mirror line by line;
each numeric behavior driven by a probe whose expected value is transcribed from the C++
text, never from the port. Seven probes (`p1-schedule` … `p6-hitlaw`), all plain node
under the rule-19 heap flag.

## 1. Findings

| id       | priority | port location                                                                                                         | oracle cite                                                                                                                                                                                                                                      | finding                                                                                                                                                                                                                                                                                                                                                                                                              | state                                                                               |
| -------- | -------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **M-12** | **P1**   | `core/Scriptable/Actor.js`, `getCombatDetails` damage accumulator (values consumed by `luckyRoll` in `performAttack`) | `Actor.cpp:6985` (`int& damageBonus` out-param), `:6998` (`damageBonus = hittingheader->DamageBonus + wi.launcherDmgBonus;`), `:7001–7007` (the `IE_DAMAGEBONUSLEFT/RIGHT` and `IE_DAMAGEBONUS` adds), `:7018` (`damageBonus += wi.profdmgbon;`) | The accumulator added the raw `ieDword` from `getStat()`, so a stored −5 (`0xFFFFFFFB`) arrived at `LuckyRoll`'s `int add` as **+4294967291**. Every sibling accumulator in the same file is narrowed (`getToHit`, `rollSaves`, `getDefense`); this was the last unclosed site of the family `UI-INT-1` opened — that round closed the speed cast one statement below (`:7019`) and stopped short of the damage add. | **fixed r2098** — pinned by `packages/engine/test/r2098-damagebonus-signed.test.js` |
| M-13     | P4       | `core/Scriptable/Actor.js:6157`, guard at `:6177`                                                                     | `Actor.cpp:4583` — `DisplayCombatFeedback(unsigned int damage, int resisted, …)`                                                                                                                                                                 | The oracle's first parameter is `unsigned int`, so a negative `damage` prints as a huge positive; the port compares the signed value and prints nothing. The port is the "sane" side, which rule 11 still says to reproduce. Reachability unproven: the `>100 %` resistance heal sets `resisted = DR_IMMUNE`, which both sides skip.                                                                                 | **open** (suspect; needs a reachability proof before a cast is added)               |
| D-1      | —        | `performAttack` pre-roll arms                                                                                         | `Actor.cpp:7353–7668`                                                                                                                                                                                                                            | Suspected ordering divergence in the fifteen pre-roll arms. All fifteen exist in the oracle's order, with the same two silent `lastAttack` stamps and the same twelve log-and-return arms.                                                                                                                                                                                                                           | disproven                                                                           |
| D-2      | —        | `core/Scriptable/CombatInfo.js:370–373`                                                                               | `CombatInfo.cpp:301–310` — `GetTotalForAttackNum(unsigned int number)`                                                                                                                                                                           | Suspected unsigned-parameter wrap for a negative `attacknum`. Inert: on BG2 `babDecrement` is 0 (`SetBaseAPRandAB` returns before setting it when `!third`, `Actor.cpp:6739–6741`), and a negative `attacknum` needs `attackcount == 0` _and_ dual-wielding, which arm 4 of `PerformAttack` already excludes.                                                                                                        | disproven                                                                           |

**Why M-12 is P1 and not cosmetic.** It is reachable in normal play with no mods:
`BRAC11.ITM` (_Bracers of Binding_) carries the equipping opcode `0x49`
(DamageBonusModifier) with `parameter1 = 0xFFFFFFFB`. The port stores the dword verbatim
(correct — rule 26), `getCombatDetails().damageBonus` then returned **4294967291** where
C++ returns **−5**, and one 1d6 swing showing 4 dealt **4294967295** instead of **1**.
`Damage()` then takes `damage >>> 0 >= HP + chunkyLimit`, sets `DAMAGE_CHUNKING`, and
`pcf_hitpoint`'s `h <= 0` calls `Die()` — a party member is chunked on Hard+, and the
feedback line printed a nine-digit number. The pinned test reproduces exactly that
(`actual: 4294967295, expected: 1`) with the fix reverted.

**The fix** is the oracle's own cast, written where C++ writes it: `dmg = (dmg +
signedStat(this.getStat(…))) | 0` on the dual-wield and `IE_DAMAGEBONUS` adds
(`Actor.cpp:6998–7019`), plus one `| 0` on the returned `damageBonus` because the
out-param is an `int` (`:6985`). Storage stays the bit pattern (rule 26).

## 2. Clean, with counts

| area                                                                  | probe         | count                           | mismatches        |
| --------------------------------------------------------------------- | ------------- | ------------------------------- | ----------------- |
| attack round schedule (`InitRound`, `nextAttack`, `attackcount`)      | `p1-schedule` | 5213 tick comparisons           | 0                 |
| damage-resistance law (`HandleDamageTypeMods` + `GetDamageReduction`) | `p5-resist`   | 1404 vectors                    | 0                 |
| `maximum_values` / HP cap                                             | —             | 256 / 256                       | 0                 |
| `Die`, `CheckOnDeath`, morale, hit points, `AttackCore`               | —             | 31/31, 22/22, 9/9, 14/14, 13/13 | 0                 |
| hit / ordinary miss / fumble / critical + ranged-launch split         | `p6-hitlaw`   | 15 arms                         | 0                 |
| family sweep: `+= getStat(…)` accumulators in `Actor.js`              | —             | 11 sites                        | 9 clean, 2 = M-12 |

Shipped-data scan for the writer that can set bit 31: **7** negative opcode-`0x49`
effects (`BRAC11/equip −5`; `SPCL321D/ext −2`; `SPCL103/ext −1, −2, −4, −4`; `SPCL900/ext
−4`) against **50** non-negative ones; opcodes 129 (Aid) and 130 (Bless) contribute
20 + 3 non-negative and no negative, so opcode 73 is the only shipped writer of a signed
damage bonus.
