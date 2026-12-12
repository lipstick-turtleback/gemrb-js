> Historical snapshot. See [port status](../port-status.md) for current progress.

# Gameplay gap review — GemRB feature parity (desktop web)

> **Status lives elsewhere (round 308).** The canonical "what is left" queue is
> `port-manifest.json → pending`, rendered in [port-status.md](../port-status.md);
> the plan to close it is the [full-port roadmap](full-port-roadmap.md). This
> document keeps the **detailed analysis** (cites, mechanics, landing history) —
> its ✅/🟡 marks are historical annotations, not the live status.

Date: 2026-11-12 (updated round 231) · Scope: `packages/sim` + `apps/web` vs the
GemRB oracle (`_blobs_/gemrb-master`, read-only). Target: **desktop web** until the
game is playable well; phone support explicitly deferred. Method: read the
upstream handler/cursor/combat code, compare against the port, and record every
missing or unfinished mechanic/effect with a cite and a priority. Modern JS
approaches are allowed where they preserve behavior (AGENTS.md rule 1).

Priority tiers: **P0** playable core · **P1** effects & visuals · **P2** mechanics
· **P3** polish. Legend: ✅ done · 🟡 partial · ❌ missing.

---

## P0 — playable core

### Mouse / default action — ✅ (round 177)

GemRB `GameControl.cpp:2164–2350`: left = default action (attack/talk/open/use/
move), left-drag = selection rect, double-click = center, middle = pan, right =
cancel target / float menu. Cursor law `:1433–1446`. Combat harness e2e (single
brawl, party brawl, spell mid-fight).

### Combat loop — 🟡 strong, a few gaps remain

- ✅ melee hit chain (THAC0/APR/GetDefense/LuckyRoll/saves/resists), damage types,
  sleep-on-fists, backstab, projectiles.
- ✅ **Party AI auto-engage** (round 182): idle companions join / rally.
- ✅ **Oriented formations** (round 185): wedge spread on walk orders.
- ✅ **Ranged ammo** (round 188): consumption + out-of-ammo melee fallback.
- ✅ **Dual-wield** (round 193) + **two-weapon proficiency** (round 197).
- ✅ **Target re-evaluation on kill** (round 199): a killed target releases
  attackers to the next foe (beyond scripted `AttackReevaluate`).
- ✅ **Spell disruption** (round 237): a casting actor hit for damage > 0 is always
  interrupted on BG2 (GetHit → CheckSpellDisruption `!third → true`,
  Actor.cpp:4135/4181); the flag aborts the cast's next SpellCore pass
  (GSUtils.cpp:2197) and resets each Update (Scriptable.cpp:184). Applies to casts
  with a casting window (script casts); spellbook casts now ride the window too (round 261).
- 🟡 **Casting time / initiative**: script casts honor header casting time,
  mental speed (signed IE_MENTALSPEED subtract) and the CastingSpeedModifier cap
  (op 189, round 238 — Scriptable.cpp:1346–1390); Slow now lengthens casts.
  Spellbook casts (`castSpellNow`) now ride the casting window (round 261, option B —
  mechanics/magic/casting-window.md): deplete at start, interruptible SpellbookCast action, promise
  resolves on delivery (host contract kept).
  The EE/IWD2 concentration roll (concentr.2da) is dead on BG2 — not ported.
- 🟡 **Spell failure / wild magic**: ForceSurgeModifier (op 280) / WildSurgeModifier
  (op 281) landed r271 (IE_FORCESURGE / IE_SURGEMOD; STAT_MOD_VAR quirk ported). The
  surge **check** landed r276 (CheckWildSurge Scriptable.cpp:1425 — roll gate, check
  arithmetic, HLA/trigger/taming skips, chaos-shield avert, wildmag.2da lookup + spell
  replacement; mechanics/magic/wild-surge.md). **HandleHardcodedSurge + wildSurgeMods spell-shaping**
  landed r277 (cases 0/1/2/4/5/6/8/'+'/default + ModifyProjectile target/saves/projectile/
  speed/num_castings shaping) + **random-known-spell ('7')** r304 (flat known-spell level
  filter → replacement_spell) + **chaos-shield counter decrement** r305 (op 299
  DecreaseParam1OfEffect). Remaining: recursive-reroll ('3') case.

### Spellcasting resource loop — ✅ (rounds 189–190)

