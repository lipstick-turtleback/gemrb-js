# Gameplay gap review — GemRB feature parity (desktop web)

Date: 2026-11-12 · Scope: `packages/sim` + `apps/web` vs the GemRB oracle
(`_blobs_/gemrb-master`, read-only). Target: **desktop web** until the game is
playable well; phone support explicitly deferred. Method: read the upstream
handler/cursor/combat code, compare against the port, and record every missing
or unfinished mechanic/effect with a cite and a priority. Modern JS approaches
are allowed where they preserve behavior (AGENTS.md rule 1).

Priority tiers:

- **P0 — playable core.** Anything that blocks a coherent fight / exploration loop.
- **P1 — effects & visuals.** Spell/item opcodes and the screen feedback players expect.
- **P2 — mechanics.** Secondary systems that deepen the game once the core is solid.
- **P3 — polish.** Presentation niceties.

Legend: ✅ done · 🟡 partial · ❌ missing.

---

## P0 — playable core

### Mouse / default action — ✅ fixed this round

GemRB `GameControl.cpp:2164–2350`: left = default action (attack hostile
`:2284`, talk neutral `:2281`, open door/container `:2313`, use region, move on
ground), left-drag = selection rect `:1559`, left double-click = center
`:2276`, middle = pan `:2266`, right = cancel target mode / float menu `:2252`.
Cursor law `:1433–1446`: EA ≥ EVILCUTOFF → attack, EA > CHARMED → talk, else
select. Now implemented (`apps/web/main.js` pointer handlers +
`sim/interaction.js defaultActionFor`). Combat harness e2e added (single brawl,
party brawl, spell mid-fight).

### Combat loop — 🟡 works but thin

- ✅ melee hit chain (THAC0/APR/GetDefense/LuckyRoll/saves/resists), damage types,
  sleep-on-fists, backstab modifier, projectiles.
- ❌ **Party AI** (`CS_PARTY_AI`): companions do not auto-engage / follow / assist
  in a fight unless scripted. GemRB `Actor.cpp` AI + `GameScript` combat scripts.
  Needed: auto-target acquisition for party members when combat starts.
- ❌ **Formations / follow**: party moves as a loose clump; GemRB
  `InitFormation`/`Formation` keeps ordered offsets. Needed for readable party fights.
- ❌ **Attack re-evaluation / target switching** beyond the scripted
  `AttackReevaluate`; a killed target should release attackers to the next foe.
- ❌ **Ranged ammo consumption & switching** (arrows/bullets decrement, out-of-ammo
  fallback to melee). `Inventory.cpp` ammo slots.
- ❌ **Dual-wield / off-hand** attack alternation and two-weapon THAC0 penalties
  (`Actor.cpp` off-hand limb). 🟡 main-hand only today.

### Spellcasting in combat — 🟡 basic

- ✅ cast → `applySpellEffects` → damage/heal/stat opcodes; targeting mode; cast
  during fight (harness).
- ❌ **Concentration / interrupt**: taking damage while casting should disrupt the
  spell (`Actor.cpp` casting + `CONCENTRATION` check). Not modelled.
- ❌ **Casting time / initiative**: spells resolve instantly; GemRB uses casting
  speed (`fx_castingspeed_modifier`, `Actor.cpp` cast timer).
- ❌ **Spell failure / wild magic** (`fx_spell_failure`, `fx_wild_surge`).

---

## P1 — effects & visuals (the big parity gap)

### Opcode coverage — 🟡 ~25 of ~200+

`sim/spells.js OPCODE_HANDLERS` implements: 0 AC, 12 damage, 16/17 haste, 25
poison, 31 magic-dmg-resist, 39 helpless, 40 slow, 54 to-hid, 98 regen, 11 cure
poison, 173 poison-resist, 141 visual-hit, 165 pause, 174 sound, 215/238
disintegrate/dimension-door, 263 backstab, + main-ability & resistance families.
GemRB `plugins/FXOpcodes/FXOpcodes.cpp` has ~200+. **Missing high-impact opcodes**
(each = a spell/item that currently does nothing):