Memorize → cast (deplete a usable copy) → `HaveSpell` reflects depletion → rest
recharges. Innates never deplete (documented deviation).

---

## P1 — effects & visuals

### Opcode coverage — 🟡 ~50 of ~200+ (was ~25)

`sim/spells.js OPCODE_HANDLERS` now implements, beyond the original stat/resist
families: 1 APR, 2/4/46/77/161/162 condition cures, 17 current-HP heal/harm,
20/47 invisibility/cure, 50/51 brief/darken RGB, 102 spell-level protection
(minor globe), 119/159 mirror image, 153/160 sanctuary, 193 see-invisible,
199 spell turning/bounce, 218 stoneskin; plus the protection/immunity family
(101 opcode, 201 spell-shield, 204/205/206 school/secondary/source, 223/226
decrementing, 259 spell-trap) and the full magic-resistance check (rounds
216–231).

**Still missing high-impact opcodes:**

| Opcode          | Effect                                     | Impact                                                                                                                                                                                                                                                                                                                                               |
| --------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 155/156         | globe overlays (MinorGlobe/ShieldGlobe)    | **landed r245:** op 102 aligned to the effect-queue absorption gate (hasOpcodeWithParam1), so the op-155 bit-0 marker is presentation-only and cannot mis-protect level 0; op 156 SHIELDGLOBE is a pure marker (no consumer). mechanics/magic/spell-protection.md                                                                                    |
| —               | true seeing                                | no separate opcode — a spell bundling op 193 see-invisible (fxSeeInvisible, already ported); illusion-immunity limbs unported                                                                                                                                                                                                                        |
| —               | crowd-control setters **complete**         | Stun 45/46 r239, Hold 175/185/162 + match_ids r240, Panic/fear 24 + flee movement r241, Feeblemind 76/77 r242, Web 157 r243 all landed (mechanics/characters/conditions.md)                                                                                                                                                                          |
| 32              | raise dead / resurrect (Cure:Death)        | **landed r254:** fx_cure_dead_state (FXOpcodes.cpp:2128) → combat.js resurrectActor (Actor.cpp:5455, HP=1, death flags cleared). The old 57/58 numbers were wrong (0x39=Alignment:Change, 0x3a=DispelEffects)                                                                                                                                        |
| 27-31/84-89/166 | resistance family                          | physical/elemental (27-30/84-89) + magic damage (31) + Magic Resistance (166, r247) all landed; the MR CheckMagicResistance reader predates op 166 (rounds 216-231)                                                                                                                                                                                  |
| —               | protection family **complete**             | Projectile (83) r248, Creature (100, isProtectedFromCreature wired into seeCore/nearest) r250, Weapons (120, weapon-enchantment/item-flags model) r252 all landed (mechanics/combat/weapon-immunity.md)                                                                                                                                              |
| 149/21          | identify / lore                            | LoreModifier op 21 landed r246 (mode 2 = guaranteed identify, lore 100); Identify op 149 landed r262 (IDENTIFYMODE stat + onIdentify seam; identify screen host-side)                                                                                                                                                                                |
| 146/147/148     | Spell:Cast / Spell:Learn / Spell:CastPoint | **Spell:Cast (146) r256 + Spell:CastPoint (148) r257 landed** via the ForceSpell/ForceSpellPoint action bridges. Spell:Learn (147) landed r263 (learnSpell: known-spell array + innate memorization, hot-cache/async load; learn-chance roll skipped at Normal difficulty, full book/slot model unported), mechanics/magic/spellbook-and-learning.md |

**Item equip/effects — 🟡** registered opcodes apply through the shared queue;
unregistered ones stay inert (upstream `EffectQueue.cpp:1228` parity). Growing the
registry above is the fix path; the ITM-equipping-opcode census test landed
round 308 (`itm-equip-census.test.js`, demo-disc gated).

### Screen feedback — ✅ mostly landed (user-reported gaps closed)

- ✅ **Screen shake** on crit (round 186, `Actor.cpp:9914`).
- ✅ **Screen darkening / brief RGB** (round 181, op 50/51).
- ✅ **Miss / critical overhead floats** (round 186).
- ✅ **Casting glow** (`fx_casting_glow` op 140) landed r307 — onCastingGlow presentation
  seam (glow index / SpellCastEffect mode / termination sound); VVC rendering host-side.
- 🟡 **Spell hit VVC/BAM**: one-shot unrotated/blended subset; rotated/sequenced/
  area overlays skipped.
- ✅ **Weather** (`fx_change_weather` op 320) landed r306 — Game.startRainOrSnow sets
  weatherBits (rain/snow/fog), onWeatherChange host seam; lightning/audio presentation.

---

## P2 — mechanics

- ✅ **Level-up / XP** (round 187): XPLEVEL-driven advancement, THAC0 + max-HP
  recalc, level-up cue (synthetic-proven; demo ships no XPLEVEL).
- ✅ **Rest recharge** (round 189): heal + revive + re-memorize. **Rest interrupt /
  spawn-on-rest** landed r286 (CheckRestInterruptsAndPassTime Map.cpp:2943 — day/night
  chance, difficulty-budget spawns, interrupt shortens sleep; mechanics/runtime/tick-loop.md §6).
  The actual CRE load from the rest header is a follow-up (synthetic spawn seam).
- ✅ **Travel time** (round 192) + **random encounters / ambush** (round 194,
  synthetic monster AI). ❌ authored encounter-area loading (retail data).
- 🟡 **Turn undead / bard song**: the modal state machine foundation landed r279
  (SetModal Actor.cpp:6557, MODAL enum, mechanics/characters/modal-states.md); the per-tick modal-spell
  processing + ModalStates table landed r280–282. **Turn-undead resolution** landed r288
  (op 110 fx_turn_undead + Actor::Turn destroy/panic thresholds) + **evil-cleric control**
  r289 (ControlCreature op 241) + **LingeringSong** r290 (SetModal Actor.cpp:6588) +
  **the IE_FEATS feat bitfield** r292 (HasFeat/SetFeat + Feat enum, mechanics/characters/feats.md).
  Individual feat-consuming mechanics land with their subsystems.
- 🟡 **Stealth / hide / detect illusion**: backstab + invis exist; the modal state layer
  landed r279 (MODAL.STEALTH/DETECT_TRAPS), TryToHide r284, modal-spell processing
  r282–283; **thieving-skill dex/race bonuses** (incl. detect-illusion skill) landed r294
  (GetSkillBonus + RefreshPCStats, mechanics/characters/thieving.md). The detect-illusion resolution
  (skill vs illusion level) remains unported.
- 🟡 **Traps**: detect/disarm exist; **walk-triggered trap regions** landed r285
  (InfoPoint::Entered ST_PROXIMITY arm, TRAP_NPC XOR party, IF_INTRAP guard, triggers →
  region script; mechanics/characters/thieving.md). The trap spell damage is script-driven (fires via the
  BCS script); firing VVC partial.
- ✅ **Dialogue companion checks / reputation reactions**: reputation feeds prices +
  donation; **GetReaction + GetHappiness** landed r291 (GSUtils.cpp:69/100 — rmodrep/
  rmodchr/happy injectable tables) + **UpdateHappiness companion approval** r299
  (Actor.cpp:870 — happiness verbal feedback + breaking-point leave, mechanics/scripting/dialog.md).
  Interjections: the 0x20 flag is unknown/dead in GemRB itself (Dialog.h:22) — nothing to port.
- ✅ **Store steal / pickpocket**: the success/chance law is ported (thieving.js
  pickpocket — skill−victim + LuckyRoll vs checkDC 50, the 255 undroppable sentinel,
  evil gate, u32 gold/item draw, FT_MISC feedback; SLTSTEAL/ppbehave tables absent on
  the demo). FindStealableItem is a host seam (victim inventory).
- ✅ **StateOverrideTime** (pass-1 recheck, round 233): the `StateOverrideTime`
  action (Actions.cpp:7696) writes a countdown on Game; while nonzero it
  overrides the HELPLESS script-skip (Map.cpp:505) and two Actor gates
  (Actor.cpp:840/4004). Landed r264 (StateOverrideFlag+Time actions, worldTick decrement, HELPLESS-skip override; Actor morale/charm gates unported).
- ✅ **DelMap CanFree() guard** (round 233): eviction never removes the current
  map (ported), CanFree landed r270 (extended-party/IF_USEEXIT/MC_LIMBO_CREATURE block eviction; AF_CHASE + cutscene limbs unported); INISpawn.ExitSpawn still stands in via saveHook.