| Opcode (IESDP)    | Effect                              | GemRB handler                                  | Impact                                     |
| ----------------- | ----------------------------------- | ---------------------------------------------- | ------------------------------------------ |
| 1                 | attacks/round                       | `fx_attacks_per_round_modifier`                | haste/APR items                            |
| 34                | mirror image                        | `fx_mirror_image`                              | defensive spells                           |
| 43                | stoneskin                           | `fx_stone_skin`                                | absorbs hits (noted dead-step in dmg path) |
| 64/65/66/67       | shield/globes                       | `fx_shield*`, `fx_globe*`                      | spell immunity                             |
| 28/30/8           | (improved) invisibility             | `fx_invisibility*`                             | stealth spells                             |
| 61                | true seeing                         | `fx_true_seeing`                               | counters invis                             |
| 17/18/26/45/42/49 | fear/feeblemind/hold/stun/cloud/web | `fx_*_state*`                                  | crowd control                              |
| 59/60/57/58       | heal/harm/raise dead/resurrect      | `fx_current_hp_modifier`, `fx_cure_dead_state` | priest core                                |
| 71–90             | protection/resist from X            | `fx_protection_*`, `fx_*_resistance_modifier`  | buffs                                      |
| 68/69/70          | spell immunity/turning/trap         | `fx_spell_*`                                   | mage duels                                 |
| 95/97             | identify/lore                       | `fx_identify`, `fx_lore`                       | item use                                   |
| 146/147           | cast spell at point/creature        | `fx_cast_spell*`                               | sequencers, procs                          |
| 115               | stoneskin count                     | `fx_stone_skin`                                | see above                                  |
| 218/219           | remove/protect projectile           | `fx_bounce_*`                                  | spell shields                              |

**Item equip/effects — 🟡 inert for unregistered opcodes.**
`sim/equip-effects.js applyEquipEffects` queues records but any opcode without a
handler stays queued and inert (matches upstream `EffectQueue.cpp:1228`, but
upstream _has_ the handlers). So most +X weapons, protection rings, resist
cloaks, stat tomes do nothing beyond the few registered stats. **Fix:** grow
`OPCODE_HANDLERS` (above) so equip records actually apply; add a census test that
every ITM equipping opcode in the demo has a handler.

### Screen feedback — ❌ missing (user-reported)

- **Screen shake**: GemRB `Actor.cpp:9914–9915` sets `attackProjectile->Shake = 10`
  on critical hits (`Critical Hit Screen Shake` ini, `:1572`); projectiles carry
  `Shake` (`Projectile.h`). Host has no camera shake. **Fix:** on crit / big hit,
  add a decaying camera offset in `draw()`.
- **Screen darkening / tint**: `fx_darken_rgb`, `fx_brief_rgb` (FXOpcodes) drive
  full-screen color fades (e.g. darkness, power-word, death). Host has only the
  day/night tint. **Fix:** a screen-space RGB fade layer driven by an opcode seam.
- **Casting glow**: `fx_casting_glow` — the caster glows while casting. ❌.
- **Spell hit VVC/BAM**: 🟡 `onSpellHit` + `loadSpellHit` render one-shot VVC/BAM
  (`ScriptedAnimation.cpp:192–270`) but only the unrotated/blended subset; many
  spell animations (rotated, sequenced, area overlays) are skipped.
- **Weather**: `fx_change_weather` (rain/snow/lightning) ❌.

---

## P2 — mechanics

- **Level-up / XP tables** ❌: XP accrues (`addExperience`) but no level-up
  (HP/THAC0/saves/spell-slot progression). GemRB `Actor.cpp` + `xplevel.2da`,
  `hpclass.2da`. Needed for progression to mean anything.
- **Rest** 🟡: inn rooms + host heal exist; no spell-memorization reset /
  rest-interrupt / spawn-on-rest. GemRB `Game.cpp` Rest.
- **Turn undead / bard song** ❌: `fx_change_bardsong`, turn-undead table. ❌.
- **Stealth / hide / detect illusion** 🟡: backstab modifier exists; no
  hide-in-shadows / move-silently / detect-illusion toggles (`thieving.js` partial).
- **Traps** 🟡: detect/disarm exist; trap trigger damage + firing VVC partial.
- **Dialogue companion checks / reputation reactions** 🟡: reputation feeds
  prices; interjections / companion approval ❌.
- **Store steal / pickpocket** 🟡: steal action present; success/chance law thin.
- **Death / chunking / resurrection** 🟡: death + fallen overlay exist; chunky
  death proven dead upstream (no `STATE_EXPLODING` consumers) — correct to skip.

## P3 — polish

- Formation rotation (alt+left), run toggle (double-click run), action-bar
  quick slots for spells, combat feedback floats for misses/crits, overhead
  battle cries.

---

## Recommended order of attack

1. **P0 party AI + formations + target re-eval** (makes fights feel like a party).
2. **P1 opcode batch A** (mirror image, stoneskin, shield, invis, true seeing,
   heal/harm, protections) + equip census test → items/spells actually work.
3. **P1 screen shake + darken + casting glow** (the reported missing feedback).
4. **P0 ranged ammo + dual-wield**, **P2 level-up** (progression).
5. Remaining P1 opcodes + P2 systems.

Each step lands with a harness e2e (fight / party / spell) and a unit census, per
AGENTS.md rule 8.