- 🟡 **Hibernate partition** (Map.cpp SetPriority/GenerateQueues): the sim
  runs every actor every tick (`runModeFor` = run); upstream schedules
  off-screen actors every 3 ticks and skips Ignore-priority actors entirely.
  Behavior-equal on the demo, perf-only deviation — documented in
  area-boot-sequence.md §8.
- ✅ **AdvanceTime ≥1h limbs complete** (Game.cpp:1459–1490): rest fast-forward heal
  landed r272 (regen effect → heal-to-full, CON regen → ticks/rate; getConHealAmount).
  AutoLockDoors landed r273 (RANDOM_BANTER_DIALOGS-gated, BG2 no-op); MoveFamiliars landed
  r274 (AT_DAYNIGHT-gated familiar teleport); ResetCommentTime landed r278 (per-PC banter
  comment timer reset, Actor.cpp:11359). restParty still heals directly (separate path).
- ✅ **Effect FirstApply/SetPosition** (pass-2 recheck, round 234): upstream
  `ApplyEffect` sets `fx->FirstApply=1` + `SetPosition(target->Pos)` on first
  apply (EffectQueue.cpp:1141–1143) and clears FirstApply after the handler;
  Landed r265: _applyStep sets fx.firstApply=1 + carries the target position on first apply (pre-set point-target position kept), cleared after the handler; op 120 now reads fx.firstApply.
- ✅ **EFFECT_REINIT_ON_LOAD on save load** (EffectQueue.cpp:431–444): upstream
  `ApplyAllEffects` re-runs first_apply for REINIT opcodes (186 MoveToArea, 215
  PlayVisualEffect, Protection:Weapons); Landed r266: REINIT_ON_LOAD set {120,186,215} + EffectQueue.reinitOnLoad re-runs firstApply=1 on load (rebuilds op120 Parameter3/4, which the CRE record does not carry); wired into restoreActorCreState. Only op120 ported.
- ✅ **Charm snap-out** (Actor.cpp:2781–2799): a charmed actor attacked by its
  charmer reverts EA and drops the plain charm fx. Dependent on the charm family
  (op 5 fx_set_charmed_state), which landed r268 (EA flip + STATE_CHARMED); snap-out landed r269 (damageActor attackedby limb; plain charm 1/1001 removed, dire stays).
- 🟡 **RefreshEffects tail limbs** (Actor.cpp:2740–2888): **checkHP delayed-HP hack +
  op 18 MaximumHPModifier** landed r287, **charm-break** r295, **PCF post-change loop**
  r296 (game.pcfRegistry dispatch), **sanctuary overlay re-assert** r303 (onOverlayChange
  presentation seam, stat-mods.md). **AddBonusSpells**: the **GetBonusSpells WIS table lookup**
  landed r297 (GameData.cpp:896, game.mxsplWis seam); the BonusSpells application
  (Spellbook.cpp:660) needs the SlotCount/SlotCountWithBonus slot model — the port uses
  copy-based memorization, so this is an architectural prerequisite, not a drop-in handler.
- ✅ **Targetless EFFECT_NO_ACTOR gate** (EffectQueue.cpp:1235–1238): upstream
  skips opcodes lacking EFFECT_NO_ACTOR when target is null; Landed r267: _applyStep returns NOT_APPLIED when target is null and the opcode lacks EFFECT_NO_ACTOR; NO_ACTOR set resolved from bg2/effects.ids (see decisions r267 opcode-numbering dig).

## P3 — polish

- Formation rotation (alt+left), run toggle, action-bar quick-spell slots,
  overhead battle cries. (Miss/crit floats ✅ round 186.)

---

## Recommended order of attack (remaining)

Superseded (round 308): the work queue is `port-manifest.json → pending`
(rendered in [port-status.md](../port-status.md)), ordered by the
[full-port roadmap](full-port-roadmap.md) waves. The historical list below is
kept for context; most of it landed in rounds 237–307.

1. **P0 concentration/interrupt + casting time** (combat depth; target re-eval on
   kill landed round 199).
2. **P1 condition setters** (fear/hold/stun/web) + **shield/globes + true seeing**
   (crowd control & spell defense complete) + ITM equip census test.
3. **P1 casting glow + weather + fuller VVC** (visual completeness).
4. **P2 turn undead / bard song / stealth toggles / trap trigger damage**.
5. Retail-data paths: encounter areas, XPLEVEL/HP tables on a real install.

Each step lands with a unit census pinning its law, per AGENTS.md rule 8
(e2e stays skipped until parity, rounds 233/275).
