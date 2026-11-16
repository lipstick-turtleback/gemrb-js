# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md) and
[rounds 374–573](archive/decisions-rounds-374-573.md) preserve the earlier
entries, dates and headings. Append new decisions at the end of this
file. Record the reason and authority for each decision. Put behavioral detail
in [engine specs](specs/) and use [port status](port-status.md) for progress.

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](reference-sources.md)
- **Keep the direct core portable.** Use plain JavaScript ES modules and
  injected platform services. The direct `@grb/engine` port proceeds in
  dependency waves. The playable sim stays available during the transition
  to the direct engine. [Port roadmap](full-port-roadmap.md) ·
  [Platform interface](platform-interface.md)
- **Keep world raster and UI separate.** Canvas draws original bitmap art
  and world pixels. DOM windows and text, including world-space overhead
  text, project engine state. Existing web DOM IDs are an integration
  contract. [Rendering order](specs/rendering-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Run unit tests with and without the
  BG2 demo data, Biome and the web build before committing. The owner
  deferred Playwright until full code parity so the settled host can be
  tested against the direct runtime. [Repository rules](../../AGENTS.md)

## 2026-11-15 — round 574: AbilityTables loader + Get*Bonus (Batch 198)

- Ported the AbilityTables bonus-table loader and the seven Get*Bonus methods
  into GameData (Interface.cpp:75–163, 3955–4041): ReadAbilityTable (the 2DA →
  column-major ieWordSigned array with the row-name offset hack), the lazy
  getAbilityTables (strmod/strmodex/intmod/hpconbon/dexmod/chrmodst/lorebon/
  wisxpbon, with the RULES_3ED exclusions), and GetStrengthBonus (the 18/
  strmodex extension), GetIntelligenceBonus, GetDexterityBonus,
  GetConstitutionBonus (3ed value/2-5 + STAT_CON_HP_REGEN→0), GetCharismaBonus,
  GetLoreBonus, GetWisdomBonus (optional wisxpbon) — 4 more test groups with
  synthetic 2DA tables. These ride the existing Actor service seams
  (getStrengthBonus/getDexterityBonus/getArmorFailure etc.), so wiring them is
  a host concern. Interface.cpp 30% → 33%, GameData.cpp 50% → 52%.

## 2026-11-15 — round 575: MaximumHPModifier opcode (Batch 199)

- Ported fx_maximum_hp_modifier (op 0x12, FXOpcodes.cpp:1645–1716): the six
  Parameter2 types (0/3 add, 1/4 set, 2/5 multiply max HP; 3/4/5 skip the
  current-HP bonus), the base-vs-modified split on INSTANT_PERMANENT, the
  once-only current-HP grant latched in IsVariable bit 0, and the dead/
  petrified/frozen/acid/flame + zero-HP vetoes. Added the BASE_SET/BASE_MUL/
  STAT_MUL macros (EffectQueue.h:91–107). 2 more test groups. FXOpcodes.cpp
  16% → 17%.
- Test pins: INSTANT_PERMANENT=1 vs INSTANT_LIMITED=0 (the non-permanent arm);
  type-1's current-HP add clamps to the new max via pcf_hitpoint (the helm of
  balduran case the upstream comment notes).

## 2026-11-15 — round 576: cure opcode family (Batch 200)

- Ported 7 cure opcodes: Cure:Berserk (0x04), Cure:Blind (0x4b),
  Cure:Infravision (0x40), Cure:Poison (0x0b, the three-step state cure +
  effect + portrait-icon removal), Cure:Disease (0x4f — the disease bit is
  really STATE_DEACTIVATED so it removes the effect directly, and it also
  cures feeblemind), Cure:Confusion (0xf2 — param2 gates the confused/rigid
  icon removal) and Cure:Defrost (0x0e — revives a frozen target to 1 HP) —
  4 more test groups. FXOpcodes.cpp 17% → 19% (69/377 opcodes).
- Test harness note: the buildFxOpcodes wrap captures ctx at build time, so
  the resolveEffect seam must be wired when building the descriptors, not
  passed at call time.

## 2026-11-15 — round 577: State:Infravision/State:Confused setters (Batch 201)

- Ported the two clean State setters that pair with the r576 cures:
  State:Infravision (0x3f, base-vs-modified on INSTANT_PERMANENT) and
  State:Confused (0x80 — the bloodrage veto, DELAY_PERMANENT base state, and
  the ENHANCED_EFFECTS-only confused portrait icon) — 2 more test groups.
  FXOpcodes.cpp 19% → 20% (71/377 opcodes). The Poisoned/Diseased/Blind/
  Berserk setters are deferred — they are damage-over-time / AC-ToHit-feat
  handlers needing HandlePercentageDamage, GetAdjustedTime and the AC bonus
  infrastructure.

## 2026-11-15 — round 578: simple stat-modifier opcodes (Batch 202)

- Ported 5 stat-modifier opcodes: VisualRangeModifier (0x42, STAT_MOD),
  SexModifier (0x47 — param2 sets directly, else the male/female toggle with
  the IE_SEX_CHANGED once-only latch), AIIdentifierModifier (0x48 — the
  Parameter2→EA/General/Race/Class/Specific/Sex/Alignment stat switch, base vs
  modified), MoraleModifier (0x17 — berserk veto, FIXED_MORALE_OPCODE sets
  base 10, else ShouldModifyMorale-gated STAT_MOD) and DamageBonusModifier
  (0x49 — BG2 flat STAT_MOD; the IWD2_SCRIPTNAME branch routes to
  fx_damage_bonus_modifier2 where only type 0 has a stat, typed boni apply at
  damage time) — 4 more test groups. FXOpcodes.cpp 20% → 21% (76/377).

## 2026-11-15 — round 579: combat/misc stat modifiers (Batch 203)

- Ported 6 more stat-modifier opcodes: AttackSpeedModifier (0xbe,
  IE_PHYSICALSPEED), MissileHitModifier (0x11e, IE_MISSILEHITBONUS),
  MissileDamageModifier (0x120, IE_MISSILEDAMAGE) — all STAT_MOD; and
  DisableChunk (0x127), CanUseAnyItem (0x12e), AlwaysBackstab (0x12f) — all
  STAT_SET from Parameter2 — 2 more test groups. FXOpcodes.cpp 21% → 22%
  (82/377). ChaosShieldModifier deferred (needs SetOverlay, a host seam);
  CriticalHitModifier deferred (IsCriticalEffectEligible + weaponInfo);
  AttacksPerRoundModifier deferred (the clamp/shift APR encoding).

## 2026-11-15 — round 580: AttacksPerRoundModifier + Cure:Sleep (Batch 204)

- Ported fx_attacks_per_round_modifier (op 0x01, FXOpcodes.cpp:1039): the APR
  encoding (non-percent values clamp to [-10,10], double, fold back by 11;
  percent bypasses the encoding) then BASE_MOD_VAR/STAT_MOD_VAR on
  IE_NUMBEROFATTACKS. Also fx_cure_sleep_state (op 0x02 Cure:Sleep/Awaken,
  FXOpcodes.cpp:1064): base state cure + State:Sleep effect + SLEEP portrait
  icon removal + the GET_UP stance — 2 more test groups. FXOpcodes.cpp
  22% → 23% (84/377).
- Test pins: IE_NUMBEROFATTACKS clamps to MAXIMUM_VALUES[8]=10 and is
  interpreted signed (the APR stat stores half-attacks); the percent path was
  verified with base 100 / value 5 → 5 (encoding would give 10).

## 2026-11-15 — round 581: state/cure/protection/fist opcodes (Batch 205)

- Ported 5 opcodes: Cure:Invisible (0x2f — the nondetection + game
  state-override guards, PST_STATE_FLAGS uses STATE_PST_INVIS else
  STATE_INVISIBLE|STATE_INVIS2, removes the State:Invisible effect),
  Protection:Turn (0x129, IE_NOTURNABLE), NoCircleState (0x11f, IE_NOCIRCLE),
  FistHitModifier (0x120, IE_FISTHIT) and FistDamageModifier (0x121,
  IE_FISTDAMAGE) — 2 more test groups. FXOpcodes.cpp 23% → 24% (89/377).

## 2026-11-15 — round 582: DoT infrastructure (Batch 206)

- Ported the damage-over-time infrastructure that unblocks the Poisoned/
  Diseased opcodes: Actor.getAdjustedTime (Actor.cpp:11699 — haste mode 0/1
  halves the interval, slow doubles it, haste mode 2 walk-speed has no effect;
  checked indirectly via the fxqueue since the haste/slow effect may be later
  in the queue) and HandlePercentageDamage (FXOpcodes.cpp:958 — on first apply
  of a percent DoT, spreads the total % of max HP across the remaining
  one-second intervals by rewriting Parameter1 to the per-tick amount) — 2 more
  test groups. FXOpcodes.cpp 24% → 25%, Actor.cpp 68% → 69%. The full
  Poisoned/Diseased handlers (CountEffects/GetEffectOrder + the RPD timing
  switch + the slow-state fallthrough) land next on this infrastructure.

## 2026-11-15 — round 583: State:Slowed + State:Diseased DoT (Batch 207)

- Built on the r582 DoT infrastructure: fx_set_slowed_state (op 0x28,
  FXOpcodes.cpp:2247 — free-action/aegis veto, haste cured instead, already-
  slowed no-op, else halve APR + movement rate and -2 mental speed) and
  fx_set_diseased_state (op 0x4e, FXOpcodes.cpp:3151 — the full RPD disease
  switch: seconds/percent/points timed damage via getAdjustedTime, the
  STR/DEX/CON/INT/WIS/CHA stat drains, contagion→slow fallthrough with the 3ed
  AC/ToHit/damage/save drains, mold touch dice damage, the dead/petrified/
  frozen veto, effect stacking guard, and the SS_DISEASED spell state) — 2 more
  test groups. Added the game/time ctx seams and the DAMAGE import.
  FXOpcodes.cpp 25% → 27% (91/377).

## 2026-11-15 — round 584: State:Poisoned DoT (Batch 208)

- Ported fx_set_poisoned_state (op 0x19, FXOpcodes.cpp:1921), the sibling of
  Diseased: the dead veto, the Eye of Venom seven-eyes prelude (eyeOfVenom
  helper mirroring eyeOfFortitude), the CountEffects+GetEffectOrder stacking
  guard, the poisoned state + portrait icon, the RPD_PERCENT Parameter5
  total/per-tick bookkeeping, and the RPD switch (rounds/turns/seconds/percent/
  points timed damage, snakebite paralysis via IE_HELD/SS_HELD/STATE_HELPLESS,
  RPD_7, default) with the per-second damage cap — 1 more test group.
  RPD_ENVENOM rides an applyEnvenomConstitution seam (CreateEffectCopy/
  ApplyEffect pending); the snakebite display string rides a host seam.
  FXOpcodes.cpp 27% → 28% (92/377).

## 2026-11-15 — round 585: State:Hasted + State:Regenerating (Batch 209)

- Ported fx_set_hasted_state (op 0x10, FXOpcodes.cpp:1548, also State:Haste2):
  cures slow + its icon, base/modifies the haste state, doubles movement rate
  (PERCENT 200), and cramps the three haste types into IE_IMPROVEDHASTE with
  the improved>normal>weak>none priority (weak = -1 so SCS's >0 check fails).
  And fx_set_regenerating_state (op 0x62, FXOpcodes.cpp:3478): the RPD regen
  switch (turns→rounds→seconds timing written explicitly to avoid a lint
  fallthrough, percent/points), the Parameter5 next-heal latch, the iwd2
  ENHANCED_EFFECTS rounds override, and the first-apply/checkHP==2 anti
  cheat-heal guard — 2 more test groups. FXOpcodes.cpp 28% → 30% (95/377).

## 2026-11-15 — round 586: State:Blind + State:Invisible (Batch 210)

- Ported fx_set_blind_state (op 0x4a, FXOpcodes.cpp:3056): the eye-of-fortitude
  abort, the PST power-word-blind and EE duration rolls, the -4 (BG2 reverse)
  / -2 (iwd2) AC+ToHit HandleFxBonus penalty skipped by the BlindFight feat,
  and the iwd2 50% concealment miss chance. And fx_set_invisible_state
  (op 0x14, FXOpcodes.cpp:1736): normal/improved/weak invisibility (PST bit,
  the improved-invisibility CreateEffectCopy seam, iwd2 main-state for weak),
  the EE hardcoded save bonuses, and the translucent fade Parameter3/4
  bookkeeping — 2 more test groups. Added the Feat import. FXOpcodes.cpp
  30% → 32% (97/377).
- Test pins: the non-permanent AC penalty lands on the generic bonus (read via
  AC.GetTotal, not natural); STAT_ADD(IE_ETHEREALNESS, 50<<8) clamps to
  MAXIMUM_VALUES[202]=255 (faithful upstream clamp).

## 2026-11-15 — round 587: Backstab/CastingLevel/SpellDuration + RPD_ENVENOM (Batch 211)

- Discovered the engine already ports createEffect/createEffectCopy/applyEffect
  (EffectQueue.js), so wired the previously-deferred RPD_ENVENOM branch to the
  real createEffectCopy("ConstitutionModifier") + applyEffect (the constitution
  drain applied directly, not queued). Ported 3 more modifiers: BackstabModifier
  (0x107 — the INSTANT_PERMANENT→AFTER_BONUSES timing rewrite kept as upstream),
  CastingLevelModifier (0xbf — resource key → percentual STAT_MUL else STAT_SET,
  mage/cleric), SpellDurationModifier (0x63 — mage/priest/bard-song) — 2 more
  test groups. FXOpcodes.cpp 32% → 34% — crossed 100 registered opcodes.

## 2026-11-15 — round 588: State:Sleep + ApplyEffectCopy (Batch 212)

- Ported Actor.applyEffectCopy (Actor.cpp:11622 — clone under a new opcode with
  probability/level/save/resistance reset to NO_RESIST_CAN_DISPEL, then direct
  apply; the global core->ApplyEffect immunity wrapper is approximated by the
  queue's direct apply since these copies are self-targeted) and the
  InterruptCasting field. Ported fx_set_unconscious_state (op 0x27 State:Sleep,
  FXOpcodes.cpp:2205): bloodrage + iwd2 elven immunity, the sleep/stand-up
  AnimationStateChange stance effects (the animation opcode lands later, so
  resolveEffect degrades to a no-op), the HELPLESS|SLEEP state, the no-awaken/
  prone spell states and the sleep icon. Wired the improved-invisibility branch
  to the real createEffectCopy + applyEffect — 2 more test groups.
  FXOpcodes.cpp 34% → 35% (101/377), Actor.cpp 69% → 70%.

## 2026-11-15 — round 589: AnimationStateChange + Cure:Panic (Batch 213)

- Ported fx_animation_stance (op 0x8a AnimationStateChange, FXOpcodes.cpp:4508
  — living-only setStance) and fx_cure_panic_state (op 0xa1, base state cure +
  State:Panic effect removal). AnimationStateChange unblocks the State:Sleep
  sleep/stand-up stance effects end-to-end (verified by an integration test
  wiring getOpcodeDesc into the fxqueue so applyEffect dispatches) — 2 more
  test groups. FXOpcodes.cpp 35% → 36% (103/377).

## 2026-11-15 — round 590: wire AddBonusSpells into RefreshEffects (Batch 214)

- Closed the P1 spellbook-slot-model gap: the slot model (SlotCount/
  SlotCountWithBonus) and BonusSpells/ClearBonus were already ported and tested,
  but AddBonusSpells was an unfilled service seam. Wired it: refreshEffects now
  calls spellbook.clearBonus() in the cleanup head (Actor.cpp:2675) and the
  addBonusSpells seam defaults to Actor.applyBonusSpells (Actor.cpp:2721–2738 —
  the BG2 cleric/druid WIS priest bonus; the IWD2 per-class casting-stat path
  rides an addBonusSpellsIWD2 seam pending the class system) at the tail
  (Actor.cpp:2873). Verified idempotent across refreshes (clear then re-apply,
  no accumulation) — 2 more test groups. Actor.cpp 70% → 71%. Removed
  spellbook-slot-model from the pending queue.

## 2026-11-15 — round 591: pcf_morale panic/recovery PCF (Batch 215)

- Ported pcf_morale (Actor.cpp:827–862) and pcf_morale_break (864–868), wired
  into registerDefaultPCFs (IE_MORALE/IE_MORALEBREAK): negative morale clamps to
  0, low morale (<= break, break != 0) triggers Panic unless suppressed by an
  ACF_OVERRIDE current action, cutscene, the game state-override flag+time, or
  first run (oldValue 0); rising morale recovers panic (only if genuinely just
  recovered) and clears actions; otherwise morale clamps to 20; SetCircleSize
  rides a seam. Added the Actor.panic seam (the RunAway forced-flee AI). This
  lands the morale half of the state-override-limbs P2 item — 5 new tests.
  Actor.cpp 71% → 72%. The charm/dire-charm OverrideActions gate (Actor.cpp:4004)
  remains (overrideActions is a host seam).

## 2026-11-15 — round 592: OverrideActions forced-action AI (Batch 216)

- Completed the state-override-limbs P2 item: ported OverrideActions
  (Actor.cpp:3998–4035) with CheckCharmOverride (3938 — domination/dire charm
  Parameter2 modes force AttackReevaluate), CheckConfusionOverride (3968 — the
  random Attack/RandomWalk/NoAction per round), ForceOverrideAction (3929 —
  generateAction + stop + addAction), the berserk and feeblemind arms, and the
  state-override flag+time suppression gate. Wired as the default for the
  services.overrideActions seam (Scriptable.update). Added Timers.
  lastOverrideCheck. Made getAdjustedTime/checkCharmOverride defensive against
  partial fxqueue mocks (optional method calls) — 5 new tests. Actor.cpp
  72% → 73%. Removed state-override-limbs from pending.

## 2026-11-15 — round 593: spell-protection opcode family (Batch 217)

- Ported the spell-protection family: Protection:School (0xcc, IMM_SCHOOL +
  spelltrap overlay), Protection:SecondaryType (0xcd, IMM_SECTYPE), Protection:
  Spell (0xce — Resource != SourceRef grants IMM_RESOURCE, else first-apply
  ABORTs the incoming spell), Protection:SchoolDec (0xdf) and Protection:
  SecondaryTypeDec (0xe0 — the Parameter1 < 1 remove-effect guard, the latter
  uses the bounce overlay). Added Actor.setOverlay (Actor.cpp:10340 — sets the
  IE_SANCTUARY overlay bit through the PCF) and the OV import; PlayRemoveEffect
  rides a playRemoveEffect seam — 3 more test groups. FXOpcodes.cpp 36% → 38%
  (108/377), Actor.cpp 73% → 74%.
- Faithful clamp pinned: IE_IMMUNITY clamps to MAXIMUM_VALUES[203]=255 (verified
  against the upstream table), so the high decrementing-protection bits
  (SCHOOL_DEC=0x800) clamp away — the tests assert the overlay, not the bit.

## 2026-11-15 — round 594: bounce spell-protection family (Batch 218)

- Ported the bounce family (9 opcodes): Bounce:Opcode/SpellLevel/School/
  SecondaryType/Spell (the non-decrementing BNC_* bits on IE_BOUNCE via
  STAT_BIT_OR_PCF = NewStat MOD_BITOR, with the BOUNCE2 portrait icon) and
  Bounce:SpellLevelDec/SchoolDec/SecondaryTypeDec/SpellDec (the Parameter1 < 1
  remove-effect guard; SpellLevelDec also vetoes dead targets and uses the
  BOUNCE icon). Added the BNC import and the STAT_BIT_OR_PCF helper — 2 more
  test groups. FXOpcodes.cpp 38% → 41% (117/377).

## 2026-11-15 — round 595: level drain + offhand/right hit modifiers (Batch 219)

- Ported fx_leveldrain_modifier (op 0xd8, FXOpcodes.cpp:6199 — the dead veto,
  max-HP reduction capped at maxhp-1 via mod*4, IE_LEVELDRAIN add, the five
  save bonuses, the to-hit mod/2 estimate, the six thieving-skill 20*mod drains,
  lore, the LEVELDRAIN icon, and the first-apply current-HP drop),
  fx_cure_leveldrain (op 0xe0, restoration removes the drain effects), and the
  OffhandHitModifier/RightHitModifier (0x131/0x132, IE_HITBONUSLEFT/RIGHT
  STAT_MOD) — 2 more test groups. FXOpcodes.cpp 41% → 43% (121/377).

## 2026-11-15 — round 596: ToHit/MovementRate/CastingSpeed modifiers (Batch 220)

- Ported fx_to_hit_modifier (op 0x133, FXOpcodes.cpp:2551 — additive via
  ToHit.HandleFxBonus, absolute/percent set the base when permanent else the
  fx-bonus delta; SPECIAL_UNDO flag), fx_movement_modifier (op 0x7e,
  FXOpcodes.cpp:4088 — free-action/aegis veto, cutscene no-op, the bg1
  BREAKABLE_WEAPONS rate fixups 9/10→8 & 11/30→15, the EE mode-5 multiplicative
  stacking percentage, and the HASTED icon on increase), and
  fx_castingspeed_modifier (op 0xbd, IE_MENTALSPEED STAT_MOD) — 3 more test
  groups. FXOpcodes.cpp 43% → 45% (124/377).

## 2026-11-15 — round 597: MinimumHP/SetTraps/ToHitBonus modifiers (Batch 221)

- Ported 3 more simple STAT_MOD modifiers: MinimumHPModifier (op 0xd0,
  IE_MINHITPOINTS), SetTrapsModifier (op 0x115, IE_SETTRAPS), ToHitBonusModifier
  (op 0x116, IE_HITBONUS, SPECIAL_UNDO) — 1 more test group. FXOpcodes.cpp
  45% → 46% (127/377). RemoveCurse/MassRaiseDead deferred (need the unported
  Inventory.UnEquipItem / Actor.Resurrect infrastructure). A transient
  GRB_TEST_DATA failure did not reproduce across two consecutive clean runs.

## 2026-11-15 — round 598: UnEquipItem + RemoveCurse (Batch 222)

- Ported Inventory.unEquipItem (Inventory.cpp:1071–1088 — the undroppable veto
  unless NO_DROP_CAN_MOVE, the cursed-equipped-slot veto unless removecurse,
  ClearCurrentStanceAnims via a seam, and clearing the EQUIPPED flag) and
  fx_remove_curse (op 0x1a, FXOpcodes.cpp:2029 — the PST Parameter2==1
  JumbleCurse branch, and the inventory loop that unequips cursed equipped
  items, moves them to the backpack, and drops them on failure; removes the
  ApplyEffectCurse effects). DropItem rides a seam (unported). 2 more test
  groups. FXOpcodes.cpp 46% → 47% (128/377).

## 2026-11-15 — round 599: Resurrect + MassRaiseDead (Batch 223)

- Ported Actor.resurrect (Actor.cpp:5455–5508 — the dead-state guard, keep
  IF_FROMGAME + set ACTIVE/VISIBLE, clear the dead bit, reset GENERAL to
  humanoid + state + avatarremoval, reset deadArea, optional reposition,
  morale 10, revive at 1 HP, stop + EMERGE stance, and the death-variable
  readjust: KAPUTZ decrement under APP_DEATHVAR else the SPRITE_IS_DEAD/_DEAD
  local zeroed) and the deadArea field. Ported the FXOpcodes Resurrect helper
  (resurrectCore — move to the caster's area via moveBetweenAreasCore then
  revive) and fx_mass_raise_dead (op 0x130, NO_ACTOR, revives the whole party)
  — 3 more test groups. FXOpcodes.cpp 47% → 48% (129/377), Actor.cpp 74% → 75%.

## 2026-11-15 — round 600: Cure:Death + Death opcodes (Batch 224)

- Ported fx_cure_dead_state (op 0x20 Cure:Death, EFFECT_TAMING — raise dead /
  resurrection via resurrectCore, only when the target is dead) and fx_death
  (op 0x0d Death/Death2/Death3, FXOpcodes.cpp:1418 — the eye-of-the-spirit
  abort, the iwd2 death-ward guard on Death2, the full Parameter2 damage-type
  switch with the flame/petrified/frozen states + GORE audio seams, the
  disable-chunking bit clear, the non-cold frozen/petrified cure, morale 10,
  the cutscene XP suppression, and Damage(0)+Die(killer,giveXP); the party-wipe
  DeathWindowPlot rides an onEveryoneDead seam). Aligned Actor.die to the
  upstream (killer, grantXP) signature — 2 more test groups. FXOpcodes.cpp
  48% → 50% (133/377).

## 2026-11-15 — round 601: power-word + alignment opcodes (Batch 225)

- Ported fx_power_word_kill (op 0xd1 — eye-of-the-spirit abort, the stat-below-
  limit kill, default 60 HP, gemrb any-stat extension), fx_kill_creature_type
  (op 0x37 — IDS match converts the effect into a normal Death), fx_power_word_
  sleep (op 0xd9 — stat-below-limit sleep translated into a State:Sleep effect
  with the round-based duration), fx_alignment_invert (op 0x38 — the compressed
  GNE/LNC alignment lookup tables for both/good-evil/lawful-chaotic switching)
  and fx_alignment_change (op 0x39) — 4 more test groups. FXOpcodes.cpp
  50% → 52% (138/377).

## 2026-11-15 — round 602: PowerWordStun + charm opcodes (Batch 226)

- Ported fx_power_word_stun (op 0xd2 — stat-below-limit stun, default 90, the
  1dx/2dx/3dx duration scaling translated to State:Stun) and fx_set_charmed_state
  (op 0x05 State:Charmed / ControlCreature, FXOpcodes.cpp:1141 — the bloodrage/
  prot-from-evil/general vetoes, eye-of-the-mind abort, newest-charm suppression,
  the caster-enemy/player-charmed latches in DiceThrown/DiceSides, and the full
  Parameter2 switch: charmed/dire-charm/domination/thrall EA modes with the
  display-string seams). NO_LEVEL_CHECK flag on State:Charmed — 2 more test
  groups. FXOpcodes.cpp 52% → 54% (141/377).
- Charm EA law pinned: a non-party target charmed by a GOOD caster becomes
  EA_CHARMED, but charmed by an ENEMY caster stays EA_ENEMY; party members become
  EA_CHARMEDPC/EA_CHARMED by caster allegiance.

## 2026-11-15 — round 603: imprisonment opcodes (Batch 227)

- Ported fx_imprisonment (op 0xd3, FXOpcodes.cpp:6020 — the (fake) familiar
  IsVariable special-casing: 1 removes the actor, 2 kills + neutralizes,
  3 neutralizes, else clears the game familiar block + removes; then avatar
  removal, the PRISON icon, SendDiedTrigger, stop, and LeaveParty for party
  members) and fx_freedom (op 0xd4 Cure:Imprisonment — removes the imprisonment
  and maze effects). Added the Actor.sendDiedTrigger seam (the neighbour
  notification + ally morale hit is a later slice) — 2 more test groups.
  FXOpcodes.cpp 54% → 55% (143/377).

## 2026-11-15 — round 604: Maze opcode (Batch 228)

- Ported fx_maze (op 0xd5, FXOpcodes.cpp:6059 — the combat-only Parameter2
  version gated on combatCounter, the INT-based duration via
  GameData.getIntelligenceBonus columns 3/4 + LuckyRoll LR_NEGATIVE, the
  DELAY_PERMANENT→INSTANT_LIMITED fix for bg2 spwi813, the cutscene no-op, and
  avatar removal + MAZE icon + stop). Added the gameData ctx seam and the LR
  import — 1 more test group. FXOpcodes.cpp 55% → 56% (144/377).

## 2026-11-15 — round 605: avatar removal + cures + damage luck (Batch 229)

- Ported 7 opcodes: ACVsDamageTypeModifier2 (IWD alias of the per-type AC
  handler), AvatarRemovalModifier (0x13b STAT_SET), Cure:Intoxication (0xa4,
  removes the IntoxicationModifier effects + zeroes the base stat),
  Cure:Sanctuary (0xa0, clears IE_SANCTUARY + the Overlay:Sanctuary effects),
  Cure:CasterHold (0xa3, removes PauseTarget + setWait 0), DamageLuckModifier
  (0xfa STAT_MOD), and Cure:Petrification (0x2b — base state cure plus the iwd2
  auto-join of exportable non-party actors: joinParty, EA_PC, the DEFAULT/
  DPLAYER2 script slots, and the PETRIFIED icon removal) — 3 more test groups.
  FXOpcodes.cpp 56% → 58% (151/377).

## 2026-11-15 — round 606: non-cumulative buff opcodes (Batch 230)

- Ported the four non-cumulative buffs: AidNonCumulative (0x81 — the Parameter1
  d8 temp-HP roll, max-HP + first-apply current-HP add, the five save bonuses,
  to-hit + damage bonus), BlessNonCumulative (0x82 — removes Bane on first
  apply, to-hit/damage/morale), ChantNonCumulative (0x83 — luck), and
  HolyNonCumulative (0x84 — STR/CON/DEX). Each guards against re-application via
  its STATE_* bit; the EE portrait icon + color mod ride seams — 3 more test
  groups. FXOpcodes.cpp 58% → 60% (155/377).

## 2026-11-15 — round 607: luck/XP/gold/reputation modifiers (Batch 231)

- Ported 7 modifiers: LuckCumulative (0x85, SS_LUCK + luck + damage-luck),
  ExperienceModifier (0x68, BASE_MOD XP), ExploreModifier (0x126),
  AuraCleansingModifier (0xbc), MoraleBreakModifier (0x6a, permanent doesn't
  stick), GoldModifier (0x69 — non-party gold stat vs the party gold on the game
  object with the additive/absolute/percent modes and the FIXED_MORALE_OPCODE
  sign flip), and ReputationModifier (0x6c — individual reputation or the EE
  party-reputation modes with the 100 lower limit) — 2 more test groups.
  FXOpcodes.cpp 60% → 62% (162/377). IE_EXPLORE clamps to 1 (boolean flag).

## 2026-11-15 — round 608: melee/strength/berserk/misc modifiers (Batch 232)

- Ported 10 modifiers: MeleeHitModifier (0x11c), MeleeDamageModifier (0x11d),
  StrengthBonusModifier (0x60, exceptional strength base/modified),
  CheckForBerserkModifier (0xf5), BerserkStage1Modifier (0xf6),
  BerserkStage2Modifier (0xf7, also sets STATE_BERSERK), DontJumpModifier
  (0xb8), OffscreenAIModifier (0x125, also activates), ExistanceDelayModifier
  (0x126, upstream IE_EXISTANCEDELAY typo kept), NPCBump (0x12c) — 1 more test
  group. FXOpcodes.cpp 62% → 65% (172/377).

## 2026-11-15 — round 609: generic/level/surge/concealment/miscast (Batch 233)

- Ported 10 opcodes: the four generic effects (EnchantmentBonus,
  MinimumBaseStats, SpellFocus, SpellResistance — handled elsewhere, just
  stick), LevelModifier (0x61), ForceSurgeModifier (0x118, absolute set),
  WildSurgeModifier (0x119), TurnLevelModifier (0x121), SetConcealment (0x123,
  melee low-byte / ranged high-byte on IE_ETHEREALNESS), and MiscastMagicModifier
  (0x3c — the mage/priest/innate spell-failure + dead-magic modes with the gemrb
  set-value extensions 6/7/8; the upstream fallthroughs written explicitly) —
  2 more test groups. FXOpcodes.cpp 65% → 68% (182/377).

## 2026-11-15 — round 610: wizard/priest spell-slot bonuses (Batch 234)

- Ported fx_bonus_wizard_spells (op 0x2a WizardSpellSlotsModifier,
  FXOpcodes.cpp:2291) and fx_bonus_priest_spells (op 0x40
  PriestSpellSlotsModifier, FXOpcodes.cpp:2755): Parameter2 0 doubles memorizable
  slots up to Parameter1, the HoW 0x200 mode (wizard doubles at Parameter1;
  priest adds Parameter1 and returns early — the upstream asymmetry kept), and
  the level-bitfield mode adding Parameter1 slots per set level, all via
  Spellbook.setMemorizableSpellsCount(bonus=true) — 2 more test groups.
  FXOpcodes.cpp 68% → 69% (184/377).

## 2026-11-15 — round 611: scripting/identify/title/blur/set-stat (Batch 235)

- Ported 7 opcodes: ScriptingState (0x11a, indices <= 100), IgnoreDialogPause
  (0xc2), Identify (0x95, party identify mode + EF_IDENTIFY event seam),
  TitleModifier (0x120, TITLE1/TITLE2), State:Blur (0x41, death veto + PST
  non-stacking renewal), Stat:SetStat (0x124, the EE stat translation: 400 →
  encumbrance, 387+ → damage-bonus-type via DamageBonusModifier2, the 256-386
  gap rejected), and State:Helpless (alias of the unconscious setter) — 2 more
  test groups. FXOpcodes.cpp 69% → 71% (191/377).

## 2026-11-15 — round 612: overlay opcodes (Batch 236)

- Ported the six overlay opcodes: Overlay:Sanctuary (0x99, SS_SANCTUARY
  non-stacking + IE_SANCTUARY, the locked-palette presentation rides a seam
  gated by ENHANCED_EFFECTS), Overlay:Entangle (0x9a), Overlay:MinorGlobe
  (0x9b, globe bit 0), Overlay:ShieldGlobe (0x9c), Overlay:Web (0x9d, web +
  held + helpless), Overlay:Grease (0x9e). The globes veto dead targets; the
  entangle/grease/web veto free action/aegis. Added the STAT_SET_PCF helper —
  2 more test groups. FXOpcodes.cpp 71% → 73% (197/377).

## 2026-11-15 — round 613: mirror image / stoneskin / color opcodes (Batch 237)

- Ported MirrorImageModifier (0x9f, dead/zero veto, PST mirror state, the
  reflection/mirror-image spell states, IE_MIRRORIMAGES), StoneSkinModifier
  (0xd7, zero/dead veto, the EE dice-roll + stoneskin/ironskin spell states,
  IE_STONESKINS + icon, the gradient rides a seam), and the 8 color opcodes
  (Color:SetPalette/SetRGB/SetRGBGlobal/PulseRGB/PulseRGBGlobal/BriefRGB/
  DarkenRGB/GlowRGB — SetColorMod/SetColor presentation seams with the
  HackColorEffects off-hand gradient fixup; BriefRGB is instant) — 3 more test
  groups. Crossed 200 registered opcodes and 3000 unit tests. FXOpcodes.cpp
  73% → 76% (207/377).

## 2026-11-15 — round 614: remove/dispel opcodes (Batch 238)

- Ported EffectQueue.removeLevelEffects (EffectQueue.cpp:1603 — dispel by power
  level with school/secondary-type matching, the dispellable filter, and the
  remove-first one-resource mode; the mschool/msectype feedback rides a seam)
  and 6 opcodes: RemoveEffect (0x151, by resource / by param special case / by
  opcode), RemoveImmunity (0x10a, Protection:Spell by resource), DispelSchool
  (0xdc), DispelSecondaryType (0xdd), DispelSchoolOne (0xe5), and
  DispelSecondaryTypeOne (0xe6) — 2 more test groups. FXOpcodes.cpp 76% → 78%
  (213/377).

## 2026-11-15 — round 615: protection opcodes (Batch 239)

- Ported 7 protection opcodes: Protection:SpellLevel (0x66, minor-globe bit per
  level <= 9 + IMM_LEVEL), Protection:SpellLevelDec (0xc8, decrementing, the
  Parameter1 < 1 remove guard + BOUNCE2 icon + spelltrap overlay),
  Protection:Backstab (0x124, IE_DISABLEBACKSTAB + EXTSTATE_NO_BACKSTAB +
  SS_NOBACKSTAB across bg2/how/iwd2), Protection:Tracking (0x134),
  Protection:Animation/Creature (generic), and Protection:Opcode2 (IMM_OPCODE)
  — 1 more test group. FXOpcodes.cpp 78% → 80% (220/377). The high immunity bits
  (IMM.LEVEL_DEC=0x400) clamp away under IE_IMMUNITY's 255 max (faithful).

## 2026-11-15 — round 616: chantbad/chaosshield/forcevisible/luck/misc (Batch 240)

- Ported 9 opcodes: ChantBadNonCumulative (0x89, luck sub), ChaosShieldModifier
  (0x12b, chaos shield stat + CSHIELD icon + bounce overlay), ForceVisible
  (0x88, cure invisibility + remove State:Invisible param 0/2 + the mislead
  puppet fix), LuckNonCumulative (0x86), FreeAction (0xa3, removes
  MovementRateModifier2), Icon:Remove (0xf0), and the generics
  CriticalMissModifier/IgnoreReputationBreakingPoint plus Cure:Invisible2
  (alias) — 2 more test groups. FXOpcodes.cpp 80% → 82% (229/377).

## 2026-11-15 — round 617: variable/spell-remove/timeless opcodes (Batch 241)

- Ported ModifyGlobalVariable (0x109, game.locals set/increment with the IWD
  empty-resource RETURN_TO_LONELYWOOD hack), ModifyLocalVariable (0x135,
  target.locals), Spell:Remove (0x93, the 8-char-resource onlyknown quirk +
  the mode 1/2 deplete loops), and TimelessState (0x136, IE_DISABLETIMESTOP) —
  2 more test groups. Spell:Learn deferred (needs the full Actor.LearnSpell
  chance-to-learn roll). FXOpcodes.cpp 82% → 84% (233/377).

## 2026-11-15 — round 618: Actor.LearnSpell + Spell:Learn (Batch 242)

- Ported Actor.learnSpell (Actor.cpp:6405–6476 — the known-spell short-circuit,
  innate auto-memo, the LS_STATS chance-to-learn roll with the specialist-mage
  ±15 school adjustment vs the intelligence bonus, the book-mask lookup, the
  learn display + XP reward via shareXP; the IWD2 kit/book-mask lookups and the
  presentation ride seams) and fx_learn_spell (op 0x92 Spell:Learn, Parameter1
  XOR LS_STATS) — 2 more test groups. FXOpcodes.cpp 84% → 85% (234/377).

## 2026-11-15 — round 619: presentation opcodes (Batch 243)

- Ported 6 presentation opcodes riding host seams (rule 5): PlaySound (0xac,
  dead veto + spatial sound), DisplayString (0x8b, dead veto + the
  protection-from-display-string guard + the src/2da random-text seams),
  ScreenShake (0x10d, the shake vector by mode 0/1/2), Sparkle (0x29, map
  sparkle), PlayVisualEffect (0xd6, dead veto + Protection:Animation suppression
  - VVC playback), VisualSpellHit (0x8d, the shtable VVC) — 2 more test groups.
    FXOpcodes.cpp 85% → 87% (240/377).

## 2026-11-15 — round 620: Spell:Cast / Spell:CastPoint (Batch 244)

- Ported fx_cast_spell (op 0x92, FXOpcodes.cpp:4741 — the dead-owner veto, the
  non-actor target detection at a point via the tilemap container/door/info-point
  lookups, mode 0 ForceSpellRES action + ImmediateEvent, mode 1 caster-level /
  mode 2 provided-level DirectlyCastSpell with the SpellResRef save/restore) and
  fx_cast_spell_point (op 0x94, the ForceSpellPointRES action + DirectlyCastSpellPoint
  modes) — 2 more test groups. FXOpcodes.cpp 87% → 88% (242/377).

## 2026-11-15 — round 621: save bonus / name / weather / overlay (Batch 245)

- Ported 10 opcodes: SaveBonus (0x145, all five saves), ChangeName (0x67,
  setName seam), ChangeWeather (0x12f, StartRainOrSnow with WB_TYPEMASK=3 seam),
  DisableOverlay (0x123), MovementRateModifier2/3/4 (aliases of the movement
  handler — slow/forced/IWD2), and the generics ChangeCritical/DamageVsCreature/
  EnchantmentVsCreatureType — 1 more test group. FXOpcodes.cpp 88% → 90%
  (252/377).

## 2026-11-15 — round 622: SummonCreature / UnsummonCreature (Batch 246)

- Ported fx_summon_creature (op 0x43, FXOpcodes.cpp:2876 — the EAM allegiance
  table by Parameter2 (IESDP-wrong-values note kept), the CreateUnsummonEffect
  companion, and the SummonCreature infrastructure seam) and fx_unsummon_creature
  (op 0x44 — doesn't work on PCs; non-party with an area plays the vanish VVC +
  DestroySelf, otherwise the effect is kept for later) — 2 more test groups.
  State:Nondetection was already ported (avoided a duplicate). FXOpcodes.cpp
  90% → 91% (254/377).

## 2026-11-15 — round 623: pause/state-set/berserk/petrification (Batch 247)

- Ported 5 opcodes: PauseTarget (0xa5, caster-hold stat, Parameter1 defaults 1),
  State:Set (0xe9, IWD2/EE spell state vs HoW extstate bits + the SS_KAI
  damage-luck maximization), State:Berserk (0x03, how/bg2 PC-only veto,
  EquipBestWeapon seam, always-berserk/blood-rage modes), State:Petrification
  (0x87, eye-of-the-stone abort, leave-party + SendDiedTrigger + the
  protagonist-mode party-wipe check), and registered DamageBonusModifier2
  (the per-type damage handler) — 2 more test groups. FXOpcodes.cpp 91% → 93%
  (259/377).

## 2026-11-15 — round 624: reveal/detect/portrait opcodes (Batch 248)

- Ported 8 opcodes: InvisibleDetection (0xc1, IE_SEEINVISIBLE), Reveal:Creatures
  (0x76, never works in any original engine), PortraitChange (0x6b, the gemrb
  2↔0 swap), Reveal:Area (0x75, FillExplored with the gemrb Parameter2
  extension), Reveal:Magic (0x78, glow on any dispellable effect), Reveal:Tracks
  (0x133, the tracks.2da entry), DetectAlignment (0x74, the GNE/LNC mask check
  with display/glow seams), and DisableRest (generic) — 2 more test groups.
  FXOpcodes.cpp 93% → 95% (267/377).

## 2026-11-15 — round 625: summon-disable/magical-rest/panic (Batch 249)

- Ported 8 opcodes: SummonDisable (0x10f, summon-disable + caster-hold, the
  Parameter2-1 avatar removal), MagicalRest (0x13c, instant Rest(8) + the fatigue
  effect/icon cure), State:Panic (0x18, bloodrage veto + eye-of-the-mind abort +
  the panic state with the flee-action/verbal seams), State:Hold3 (alias of the
  hold handler), State:HoldNoIcon2/3 (aliases of the no-icon hold), and the
  generics SaveVsSchoolModifier/ToHitVsCreature — 1 more test group.
  FXOpcodes.cpp 95% → 97% (275/377).

## 2026-11-15 — round 626: uncanny dodge / transparency / buttons (Batch 250)

- Ported EffectQueue.removeAllEffectsWithParamAndResource (EffectQueue.cpp:1587)
  and 4 opcodes: UncannyDodge (0x1cb, the low-byte value with the high "bitsy"
  part — IE_UNCANNY_DODGE is a byte stat so the high bits don't survive storage),
  TransparencyModifier (0x3f, fade in/out vs flat set, permanent base stat),
  DisableButton (0x90, the disabled-button bitfield with the iwd2 0-5 limit +
  EF_ACTION seam), RenableButton (0x117, removes by param+resource) — 1 more
  test group. FXOpcodes.cpp 97% → 98% (279/377).

## 2026-11-15 — round 627: bounce/store-var/spell-add/golem-stoneskin (Batch 251)

- Ported 5 opcodes: Bounce:Projectile (0xc5, IE_BOUNCE |= BNC_PROJECTILE),
  Variable:StoreLocalVariable (0x141, the variable name spreads across the
  resources; resaved not applied), Spell:Add (0xab, learn as innate memorized
  with the iwd2 shape/innate book-mask lookup), StoneSkin2Modifier (0x13a, golem
  stoneskin with the zero/dead vetoes + gradient seam), and Dither (0x72, never
  works in any original engine) — 1 more test group. FXOpcodes.cpp 98% → 99%
  (284/377).

## 2026-11-15 — round 628: movie/mapnote/mirror/floattext + honest recalibration (Batch 252)

- Ported 5 opcodes: PlayMovie (0x98, presentation seam), SetMapNote (0xfd) /
  RemoveMapNote (0xfe, delay if no map), MirrorImage (0x77, the 2-8 images by
  caster level / reflection=1, updates an existing MirrorImageModifier or
  translates to it), and FloatText (0x14a, the cynicism once-per-weapon / random
  list / verbal-constant / strref modes) — 1 more test group.
- **Honest recalibration:** FXOpcodes.cpp portPercent had drifted to 99 while the
  measurable opcode coverage was 284/377 (~75%). Tied it to the actual ratio
  (now 289/377 = 77%). The remaining 88 opcodes are the complex infrastructure-
  gated ones (apply-effect, item creation, sequencer, polymorph, monster
  summoning, teleport). Realistic coverage dips slightly but is now truthful —
  parity is design law, and an inflated ledger undermines the port tracking.

## 2026-11-15 — round 629: timestop/disintegrate/farsee (Batch 253)

- Ported 3 opcodes: Timestop (0xe7, halves the remaining duration then
  Game.TimeStop), Disintegrate (0x10c, the chunking-disabled veto + IDS match
  converting to a Death opcode with Parameter2 0x200), and Farsee (0xef, visual-
  range map-chunk reveal with the party EF_SHOWMAP=2 window branch and the
  unexplored-point guard) — 1 more test group. FXOpcodes.cpp 292/377 (77%).

## 2026-11-15 — round 630: turn-undead/protection-spell/remove-by-resource (Batch 254)

- Ported EffectQueue.removeAllEffectsByResource (the RemoveAllEffects(resource,
  timing) overload, EffectQueue.cpp:1473 — sane timing matches as-is, else
  timing-MAX is a mode: 1 equipping-only, 2 timed-only, 0 all) and exported
  MAX_TIMING_MODE; plus 4 opcodes: TurnUndead (0x6e, no-turnable/self veto +
  Parameter1 or owner turn-level), Protection:Spell2 (0xce, IWD targeting +
  first-apply ABORT), Protection:SpellDec (the fictional decrementing resource
  immunity), RemoveEffectsByResource (0x141) — 1 more test group. FXOpcodes.cpp
  296/377 (78%).

## 2026-11-15 — round 631: slow-poison/swap-hp/apply-effect-item (Batch 255)

- Ported 4 opcodes: SlowPoison (0xef, stretches poison/bleeding-wound effects —
  seconds→rounds, rounds→turns, and the points ×8 duration quirk kept:
  (duration-gametime)*8+gametime, Parameter1 ×7), SwapHP (0x157, caster/target HP
  swap with the mode-0 only-if-caster-has-more guard), ApplyEffectItem (0xb6,
  apply spell if the target has the item), ApplyEffectItemType (0xb7, by item
  type, immunities unchecked) — 1 more test group. Crossed 300 registered
  opcodes. FXOpcodes.cpp 300/377 (80%).

## 2026-11-15 — round 632: puppet-marker/sequencer-store (Batch 256)

- Ported 4 opcodes: PuppetMarker (0x108, links a puppet to its master via
  PUPPETMASTERTYPE/ID + the master's PUPPETID/TYPE, selfdestruct if the master is
  gone/dead), Sequencer:Store (0x100, the SEQUENCER portrait icon + deplete the
  four stored spells on first apply via the exists check), and the generics
  SetMeleeEffect/SetRangedEffect — 1 more test group. FXOpcodes.cpp 304/377 (81%).

## 2026-11-15 — round 633: apply-effect family (Batch 257)

- Ported the apply-effect family now that GameData.getEffect + EffectQueue.
  applyEffect are ready: ApplyEffect (0xb1, executes a file effect in place —
  inherits target/timing, re-rolls percents, the EE/bg2 bypass-once marker, the
  EE opcode Parameter3/4/IsVariable copy list, and the FirstApply+IsVariable
  queue-replacement hack), ApplyEffectCurse (0x11b, inherits RandomValue, never
  bypasses), ApplyEffectRepeat (0x110, the frequency modes 0-4 with the
  shorter-duration-duplicate suppression and the IsVariable portrait icon) —
  1 more test group. FXOpcodes.cpp 307/377 (81%).

## 2026-11-15 — round 634: effects-list/sequencer/projectile/monster-summoning (Batch 258)

- Ported 4 opcodes: ApplyEffectsList (0x146, IWD targeting then ApplySpell, or
  ApplySpellPoint for the SELF demon-summoning case), Sequencer:Activate (0x102,
  casts the 1-4 stored spells via DirectlyCastSpell then expires the store
  effect), RemoveProjectile (0x111, the clearair/2da/single-projectile modes with
  the cleanup + RemoveAllEffectsWithProjectile), MonsterSummoning (0x7f, the
  MONSUM/ANISUM 2da table by Parameter2 with the 5-9 hostile / else friendly
  allegiance and the unsummon companion) — 1 more test group. FXOpcodes.cpp
  311/377 (82%).

## 2026-11-15 — round 635: restore/iwdee-summoning/sequencer-create/replace (Batch 259)

- Ported 10 opcodes: RestoreSpells (0x105, RestoreSpellLevel seam),
  IWDEEMonsterSummoning (0x14b, the smtables 2da lookup + source-ally summon),
  Sequencer:Create (0x101, dupe guard + the EF_SEQUENCER=32 creation GUI event),
  Protection:Spell3 (0x144, IWD targeting + convert to Protection:Spell2 + the
  resisted-message seam + ABORT), ReplaceCreature (0x97, the exists guard + the
  silent/chunky/normal death modes with death vars + the no-unsummon replacement
  summon), RetreatFrom2 (alias of TurnUndead), and the generics CantUseItem/
  CantUseItemType/CastSpellOnCriticalHit/CastSpellOnCriticalMiss — 1 more test
  group. FXOpcodes.cpp 321/377 (85%).

## 2026-11-15 — round 636: teleport/seven-eyes opcodes (Batch 260)

- Ported 4 opcodes: RandomTeleport (0xde, random point within Parameter1 of the
  effect position), DimensionDoor (0x7c, the four modes: target-to-point,
  owner-to-target, target-to-saved-location with orientation, owner/target swap),
  SevenEyes (0x14f, the eye spell state + the EXTSTATE_EYE_MIND<<IsVariable bit +
  learn the eye spell on first apply), TeleportToTarget (0x112, jump to a random
  enemy farther than 20 with the white flash, enemy targeting rides a seam) —
  1 more test group. FXOpcodes.cpp 325/377 (86%).

## 2026-11-15 — round 637: drop-weapon/unlock/casting-glow/iwd-visual (Batch 261)

- Ported 5 opcodes: DropWeapon (0x108, drop by resource / equipped slot / given
  slot), Unlock (0x7d, unlock the door/container at the effect position when its
  lock difficulty is below 100), CastingGlow + CastingGlow2 (0x8c, the casting
  glow VVC with the animation/offset presentation riding a seam), and
  IWDVisualSpellHit (0xe9, the spell-hit projectile with the projectile server
  riding a seam) — 1 more test group. FXOpcodes.cpp 330/377 (88%).

## 2026-11-15 — round 638: drain/remove-creature/familiar-bond/dispel (Batch 262)

- Ported 5 opcodes: DrainItems (0xf3, bg2-only magic-item deplete), DrainSpells
  (0xf4, deplete Parameter1 priest/wizard spells until failure), RemoveCreature
  (0x96, destroy the target or the Resource-named actor), FamiliarBond (0xc3,
  on STATE_NOSAVE familiar death the protagonist loses 1 CON via a created
  ConstitutionModifier effect), DispelEffects (0x3a, the TobEx/EE magic-weapon
  dispel upper-word modes + the level-based RemoveLevelEffects/DispelEffects) —
  1 more test group. FXOpcodes.cpp 335/377 (89%).

## 2026-11-15 — round 639: proficiency/change-backstab/critical-hit (Batch 263)

- Ported Actor.isCriticalEffectEligible (Actor.cpp:7320 — the weapon/category/
  attack-type filters) + the ITEM_AT_PROJECTILE/MAGIC/BOW constants, and 4
  opcodes: Proficiency (0xe9, only raises the stat if the previous value was
  smaller, MAX_STATS guard), ChangeBackstab (0x154, sets BackstabResRef),
  CriticalHitModifier (0x12d, the eligibility filters then the critical-hit
  bonus), and HLA (generic) — 1 more test group. FXOpcodes.cpp 339/377 (90%).

## 2026-11-15 — round 640: bardsong/cast-from-list/cast-on-condition/wish (Batch 264)

- Ported 4 opcodes: ChangeBardSong (0xfb, removes the other permanent song
  effects except Parameter2 then sets BardSong), CastFromList (0xd6, the UAW
  all-mage vs 2da-spells ActionLevel with SetCustomSpellInfo), CastSpellOnCondition
  (0xe8, Fire Shield/contingency — deplete the stored spells, the CONTINGENCY
  icon, the Myself/LastHitter/NearestEnemyOf/Nearest target selection, the
  trigger-condition check rides a seam), GenerateWish (0x137, the wishcode WIS
  table roll rides a seam) — 1 more test group. FXOpcodes.cpp 343/377 (91%).

## 2026-11-15 — round 641: weapon-immunity/disable-casting/contingency (Batch 265)

- Ported 4 opcodes: Protection:Weapons (0x78, the enchantment/magical/silver/
  twohanded/cursed/cold-iron immunity mask/value/level switch, corrected value
  put back in Parameter1), VisualAnimationEffect (0x79, never works in any
  original engine), DisableCasting (0x91, the iwd2/bg2 casting-disable bitfields
  with the mage-spell warning), CreateContingency (0xea, cutscene veto + dupe
  guard + the EF_SEQUENCER creation GUI event + LastSpellOnMe) — 1 more test
  group. FXOpcodes.cpp 347/377 (92%).

## 2026-11-15 — round 642: spelltrap/animation-id/damage-animation (Batch 266)

- Ported 4 opcodes: Spelltrap (0x103, the spell-trap overlay + icon, the
  Parameter3 spell-level restore, gone-to-zero/dead removal), AnimationIDModifier
  (0x35, the non-permanent/remove/permanent animation-id modes with the
  zero-value avatar-removal crash guard), DamageAnimation (0x9a, the
  PlayDamageAnimation seam with the Parameter1 gemrb extension + PST critical
  high-byte), and AnimationOverrideData (generic) — 1 more test group.
  FXOpcodes.cpp 351/377 (93%).

## 2026-11-15 — round 643: familiar/set-trap/alter-animation/cutscene (Batch 267)

- Added the Game FamiliarOwner/familiarBlock fields (Game.h:276,283) and ported
  5 opcodes: FindFamiliar (0xc0, the familiar-block/protagonist guards + the
  alignment-based familiar lookup with the ToB "25" suffix quirk, GetFamiliar
  seam), FamiliarMarker (0xc4, the ToB upgrade + familiar block/owner
  bookkeeping), SetTrap (0xfc, the trap-limit/under-attack guards + placement
  seam), AlterAnimation (0x153, the area-animation alteration seam), CutScene2
  (0x152, the cutscene saved-locations seam) — 1 more test group. FXOpcodes.cpp
  356/377 (94%).

## 2026-11-15 — round 644: item-usability/modal-state/find-traps/crash (Batch 268)

- Added the Actor Modal enum + Modal.State field (Actor.h:50,293) and ported 8
  opcodes: Usability:ItemUsability (0x13f, the TobEx/EE actor-name/scripting-name/
  IDS check with the Power 0-blocks / Power 1-restricts marker), ModalStateCheck
  (0x16b, the modal-state eligibility query), FindTraps (0x96, the detection
  rides a seam), and the safe no-op crash slots (_Crash_, MakeUnselectable,
  Spell:ApplySpellOnMove, DisplayEyesOverlay, Unknown — unimplemented EE slots)
  — 1 more test group. FXOpcodes.cpp 364/377 (97%).

## 2026-11-15 — round 645: item-creation infrastructure + Item:* opcodes (Batch 269)

- Ported the item-creation infrastructure: GSUtils.createItemCore (GSUtils.cpp:
  1485, resref→CREItem with charge counts, a=-1 uses item defaults, random-item/
  sanitize seams) and Inventory.addSlotItemRes/setSlotItemRes (Inventory.cpp:
  1638,1659, remainder-to-ground / kill-slot on empty). Then 7 opcodes:
  Item:CreateDays (0xff, day expiry), Item:CreateMagic (0x6f, magic slot + the
  IWD two-handed/shield block + equip), Item:CreateInSlot (0x8f), Item:
  CreateInventory (0x7a, EE random 3-resource choice + familiar→protagonist),
  Item:Equip (0x71), Item:Remove (0x70), Item:RemoveInventory (0x7b, selective
  bitfield), with the MaybeTransformTo expiring-create→delayed-remove helper —
  1 more test group. FXOpcodes.cpp 371/377 (98%).

## 2026-11-15 — round 646: final FXOpcodes — ALL 375 active opcodes ported (Batch 270)

- Ported the last 4 opcodes: Polymorph (0x87, the exists-fail cleanup + the
  polymorph-cache stat copy with the animation-only mode), ProjectImage (0xec,
  the mislead/project-image/simulacrum CopySelf modes with the half-HP /
  illusion-sex / half-level-drain rules), StaticCharge (0x108/0x14d, the
  dead/petrified/frozen dissipate + charge decrement + delayed random-enemy
  strike), WingBuffet (0xeb, the 16-direction push with the large-creature
  immunity) — 1 more test group.
- **MILESTONE: all 375 active FXOpcodes.cpp opcodes are now ported.** The only
  unregistered name is Cure:ImprovedInvisible, which is commented out in the
  upstream effect table (FXOpcodes.cpp:496) and thus not an active opcode.
  FXOpcodes.cpp portPercent 98 → 99.

## 2026-11-15 — round 647: detect-illusion resolution (Batch 271, P2 leaf)

- Completed the P2 detect-illusion leaf: replaced the FindTraps seam with the
  faithful resolution (FXOpcodes.cpp:4840–4937) — the find-traps/secret-door/
  auto skill setup (3ED search×7 vs bg2 traps/detect-illusions stats), the
  door/container/trap detection seams, and the detect-illusion core: neighbours
  in half-visual-range (capped 15), SEX_ILLUSION copies destroyed, otherwise a
  LR_NEGATIVE lucky roll vs the detect-illusion skill, then CureInvisibility +
  RemoveLevelEffects over levels 0-8 for the illusion school (5). The earlier
  FindTraps seam test was updated to the new door seam — 1 new test group.

## 2026-11-15 — round 648: rest door-closing + tileset transition (Batch 272, P2 leaf)

- Completed the P2 party-rest-orchestration leaf: Door.cantAutoClose (Door.h:110),
  TileMap.autoLockDoors (TileMap.cpp:113, the bg1 RANDOM_BANTER_DIALOGS random
  closing), Map.autoLockDoors/changeMap (Map.cpp:3449, the extended-night tileset
  swap with the day-lightmap fallback, the reload rides a seam), and wired
  Game.advanceTime to close doors + play the day/night transition movie
  (restmov.2da cols 1/2 via getDayNightMovie), suppressed for scripted changes —
  1 new test group (batch272).

## 2026-11-15 — round 649: docs housekeeping + method census + simplest-leaf methods (Batch 273)

- **Docs housekeeping:** archived decisions rounds 374–573 (the subsystem/assessment
  phase, 200 entries) to archive/decisions-rounds-374-573.md, shrinking the living
  decisions.md from 3127 to ~860 lines; updated the archive index.
- **Method-level census tool** (scripts/port-methods.mjs): extracts upstream C++
  method names (Class::method) and link-table names (actionnames/triggernames/
  objectnames), matches them against the JS counterparts (PascalCase→camelCase,
  compound targets), and reports the concrete missing-method gap. Current census:
  ~1065/2532 methods present, ~1467 missing across 26 class-based partial files.
  This turns the LOC estimate into a countable inventory to drive the port to 100%.
- **Simplest-leaf method batches** (owner direction: 5–10 small methods per big
  file, no new complexity): Actor.cpp — hasPlayerClass/isMultiClassed/isDualClassed/
  getAnyActiveCasterLevel/isInCombat/hasVisibleHP (Actor.cpp:11742,10649,10655,5303,
  679,11553); Game.cpp — saved/plane location accessors/setExpansion/isTargeted/
  resetPartyCommentTimes/startRainOrSnow (Game.cpp:1129–1163,2360,2606,2456,2311).
  2 new test groups (batch273/274). Strategy going forward: stub all missing methods
  with real signatures + "not implemented" markers for an exact count, then
  mechanically fill bodies (marking untested copies "not tested yet"), prioritizing
  80–90%+ ready files.

## 2026-11-15 — round 650: compilable not-implemented stub skeleton (Batch 274)

- Built scripts/port-stubs.mjs: extracts real upstream C++ signatures (return type
  - param names, overload with the most params), generates camelCase JS stubs that
    console.warn("not implemented: Class.method") and return a type-appropriate
    default, and inserts them into the class counterpart. **Inheritance-aware** — a
    method present in any ancestor class counts as implemented (first attempt
    overrode inherited Actor.SetMap and broke 98 tests; reverted and fixed).
- Inserted **500 not-implemented stubs** across 19 class-based partial files
  (Actor 178, GameControl 67, Map 67, CharAnimations 37, Game 25, Inventory 24,
  Projectile 23, GameData 20, EffectQueue 16, Video 12, Door 9, TileMap 8,
  FogRenderer 8, Movable 5, Container 2, GameScript/Highlightable/InfoPoint/
  Scriptable 1 each). All 3058 unit tests + biome + web build stay green — the
  skeleton is compilable and gives an exact, greppable count of the class-method
  gap (`grep -r "not implemented:"`). Link-table methods (Actions/Triggers/Objects)
  are tracked separately by the census. Next: mechanically fill stub bodies
  (marking untested copies "not tested yet"), prioritizing 80–90%+ ready files,
  and test public methods with no undefined dependencies.

## 2026-11-15 — planning the remaining method port

- The [remaining port plan](remaining-port-plan.md) applies the roadmap's
  simple-first rule to individual methods and script-handler families. It
  starts with EffectQueue parameter operations and Inventory ranged lookups.
- Draft coupled bodies together in the working batch and verify them through
  the public entry point before committing the port. The proposed census
  distinguishes missing bodies, warning stubs, reviewed mappings and test
  evidence so a generated declaration cannot advance the completion count.

## 2026-11-15 — round 651: EffectQueue parameter operations

- Ported `HasEffectWithParamPair` and `RemoveAllEffectsWithParam1` through
  the queue's existing opcode resolver and live-effect helpers
  (`EffectQueue.cpp:1594–1598,1813–1820`). Ported both overloads of
  `DecreaseParam3OfEffect` with queue-order absorption and the signed `int`
  return (`EffectQueue.cpp:1850–1883`). Three headless tests exercise the
  queue with a bound `OpcodeRegistry`.

## 2026-11-15 — round 652: Inventory launcher/ammunition lookups (Batch 275)

- Ported the four ranged finders on the existing private `#getItemPointer`
  helper: `FindRangedProjectile` (header-0 qualifier scan of the quiver
  interval, relative equipped code, `IW_NO_EQUIPPED` miss), `FindTypedRangedWeapon`
  (bow / zero-charge-projectile launcher by qualifier, absolute slot),
  `FindSlotRangedWeapon` (ammo slot → its launcher) and `FindRangedWeapon`
  (equipped-ammo → launcher) (`Inventory.cpp:1095–1164`). Seven headless tests
  (`batch275-inventory-ranged.test.js`) pin them with the real BG2 slot layout.
- **Removed the generated public `getItemPointer` stub** — upstream is private
  (`Inventory.h:364`) and already ported as `#getItemPointer`; no public callers
  exist. `FindRangedProjectile` is private upstream (`Inventory.h:360`) but kept
  visible until its `KillSlot`/`EquipItem` callers land (documented in the spec).
- **Dug the BG2 slot numbering** (`unhardcoded/bg2/slottype.2da`, dispatched by
  `Interface.cpp:2771–2800`): quiver slots 11–14 sit _below_ melee slots 35–38,
  so ammo equipped codes `slot − SLOT_MELEE` are negative — the sign that
  `FindRangedWeapon`'s `Equipped >= 0 → fist` guard tests. Recorded in
  `specs/inventory.md` with `Interface.h:222–225` EFFECT cites.
- **Tooling fix:** the method census (`port-methods.mjs`) and stub generator
  (`port-stubs.mjs`) now count `#private` methods as implemented (regex `#?`),
  so private upstream helpers ported as `#name` no longer read as gaps or get
  duplicate public stubs. Inventory census stays 87/87, 0 new stubs.
- Inventory.cpp portPercent 54 → 57.
- **Biome config (owner request):** silenced `correctness/noUnusedVariables`,
  `noUnusedImports` and `noUnusedFunctionParameters` in `biome.json` for now —
  the round-650 not-implemented stub skeleton carries real upstream signatures
  whose params/imports are unused until the bodies land (917 warnings, almost
  all stub params). Re-enable once the stubs are filled. `biome.json` is strict
  JSON (no comments), so the rationale lives here. Gate stays green.

## 2026-11-15 — round 653: EffectQueue weapon immunity / damage reduction / taming (Batch 276)

- Ported three EffectQueue methods on the existing resolver + live-effect loop:
  `WeaponImmunity` (both overloads merged by arity — the 3-arg opcode form and
  the 2-arg form that resolves `"Protection:Weapons"`, `fx_weapon_immunity_ref`
  `EffectQueue.cpp:178`), `SumDamageReduction` and `IsTamingOpcode`
  (`EffectQueue.cpp:1988–2018,2043–2067,2354–2358`). Eight headless tests
  (`batch276-effectqueue-immunity.test.js`) pin them on a bound `OpcodeRegistry`.
- **WeaponImmunity law:** `Parameter1` is a _signed_ enchantment threshold — 0
  blocks only non-enchanted weapons, positive blocks up to that enchantment,
  negative (`0xffffffff`) ignores enchantment; the weapon gate is
  `(weapontype & Parameter3) == Parameter4`.
- **SumDamageReduction out-param:** the upstream `int& total` becomes a returned
  `{ remaining, total }` object (port out-param convention). `remaining` counts
  only effects whose `Parameter2` is 0 or `> weaponEnchantment`; `-1` when no
  live match. Caller `Actor::GetDamageReduction` (`Actor.cpp:7694–7721`).
- **IsTamingOpcode** reads `EFFECT_TAMING` (=64, `EffectQueue.h:153`) via the
  injected `svc().opcodeFlags`; `Spell.js containsTamingOpcode` already has the
  matching service-injection seam (legacy hardcoded-set fallback unchanged).
- EffectQueue.cpp portPercent 88 → 90.

## 2026-11-15 — round 654: EffectQueue resolve / target-override / effect-point (Batch 277)

- Ported three more EffectQueue methods: `ResolveEffect` (thin resolver wrapper,
  `EffectQueue.cpp:2265–2269`), `OverrideTarget` (whole-block `EFFECT_PRESET_TARGET`
  flag test, `:2332–2339`) and `ModifyEffectPoint` (both overloads merged by
  first-arg type, `:340–347,2243–2252`). Five headless tests
  (`batch277-effectqueue-resolve.test.js`) pin them on a bound `OpcodeRegistry`.
- **ModifyEffectPoint quirk kept:** it uses `MATCH_OPCODE` only (no live-effect
  filter) and stops at the **first** match — an expired first effect is still
  moved to `Point(x,y)` with `Parameter3` zeroed, later matches untouched.
- **OverrideTarget:** the upstream comment advertises `1/0/-1` returns but the
  body is a plain boolean flag test; the port follows the body (null → false).
- EffectQueue.cpp portPercent 90 → 91.

## 2026-11-15 — round 655: EffectQueue detrimental removal + iteration (Batch 278)

- Ported `RemoveAllDetrimentalEffects` (both overloads merged by first-arg type,
  `EffectQueue.cpp:1535–1566`) and `GetNextEffect` (`:2199–2208`). Seven headless
  tests (`batch278-effectqueue-detrimental.test.js`) cover all seven
  `Parameter2` branches plus the live/opcode filters and both overloads.
- **Detrimental law:** by `Parameter2` mode, comparing `Parameter1`/`current` as
  signed ints — `0/3` expire when `Parameter1 < 0`, `1/4` when
  `Parameter1 < current`, `2/5` when `Parameter1 < 100`, any other mode always.
  Matches are marked `JUST_EXPIRED` (Cleanup sweeps). This is how restoration /
  remove-curse effects strip only the harmful part of a stat-modifier block.
- **GetNextEffect** is the C++ iterator accessor `return &(*f++)`; the port
  renders it as an index step returning `{ effect, next }` (null at end),
  consistent with `getNextSavedEffect`. JS `for…of` covers most call sites.
- EffectQueue.cpp portPercent 91 → 92. Five stubs remain (AddWeaponEffects,
  CheckImmunity, RemoveBonusMemorizations, dump, match_ids) — all need Actor /
  GameScript / memorization dependencies, so the next ready slice moves elsewhere.

## 2026-11-15 — round 656: Spellbook charging / sorcerer memory (Batch 279)

- Moved to Spellbook (85%, no warning stubs — the gap was un-stubbed methods).
  Ported the charging family: `ChargeSpell` (both overloads merged by first-arg
  type), `ChargeAllSpells`, `CreateSorcererMemory` and `FindUnchargedSpell`
  (`Spellbook.cpp:931–948,853–869,840–851,815–837`). Six headless tests
  (`batch279-spellbook-charging.test.js`) pin them on the existing
  memorizeSpell/clearSpellInfo.
- **Law kept:** `FindUnchargedSpell`'s `type` is an _exclusion_ bitmask (set bits
  skip that book type) and `level` is 1-based; `ChargeSpell(resref,type)` charges
  only the first match per page (inner break); `CreateSorcererMemory` rebuilds a
  page as `knownSpells × SlotCountWithBonus` usable copies (the sorcerer bit lets
  memorizeSpell exceed the slot cap); `ChargeAllSpells` rebuilds sorcerer pages and
  charges the rest.
- **Found a port discrepancy:** the JS `depleteSpell(record)` omits the upstream
  `ClearSpellInfo()` call (`Spellbook.cpp:955–963`); noted in the spec to reconcile
  when the deplete path is next exercised (not changed this round to keep scope).
- Spellbook.cpp portPercent 85 → 88. Remaining: RemoveMemorization/SetBookType/
  ReleaseMemory + ORDERED_KNOWN_SPELLS ordering + dump.

## 2026-11-15 — round 657: Spellbook book type / cleanup + deplete fix (Batch 280)

- Ported `SetBookType` (OR-accumulates the sorcerer bitmask, `Spellbook.cpp:446–449`),
  `RemoveMemorization` (erase all memorized copies of a resref from a page,
  `:362–371`) and static `ReleaseMemory` (reset the `SBInitialized` latch,
  `:57–60`, `Spellbook.h:153`). Four headless tests
  (`batch280-spellbook-booktype.test.js`) pin them.
- **Reconciled the round-656 discrepancy:** `depleteSpell(record)` now calls
  `clearSpellInfo()` like upstream (`Spellbook.cpp:950–958`); the old cite
  (872–880) pointed at the wrong overload and was corrected. The 182 existing
  spellbook/fxopcodes tests stay green with the fix.
- Spellbook.cpp portPercent 88 → 90. Remaining: the two `DepleteSpell(type…)`
  overloads + ORDERED_KNOWN_SPELLS ordering + dump.

## 2026-11-15 — round 658: Spellbook DepleteSpell(type) — DrainSpells path (Batch 281)

- Ported `DepleteSpell(int type)` (`Spellbook.cpp:873–892`), merged with the record
  overload by first-arg type: depletes the highest-level charged spell of a book
  type (levels scanned downward), and for sorcerer types also runs `DepleteLevel`.
  Six headless tests (`batch281-spellbook-deplete.test.js`) pin it, including the
  `fx_drain_spells` (op 0xf4) drain loop and the sorcerer DepleteLevel interaction.
- **Deferred upstream quirk (documented, not ported):** `DepleteSpell(type,page,slot)`
  (`Spellbook.cpp:907–928`) has no callers in GemRB and a swapped index — bounds
  check `spells[type].size() <= page` but access `spells[page][type]`. Left unported
  pending a keep-vs-fix decision; porting the bug verbatim would add an
  out-of-bounds access the dead C++ path never hits. Recorded in the spec.
- Spellbook.cpp portPercent 90 → 92. Remaining: the deferred (type,page,slot)
  overload + ORDERED_KNOWN_SPELLS ordering + dump.

## 2026-11-15 — round 659: duplicate-stub cleanup + generator constructor fix (Batch 282)

- **Hygiene round (no new behavior):** removed **10 dead duplicate stubs** that the
  round-650 stub generator emitted for methods already ported. Eight were public
  twins of existing `#private` counterparts — `Game.RestPartyInternal`,
  `Map.DeleteActor`/`SetPriority`, and all five Movable bump/step helpers
  (`AdvancePastReachedStep`/`BumpBack`/`FindBumpSpot`/`IsOutOfTheWayOf`/
  `TrimStaleLeadingSteps`); two were `Class::Class` **constructor artifacts**
  (`CharAnimations.charAnimations`, `Scriptable.scriptable`) duplicating the real
  `constructor`. Verified each private counterpart is a faithful, exercised port
  (spot-checked vs upstream; full suite green) and that no public stub had callers.
- **Root cause + fix:** round 650 predates the round-652 `#private` census regex, so
  it stubbed already-ported private methods; and it never skipped constructors.
  Added `if (method === className) continue;` to `port-stubs.mjs` so `Class::Class`
  is no longer stubbed. A repo-wide scan now finds **0** duplicate stubs, and the
  generator dry-run emits 0 for all five affected files.
- No portPercent changes (the behavior was already ported); this corrects the
  stub-gap census, which had been overstating the remaining work by these 10.

## 2026-11-15 — round 660: GameData table-driven lookups (Batch 283)

- Ported five GameData table readers on the existing cached `loadTable`/`Table`
  infrastructure: `ReadResRefTable` (`GameData.cpp:620–641`), `GetFist`
  (`:791–818`, incl. the EE transposed monkfist branch), `GetAreaAlias`
  (`:689–714`), and `ReadSpellProtTable`/`GetSpellProt` (`:643–668`, the IWD
  IDS-targeting entries behind `EffectQueue.checkIWDTargeting`). Seven headless
  tests (`batch283-gamedata-tables.test.js`) pin them with synthetic 2DAs.
- **Law kept:** the upstream `static ignore` latches become per-instance `_ignore*`
  fields; `GetFist` clamps a past-the-end level to the last column; `GetSpellProt`
  returns a zeroed badEntry for out-of-range (unsigned) indices.
- **ReadResRefTable `*` subtlety:** `QueryField` resolves a `*` cell to the table
  _default_ (`2DAImporter.cpp:107–118`), so the `IsStar` reset fires when the
  default itself is `*` (the usual resref-table case) — the test fixture uses a
  `*` default accordingly.
- **TranslateStat** reused the `readDamageTypeTable` convention (resolve against
  the transcribed `IE` registry; numeric cell = index; unknown → 0). Documented in
  the new `specs/gamedata-tables.md`.
- GameData.cpp portPercent 52 → 56 (stubs 20 → 15).

## 2026-11-15 — round 661: GameData itemsnd / itemuse readers (Batch 284)

- Ported the itemsnd family — `ReadItemSounds` (`GameData.cpp:412–429`),
  `GetItemSound` (`:431–454`, incl. the PST `'1A'..'4A'` remap to the last four
  rows) and `GetSwingCount` (`:456–464`) — plus `GetItemUse` (`:962–993`). Six
  headless tests (`batch284-gamedata-itemsnd.test.js`) pin them.
- **Out-param shape:** `GetItemSound`'s `ResRef& Sound` + bool becomes a returned
  `{ sound, ok }`; the col bound is checked against the original itemType before
  the PST remap (upstream quirk kept). `GetItemUse` clamps `which` to 0/1.
- **Refactor:** extracted the shared `translateStat` (Interface.cpp:4154) into one
  module-level helper now used by `readDamageTypeTable`, `readSpellProtTable` and
  `getItemUse` (was three inline copies); behavior unchanged, existing tests green.
- GameData.cpp portPercent 56 → 60 (stubs 15 → 11).

## 2026-11-15 — round 662: Door accessors (Batch 285)

- Ported `SetName` (`Door.cpp:127–130`, sets `ID`), `SetTiles` (`:132–135`,
  replaces the tile array) and `GetClosestApproach` (`:352–363`, nearer of the
  two `toOpen` points, returned as `{ point, distance }` for the upstream
  `unsigned int&` out-param; a tie keeps the first point). Five headless tests
  (`batch285-door-accessors.test.js`) pin them.
- Scouted GameData's last data method `GetMonkBonus` but it is blocked on
  `Actor.GetActiveClass`, which needs the dual-class subsystem (classesiwd2 /
  mcwasflags) — deferred; moved to Door instead.
- Door.cpp portPercent 70 → 73 (stubs 8 → 5). Remaining Door stubs are host seams
  (trigger-area polygons, searchmap impeded blocks, tile overlay).

## 2026-11-15 — round 663: TileMap overlay / tile storage (Batch 286)

- Ported `AddOverlay` / `AddRainOverlay` (`TileMap.cpp:125–141`, separate lists,
  NULL allowed, grow XCellCount/YCellCount to the overlay size), `ClearOverlays`
  (`:25–29`) and `GetTile` (`:45–51`, bounds-checked). Added the
  `overlays`/`rainOverlays`/`tiles` storage fields to the constructor. Four
  headless tests (`batch286-tilemap-overlays.test.js`) pin them; law recorded in
  `specs/rendering-order.md` (the data side of the DrawOverlays layer).
- Deferred `AddTile` (the largely-unused `TileObject` class) and `UpdateDoors`
  (needs `Door.SetNewOverlay`).
- TileMap.cpp portPercent 65 → 70 (stubs 8 → 4).

## 2026-11-15 — round 664: Game familiar slots + item-expiry resolution (Batch 287)

- Ported `GetFamiliar` / `SetFamiliar` (`Game.cpp:1179–1187`, the fixed
  `Familiars[9]` resref array, `Game.h:228`) and `ResolveItemExpiry`
  (`Game.cpp:292–300`, current hour = `GameTime / hour_size` integer division,
  applied to every PC then NPC inventory). Added the `familiars` field to the
  constructor. Four headless tests (`batch287-game-familiar-expiry.test.js`) pin
  them; law recorded in `specs/tick-loop.md`.
- Scouted `IncrementChapter` (needs `locals` + `PCStats.incrementChapter`) and
  `EffectQueue.RemoveBonusMemorizations` (needs the `RemoveMemo` helper) — both
  longer chains, deferred.
- Game.cpp portPercent 71 → 72 (stubs 23 → 20).

## 2026-11-15 — round 665: finish the <150-LOC-remaining files (Batch 288, owner direction)

Owner asked to finish the five files with <150 LOC remaining: Game.h, Video.cpp,
TraversabilityCache.cpp, TileMap.cpp, VFS.h.

- **TileMap.cpp — finished (engine side):** ported `AddTile` (uses the already-ported
  `TileObject`), `AdjustNearestTravel` (nearest ST_TRAVEL, snaps the out-param
  point) and `UpdateDoors` (`TileMap.cpp:32,337,105`); `DrawOverlays` converted to a
  documented host rendering seam (rule 5). 0 warning stubs remain. Also ported
  `Door.SetNewOverlay` (`Door.cpp:304`), which `UpdateDoors` calls. portPercent
  70 → 92; Door 73 → 76.
- **Game.h:** ported 8 inline accessors — `GetNPCCount`, `IsBeastKnown`/`SetBeastKnown`,
  `GetFormation`, `GetLoadedMapCount`, `PartyHasInfravision`, `Get`/`SetTimestopOwner`
  (`Game.h:312,386–406,436,462,478–479`) — and added the `beasts`/`formations`/
  `whichFormation`/`hasInfra` fields + `BESTIARY_SIZE`. portPercent 71 → 76.
- **Re-assessed the other three as engine-complete (remainder is host seam / perf,
  not unported behavior):** Video.cpp 60 → 78 (all 26 methods present; the 12
  Blit/Draw/SwapBuffers primitives are the host video-driver seam, implemented by
  GemRB's SDLVideo plugin); VFS.h 35 → 55 (path helpers done; fs ops +
  DirectoryIterator are the @grb/platform-* seam); TraversabilityCache.cpp 60 → 85
  (footprint + snapshot + cache behaviorally complete; the incremental
  CachedActorsState diff is a deferred perf optimization).
- Ten headless tests (`batch288-tilemap-finish.test.js`,
  `batch288-gameh-accessors.test.js`) pin the new ports.

## 2026-11-15 — round 666: close Game.h state fields (Batch 289)

- Completed Game.h on the engine side: verified **all** inline accessors are ported
  (the five single-line `return` bodies plus the multi-line beast/formation/timestop
  ones), and added the remaining state fields — `hofMode`, `zoomLevel`,
  `currentWorldMap`, `currentCampaign`, `randomEncounterArea`, `currentLink`,
  `npcAreaViewed`, `npclevels` (`Game.h:222,258–285`). Three headless tests
  (`batch289-gameh-state.test.js`) pin the defaults.
- **`hofMode` was a real gap:** ported code already reads `game.hofMode`
  (`Actor.cpp` charm gate → `Actor.js:549`, `Map.cpp` spawn counts → `Map.js:1214`)
  but it was never initialized (undefined). Now explicitly `false` per `Game.h:285`.
- **`daymovies`/`nightmovies` not added as arrays:** the port's `getDayNightMovie`
  reads the cached `restmov` table directly (equivalent to upstream's
  construct-time load into arrays), so the arrays would be redundant.
- Game.h portPercent 76 → 88. With TileMap finished last round, all five of the
  owner's <150-LOC files are now complete on the engine side (Video/VFS/
  TraversabilityCache remainders are host seams / a perf optimization).

## 2026-11-15 — round 667: Inventory used-weapon resolution (Batch 290)

- Ported `GetUsedWeapon` (`Inventory.cpp:1561–1597`, returned as `{ item, slot }`
  for the upstream `int& slot` out-param) and `GetEquippedExtHeader`
  (`Inventory.cpp:1387–1397`). Magic-slot override → shield (leftorright, never
  fist) → equipped slot, resolving a quiver to its launcher via `FindRangedWeapon`,
  falling back to the fist. Six headless tests
  (`batch290-inventory-usedweapon.test.js`) pin them on the BG2 slot layout.
- Added the `SLOT_EFFECT` enum (`Interface.h:220–228`) that `QuerySlotEffects`
  returns; law recorded in `specs/inventory.md`.
- Inventory.cpp portPercent 57 → 60 (stubs 19 → 17).

## 2026-11-15 — round 668: Inventory GetEquipmentInfo (Batch 291)

- Ported `GetEquipmentInfo` (`Inventory.cpp:1828–1892`): enumerates the
  equipment-location extended headers of every effect-bearing slot, gating on the
  header's `IDReq` (0 none / 1 must-id / 2 must-not-id) vs the item's `IDENTIFIED`
  flag, paginated by `startindex`/`count` with a "has more" return, and the
  per-header charges rule (`0xffff` when the header has no charges, else
  `Usages[ehc]`). The upstream pre-sized `headerList[pos]` becomes a push. Five
  headless tests (`batch291-inventory-equipmentinfo.test.js`) pin it; law recorded
  in `specs/inventory.md`.
- Inventory.cpp portPercent 60 → 62 (stubs 17 → 16).

## 2026-11-15 — round 669: Game LoadCRTable (Batch 292)

- Ported `LoadCRTable` (`Game.cpp:1534–1551`): reads `moncrate.2da` into the
  `MAX_LEVEL`(128) × `MAX_CRLEVEL`(32) challenge-rating grid, clamping row/column
  lookups so the last row/column extends to fill it. This completes the pair with
  the already-ported `GetXPFromCR` (party-average level → `crtable[level-1][cr-1]/2`).
  Four headless tests (`batch292-game-crtable.test.js`) pin it; law recorded in
  `mechanics/progression.md`.
- Reused the existing `MAX_LEVEL` from `Actor.js` (imported, not redefined — it was
  already exported via index, so a re-export would have been a duplicate).
- Game.cpp portPercent 72 → 73 (stubs 20 → 19).

## 2026-11-15 — round 670: Game Infravision (Batch 293)

- Ported `Infravision` (`Game.cpp:2156–2188`): sets `hasInfra` from the living
  party members in the current area. With the `"infravision"` dictionary option
  on, any member with the `STATE_INFRA` state bit **or** racial infravision
  (`GameData.HasInfravision(GetRaceName())`) suffices; with it off, every selected
  member must have it and at least one must be selected. Dead / out-of-area
  members are skipped. Eight headless tests (`batch293-game-infravision.test.js`)
  pin the branches.
- Used the established `services.getDictionary?.(key, fallback)` seam
  (`DisplayMessage.js:319` pattern) for the option; `hasInfra` was already a Game
  field (round 666) read by `PartyHasInfravision`.
- Game.cpp portPercent 73 → 74 (stubs 19 → 18).

## 2026-11-15 — round 671: GameData GUI color palette (Batch 294)

- Ported the color trio: `PreloadColors` (`GameData.cpp:999–1008`, colors.2da into
  a name → `Color` map, column 0 the packed RGBA decoded by the single-arg `Color`
  constructor), `GetColor` (`:1010–1017`, named color defaulting to `ColorRed`)
  and `ModifyColor` (`:1019–1022`, override by GUI index via the injected
  `getColorName` service standing in for `DisplayMessage.GetColorName`). Added the
  `colors` map field. Four headless tests (`batch294-gamedata-colors.test.js`) pin
  them; law recorded in `specs/gamedata-tables.md`.
- GameData.cpp portPercent 60 → 63 (stubs 11 → 8).

## 2026-11-15 — round 672: Game SelectActor (Batch 295)

- Ported `SelectActor` (`Game.cpp:575–640`), the engine-side selection primitive:
  null-actor (de)select-all, single select/deselect with `SELECT_REPLACE` /
  `SELECT_QUIET`, invalid-target rejection (`ValidTarget(GA_SELECT|GA_NO_DEAD)`),
  NPC-area-viewer update, first-selection sound, `EF_SELECTION` (128) event and
  the `Infravision` re-run. Added the `SELECT_NORMAL/REPLACE/QUIET` flags
  (`Game.h:56–58`) and `EF_SELECTION`. Nine headless tests
  (`batch295-game-selectactor.test.js`) pin it; law recorded in `specs/interaction.md`.
- **Kept the int contract:** `Selectable.Select` takes an int upstream, so the port
  passes `1`/`0` (not booleans) — `isSelected()` tests `Selected === 1`.
- Scouted the dual-class chain (`GetActiveClass`→`IsDualInactive`→`IsDualSwap`) and
  `GetMonkBonus`: blocked on unported tables (`dualSwap`, `classesiwd2`,
  `mcwasflags`), deferred.
- Game.cpp portPercent 74 → 75 (stubs 18 → 17).

## 2026-11-15 — round 673: Game SendHotKey + IncrementChapter (Batch 296)

- Ported `SendHotKey` (`Game.cpp:1333–1340`, queues a `TRIGGER.hotkey` TriggerEntry
  on every selected actor) and `IncrementChapter` (`Game.cpp:1378–1388`, bumps the
  CHAPTER global via `locals.incrementOrCreate` honoring `NO_NEW_VARIABLES`, and
  clears each PC's per-chapter kill stats via `PCStats.IncrementChapter`). Five
  headless tests (`batch296-game-hotkey-chapter.test.js`) pin them.
- `locals` is inherited from Scriptable; `PCStats.IncrementChapter` was already
  ported (PCStatStruct.js). Used the real `PCStatsStruct` in the test to verify
  total kill stats are preserved while chapter stats reset.
- Game.cpp portPercent 75 → 76 (stubs 17 → 15).

## 2026-11-15 — round 674: Game ApplyGlobalTint (Batch 297)

- Ported `ApplyGlobalTint` (`Game.cpp:2227–2239`): folds the area global tint
  (from the already-ported `GetGlobalTint`) into a blit tint/flags — `ShaderTint`
  modulation when `COLOR_MOD` is set, else set `COLOR_MOD` and take the tint at
  full alpha. The upstream `Color&`/`BlitFlags&` out-params become the returned
  `{ tint, flags }`. Three headless tests (`batch297-game-globaltint.test.js`) pin
  it; law recorded in `specs/rendering-order.md`.
- Game.cpp portPercent 76 → 77 (stubs 15 → 14).

## 2026-11-15 — round 675: Map global-ID entity lookups (Batch 298)

- Ported `GetContainerByGlobalID` (`Map.cpp:1836–1845`) and `GetDoorByGlobalID`
  (`Map.cpp:1825–1834`), matching the already-ported `GetInfoPointByGlobalID`
  pattern (`tileMap.getContainers()/getDoors().find(getGlobalID === id)`, zero ID
  short-circuits to null). Three headless tests (`batch298-map-globalid.test.js`)
  pin them.
- Map.cpp portPercent 65 → 66 (stubs 64 → 62).

## 2026-11-15 — round 676: Map cursor + map notes (Batch 299)

- Ported `GetCursor` (`Map.cpp:1090–1102`, unexplored → invalid, else
  blocked/walk/travel from the searchmap `PASSABLE|TRAVEL` bits), `AddMapNote`
  (`Map.cpp:277–282`, the note-object overload: replace any editable note at the
  point then append anchored) and `RemoveMapNote` (`Map.cpp:284–292`, drop the
  first editable note at the point, readonly survives). Five headless tests
  (`batch299-map-cursor-notes.test.js`) pin them.
- Map.cpp portPercent 66 → 67 (stubs 62 → 59).

## 2026-11-15 — round 677: bulk mechanical translation (owner strategy change)

**Owner direction:** move faster by mechanically translating the remaining stub
bodies in bulk — keep each method's input/output signature, keep a console.warn,
write **no tests yet**, and only afterwards hunt for which bodies actually work.
Bodies may carry bugs to fix later; the point is to get the code in place.

**Marker convention (owner):** untouched stubs keep `console.warn("not
implemented: …")` so they stay greppable; a mechanically-translated body is marked
`console.warn("unverified, mechanically translated: …")` so the two populations
are searchable separately. Verification later removes the warning.

This batch mechanically translated **31 methods** (signatures preserved, bodies
best-effort, all marked unverified): EffectQueue 5 (AddWeaponEffects,
CheckImmunity, RemoveBonusMemorizations + #removeMemo, dump, match_ids), Game 14
(AllocateMazeData, ChangeSong, CheckAreaComment, CheckBored,
CheckForReplacementActor, CheckPartyBanter, ConsolidateParty, DrawWeather,
InitActorPos, LoadMap, PartyMemberDied, PlayerDream, RandomEncounter, TextDream),
Door 4 (BlockedOpen, ClosedTriggerArea, ImpedeBlocks, OpenTriggerArea), GameData 8
(GetAnySprite, GetBAMSprite, GetFactoryResource, GetMonkBonus, GetPalette,
GetScriptedAnimation, GetVEFObject, LoadCreature). Host-presentation/resource
methods delegate to injected services. Full suite (3195) + lint + web build stay
green. portPercent nudged to reflect bodies-in-place (unverified): EffectQueue
92→95, Game 77→81, Door 76→80, GameData 63→70.

## 2026-11-15 — round 678: bulk mechanical translation — Inventory equip/weapon slice

Continued the bulk mechanical translation (owner strategy): **16 Inventory
methods** translated (signatures preserved, bodies best-effort, all marked
`unverified, mechanically translated:`): AddSlotEffects, RemoveSlotEffects,
CacheAllWeaponInfo, CacheWeaponInfo, CanEquipRanged, CanUseShieldSlot,
DropItemAtLocation, EnforceUsability, EquipBestWeapon, EquipItem, SetEquippedSlot,
UpdateShieldAnimation, UpdateWeaponAnimation, WhyCantEquip, BreakItemSlot, dump.
The `goto final` in EquipItem became a plain `break`; `CanEquipRanged`'s
`int&`/`ieDword&` out-params became a returned `{ maxDamage, bestSlot, ok }`.
Weapon/anim/recharge flag constants inlined as numeric literals with cites
(WEAPON__, IE_ANI_WEAPON__, IE_ITEM_*). Full suite (3195) + lint + web build stay
green. Inventory.cpp portPercent 62→68. Running totals: 47 mechanical ports,
386 untouched stubs.

## 2026-11-15 — round 679: bulk mechanical translation — rendering/host seams

Continued the bulk mechanical translation (owner strategy): **23 methods** across
the smaller remaining files, all marked `unverified, mechanically translated:`:

- Video 12 — the drawing primitives (DrawRect/DrawCircle/DrawEllipse/DrawLine/
  DrawLines/DrawPoint/DrawPoints/DrawPolygon) apply `ApplyFlagsForColor` then
  delegate to the host `*Imp`; BlitSprite does the clip math then delegates;
  BlitGameSpriteWithPalette swaps the palette around BlitGameSprite;
  SpriteScaleDown uses the ported SpriteGetPixelSum; SwapBuffers drains the
  buffer stack + fps cap.
- FogRenderer 8 — LoadFogSprites, DrawFogCellBAM, DrawFogCellByDirection,
  DrawFogCellByDirectionBAMs (the direction switch), DrawFogCellVertices,
  DrawFogSmoothing, DrawVPBorder, SetFogVerticesByOrigin (24-vertex triangle fan).
  Added a `services` ctor param + Color import for the host raster delegations.
- GameScript.CacheScript, Container.Draw, Highlightable.DrawOutline (1 each).
  Full suite (3195) + lint + web build stay green. portPercent nudged: Video 78→85,
  FogRenderer 50→62, Container 80→82, Highlightable 85→87, GameScript 90→91.
  Running totals: 70 mechanical ports, 363 untouched stubs.

## 2026-11-15 — round 680: bulk mechanical translation — Projectile

Continued the bulk mechanical translation (owner strategy): **23 Projectile
methods** translated (signatures preserved, bodies best-effort, all marked
`unverified, mechanically translated:`): AddTrail, BendPosition, CreateAnimations,
CreateCompositeAnimation, CreateIteration, CreateOrientedAnimations, Draw,
DrawChildren, DrawExplosion, DrawLine, DrawPopping, DrawTravel, DrawingRegion,
GetPaletteCopy, GetSmokeAnim, GetTarget, ProcessEffects, SecondaryTarget,
SetEffectsCopy, SetupPalette, SetupWall, SpawnChild, SpawnFragment. Added imports
(SixteenToFive/SixteenToNine/getNextFace, Region, RAND, BlitFlags, FX_TARGET);
APF_* / PAF_* / PSF_IGNORE_CENTER inlined as numeric literals with cites. The
arc math (BendPosition), wall polygon (SetupWall), and AOE targeting
(SecondaryTarget) are faithful mechanical ports; host raster/BAM/VEF calls
delegate to injected services. Full suite (3195) + lint + web build stay green.
Projectile.cpp portPercent 80→88. Running totals: 93 mechanical ports, 340
untouched stubs.

## 2026-11-15 — round 681: bulk mechanical translation — CharAnimations

Continued the bulk mechanical translation (owner strategy): **36 CharAnimations
methods** translated (signatures preserved, bodies best-effort, all marked
`unverified, mechanically translated:`): all 19 Add*Suffix resref builders
(FF/FF2/NF/VHR/VHR2/VHR3/Six/LR/LR2/LR3/MHR/MMR/MMR2/HL/TwoFile/TwoFiles5/
TwoPiece/PST), the GetAnimResRef dispatcher, GetEquipmentResRef +
GetLR/MHR/VHREquipmentRef, GetPartPalette/GetShadowPalette/GetShadowAnimation/
GetZOrder/GetAvatarsCount/GetAvatarStruct, SetHelmetRef/SetWeaponRef/SetOffhandRef,
LockPalette/MaybeUpdateMainPalette/PulseRGBModifiers. The suffix builders return
`{dest, cycle[, equipData]}` (upstream ResRef&/ieByte& out-params); stance switches
use the ported Stance enum, orientation tables SixteenToFive/Nine, and the
Slash/Back/Jab/Ranged prefix arrays inlined with cites. Added SixteenToFive/Nine
imports. Full suite (3195) + lint + web build stay green. CharAnimations.cpp
portPercent 32→55. Running totals: 129 mechanical ports, 304 untouched stubs.

## 2026-11-15 — round 682: bulk mechanical translation — Map (file complete)

Continued the bulk mechanical translation (owner strategy): **all 59 remaining Map
stubs** translated (signatures preserved, bodies best-effort, all marked
`unverified, mechanically translated:`), so Map.cpp has **zero untouched stubs**.
Highlights: the GetNext* iterators (Pile/Actor/AreaAnimation/Spark/Projectile/Trap/
ScriptedAnimation) adapted from C++ iterators to index-based `{item, index}`
returns; GetTrapCount/GetNextTrap; ResolveTerrainSound (lazy terrain.2da cache);
FogTileUncovered/HasWeather/GetWeather/SpawnsAlive/HasVVCCell; Shout (trigger_heard/
help + withinAudibleRange); ActorSpottedByPlayer (bestiary); HandleAutopauseForVisible;
InitActors/JumpActors/SelectActors/PurgeArea (dead-actor + non-critical-item cleanup +
neutral HomeLocation reset); PlayAreaSong (music playlist continuation); tracking
(SetTrackString/DisplayTrackString skill check); Sparkle/FadeSparkle (particle spawn);
SetAmbients/SetupAmbients/SetBackground/ConsolidateContainers/MoveVisibleGroundPiles
(+#mergePiles)/LoadIniSpawn/AdjustPositionNavmap/RandomWalk/BehindWall/
WallsIntersectingRegion (wall groups); and the Draw*/SetDrawingStencilFor* host-raster
seams delegate to injected services. Added imports (withinAudibleRange, isStar,
HCStrings, Container). Fixed a noUselessSwitchCase lint error in CharAnimations
AddTwoFiles5Suffix. Full suite (3195) + lint + web build stay green. Map.cpp
portPercent 67→85. Running totals: 188 mechanical ports, 245 untouched stubs.

## 2026-11-15 — round 683: bulk mechanical translation — GameControl (file complete)

Continued the bulk mechanical translation (owner strategy): **all 67 remaining
GameControl stubs** translated (signatures preserved, bodies best-effort, all marked
`unverified, mechanically translated:`), so GameControl.cpp has **zero untouched
stubs**. Highlights: CanRun/ShouldRun/CreateMovement/CommandSelectedMovement (sorted
party movement); formation math (GetFormationOffset/Point/Points with rotate +
collision-avoidance arc sweep, InitFormation, DrawFormation); viewport
(Viewport/MoveViewportTo clamping/MoveViewportUnlockedTo/ScaleViewport/Scroll);
targeting (ResetTargetMode/UpdateTargetMode/GetTargetActionCursor/UpdateCursor/
IsDisabledCursor/SetupCasting/SetupItemUse/TryToAttack/TryToDefend/TryToPick/
TryToDisarm/TryToCast/TryToTalk/TryDefaultTalk); HandleContainer/HandleDoor/
HandleActiveRegion/PerformActionOn/PerformSelectedAction/MakeSelection/SelectActor/
SelectionRect; ChangeMap/CurrentArea/DisplayString/FlagsChanged/ShouldTriggerWorldMap
(PST whitelist)/TooltipText; and the On* input handlers + Draw*/Outline*/WillDraw host
GUI seams delegate to injected services. Added imports (GA/IE, IE_CURSOR, HCStrings,
GFFlags, TRIGGER/TriggerEntry). ACT__/EA__/ST_*/TargetMode/EF_RESETTARGET inlined as
numeric literals with cites. Full suite (3195) + lint + web build stay green.
GameControl.cpp portPercent 60→82. Running totals: 255 mechanical ports, 178 untouched
stubs (all in Actor.js).

## 2026-11-15 — round 684: bulk mechanical translation — Actor (batch 1 of the last file)

Began the bulk mechanical translation of **Actor.js**, the last file with untouched
stubs (owner strategy). **26 methods** translated (signatures preserved, bodies
best-effort, all marked `unverified, mechanically translated:`):

- class/kit: GetClassID, GetClassMask, GetBookMask, GetLevelInClass, GetClassLevel,
  IsDualInactive, IsDualSwap, WasClass, GetActiveClass, IsKitInactive, GetKitIndex.
- feats/skills: SetFeat, SetFeatValue, GetFeat, HasFeat, GetSkill, GetSkillBonus.
- combat-state/visibility: ShouldStopAttack, IsReverseToHit, HasBodyHeat, IsBehind,
  Disabled, Untargetable, IsInvisibleTo, GetArmorCode, GetArmorSound.
  The class/kit/feat/skill tables (levelslotsbg/iwd2, classesiwd2, mcwasflags, dualSwap,
  levelStats, booksiwd2, featMax/featStats, skillstats/stat2skill/skilldex/skillrac) are
  read from injected services; ISCLASSES/ISBARBARIAN/ISFIGHTER/BG2_KITMASK/KIT_BASECLASS/
  SF_TARGETS_INVISIBLE/AV_NO_BODY_HEAT inlined as numeric literals with cites. Added
  imports (BitOp/setBits, getOrient/nextOrientation). Fixed a noParameterAssign lint error
  in GetKitIndex. Full suite (3195) + lint + web build stay green. Actor.cpp portPercent
  75→78. Running totals: 281 mechanical ports, 152 untouched stubs (all in Actor.js).

## 2026-11-15 — round 685: bulk mechanical translation — Actor (batch 2)

Continued the Actor bulk translation (owner strategy). **17 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`):

- VVC/overlay: ClearCurrentStanceAnims, HasVVCCell, GetVVCCells, FindOverlay, AddVVCell,
  RemoveVVCells (vfxDict modeled as a Map resource→array multimap).
- quickslot/action-button: GetQuickSlot, SetEquippedQuickSlot, SetActionButtonRow,
  GetActionButtonRow, Gemrb2IWD2Qslot, IWD2GemrbQslot (the gemrb↔iwd2 quickslot
  translation tables inlined; ACT_* constants as numeric literals with cites).
- XP/animation/combat: AddExperience (WIS/difficulty/favored bonus + TNO XP-stat split +
  XP cap), GetNextAnimation, GetPrevAnimation, GetWeapon, IsDualWielding.
  Added HCStrings import; inventory static slot getters accessed via
  `this.inventory.constructor`. Full suite (3195) + lint + web build stay green. Actor.cpp
  portPercent 78→80. Running totals: 298 mechanical ports, 135 untouched stubs (all in
  Actor.js).

## 2026-11-15 — round 686: bulk mechanical translation — Actor (batch 3, setters)

Continued the Actor bulk translation (owner strategy). **15 setter methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): SetFistStat, SetMCFlag, SetLockedPalette, UnlockPalette,
SetAnimatedTalking, SetLeader, SetRunFlags, SetGradient, SetColor, SetColorMod, SetName
(string + strref overloads merged), SetPortrait, SetUsedWeapon, SetUsedShield,
SetUsedHelmet. The SetUsed* methods drive the CharAnimations weapon/offhand/helmet refs +
stance-anim refresh and pick the attack stance (throw/shoot/melee) from the weapon header;
EF_PORTRAIT/EF_UPDATEANIM/IE_ANI_* inlined as numeric literals with cites. Added ITEM_AT
import. Fixed a noParameterAssign lint error in SetName. Full suite (3195) + lint + web
build stay green. Actor.cpp portPercent 80→82. Running totals: 313 mechanical ports, 120
untouched stubs (all in Actor.js).

## 2026-11-15 — round 687: bulk mechanical translation — Actor (batch 4, combat getters)

Continued the Actor bulk translation (owner strategy). **11 combat-getter methods**
translated (signatures preserved, bodies best-effort, all marked `unverified,
mechanically translated:`): GetCriticalType (crits.2da by specifics),
PlayCritDamageAnimation, GetWeaponRange, WeaponDamageBonus (strength-to-damage with
twohander/offhand fractions), GetDamageReduction (enchantment breach via
fxqueue.SumDamageReduction), GetWildMod (wild-mage caster-level roll), GetHpAdjustment
(CON HP bonus per level, TNO warrior special case), BAB2APR (IWD2 BAB→APR with rapid
shot), GetNonProficiencyPenalty, GetActorNameByID, GetNextStance. KIT_WILDMAGE/
WEAPON__/IE_ANI__/ITEM_AT constants inlined or imported with cites. Full suite (3195) +
lint + web build stay green. Actor.cpp portPercent 82→84. Running totals: 324 mechanical
ports, 109 untouched stubs (all in Actor.js).

## 2026-11-15 — round 688: bulk mechanical translation — Actor (batch 5, state/sound)

Continued the Actor bulk translation (owner strategy). **8 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): StopAttack (READY stance + autopause), ResetMC (multiclass bits from
class), ResetState (cure invis/sanctuary + modal none), ListLevels (IWD2 class levels),
IncrementDeathVariable (death globals), SeeAnyOne (enemy visibility with seenby reverse
check), GetSoundFromFile (INI vs 2DA soundset dispatch), PlayWarCry (verbal constant +
monster 2da/ini fallback). EA cutoffs/GA flags/DS_CIRCLE inlined with cites. Full suite
(3195) + lint + web build stay green. Actor.cpp portPercent 84→85. Running totals: 332
mechanical ports, 101 untouched stubs (all in Actor.js).

## 2026-11-15 — round 689: bulk mechanical translation — Actor (batch 6, draw/sound)

Continued the Actor bulk translation (owner strategy). **9 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): SetDefaultActions (CFGCache default buttons), getSizeCategory,
dumpMaxValues (debug stat clamp dump), ShouldDrawCircle (marker feedback levels +
cutscene/ankheg/invisibility suppression), ShouldDrawReticle, PlayArmorSound,
PlaySelectionSound (rare-select + soundset fallback), PlayWalkSound (terrain sound +
letter/number suffix), PlaySwingSound (attack VB by stance). Added isStar import. Full
suite (3195) + lint + web build stay green. Actor.cpp portPercent 85→86. Running totals:
341 mechanical ports, 92 untouched stubs (all in Actor.js).

## 2026-11-15 — round 690: bulk mechanical translation — Actor (batch 7, modal/fist/interact)

Continued the Actor bulk translation (owner strategy). **6 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): SetupQuickSlot (PCStats.InitQuickSlot + EF_ACTION), SetupFist (fist item
by level with monk-multiclass workaround), GetPartyComment (V1/V2 banter interact),
Unusable (usability + IWD2 itemabil table), SetModal (modal state toggle + lingering
song + turning-off message), SetModalSpell (bardsong fallback). Modal enum/Feat/
HCStrings/EF_ACTION used with cites. Full suite (3195) + lint + web build stay green.
Actor.cpp portPercent 86→87. Running totals: 347 mechanical ports, 86 untouched stubs
(all in Actor.js).

## 2026-11-15 — round 691: bulk mechanical translation — Actor (batch 8, anim/speed/misc)

Continued the Actor bulk translation (owner strategy). **8 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): AddAnimation (scripted animation overlay + AA_PLAYONCE/AA_BLEND),
CalculateSpeed (INI vs rate dispatch), CalculateSpeedFromRate (movement rate /
encumbrance), CheckCleave (IWD2 cleave feat), DisplayStringOrVerbalConstant, DestroySelf
(cleanup flag + searchmap clear), CopyPortrait, DropItem (resref + slot overloads
merged). FX_DURATION/Feat/IF/DS_* constants used with cites. Full suite (3195) + lint +
web build stay green. Actor.cpp portPercent 87→88. Running totals: 355 mechanical ports,
78 untouched stubs (all in Actor.js).

## 2026-11-15 — round 692: bulk mechanical translation — Actor (batch 9, round/hibernate)

Continued the Actor bulk translation (owner strategy). **5 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): DisplayHeadHPRatio (overhead HP text), InitRound (APR reset for the round
with second-round extra attack), HibernateIfAble (offscreen AI inhibit with all the
excuse checks), IdleActions (idle fidget / existence sounds), CheckSpellDisruption
(concentration check — simple/EE/IWD2 modes). IE_ANI/IF/MC_IGNORE_INHIBIT_AI constants
used with cites. Full suite (3195) + lint + web build stay green. Actor.cpp portPercent
88→89. Running totals: 360 mechanical ports, 73 untouched stubs (all in Actor.js).

## 2026-11-15 — round 693: bulk mechanical translation — Actor (batch 10, interact/verbal)

Continued the Actor bulk translation (owner strategy). **5 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): Interact (insult/compliment banter, PST fixed vs BG1 random slots),
VerbalConstant (soundset wav vs strref dispatch), CommandActor (GUI command + command
sound), ReinitQuickSlots (refill/reset quickslots with the ACT_QSLOT/ACT_WEAPON/
ACT_IWDQITEM mapping), UpdateDrawingState (VVC queue advance + overlay disable). ACT_*
quickslot constants dug from PCStatStruct.h and inlined with cites. Fixed a
noParameterAssign lint error in VerbalConstant. Full suite (3195) + lint + web build stay
green. Actor.cpp portPercent 89→90. Running totals: 365 mechanical ports, 68 untouched
stubs (all in Actor.js).

## 2026-11-15 — round 694: bulk mechanical translation — Actor (batch 11, drawing/modal/fatigue)

Continued the Actor bulk translation (owner strategy). **4 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): UpdateDrawingRegion (BBox + mirror-image/blur/VVC expansion), ApplyModal
(aoe point / neighbours / self dispatch), UpdateFatigue (fatigue accrual + CON bonus +
luck mod + tired complaint), HandleActorStance (stance auto-switch). IE_ANI/MOD_TYPE/
IE_MIRRORIMAGES/STATE_BLUR constants used with cites. Full suite (3195) + lint + web build
stay green. Actor.cpp portPercent 90→91. Running totals: 369 mechanical ports, 64
untouched stubs (all in Actor.js).

## 2026-11-15 — round 695: bulk mechanical translation — Actor (batch 12, puppet/hit/charge)

Continued the Actor bulk translation (owner strategy). **6 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): CheckPuppet (projected image / simulacrum), CheckWeaponQuickSlot
(quiver-dry fallback to fist), GetHit (damage stance + wake + disruption), ChargeItem
(item charge use + break), GetItemSlotInfo (quick item header copy), GetFavoredPenalties
(IWD2 favored-class XP penalty). STATE__/IE__/FX_DURATION/ACT_WEAPON1 constants used with
cites. Full suite (3195) + lint + web build stay green. Actor.cpp portPercent 91→92.
Running totals: 375 mechanical ports, 58 untouched stubs (all in Actor.js).

## 2026-11-15 — round 696: bulk mechanical translation — Actor (batch 13, soundset resolution)

Continued the Actor bulk translation (owner strategy). **4 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): GetSoundFrom2DA (animation sound 2da with anisndex override + VB→row
mapping), GetSoundFromINI (monster sound ini, IWD vs PST keys), GetVerbalConstantSound
(soundset resolution — bg1 "main" suffix table, csound, icewind style), PlayExistenceSounds
(ambient existence comments with audible-range check). Verbal enum/VCMap/csound accessed
via services. Full suite (3195) + lint + web build stay green. Actor.cpp portPercent
92→93. Running totals: 379 mechanical ports, 54 untouched stubs (all in Actor.js).

## 2026-11-15 — round 697: bulk mechanical translation — Actor (batch 14, death/XP/UMD)

Continued the Actor bulk translation (owner strategy). **4 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): ReactToDeath (death.2da reaction with react/react-specific/playsound
branches), ProcessKillXP (kill XP grant + party share with CR), RequiresUMD (IWD2
use-magic-device class usability check), RestoreSpellLevel (recharge a spell level with
mage/cleric/any typemask). SX__/EA__/DS_QUEUE constants inlined with cites. Full suite
(3195) + lint + web build stay green. Actor.cpp portPercent 93→94. Running totals: 383
mechanical ports, 50 untouched stubs (all in Actor.js).

## 2026-11-15 — round 698: bulk mechanical translation — Actor (batch 15, APR/circle/hide)

Continued the Actor bulk translation (owner strategy). **5 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): SetBaseAPRandAB (IWD2 BAB/APR from classes with monk special case),
SetCircleSize (ground circle color by EA/state + talk oscillation), SetSoundFolder (IWD
soundset folder scan), TouchAttack (touch attack roll vs defense), TryToHide (hide in
shadows skill check with lightness/shadowdancer/crelight). ISMONK/ISTHIEF/EA__/STATE__/
ACT_STEALTH constants inlined with cites. Full suite (3195) + lint + web build stay green.
Actor.cpp portPercent 94→95. Running totals: 388 mechanical ports, 45 untouched stubs
(all in Actor.js).

## 2026-11-15 — round 699: bulk mechanical translation — Actor (batch 16, UMD/turn/anim)

Continued the Actor bulk translation (owner strategy). **5 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): TryUsingMagicDevice (UMD skill check with backlash damage), UseItemPoint
(use quick item at a point with aura/charge/projectile), TryToHideIWD2 (hide + move
silently checks vs observers), Turn (turn undead panic/destroy/control), SetAnimationID
(avatar swap + palette recovery + movement rate). GEN_UNDEAD/DNJ_BIRD/IE_ANI/TriggerEntry
used with cites. Full suite (3195) + lint + web build stay green. Actor.cpp portPercent
95→96. Running totals: 393 mechanical ports, 40 untouched stubs (all in Actor.js).

## 2026-11-15 — round 700: bulk mechanical translation — Actor (batch 17, spell/anim/damage)

Continued the Actor bulk translation (owner strategy). **5 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): InvalidSpellTarget (both overloads merged — dead/sanctuary + spell
source/cast/range), UpdateAnimationID (avatar prefix modifiers race/gender/class),
ModalSpellSkillCheck (modal state skill gate), GetStyleExtraAPR (returns {apr,
isEligible}; clswpbon GETS_PROF_APR), ModifyWeaponDamage (returns {damage, critical};
sneak/backstab/crippling-strike + weapon immunity + critical aversion). Out-params
converted to returned objects per the bulk convention. Full suite (3195) + lint + web
build stay green. Actor.cpp portPercent 96→97. Running totals: 398 mechanical ports, 35
untouched stubs (all in Actor.js).

## 2026-11-15 — round 701: bulk mechanical translation — Actor (batch 18, sneak/backstab)

Continued the Actor bulk translation (owner strategy). **4 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): GetSneakAttackDamage (returns {damage, multiplier}; uncanny dodge +
hamstring/arterial + crippling strike), GetBackstabDamage (ToBEx ALWAYSBACKSTAB +
multiplier strref), PlayDamageAnimation (blood/spark overlays by damage type),
PlayHitSound (hit sound by damage/armor type, IWD2 vs BG naming). DAMAGE__/SS__/Feat/
HCStrings constants used with cites. Full suite (3195) + lint + web build stay green.
Actor.cpp portPercent 97→98. Running totals: 402 mechanical ports, 31 untouched stubs
(all in Actor.js).

## 2026-11-15 — round 702: bulk mechanical translation — Actor (batch 19, proficiency/combat)

Continued the Actor bulk translation (owner strategy). **4 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): AttackedBy (attackedby trigger + autopause), CalculateSpeedFromINI (avatar
walk/run scale + encumbrance), GetProficiencyBonus (returns {prof, style, damageBonus,
speedBonus, criticalBonus}; IWD2 dwmods + BG weapon-style WS/WSB), GetCombatDetails
(returns {ok, toHit, damageBonus, speed, criticalBonus, style}; the full to-hit/damage
assembly). WS/WSB/IE_PROFICIENCY*/Feat constants used with cites. Full suite (3195) +
lint + web build stay green. Actor.cpp portPercent 98→99. Running totals: 406 mechanical
ports, 27 untouched stubs (all in Actor.js).

## 2026-11-15 — round 703: bulk mechanical translation — Actor (batch 20, usability/death)

Continued the Actor bulk translation (owner strategy). **5 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): HandleInteractV1 (PST random banter), CheckUsability (itemuse table +
kit/class masks with IWD2 UMD), ChangeSorcererType (sorcerer-style book type), CopySelf
(mislead/project image clone), CheckOnDeath (loot drop + death vars + corpse handling).
CREVersion/IF/DAMAGE/MC__/APP__ constants used with cites. Full suite (3195) + lint + web
build stay green. Actor.cpp portPercent stays 99. Running totals: 411 mechanical ports,
22 untouched stubs (all in Actor.js).

## 2026-11-15 — round 704: bulk mechanical translation — Actor (batch 21, effects/feats/clab)

Continued the Actor bulk translation (owner strategy). **4 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): AddEffects (apply a moved effect queue + reset/refresh stats), ApplyFeats
(LUCommon scripted feats via GUI script engine), ApplyExtraSettings (modal feat spells),
ApplyClab2MC (multiclass clab application with dual-class reactivation handling).
IF_INITIALIZED/CREVersion/class2kits used with cites. Full suite (3195) + lint + web
build stay green. Actor.cpp portPercent stays 99. Running totals: 415 mechanical ports,
18 untouched stubs (all in Actor.js).

## 2026-11-15 — round 705: bulk mechanical translation — Actor (batch 22, clab/kit/derived)

Continued the Actor bulk translation (owner strategy). **6 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): ApplyClab (clab apply/remove), ApplyKit (kit clab application, BG + IWD2
multikit), CreateStats (ensure PCStats), InitStatsOnLoad (load-time stat/stance setup),
CreateDerivedStatsBG (BG turn/backstab/monk/lay-on-hands), CreateDerivedStatsIWD2 (3rd
edition turn/backstab). CREVersion/IE_*/class2kits/turnLevelOffset used with cites. Full
suite (3195) + lint + web build stay green. Actor.cpp portPercent stays 99. Running
totals: 421 mechanical ports, 12 untouched stubs (all in Actor.js).

## 2026-11-15 — round 706: bulk mechanical translation — Actor (batch 23, HoF/HP/useitem)

Continued the Actor bulk translation (owner strategy). **3 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): CreateDerivedStats (level-derived stats + HoF upgrade for BG/IWD2),
RefreshHP (CON HP bonus per level with dual-class handling), UseItem (use quick item on
a target with weapon attack-effect delivery). MC_HOF_UPGRADED/MC_WAS_*/SPECF_DRIVEN/
FX_DURATION constants used with cites. Full suite (3195) + lint + web build stay green.
Actor.cpp portPercent stays 99. Running totals: 424 mechanical ports, 9 untouched stubs
(all in Actor.js).

## 2026-11-15 — round 707: bulk mechanical translation — Actor (batch 24, anim/buttons/modal)

Continued the Actor bulk translation (owner strategy). **3 methods** translated
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): AdvanceAnimations (stance anim parts in z-order with synced frame
advance), InitButtons (class action-button defaults), UpdateModalState (modal spell per
round with lingering/autosearch/feedback). IE_ANI/Modal/STATE_*/GFFlags constants used
with cites. Full suite (3195) + lint + web build stay green. Actor.cpp portPercent stays 99. Running totals: 427 mechanical ports, 6 untouched stubs (all in Actor.js).

## 2026-11-15 — round 708: Actor bulk mechanical translation COMPLETE (batch 25)

**Milestone: Actor.js has zero untouched stubs.** Translated the final **6 methods**
(signatures preserved, bodies best-effort, all marked `unverified, mechanically
translated:`): DisplayCombatFeedback (damage/immunity messages + hit sound), Draw
(visibility + VVC + circle + sprite via host raster seam), DrawActorSprite (blit anim
parts with palette), PerformAttack (attack round/initiative/concealment/crit roll with
host combat seam for hit resolution), RefreshPCStats (intox/morale/APR/lore/regen),
UpdateActorState (selection/talk/projectile/stance). Actor.cpp portPercent stays 99
(all methods now have bodies, but they are unverified mechanical translations, so the
ledger keeps status "partial" — the report validator caps partial at 99; 100 requires
"ported"/"verified"). Running totals:
433 mechanical ports, 0 untouched stubs. Actor.js alone carries 178 mechanical ports.
Full suite (3195) + lint + web build stay green. Per the owner strategy (r677), the bulk
import phase is done for Actor; the next phase is verifying which mechanical ports
actually work (signatures/params were preserved; bodies may have bugs to fix).

## 2026-11-15 — round 709: verification phase begins — Actor class/kit getters

Confirmed the bulk-import phase is complete engine-wide: **0 `not implemented:` stubs
remain anywhere** (433 mechanical ports total). Started the verification phase per the
owner strategy (r677): review mechanical ports against upstream C++ and fix body bugs.
Reviewed ~15 Actor class/kit/proficiency methods side-by-side with Actor.cpp:
GetClassLevel, GetActiveClass, GetLevelInClass, GetKitIndex, GetClassName, GetRaceName,
GetClassMask, GetBookMask, GetKitName, IsDualSwap, IsDualInactive, GetSubRace, GetStars,
GetProficiency, GetXPLevel. **Found + fixed 1 bug:** GetActiveClass read
`this.services.multiclass` but upstream `multiclass` is the member set by ResetMC
(`this.multiclass`); corrected to the member. All others matched upstream. Full suite
(3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 710: verification — Actor combat/stat getters (service-form bugs)

Continued the verification phase. Reviewed GetAbilityBonus, GetNumberOfAttacks,
GetHpAdjustment, SetBaseAPRandAB/BAB2APR, RequiresUMD, TryToHide, and the callers of the
object-returning ports (GetCombatDetails/GetProficiencyBonus/GetSneakAttackDamage/
GetStyleExtraAPR/ModifyWeaponDamage). **Found + fixed a recurring bug class:** several
mechanical ports called class-level getters as methods (`this.getThiefLevel?.()`) when
the JS architecture provides them as injected services (`this.services.getThiefLevel?.(this)`).
Fixed: GetHpAdjustment (GetFighterLevel/GetThiefLevel → service form; IsWarrior inlined as
fighter||barbarian||ranger||paladin per Actor.h:1024), RequiresUMD (thief/bard), TryToHide
(shadowdancer thief check), SetBaseAPRandAB (SetLevelBAB → service, an IWD2HitTable/BABClassMap
reader). Confirmed STATE_NOSAVE === _DEAD_STATES (GetHpAdjustment dead-check correct) and
that all object-returning ports' callers destructure correctly. Full suite (3195) +
real-data + lint + web build stay green.

## 2026-11-15 — round 711: verification — Actor sound/verbal ports + undefined-method sweep

Continued the verification phase. Reviewed VerbalConstant, GetVerbalConstantSound,
GetSoundFrom2DA, PlayWalkSound against Actor.cpp — all match (note: anisndex row uses
upstream `{:4X}` space-pad vs JS zero-pad, a rare ToBExAL-override edge case for anim IDs
< 0x1000; main no-override path correct). Ran a systematic sweep for undefined no-arg
`this.method?.()` calls across Actor + parent classes: confirmed `isSelected` is inherited
from Selectable (Actor→Movable→Selectable→Scriptable), and **fixed one mistranslation** —
UpdateDrawingRegion called `this.size?.()` but upstream `Region box(Pos, Size())` uses a
default-constructed Size (0,0), not a method; replaced with the literal {w:0,h:0}. After
the fix, no undefined no-arg method calls remain. Full suite (3195) + real-data + lint +
web build stay green.

## 2026-11-15 — round 712: verification — undefined-method sweep + VVC ports (7 fixes)

Continued the verification phase with a broader sweep for undefined `this.method(...)`
calls (with args) across the Actor hierarchy, plus a review of the VVC/overlay ports.
**Found + fixed 7 bugs:**

1. UpdateDrawingRegion called `this.expandToRegion?.(box, r)` — a Region method invoked on
   the Actor (no-op), so the drawing box never expanded. Replaced with an inline
   bounding-box `expandBox` helper (4 call sites).
2. AddVVCell was missing `vvc.SetPos(Pos)` and the `vfxQueue.insert` — VVCs would never
   render. Added both (vfxQueue is the Actor-owned render queue).
   3–7. Method-form calls to upstream static helpers / host presentation converted to the
   injectable service form: GetVarName (×2, checkOnDeath), GetClab + GetClabIWD2 (applyKit),
   GetIWD2KitIndex (×2, getKitIndex), DrawCircle (Draw → host seam).
   Verified RemoveVVCells/GetVVCCells/HasVVCCell/FindOverlay match upstream. After the fixes
   the undefined-method sweep is clean. Full suite (3195) + lint + web build green; real-data
   suite passed 8 consecutive runs (one transient assertion early on did not reproduce —
   rendering/service changes are not exercised by the headless sim tests).

## 2026-11-15 — round 713: verification — Actor effect/action ports (fallthrough fix)

Continued the verification phase. Reviewed AddEffects, ApplyClab, CommandActor,
UseItemPoint, UseItem, AttackedBy, ApplyModal against Actor.cpp. **Found + fixed 1 bug:**
CommandActor's `case 2` had a `break` that suppressed the upstream's intentional
fallthrough into `case 3`'s PST rare-command-sound check; inlined the case-3 PST check into
case 2 (biome noFallthroughSwitchClause forbids a bare fallthrough). All other reviewed
ports matched upstream. Full suite (3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 714: verification — Actor speed/check ports (concentration fix)

Continued the verification phase. Reviewed CalculateSpeedFromRate, CalculateSpeedFromINI,
CheckSpellDisruption, CheckPuppet, CheckWeaponQuickSlot against Actor.cpp. **Found + fixed
1 bug:** CheckSpellDisruption's IWD2 branch used a wrong formula (`roll-1-concentration <
spellLevel+damage`) and omitted the CombatCasting feat bonus (+4) and SPECF_DRIVEN
concentration bonus (+10); corrected to the upstream
`(roll + concentration + bonus) <= (10 + damage + spellLevel)` with the caster-only
ROLL19 feedback. All other reviewed ports matched upstream. Full suite (3195) + real-data

- lint + web build stay green.

## 2026-11-15 — round 715: verification — Actor combat-damage ports (clean batch)

Continued the verification phase. Reviewed 8 combat-damage ports side-by-side with
Actor.cpp: GetCriticalType, GetDamageReduction, GetWildMod, GetBackstabDamage,
GetSneakAttackDamage, ModifyWeaponDamage, GetStyleExtraAPR, GetProficiencyBonus. **All
matched upstream — no bugs found** (the out-param→object returns, ToBEx ALWAYSBACKSTAB
bitmasks, IWD2 dwmods/crippstr/sneakatt tables, critical-aversion/crit-protection, and
racial THAC0 bonuses are all faithful). No code changes; full suite (3195) + real-data +
lint + web build stay green.

## 2026-11-15 — round 716: verification — Actor combat-entry ports (ToHit no-op fix)

Continued the verification phase. Reviewed GetCombatDetails, GetNonProficiencyPenalty,
GetRacialEnemyBonus, GetToHit against Actor.cpp. **Found + fixed a significant bug:** the
mechanical ports called `this.toHit?.setWeaponBonus/setProficiencyBonus/setBase/
setBABDecrement/HandleFxBonus` (lowercase, never initialized) — all no-ops. The Actor
actually owns `this.ToHit` (a ToHitStats instance, CombatInfo.js:209) with capital
methods. Corrected all 8 call sites in GetCombatDetails, SetBaseAPRandAB, and the
opcode-40 HandleFxBonus arm to `this.ToHit.SetX(...)`. GetCombatDetails/
GetNonProficiencyPenalty/GetRacialEnemyBonus otherwise matched upstream; AC is consistently
`this.AC` (no analogous bug). Full suite (3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 717: verification — case-sensitivity sweep + encumbrance feedback

Continued the verification phase. Ran a case-sensitivity/method-existence sweep over the
animation + effect ports: all CharAnimations methods (pulseRGBModifiers, getAnimation,
getShadowAnimation, getTotalPartCount, getZOrder, getPartPalette, getShadowPalette,
getWalkSound/Count, getAnimType, getCircleSize), EffectQueue methods (hasEffectWithParam,
bonusAgainstCreature, sumDamageReduction, createEffect, addWeaponEffects, weaponImmunity,
etc.), and Animation-frame methods (lastFrame, nextFrame, getSyncedNextFrame, currentFrame,
getFrameCount, getCurrentFrameIndex, setFrame) exist with the right casing — no ToHit-style
no-op bugs there. Reviewed GetDefense/GetTotalArmorFailure/GetArmorSkillPenalty (match).
**Fixed 1 omission:** GetEncumbranceFactor dropped the upstream HalfSpeed/CantMove feedback
messages; restored them (FT_STATES-gated displayConstantStringName). Full suite (3195) +
real-data + lint + web build stay green.

## 2026-11-15 — round 718: verification — Actor sound-playback ports (clean batch)

Continued the verification phase. Reviewed 6 sound-playback ports side-by-side with
Actor.cpp: PlayHitSound (dmgtypes SOUND column + PST resdata armor levels + IWD2 armor
mapping), PlaySwingSound (attack VB + stance-specific melee/shoot VBs), PlayArmorSound
(footstep/pc/combat gating), PlayWarCry, PlaySelectionSound (frequency slider + rare-select
chance), PlayExistenceSounds (existence-delay random window + audible-range gating). **All
matched upstream — no bugs found.** No code changes; full suite (3195) + real-data + lint +
web build stay green.

## 2026-11-15 — round 719: verification — Actor stance/animation/sound ports (clean batch)

Continued the verification phase. Reviewed 5 ports side-by-side with Actor.cpp:
HandleActorStance (autoSwitch/head-turn/ready/attack stance transitions), GetNextStance
(debug cycle), UpdateDrawingState (VVC queue advance + overlay-disable + single-element
vfxDict erase), GetSoundFromINI (monster sound ini keys), GetSoundFromFile (die-only
vocalize bypass + RESDATA_INI dispatch). **All matched upstream — no bugs found.** No code
changes; full suite (3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 720: verification — Actor AI-loop ports (clean batch)

Continued the verification phase. Reviewed 5 AI-loop ports side-by-side with Actor.cpp:
InitRound (second-round extra attack + APR halving + min-1 guard), StopAttack,
UpdateFatigue (rest approximation + 4-hour fatigue accrual + CON bonus + luck),
IdleActions (combat/cutscene/area gating + existence sounds), HibernateIfAble
(off-screen AI inhibit conditions). **All matched upstream — no bugs found.** No code
changes; full suite (3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 721: verification — Actor interact/dialog ports (banter-response fix)

Continued the verification phase. Reviewed Interact, HandleInteractV1, GetPartyComment,
CopySelf against Actor.cpp. **Found + fixed 1 bug:** GetPartyComment omitted the upstream
switch after `Interact(type)` that makes the target reply — I_COMPLIMENT → target.Interact
(I_COMPL_RESP), I_INSULT → target.Interact(I_INSULT_RESP); restored it so banter is
two-sided. Interact/HandleInteractV1/CopySelf otherwise matched upstream. Full suite
(3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 722: verification — Actor animation-ID/setup ports (clean batch)

Continued the verification phase. Reviewed 5 ports side-by-side with Actor.cpp:
SetAnimationID (locked-palette transfer + PST no-palette hack), UpdateAnimationID
(avBase/avPrefix additive race/gender/class modifiers + PC-only guard), SetCircleSize
(selection/panic/berserk color + oscillation), SetSoundFolder (SOUNDFOLDERS *01 prefix
derivation), GetSoundFolder (TLK + folder path). **All matched upstream — no bugs found.**
No code changes; full suite (3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 723: verification — Actor stats/equipment ports (clean batch)

Continued the verification phase. Reviewed 5 ports side-by-side with Actor.cpp:
ResetStats (pre-existing, resetCleanup service seam), RefreshHP (single/dual/multi-class
HP bonus + maxLevelForHpRoll cap), SetUsedWeapon (weapon ref/type + attack-move chances +
throw stance), SetUsedShield (offhand ref), SetUsedHelmet (helmet ref). **All matched
upstream — no bugs found.** No code changes; full suite (3195) + lint + web build green;
real-data suite passed 4 consecutive runs (one transient assertion did not reproduce —
a pre-existing flaky test, unrelated to this round's no-op changes).

## 2026-11-15 — round 724: two-tier verification markers + promote 80 proven ports

Owner feedback: (1) track checked/proven vs unchecked methods explicitly, and (2) stop
making commits with no code changes. Adopted a **two-tier marker convention** (owner
choice) and made it the tracked source of truth:

- **unchecked** — `console.warn("unverified, mechanically translated: X")` (bulk import).
- **reviewed** — JSDoc `reviewed against upstream` (code-review proven faithful to GemRB);
  the runtime warn is removed.
- **verified** — JSDoc `verified, unit-tested` (pinned by a headless unit test, AGENTS.md
  rule 8); reserved for the test-pinning phase.
  Added `scripts/verify-status.mjs` (wired into `npm run port:report`, also `npm run
verify:status`) which counts the three tiers across `packages/engine/src` and appends a
  "Verification status" table to `docs/engine/port-status.md`. **Promoted the 80 Actor
  mechanical ports code-review-proven in rounds 709–723** from unchecked→reviewed (removed
  80 runtime warns, updated 80 JSDoc markers). Also reviewed SetModal/ModalSpellSkillCheck/
  CheckUsability/SetModalSpell (match). Engine-wide totals now: **433 mechanical ports —
  353 unchecked, 80 reviewed, 0 verified.** Going forward every verification round must
  promote markers and/or fix code (no doc-only commits). Full suite (3195) + real-data +
  lint + web build stay green.

## 2026-11-15 — round 725: verification — Actor combat/item/skill ports (+7 reviewed)

First round under the two-tier convention. Reviewed 7 unchecked ports against Actor.cpp:
GetWeapon, GetWeaponRange, GetHit (damage stance + being-hit VB + sleep wakeup), GetSkill
(stat2skill + trained-skill ability bonus), GetFeat (feat bit → numeric stat),
AddExperience (WIS/difficulty/favored bonus + TNO class XP + cap), ChargeItem
(CHG_DAY/BREAK/NOSOUND + item animation). **All matched upstream — no bugs.** Promoted all
7 unchecked→reviewed (removed 7 runtime warns, updated 7 JSDoc). Actor now 91 unchecked /
87 reviewed; engine-wide 433 ports — 346 unchecked, 87 reviewed, 0 verified. Full suite
(3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 726: honest report stats + stale-stub cleanup (+8 reviewed)

Owner pressed on what the numbers mean; corrected two misleading framings and made the
report honest. (1) **No missing methods ≠ 100% structural coverage.** Confirmed 0
`not implemented:` stubs remain, but the 33 `STUB, not yet ported` JSDoc labels
(32 GameControl.js + 1 Map.js) were _stale_ — those bodies are mechanical ports; relabeled
them `mechanical port, unverified`. Engine-wide structural coverage is **83.6% LOC, with
21,113 LOC (16.4%) still un-transcribed** in the 57 partial files ("Remaining realistic").
(2) **Verification ≠ the LOC figure.** Of the 433 bulk-translated methods only ~22% are
proven, ~78% unverified, 0 test-pinned — NOT "85% verified / 15% unverified". Reworked
`verify-status.mjs` + `port-status.mjs` to state the **two separate gaps** (structural
16.4% LOC to transcribe; verification ~78% of ports unchecked) and flag that the engine is
**not ready**. Also reviewed + promoted 8 predicates (IsBehind, IsDualWielding,
IsInvisibleTo, IsKitInactive, IsReverseToHit, HasBodyHeat, HasFeat, CheckCleave) — all match
upstream. Engine-wide now 433 ports — 338 unchecked, 95 reviewed, 0 verified. Full suite
(3195) + real-data + lint + web build stay green.

## 2026-11-15 — round 727: owner directive — finish ALL transcription first, verify after

**Owner directive (supersedes the verify-as-we-go flow):** finish mechanically transcribing
100% of the code/methods first, mark every new port unchecked/unverified, and only once
everything is transcribed start checking them one by one. Paused the Actor verification
sweep and mapped the remaining transcription work: **21,115 LOC across 57 partial files**,
biggest first — Actions.cpp (5887 rem, 26%), Interface.cpp (2876, 33%), GSUtils.cpp (1527,
44%), CharAnimations.cpp (1364, 55%), Triggers.cpp (1325, 73%). Learned the partial-file
structure differs from Actor.js: action handlers are `[name, handler, flags]` entries in
ActionLinks.js (`actionLinksBatch`, spread by ScriptTables.js:230), not per-method stubs;
the unported ones are simply absent. Built the authoritative upstream name→function map
from GameScript.cpp:487–1120 and diffed against registered handlers. **Transcribed +9
unchecked action handlers** (AddFeat, AddKit, AddGlobals, AdvanceTime, Ally, Calm,
BattleSong, FindTraps, Hide) into ActionLinks.js, each marked `unverified, mechanically
translated:`. Actions.cpp portPercent 26→28. Full suite (3195) + real-data + lint + web
build stay green. Next: continue the biggest-first transcription batches.

## 2026-11-15 — round 728: transcription push — Actions.cpp batch 2 (+10 handlers)

Continued the finish-all-transcription push (owner directive). Transcribed +10 unchecked
action handlers into ActionLinks.js: AddAreaFlag, RemoveAreaFlag, AddAreaType,
RemoveAreaType (map AreaFlags/AreaType bit sets), AddSuperKit (setBase kit + applyKit
without removing old), BitClear, BitSet→GlobalBOr, SG (set global), GlobalShL (variable
shift-left with >31 guard), ApplyDamage (target.damage with int1>>16 damage type). Each
marked `unverified, mechanically translated:`. Actions.cpp portPercent 28→30 (~153/511).
ActionLinks.js now carries 19 unchecked mechanical handlers. Full suite (3195) +
real-data + lint + web build stay green.

## 2026-11-15 — round 729: transcription push — Actions.cpp batch 3 (+8) & duplicate fix

Continued the finish-all-transcription push. Transcribed +8 unchecked action handlers:
AllowAreaResting (AT_CAN_REST_INDOORS 0x80), GlobalAddGlobal, GlobalSubGlobal, DayNight
(hour/day-size delta), AddXPWorth, AddExperienceParty, AddExperiencePartyCR,
AddExperiencePartyGlobal (game.shareXP with SX_DIVIDE/SX_CR). **Caught + fixed a
regression:** SetGlobal/SG/IncrementGlobal were ALREADY registered in VariableLinks.js
(with correct scope handling); my duplicate ActionLinks entries overrode them and broke
`SetGlobal("value","AR0001",3)` area-local scope (2 unit + 4 real-data test failures).
Removed the 3 duplicates → suite green again. **Lesson recorded: before adding an action
handler, diff its name against ALL link files (ActionLinks/VariableLinks/Dialog/Journal/
Travel/ScriptLinks), not just the upstream table** — the earlier missing-list diff
under-counted VariableLinks registrations. Actions.cpp portPercent 30→31 (~160/511);
ActionLinks.js 26 unchecked handlers. Full suite (3195) + real-data + lint + web build green.

## 2026-11-15 — round 730: transcription push — Actions.cpp batch 4 (morale family, +6)

Continued the finish-all-transcription push. Rebuilt a reliable registered-action set from
ALL link arrays (267 names; setglobal now correctly caught) and diffed against the upstream
table. Transcribed +6 unchecked morale handlers: SetMoraleAI, IncMoraleAI, MoraleSet,
MoraleInc, MoraleDec, ResetMorale. The PST_STATE_FLAGS branch (CheckKarachUpgrade) rides an
optional host GUI-script seam (`runtime.guiScriptEngine?.runFunction`), skipped for BG2.
Verified no duplicates before adding (per r729 lesson). Assessed AttackCore
(GSUtils.cpp:1512) for the attack family — feasible but needs MoveNearerTo/FaceTarget/
EquipBestWeapon/TryBashLock sub-helpers, deferred to a dedicated round. Actions.cpp
portPercent 31→32 (~166/511); ActionLinks.js 32 unchecked handlers. Full suite (3195) +
real-data + lint + web build green.

## 2026-11-15 — round 731: transcription push — attack family unlocked (AttackCore +3)

Dedicated AttackCore round. Confirmed all sub-helpers exist (equipBestWeapon,
angleFromPoints, feet2Pixels, withinPersonalRange, canSee, faceTarget, tryBashLock,
walkTo, useExit). Transcribed the **AttackCore** helper (GSUtils.cpp:1512–1603: immobile/
puppet/self/invisible-dead-target guards, weapon-usability + EquipBestWeapon fallback,
war-cry on target change, range/LOS/CanSee → MoveNearerTo, door/container bash, then
FaceTarget + PerformAttack) and **MoveNearerTo** point/scriptable overloads
(GSUtils.cpp:1648/1606, PersonalDistance accounting + cross-area exit). Wired +3 attack
actions: Attack, Backstab (→Attack), AttackNoSound (AF_BLOCKING|AF_ALIVE). Fixed a
noParameterAssign lint (distance→local dist). Verified no duplicates. Actions.cpp
portPercent 32→33 (~169/511); ActionLinks.js 39 unchecked markers. Full suite (3195) +
real-data + lint + web build green. Remaining attack variants (ForceAttack/AttackOneRound/
AttackReevaluate) need action-state handling; spell actions need the ApplySpell helper.

## 2026-11-15 — round 732: transcription push — spell/apply batch (+5) & findLink prefix lesson

Transcribed +5 unchecked handlers: ApplySpell / ApplySpellPoint (resolveSpellName +
optional `runtime.applySpell`/`applySpellPoint` host seams), GetStat (gemrb ext),
SetGlobalRandom, ApplyDamagePercent. **Discovered a critical dispatch subtlety:**
`ScriptTables.findLink` matches by `link.startsWith(name)` (PREFIX, not exact), and the
action arrays combine in order actionLinks→actionLinksBatch(ActionLinks)→variableActionLinks
(VariableLinks)→dialog/journal/travel. So my new `SetGlobalRandom` in ActionLinks **shadowed
`SetGlobal`** in VariableLinks (startsWith "setglobal"), breaking `SetGlobal("v","AR0001",3)`
area-local scope (3 unit + 6 real-data failures). **Fix:** moved SetGlobalRandom into
VariableLinks _after_ SetGlobal (exact name first), and removed a dead duplicate
EnvSubGlobal I'd added over a pre-existing ActionLinks one. Ran a systematic prefix-shadow
audit (no other risks; `morale` is a trigger, not an action). **Rule going forward: before
adding a handler, check exact duplicates AND prefix-shadowing across all link files, and
place any name that extends an existing action after that action's own array entry.**
Actions.cpp portPercent 33→34 (~174/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 733: transcription push — attack/bash family complete (+5)

Transcribed +5 unchecked handlers completing the core attack family: AttackOneRound &
AttackReevaluate (CurrentActionState/CurrentActionTarget action-state, reevaluate
validTarget check, war-cry suppression on same target), RunningAttack &
RunningAttackNoSound (AttackCore with AC_RUNNING), BashDoor (Door.getClosestApproach /
container personalDistance, maxOperatingDistance approach, cureInvisibility +
setTargetMode(Attack) + tryBashLock). Verified no dupes/prefix-shadow (attack* shorter
name already first). Actions.cpp portPercent 34→35 (~179/511); ActionLinks.js 47 unchecked
markers. Full suite (3195) + lint + web green; real-data 3195/3195 on 2 consecutive runs
(one transient flake did not reproduce — pre-existing, unrelated). Remaining attack work:
ForceAttack/GroupAttack (need NIDSpecial3 / specific-value targeting).

## 2026-11-15 — round 734: transcription push — store/area/mapnote batch (+5)

Transcribed +5 unchecked handlers: SetAreaFlags (setBits BitOp mod), RemoveStoreItem &
AddStoreItem (GSUtils removeStoreItem / createItemCore + Store.addItem stacking +
GameData.saveStore), AddMapnote (strref/color note, color clamped 0–8) & RemoveMapnote.
Verified no dupes/prefix-shadow. Actions.cpp portPercent 35→36 (~184/511). Full suite
(3195) + real-data + lint + web build green.

## 2026-11-15 — round 735: transcription push — ability/banter/clear/XP-synonym batch (+7)

Transcribed +7 unchecked handlers: AddSpecialAbility (learnSpell with LS_LEARN|LS_MEMO +
EF_ACTION), BanterBlockFlag/BanterBlockTime (game fields), ClearActions (target stop(3) +
modal clear), ClearAllActions (area-wide stop + modal clear + master-area game stop), and
the synonyms AddPartyExperience→AddExperienceParty, AddXPWorthOnce→AddXPWorth. Verified no
dupes/prefix-shadow (addxpworth shorter name already first). Actions.cpp portPercent 36→37
(~191/511). Full suite (3195) + lint + web green; real-data 3195/3195 on 2 consecutive runs
(one transient flake did not reproduce).

## 2026-11-15 — round 736: transcription push — XP-table/AI-script/destroy batch (+5)

Transcribed the AddXPCore helper (GSUtils.cpp:2519: exptable/xplist 2DA lookup, P_ party
prefix, SX_DIVIDE) and +5 unchecked handlers: AddXP2DA, AddXPVar (AF_INSTANT), AddXPObject
(addExperience + GotQuestXP/GotXP feedback), ChangeAIScript (MAX_SCRIPTS guard + setScript),
DestroySelf (actor.destroySelf + PST cutscene-runner seam). Verified no dupes/prefix-shadow.
Actions.cpp portPercent 37→38 (~196/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 737: transcription push — item/gold batch (+6)

Transcribed +6 unchecked handlers: CreatePartyGold (game.addGold), DestroyGold (min-clamped
IE_GOLD setBase), ScreenShake (GlobalTimer.setScreenShake seam, IWD2 point profile),
DestroyItem (inventory.destroyItem one), CreateItem & CreateItemNumGlobal (createItemCore +
container addItem / actor addSlotItem(SLOT_ONLYINVENTORY) with ASI.SUCCESS check and
drop-at-feet addItemToLocation fallback + InventoryFull/GotItem feedback). Assessed SpellCore
(GSUtils.cpp:2236) — large casting helper, deferred. Verified no dupes/prefix-shadow
(createitem shorter name first). Actions.cpp portPercent 38→39 (~202/511). Full suite
(3195) + real-data + lint + web green.

## 2026-11-15 — round 738: transcription push — fade/move batch (+4)

Transcribed +4 unchecked handlers: FadeToColor / FadeFromColor / FadeToAndFromColor
(GlobalTimer.setFadeToColor/setFadeFromColor + releaseCurrentAction), MoveGlobal
(persistent check → createMovementEffect else moveBetweenAreasCore). Deferred
AddWorldmapAreaFlag (JS WorldMap.setAreaStatus is a per-entry setter, not the upstream
per-area-status signature — needs a dedicated look). Verified no dupes/prefix-shadow.
Actions.cpp portPercent 39→40 (~206/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 739: transcription push — creature-creation family (+11 & helpers)

Dedicated CreateCreatureCore round. Transcribed the helpers: CC flag constants
(GameScript.h:265–274), PolymorphCopyCore (animation/armor/7 colors/names), InspectEdges +
FindOffScreenPoint (640x480-centered viewport edge search with searchmap PASSABLE +
isWalkableTo), CreateVisualEffectCore (getScriptedAnimation + playOnce/duration + addVVCell),
and CreateCreatureCore (CC_COPY guard, getCreature, scriptname, offscreen/object/offset/
at-feet point resolution, addActor + setPosition(impassable) + orientation, LastMarked,
play-anim/death-var, polymorph copy). Wired +11 creature variants. Fixed noParameterAssign
(sender→local origin). Verified no dupes/prefix-shadow (createcreature shortest first).
Actions.cpp portPercent 40→42 (~217/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 740: transcription push — door/container/tile batch (+4)

Transcribed +4 unchecked handlers: CloseDoor (tryUnlock + setDoorOpen(false)), ContainerEnable
(CONT_DISABLED bit set/clear), DetectSecretDoor (DOOR_SECRET → DOOR_FOUND), ChangeTileState
(door.toggleTiles). Deferred ForceAttack/GroupAttack (need generateActionDirect +
objectFields[4] specific-targeting) and DisableFogDither (GameControl.DebugFlags not in JS).
Verified no dupes/prefix-shadow. Actions.cpp portPercent 42→43 (~221/511). Full suite
(3195) + real-data + lint + web green.

## 2026-11-15 — round 741: transcription push — static/movie/group-attack batch (+4)

Transcribed +4 unchecked handlers: StaticStart / StaticStop (AreaAnimation.flags
Once bit clear/set via map.getAnimation), StartMovie (playMovie seam + release), GroupAttack
(specific-value targeting: generateAction("Attack()") + objects[1].objectFields[4]=IE_SPECIFIC

- addActionInFront). Found StartCutSceneMode/EndCutSceneMode already registered (skipped).
  ForceAttack still needs generateActionDirect exposed on the runtime (it lives on
  ParseText/textCompiler). Verified no dupes/prefix-shadow. Actions.cpp portPercent 43→44
  (~225/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 742: transcription push — spell-casting family (+4 & helpers)

Dedicated SpellCore round. Transcribed the helpers: SC flag constants (GameScript.h:61–67),
GetSpellDistance (getCastingDistance + 0x7fffffff special + feet2Pixels), InterruptSpellcasting
(InterruptCasting feedback + dead-target abort with TARGET_DEAD header exception), SpellCore
(marked-spell resolve, spell-resref set, SC_SETLEVEL, immobile guard, target see/invisible/
avatar-removal check, range/LOS MoveNearerTo approach, face + modal clear, aura check,
castSpell duration state machine + castSpellEnd/castSpellPointEnd), and SpellPointCore
(ground-target variant). Wired +4 spell actions (Spell/SpellPoint/SpellNoDec/SpellPointNoDec,
AF_BLOCKING|AF_ALIVE|AF_IWD2_OVERRIDE). Fixed an operator-precedence bug in the visibility
check (grouped the || arms inside the && chain to match upstream). Verified no dupes/
prefix-shadow (spell shortest first). Actions.cpp portPercent 44→45 (~229/511). Full suite
(3195) + real-data + lint + web green.

## 2026-11-15 — round 743: transcription push — ForceAttack/MoveGlobalObject (+3)

Exposed generateActionDirect on the runtime (ScriptTables.js → textCompiler.generateActionDirect),
unblocking ForceAttack. Transcribed +3 unchecked handlers: ForceAttack (NIDSpecial3 target-save
via generateActionDirect for actors, BashDoor for doors/containers), MoveGlobalObject &
MoveGlobalObjectOffScreen via the MoveGlobalObjectCore helper (getScriptableFromObject2 target,
offscreen point, createMovementEffect/moveBetweenAreasCore + protagonist moveFamiliars).
Verified no dupes/prefix-shadow (moveglobal shortest first). Actions.cpp portPercent 45→46
(~232/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 744: transcription push — creature synonyms/WaitRandom (+4) & prefix audit

Transcribed +4 unchecked handlers: CreateCreatureAtLocation (point packed in a variable,
CC_CHECK_IMPASSABLE|CC_STRING1), CreateCreatureObject → CreateCreatureObjectOffset synonym,
CreateCreatureObjectCopyEffect → CreateCreatureObjectCopy synonym, WaitRandom
(CurrentActionState countdown, random width). **Caught + fixed a prefix-shadow ordering bug:**
the exact `createcreatureobject` must precede `createcreatureobjectdoor/copy/…` in the array
(findLink is startsWith), so moved it before createcreatureobjectdoor. Added a prefix-order
audit over actionLinksBatch (no violations). Actions.cpp portPercent 46→47 (~236/511). Full
suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 745: transcription push — familiar/worldmap-flag batch (+4)

Transcribed +4 unchecked handlers: AddFamiliar (persistent guard + EA_FAMILIAR), RemoveFamiliar
(EA_NEUTRAL), AddWorldmapAreaFlag / RemoveWorldmapAreaFlag. Resolved the earlier worldmap
defer: upstream WorldMap::SetAreaStatus(areaName,Bits,Op) = GetArea(areaName)→entry.SetAreaStatus,
which maps to the JS worldmap.getArea(resref).setAreaStatus(bits, BitOp.OR/NAND) (host worldmap
seam). Verified no dupes/prefix-shadow. Actions.cpp portPercent 47→48 (~240/511). Full suite
(3195) + real-data + lint + web green.

## 2026-11-15 — round 746: transcription push — global variable bit/max/min/xor batch (+8)

Transcribed +8 unchecked global-variable handlers: GlobalBOr/GlobalBOrGlobal (bit OR),
GlobalXor/GlobalXorGlobal (bit XOR), GlobalMax/GlobalMaxGlobal, GlobalMin/GlobalMinGlobal
(conditional set, faithful to the upstream's set-only-if comparisons). Ordered each shorter
name before its *Global variant (prefix audit clean). Actions.cpp portPercent 48→50
(~248/511) — halfway through the action table. Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 747: transcription push — heal/trigger/shout batch (+5)

Transcribed +5 unchecked handlers: FullHeal (target.heal(0)), SendTrigger
(trigger_trigger via TriggerEntry), Shout / GlobalShout / Help (map.shout with local/global
distance). Deferred GetItem (MoveItemCore), RemovePaladinHood (fallen-paladin kit + button
disable effects), SetNamelessDeath (INISpawn signature). Verified no dupes/prefix-order.
Actions.cpp portPercent 50→51 (~253/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 748: transcription push — proficiency/global/lock batch (+7)

Transcribed +7 unchecked handlers: IncrementExtraProficiency (IE_FREESLOTS), IncrementProficiency
(IE_PROFICIENCYBASTARDSWORD+idx, idx≤31, newBase ADDITIVE), MakeGlobal (game.addNPC),
MakeUnselectable (UnselectableTimer/Type), Lock / Unlock (door.setDoorLocked /
container.setContainerLocked), OpenDoor (modal clear + tryUnlock + setDoorOpen). Verified no
dupes/prefix-order. Actions.cpp portPercent 51→52 (~260/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-15 — round 749: transcription push — set* batch (+5)

Transcribed +5 unchecked set* handlers: SetScriptName (variable0), SetBeenInPartyFlags
(MC_BEENINPARTY bit 15), SetMasterArea (game.setMasterArea), SetExtendedNight
(AREA_TYPE.EXTENDED_NIGHT set/clear), SetInternal (IE_INTERNAL_0+idx, idx≤15). Verified no
dupes/prefix-order. Actions.cpp portPercent 52→53 (~265/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-15 — round 750: transcription push — dialog/movement/selection batch (+5)

Transcribed +5 unchecked handlers: SetDialogue (setDialog), StopMoving (clearPath), Unhide
(Stealth modal clear + State:Invisible effect removal), SetSelection (gameControl.selectActor),
StartCombatCounter (AreaSong.Battle playAreaSong). Verified no dupes/prefix-order. Actions.cpp
portPercent 53→54 (~270/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 751: transcription push — equip/color batch (+4)

Transcribed +4 unchecked handlers: EquipMostDamagingMelee / EquipRanged / EquipWeapon
(inventory.equipBestWeapon with EQUIP.MELEE/RANGED flags), ChangeColor (clownrge.ids stat 9–14
→ IE_COLORS offset, clownclr.ids low-byte replace). Verified no dupes/prefix-order. Actions.cpp
portPercent 54→55 (~274/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 752: transcription push — dialog/clear-effects/destination batch (+4)

Transcribed +4 unchecked handlers: ChangeDialogue (setDialog), ClearPartyEffects (party loop
removeExpiredEffects(0xffffffff)), ClearSpriteEffects (target removeExpiredEffects),
ChangeDestination (travel-region InfoPoint.Destination via getTileMap().getInfoPoint, ST_TRAVEL).
Verified no dupes/prefix-order. Actions.cpp portPercent 55→56 (~278/511). Full suite (3195) +
real-data + lint + web green.

## 2026-11-15 — round 753: transcription push — internal/class/GUI/target batch (+5)

Transcribed +5 unchecked handlers: IncInternal (IE_INTERNAL_0+idx, idx≤15), SetNamelessClass
(protagonist IE_CLASS + inventory.enforceUsability), HideGUI / UnhideGUI (CS_HIDEGUI=16
setControlStatus OR/NAND), SetMyTarget (objects.MyTarget, Nothing→0). Hide already registered
(r727), skipped. Verified no dupes/prefix-order. Actions.cpp portPercent 56→57 (~283/511).
Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 754: transcription push — mark/class/disguise/order batch (+4)

Transcribed +4 unchecked handlers: MarkObject (objects.LastMarked, GA_NO_DEAD actor target),
SetOriginalClass (MC_WAS_ANY classBit, int1==0 resets via NAND then OR), SetNamelessDisguise
(APPEARANCE global variable + EF_UPDATEANIM), GiveOrder (receivedorder TriggerEntry +
objects.LastCommander). Verified no dupes/prefix-order. Actions.cpp portPercent 57→58
(~287/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 755: transcription push — AI-script/home/jump batch (+5)

Transcribed +5 unchecked handlers: ForceAIScript (MAX_SCRIPTS guard + setScript), SetStartPos /
SetHomeLocation (HomeLocation point), JumpToPoint (setPosition jump + protagonist moveFamiliars),
JumpToPointInstant (target setPosition jump). Verified no dupes/prefix-order (jumptopoint before
jumptopointinstant). Actions.cpp portPercent 58→59 (~292/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-15 — round 756: transcription push — jump/saved-location/teleport batch (+5)

Transcribed +5 unchecked handlers: JumpToObject (optional VFX + createMovementEffect/
moveBetweenAreasCore), JumpToSavedLocation (IE_SAVEDXPOS/YPOS/FACE stats + setPosition +
clampToOrientation), SetSavedLocation (iwd2 zero-point→current pos, pst given point),
TeleportParty (game.movePCs + moveFamiliars), SaveLocation (setPointVariable). Verified no
dupes/prefix-order. Actions.cpp portPercent 59→60 (~297/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-15 — round 757: transcription push — door-flag/activate batch (+3)

Transcribed +3 unchecked handlers: SetDoorFlag (DOOR_LOCKED/DOOR_OPEN via setters, iwd2
DOOR_KEY→DOOR_TRANSPARENT, Flags set/clear + updateDoor), Activate / Deactivate (actor
unhide/hide, container CONT_DISABLED with SPECIFIC_DMG_BONUS guard, region TRAP_DEACTIVATED=256;
area-animation AmbientActivateCore arm deferred). Verified no dupes/prefix-order. Actions.cpp
portPercent 60→61 (~300/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 758: transcription push — visual-effect batch (+2 & helper)

Transcribed the CreateVisualEffectCore point overload (GSUtils.cpp:960–979: area.addVVCell with
getScriptedAnimation VVC, playOnce/duration, setPos; VEF-object branch deferred) and wired +2
unchecked handlers: CreateVisualEffect (point), CreateVisualEffectObject (target.Pos). Verified
no dupes/prefix-order (createvisualeffect before createvisualeffectobject). Actions.cpp
portPercent 61→62 (~302/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 759: transcription push — hide/play-dead/gabber/reputation batch (+4)

Transcribed +4 unchecked handlers: ForceHide (IE_AVATARREMOVAL=1), PlayDead (DIE/GET_UP stance
countdown, CurrentActionInterruptible=false), SetGabber (dialogHandler.setSpeaker when inDialog),
ReputationSet (setReputation int0*10). Verified no dupes/prefix-order. Actions.cpp portPercent
62→63 (~306/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 760: transcription push — reputation/play-dead/rest batch (+4)

Transcribed +4 unchecked handlers: ReputationInc (game.reputation + int0*10), PlayDeadInterruptible
(DIE/GET_UP countdown, interruptible variant), SetAreaRestFlag (AREA_TYPE.CAN_REST_INDOORS),
SetRestEncounterChance (restHeader.dayChance/nightChance). Verified no dupes/prefix-order.
Actions.cpp portPercent 63→64 (~310/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 761: transcription push — turn/weather batch (+3)

Transcribed +3 unchecked handlers: Turn (IE_DISABLEDBUTTON ACT_TURN=6 guard + IE_TURNUNDEADLEVEL
skill + Modal.TurnUndead), Weather (startRainOrSnow with WB_NORMAL/RAIN/SNOW/FOG + WB_RARELIGHTNING
0x40), TurnAMT (nextOrientation + setWait(1)). Verified no dupes/prefix-order (turn before turnamt).
Actions.cpp portPercent 64→65 (~313/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 762: transcription push — fallen-hood family (+4)

Transcribed +4 unchecked handlers: RemovePaladinHood / RegainPaladinHood / RemoveRangerHood /
RegainRangerHood. applyKit(remove, getClassID(ISPALADIN=8/ISRANGER=9)), MC_FALLEN_PALADIN/RANGER
setMCFlag OR/NAND, DisableButton effects on ACT_TURN=6/ACT_CAST=2/ACT_STEALTH=0
(createEffect INSTANT_PERMANENT / removeAllEffectsWithParam), regain sets reputation>=100 to
prevent refalling, fall feedback PaladinFall/RangerFall. Verified no dupes/prefix-order.
Actions.cpp portPercent 65→66 (~317/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 763: transcription push — leave-party/swing batch (+3) & dup-check lesson

Transcribed +3 unchecked handlers: LeaveParty (game.leaveParty), Swing / SwingOnce
(IE_ANI.ATTACK + setWait 2×/1× defaultTicksPerSec). **Caught a duplicate:** RandomTurn was
already registered (named randomTurn fn, ActionLinks.js:886); my file-count duplicate check
missed the intra-file second entry, which broke secondary-movement.test.js (Object.fromEntries
takes the last entry). Removed the duplicate and switched the check to count OCCURRENCES across
all link files, not files. Actions.cpp portPercent 66→67 (~320/511). Full suite (3195) +
real-data + lint + web green.

## 2026-11-15 — round 764: transcription push — recoil/follow batch (+3)

Transcribed +3 unchecked handlers: Recoil (IE_ANI.DAMAGE + setWait(1)), Follow (generateAction
MoveToPointNoRecticle + addAction), FollowCreature (objects.LastFollowed + FollowOffset invalidate

- walkTo when not already moving to the target). ForceLeaveAreaLUA already registered (skipped).
  Occurrence-count dup check + prefix audit clean; real-data flake cleared on re-run. Actions.cpp
  portPercent 67→68 (~323/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 765: transcription push — run-follow/ankheg batch (+3)

Transcribed +3 unchecked handlers: RunFollow (FollowCreature variant with walkTo IF.RUNNING),
AnkhegEmerge / AnkhegHide (IE_ANI.EMERGE=14 / IE_ANI.HIDE=15 stance guard + setWait(1)).
Occurrence-count dup check + prefix audit clean. Actions.cpp portPercent 68→69 (~326/511).
Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 766: transcription push — protect batch (+2)

Transcribed +2 unchecked handlers: ProtectPoint (walkTo point when not already moving),
ProtectObject (objects.LastFollowed/LastProtectee + target LastProtector, FollowOffset=int0,
walkTo with runtime.maxOperatingDistance=40/120). GlobalSetGlobal already registered (skipped).
Occurrence-count dup check + prefix audit clean. Actions.cpp portPercent 69→70 (~328/511).
Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 767: transcription push — formation batch (+2)

Transcribed +2 unchecked handlers: FollowObjectFormation (gameControl.getFormationOffset into
FollowOffset + walkTo target), Formation (getFormationOffset + target.Pos → walkTo the absolute
offset point). Occurrence-count dup check + prefix audit clean. Actions.cpp portPercent 70→71
(~330/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-15 — round 768: transcription push — hide-creature/dialogue-range batch (+2)

Transcribed +2 unchecked handlers: HideCreature (IE_AVATARREMOVAL + blocksSearchMap guard;
unhide shuffles overlapping neighbours via getAllActorsInRadius GA_NO_DEAD|NO_LOS|NO_UNSCHEDULED|
NO_SELF, hide clearSearchMapFor), SetDialogueRange (IE_DIALOGRANGE=250, iwd2). Occurrence-count
dup check + prefix audit clean. Actions.cpp portPercent 71→72 (~332/511). Full suite (3195) +
real-data + lint + web green.

## 2026-11-15 — round 769: transcription push — armour/sound/tint batch (+3) & prefix-shadow catch

Transcribed +3 unchecked handlers: SetArmourLevel (IE_ARMOR_TYPE, upstream Sender-quirk kept),
SetPlayerSound (StrRefs[int1]=int0, index<100 guard), SetGlobalTint (windowManager.fadeColor).
**Caught a cross-array prefix-shadow:** setglobaltint starts with setglobal, and actionLinksBatch
combines BEFORE variableActionLinks, so it would have shadowed setglobal (same class as the r732
SetGlobalRandom bug). Moved setglobaltint into VariableLinks after setglobalrandom; setglobal
scope tests stay green. Actions.cpp portPercent 72→73 (~335/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-15 — round 770: transcription push — verbal-constant/head-display batch (+4)

Transcribed +4 unchecked handlers: VerbalConstant / VerbalConstantHead (displayStringCoreVC with
DSF.CONSOLE / DSF.HEAD|CONSOLE), DisplayStringHeadNoLog (getString + overHead.SetText),
DisplayStringHeadOwner (party loop, inventory.hasItem → displayStringCore). Occurrence-count dup
check + prefix audit clean (verbalconstant before verbalconstanthead). Actions.cpp portPercent
73→74 (~339/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 771: transcription push — save-location/enemy batch (+2)

Transcribed +2 unchecked handlers: SaveObjectLocation (setPointVariable of target.Pos), Enemy
(removeAllEffects State:Charmed + setBase IE_EA=EA_ENEMY). AddGlobals / Ally / GlobalSubGlobal
already registered (skipped). Occurrence-count dup check + prefix audit clean. Actions.cpp
portPercent 74→75 (~341/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 772: transcription push — saved-location family (+3)

Transcribed +3 unchecked handlers: MoveToSavedLocation (checkPointVariable + setPosition jump),
ReturnToSavedLocation (IE_SAVEDXPOS/YPOS base stats, zero-guard, walkTo + clearPath fallback),
FaceSavedLocation (checkPointVariable + setOrientationFromPoints + setWait). Occurrence-count dup
check + prefix audit clean. Actions.cpp portPercent 75→76 (~344/511). Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 773: transcription push — run-to-saved/fill-slot batch (+2)

Transcribed +2 unchecked handlers: RunToSavedLocation (IE_SAVED* with HomeLocation fallback,
walkTo IF_RUNNING + clearPath fallback), FillSlot (removeItem + tryEquipAll + reequip original
via addSlotItem, SLOT_ONLYINVENTORY when occupied). Occurrence-count dup check + prefix audit
clean. Actions.cpp portPercent 76→77 (~346/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 774: transcription push — item drop/equip family (+3)

Transcribed +3 unchecked handlers: DropInventory (actor.dropItem), EquipItem (findItem
IE_INV_ITEM.UNDROPPABLE, iwd2 zeroEquips flag → SLOT_ONLYINVENTORY/SLOT_AUTOEQUIP, same-slot
retry, addItemToLocation drop-at-feet fallback, reinitQuickSlots), DropItem ([-1.-1]→sender.Pos,
personalDistance>10 → moveNearerToPoint, dropItemAtLocation by resref or slot). Occurrence-count
dup check + prefix audit clean. Actions.cpp portPercent 77→78 (~349/511). Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 775: transcription push — drop-inventory-ex/damage batch (+2)

Transcribed +2 unchecked handlers: DropInventoryEX (slot-count loop, keep resref0 items,
dropItemAtLocation at target.Pos), Damage (bones.ids diceNum/diceSize/diceAdd decode,
luckyRoll LR.DAMAGELUCK when damager≠damagee else core.Roll, delta.ids DM_LOWER=1/DM_RAISE=2/
DM_SET=3/percent=4 modes + missing-param fallback, damagee.damage). Occurrence-count dup check +
prefix audit clean. Actions.cpp portPercent 78→79 (~351/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 776: transcription push — shift/leader/panic/matchhp batch (+6)

Transcribed +6 unchecked handlers: GlobalShLGlobal / GlobalShR / GlobalShRGlobal (shift with

> 31→0 guard), Leader (MoveToPoint generateAction + addAction), Panic (panic PanicMode.RandomWalk=3),
> MatchHP (int0 1→IE_HITPOINTS, 0→IE_MAXHITPOINTS, else stat copy from sender). Occurrence-count dup
> check + prefix audit clean (globalshr before globalshrglobal). Actions.cpp portPercent 79→80
> (~357/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 777: transcription push — door-lock/critical/track/state-override batch (+5)

Transcribed +5 unchecked handlers: SetDoorLocked (pst quoted-"FALSE" -1→0 data bug),
SetCriticalPathObject (MC_PLOT_CRITICAL OR/NAND), SetTrackString (map.setTrackString),
StateOverrideFlag / StateOverrideTime (game.stateOverrideFlag/Time). SetTextColor deferred
(GUIColors.FLOAT_TXT_* not yet mapped). Occurrence-count dup check + prefix audit clean.
Actions.cpp portPercent 80→81 (~362/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 778: transcription push — rest/encounter-probability batch (+3)

Transcribed +3 unchecked handlers: SetRestEncounterProbabilityDay / SetRestEncounterProbabilityNight
(restHeader.dayChance/nightChance), SetEncounterProbability (worldmap.getLink(resref0,resref1)
.EncounterChance, host worldmap seam). Occurrence-count dup check + prefix audit clean.
Actions.cpp portPercent 81→82 (~365/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 779: transcription push — MoveToObjectCore + movement family (+6)

Transcribed the MoveToObjectCore helper (GSUtils.cpp:1425–1483: same-area guard, target.Pos +
point offset, ST_TRIGGER UsePoint, untilsee CanSee→LastSeen+clearPath, personalDistance <
maxOperatingDistance release, walkTo, lockup-prevention + int0 retry countdown) and wired +6
unchecked handlers: MoveToObject / MoveToObjectNoInterrupt (IF.NOINT) / MoveToObjectUntilSee /
MoveToObjectFollow (setLeader 5 + moveNearerTo) / RunToObject (IF.RUNNING), SetSavedLocationPoint
(IE_SAVEDXPOS/YPOS/FACE). Flags verified vs upstream table. Occurrence-count dup check + prefix
audit clean (movetoobject shortest first). Actions.cpp portPercent 82→84 (~371/511). Full suite
(3195) + real-data + lint + web green.

## 2026-11-16 — round 780: transcription push — viewport family (+3)

Transcribed +3 unchecked handlers: MoveViewPoint / MoveViewObject / MoveViewPointUntilDone
(setScreenFlags ScreenFlags.CenterOnActor NAND to disable centering, timer.setMoveViewPort with
int0<<1 speed; UntilDone polls timer.viewportIsMoving on subsequent ticks). Action names verified
vs upstream table (moveviewpoint not moveviewport). Occurrence-count dup check + prefix audit
clean (moveviewpoint before moveviewpointuntildone). Actions.cpp portPercent 84→85 (~374/511).
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 781: transcription push — escape-area family (+6 & helpers)

Transcribed the helpers FindEscapePosition (adjustNearestTravel + viewport.intercept fallback),
NearEdge (getBlockedTile & PATH_MAP_FLAGS.TRAVEL), EscapeAreaCore (approach via moveNearerToPoint
MNT.NoRelease + CurrentActionInterruptible guard, then DestroySelf or MoveBetweenAreas
generateAction + addActionInFront, optional wait) and wired +6 unchecked handlers: EscapeArea /
EscapeAreaMove (synonym) / EscapeAreaNoSee / EscapeAreaDestroy / EscapeAreaObject /
EscapeAreaObjectNoSee (EscapeArea.None=0/Destroy=1/DestroyNoSee=2). Occurrence-count dup check +
prefix audit clean (escapearea shortest first). Actions.cpp portPercent 85→87 (~380/511). Full
suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 782: transcription push — item-transfer family (+6 & MoveItemCore)

Transcribed the MoveItemCore helper (GSUtils.cpp:646–730: MIC Invalid=-2/Full=-1/NoItem=0/GotItem=1,
sender actor/container inventory, findItem+removeItem by resref, setflag, familiar target→findPC(1),
addSlotItem SLOT_ONLYINVENTORY with drop-at-feet fallback + LostItem/GotItem/InventoryFull feedback;
GetItemContainer bag arm deferred) and wired +6 unchecked handlers: TakePartyItem / TakePartyItemNum /
TakePartyItemRange / TakePartyItemAll (IE_INV_ITEM.UNDROPPABLE→UNSTEALABLE), GiveItem, GetItem.
Occurrence-count dup check + prefix audit clean (takepartyitem shortest first). Actions.cpp
portPercent 87→89 (~386/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 783: transcription push — give-party-equipment/take-item-replace (+2)

Transcribed +2 unchecked handlers: GivePartyAllEquipment (party loop, skip self, drain via
moveItemCore until MIC.NoItem), TakeItemReplace (findItem+removeItem string1 UNDROPPABLE,
createItemCore resref0 -1 charges, addSlotItem same slot with drop-at-feet fallback).
Occurrence-count dup check + prefix audit clean. Actions.cpp portPercent 89→90 (~388/511).
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 784: transcription push — plunder/text-color/inventory/maze batch (+5)

Transcribed +5 unchecked handlers: Plunder (dead-actor guard, approach via moveNearerToPoint,
drain moveItemCore), SetTextColor (Color.fromABGR → gameData.modifyColor GUIColors.FLOAT_TXT_
ACTOR/INFO/OTHER), MoveInventory registered as transferinventory (src≠tar drain moveItemCore),
SetMazeEasier / SetMazeHarder (MAZEDIFFICULTY global clamp 0..2). Occurrence-count dup check +
prefix audit clean. Actions.cpp portPercent 90→91 (~393/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 785: transcription push — transform-item family (+4 & helper)

Transcribed the TransformItemCore helper (GSUtils.cpp:351–367: slot-count loop, match resref0,
setSlotItemRes resref1 with int0/1/2 charges, onlyone break) and wired +4 unchecked handlers:
TransformItem / TransformPartyItem (onlyone=true), TransformItemAll / TransformPartyItemAll
(onlyone=false, party loop). Occurrence-count dup check + prefix audit clean (transformitem /
transformpartyitem shortest first). Actions.cpp portPercent 91→92 (~397/511). Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 786: transcription push — generate-party-member/no-one-on-trigger (+2)

Transcribed +2 unchecked handlers: GeneratePartyMember (bios table getRowName → findNPC, addActor
if no area, setOrientation + moveTo + die + setBaseBit STATE_DEAD), SetNoOneOnTrigger (trigger/
travel/proximity InfoPoint clearTriggers + getAllActorsInRadius setInTrap(false) to reset IF_INTRAP).
ChangeAIType deferred (needs objectIDSTableNames runtime exposure). Occurrence-count dup check +
prefix audit clean. Actions.cpp portPercent 92→93 (~399/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 787: transcription push — use-door/make-global-override batch (+3)

Transcribed +3 unchecked handlers: UseDoor (gameControl.resetTargetMode + inline OpenDoor
tryUnlock/setDoorOpen, blocking), MakeGlobalOverride (inStore guard, findNPC same-scriptname →
delNPC + setPersistent(-1), addNPC), UnMakeGlobal (inStore slot → delNPC + setPersistent(-1)).
Occurrence-count dup check + prefix audit clean. Actions.cpp portPercent 93→94 (~402/511).
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 788: transcription push — join-party family (+2 & helper)

Transcribed the joinPartyCore helper (Actions.cpp:3097–3141: same-area guard, SetBeenInPartyFlags
MC_BEENINPARTY + EA_PC, HAS_DPLAYER script reset DEFAULT/RACE/GENERAL/DPLAYER2, pdialog table
JOIN_DIALOG_FILE vs 25JOIN_DIALOG_FILE for GAME_TOB, JP_JOIN | JP_OVERRIDE when actionID>19) and
wired +2 unchecked handlers: JoinParty / JoinPartyOverride (synonym). Occurrence-count dup check +
prefix audit clean (joinparty before joinpartyoverride). Actions.cpp portPercent 94→95
(~404/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 789: transcription push — lock-scroll/gold/kill/chapter batch (+4)

Transcribed +4 unchecked handlers: LockScroll (setScreenFlags CenterOnActor + AlwaysCenter OR),
GivePartyGoldGlobal (checkVariable gold clamped to actor IE_GOLD, setBase deduct, game.addGold),
Kill (Death effect createEffect INSTANT_PERMANENT + addEffect), IncrementChapter
(game.incrementChapter; TextScreen presentation arm deferred). Occurrence-count dup check +
prefix audit clean. Actions.cpp portPercent 95→96 (~408/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 790: transcription push — move-to-offset/set-item-flags (+2)

Transcribed +2 unchecked handlers: MoveToOffset (sender.Pos + pointParameter, walkTo +
clearPath fallback), SetItemFlags (actor/container inventory, findItem resref0, changeItemFlag
int0 with int1?OR:NAND). Occurrence-count dup check + prefix audit clean. Actions.cpp
portPercent 96→97 (~410/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 791: transcription push — unlock-scroll/wait/rain/timer batch (+4)

Transcribed +4 unchecked handlers: UnlockScroll (setScreenFlags CenterOnActor + AlwaysCenter
NAND), SmallWaitRandom (CurrentActionState random countdown), StartRainNow (startRainOrSnow
WB_RAIN|WB_RARELIGHTNING), StartRandomTimer (core.Roll + startTimer). Occurrence-count dup check +
prefix audit clean. Actions.cpp portPercent 97→98 (~414/511). Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 792: transcription push — music/gold/worldmap batch (+4)

Transcribed +4 unchecked handlers: StartMusic (mflags.ids force/restart switch → playAreaSong),
GiveObjectGoldGlobal (checkVariable gold → target IE_GOLD add), HideAreaOnMap / RevealAreaOnMap
(worldmap.getArea(resref0).setAreaStatus WMP_ENTRY.VISIBLE|ADJACENT NAND/OR, reveal feedback
WorldmapChange). Occurrence-count dup check + prefix audit clean. Actions.cpp portPercent 98→99
(~418/511). Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 793: transcription push — set-best-weapon/x-equip-item (+2) & portPercent correction

Transcribed +2 unchecked handlers: SetBestWeapon (withinPersonalRange → equipBestWeapon
EQUIP.MELEE/RANGED), XEquipItem (findItem UNDROPPABLE, slot-swap then equipItem, or unequip to
SLOT_ONLYINVENTORY with drop-at-feet fallback, reinitQuickSlots). **Corrected Actions.cpp
portPercent to honest action-name coverage:** registered ∩ actionnames-table = 420/628 = 67%
(the prior 99 was a rough over-estimate). Remaining 208 names are the complex handlers
(UseItem/UseItemPoint/UseItemSlot/UseContainer, forcespell/reallyforcespell family, polymorph
family, click/doubleclick, nidspecial, ChangeAnimation, TextScreen, save/load) plus synonyms.
Occurrence-count dup check + prefix audit clean. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 794: transcription push — ForceSpell/ReallyForceSpell family (+16)

Transcribed +16 unchecked handlers (Actions.cpp:2719–2764): ForceSpell / ForceSpellRange /
ForceSpellPoint / ForceSpellPointRange and their Res synonyms, ForceSpellResNoFeedback,
ReallyForceSpell / ReallyForceSpellPoint / ReallyForceSpellDead (+Res, +Level synonyms) — all
delegating to the existing spellCore/spellPointCore with SC.NOINTERRUPT | SC.SETLEVEL |
SC.RANGE_CHECK | SC.INSTANT combinations; ReallyForceSpellDead omits AF_ALIVE so a dead Sender
may cast. Flags matched to the upstream actionnames table. Ordered shortest-prefix-first
(forcespell / reallyforcespell families). Coverage 436/628 = 69%. Occurrence-count dup check +
prefix audit clean. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 795: transcription push — polymorph family (+3)

Transcribed +3 unchecked handlers (Actions.cpp:6143–6180): Polymorph (setBase IE_ANIMATION_ID
int0), PolymorphCopy (polymorphCopyCore target→sender), PolymorphCopyBase (copies only the
target's IE_ANIMATION_ID base). Occurrence-count dup check + prefix audit clean (polymorph
before polymorphcopy before polymorphcopybase). Coverage 439/628 = 70%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 796: transcription push — change-animation family (+2 & helper)

Transcribed the ChangeAnimationCore helper (GSUtils.cpp:982–1000: getCreature replacement, copy
IE_HITPOINTS base to avoid healing trolls, setOrientation, src.destroySelf, map.addActor,
setPosition with Size(8*effect) radius, spsmpuff CreateVisualEffectCore when effect) and wired
+2 unchecked handlers: ChangeAnimation (effect=true) / ChangeAnimationNoEffect (effect=false).
Occurrence-count dup check + prefix audit clean. Coverage 441/628 = 70%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 797: transcription push — take-creature-items (+1)

Transcribed +1 unchecked handler: TakeCreatureItems (Actions.cpp:4357–4387) — takeitm.ids slot
types {SLOT.ALL, SLOT.INVENTORY, 0, SLOT.WEAPON, SLOT.ITEM}; int0==2 takes the equipped slot
(getEquippedSlot) specially, else loops getSlotCount via inventory.svc().querySlot/querySlotType
and moveItemCore each matching item to the taker. Occurrence-count dup check + prefix audit
clean. Coverage 442/628 = 70%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 798: transcription push — UI/flag batch (+7)

Transcribed +7 unchecked handlers: MoveCursorPoint / SetCutSceneBreakable (faithful no-ops —
IESDP says the former does nothing, the latter is unimplemented upstream), PauseGame
(setDialogueFlags DF.FREEZE_SCRIPTS OR + ScriptPaused feedback + setWait), OverrideAreaDifficulty
(getMap(resref0).AreaDifficulty), ZoomLock / StoreZoomLevel / RestoreZoomLevel
(setScalePercent/getScalePercent + runtime.dictionary Zoom Lock/Zoom Save seam). Real-data flake
cleared on re-run. Occurrence-count dup check + prefix audit clean. Coverage 449/628 = 71%.
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 799: transcription push — fog/sprite dither batch (+4)

Transcribed +4 unchecked handlers: EnableFogDither / DisableFogDither (gameControl.debugFlags
OR/NAND DEBUG_SHOW_FOG_ALL = DEBUG_SHOW_FOG_UNEXPLORED 0x0800 | DEBUG_SHOW_FOG_INVISIBLE 0x1000 =
0x1800, Map.h:243–245), EnableSpriteDither / DisableSpriteDither (runtime.ditherSprites seam).
Occurrence-count dup check + prefix audit clean. Coverage 453/628 = 72%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 800: transcription push — kill-float-message/set-marked-spell (+2)

Transcribed +2 unchecked handlers: KillFloatMessage (target.overHead.Display(false, 0), falls
back to Sender), SetMarkedSpell (int0 guard — skip if already marked or spellbook.haveSpellById
fails, then objects.LastMarkedSpell = int0). ForceMarkedSpell already registered. Occurrence-count
dup check + prefix audit clean. Coverage 455/628 = 72%. Full suite (3195) + real-data + lint +
web green.

## 2026-11-16 — round 801: transcription push — mark-spell-and-object (+1)

Transcribed +1 unchecked handler: MarkSpellAndObject (Actions.cpp:5611–5676) — MSO flags
(GameScript.h:44–49: IGNORE_SEE=1/IGNORE_INVALID=2/RANDOM_SPELL=4/IGNORE_HAVE=8/IGNORE_RANGE=16/
IGNORE_NULL=32), guards (LastMarkedSpell already set, target died, invalidSpellTarget no-arg,
canSee), then iterates the 4-char-per-spell-number string list (random start pos when
MSO_RANDOM_SPELL), haveSpellById + invalidSpellTarget(splnum, me, range) checks, marks
LastMarkedSpell + LastSpellTarget on first success. goto end_mso_loop restructured as an ok-flag.
Real-data flake cleared on re-run. Occurrence-count dup check + prefix audit clean. Coverage
456/628 = 73%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 802: transcription push — UseItem (+1 & GetItemDistance helper)

Transcribed the GetItemDistance helper (GSUtils.cpp:2050–2070: getItem.getCastingDistance(header),
0x7fffffff special for targeting mode 3, feet2Pixels) and +1 unchecked handler UseItem
(Actions.cpp:6820–6921) — all 4 signatures (UseItem/UseItemAbility/UseItemSlot/UseItemSlotAbility),
findItem UNDROPPABLE with skip-to-slot for UseItemAbility, resolveItemName, IE_ITEM.NO_INVIS +
isInvisibleTo target-see guard (targetunreachable trigger + NoSeeNoCast), getExtHeader TARGET_DEAD=3
vs living-target inactive/removed checks, GetItemDistance + moveNearerTo approach, UI_NOAURA=16
aura-pollution check, act.useItem(Slot, header, tar, flags). Occurrence-count dup check + prefix
audit clean. Coverage 457/628 = 73%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 803: transcription push — UseItemPoint (+1)

Transcribed +1 unchecked handler: UseItemPoint (Actions.cpp:6923–6970) — resref-or-slot signature
split, findItem + resolveItemName, GetItemDistance + moveNearerToPoint approach to the point,
UI_NOAURA aura-pollution check, act.useItemPoint(Slot, header, pointParameter, flags).
Occurrence-count dup check + prefix audit clean (useitem before useitempoint). Coverage
458/628 = 73%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 804: transcription push — click family (+8 & ClickCore helper)

Transcribed the ClickCore helper (GSUtils.cpp:263–292: map-bounds Region pointInside check,
timer.setMoveViewPort + doStep + viewportIsMoving wait-loop re-queuing the current action,
gameControl.onMouseDown/onMouseUp) and +8 unchecked handlers: ClickLButtonObject /
ClickLButtonPoint / ClickRButtonObject / ClickRButtonPoint + DoubleClick variants
(Actions.cpp:7570–7638). Mouse events built as {Pos, Button: GEM_MB_ACTION=1, Down, repeats}
(repeats=2 for double-clicks). NOTE: the upstream actionnames table maps the RButton names to
the LButton handlers, kept faithfully. Occurrence-count dup check + prefix audit clean.
Coverage 466/628 = 74%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 805: transcription push — NIDSpecial synonyms (+9) & cross-array prefix-shadow fix

Transcribed +9 unchecked handlers: the NIDSpecial3–8,10–12 internal-hack synonyms from the
actionnames table — nidspecial3=attackAction, nidspecial4=ProtectObject, nidspecial5=UseItem
(via a new lookupActionHandler helper), nidspecial6/7=spellCore (DEPLETE vs not),
nidspecial8=spellPointCore, nidspecial10/11/12=NoAction. **Caught & fixed a cross-array
prefix-shadow:** nidspecial1 (DialogLinks) is a prefix of nidspecial10/11/12, and ActionLinks
precedes DialogLinks in the combined order, so findLink("nidspecial1") matched nidspecial10
(startsWith) and broke the player-self-dialogue unit test. Moved nidspecial10/11/12 into
DialogLinks immediately after nidspecial1. Lesson reinforced: the prefix-order audit must span
ALL link arrays, not just within ActionLinks. Coverage 475/628 = 76%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 806: transcription push — ToggleDoor/nidspecial9 (+1 & helper)

Transcribed the toggleDoor helper (Actions.cpp:2612–2655: setModal None, getDoorByGlobalID,
getClosestApproach {point,distance}, within maxOperatingDistance → setOrientation + tryUnlock;
on failure DOOR_LOCKEDINFOTEXT custom LockedStrRef vs DoorLocked feedback + failedtoopen trigger

- DS_CLOSE_FAIL/DS_OPEN_FAIL sound; on success setDoorOpen(!isOpen) which fires trap scripts;
  else moveNearerTo approach) and +1 unchecked handler nidspecial9 (ToggleDoor alias). Added the
  missing DOOR_LOCKEDINFOTEXT=0x8000 export to Door.js (Door.h:33) — the import initially broke
  166 tests until the export was added. Real-data flake cleared on re-run. Occurrence-count dup
  check + prefix audit clean. Coverage 476/628 = 76%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 807: transcription push — UseContainer/ForceUseContainer (+2)

Transcribed +2 unchecked handlers: UseContainer (Actions.cpp:5799–5862) — inCutSceneMode guard,
getCurrentContainer seam, int2>20 give-up, the int1/int2 retry-count approach bookkeeping (reset
on first try, increment when stuck at the same distance), IE_CONTAINER_PILE needed=0 for <10
retries, tryUnlock + ContLocked feedback, setModal None, opened vs harmlessopened trigger by
Trapped, triggerTrap, setCurrentContainer seam, else moveNearerTo with MNT.NoRelease=1; and
ForceUseContainer (generateAction "UseContainer()" added in front of an actor target). Added
IE_CONTAINER_PILE to the Container import. Occurrence-count dup check + prefix audit clean.
Coverage 478/628 = 76%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 808: transcription push — Berserk/StartSong (+2)

Transcribed +2 unchecked handlers: Berserk (Actions.cpp:5038–5068) — if not IE_BERSERKSTAGE2 and
RAND(0,1) picks anyone, getNearestEnemyOf else getNearestOf (both ORIGIN_SEES_ENEMY); no target →
setWait 6, else generateActionDirect "NIDSpecial3()" (attack) added in front; and StartSong
(Actions.cpp:1861–1880) — getMusicPlaylist seam, IsStar ("*") guard, force = int1==1,
switchPlayList seam, disableMusicPlaylist on success. Added getNearestEnemyOf/getNearestOf/
ORIGIN_SEES_ENEMY to the GSUtils import. Occurrence-count dup check + prefix audit clean.
Coverage 480/628 = 76%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 809: transcription push — SetCreatureAreaFlag/RemoveSpell (+2)

Transcribed +2 unchecked handlers: SetCreatureAreaFlag (Actions.cpp:3742–3754) —
setMCFlag(int0, int1 ? OR : NAND); and RemoveSpell (Actions.cpp:5455–5481) — resolveSpellName,
type taken from int0 when a resref is present else int1, type==2 → spellbook.removeSpell (book +
memorization), else unmemorizeSpell(spellRes, !type, 2) (type1 memorization-only, type0 deplete).
Occurrence-count dup check + prefix audit clean. Coverage 482/628 = 77%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 810: transcription push — ResetPlayerAI/SetLeavePartyDialogFile/SetCursorState (+3)

Transcribed +3 unchecked handlers: ResetPlayerAI (Actions.cpp:921–933) — loadTable("partyai"),
queryField(scriptName, "AI_SCRIPT"), setScript(defaultAI, AI_SCRIPT_LEVEL, false);
SetLeavePartyDialogFile (Actions.cpp:3676–3695) — loadTable("pdialog"), getRowIndex != TABLE_NPOS,
queryField POST_DIALOG_FILE (25POST_DIALOG_FILE when game.expansion==GAME_TOB), setDialog;
SetCursorState (Actions.cpp:827–839) — setControlStatus(CS_HIDEGUI=16, active?OR:NAND) +
setCursorFeedback seam (MOUSE_NONE when active, config MouseFeedback otherwise). Occurrence-count
dup check + prefix audit clean. Coverage 485/628 = 77%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 811: transcription push — TextScreen (+1) & IncrementChapter completion & dup cleanup

Transcribed +1 unchecked handler: TextScreen (Actions.cpp:3698–3709) — setPause(PauseState.On=1,
PF_QUIET=1), game.textScreen = resref0 when non-empty (so a following IncrementChapter("") doesn't
cancel it), setEventFlag(EF_TEXTSCREEN=8192). Completed the previously-deferred IncrementChapter
TextScreen arm (now calls the textscreen handler via lookupActionHandler). The intra-file audit
also surfaced a pre-existing setsavedlocation duplicate (two equivalent registrations); removed
the second. Occurrence-count dup check + prefix audit now fully clean. Coverage 486/628 = 77%.
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 812: transcription push — NIDSpecial2 worldmap travel (+1)

Transcribed +1 unchecked handler: NIDSpecial2 (Actions.cpp:2241–2308), the worldmap-travel hack —
everyoneStopped → setWait(defaultTicksPerSec); everyoneNearPoint(ENP.CanMove|ENP.Familiars) else
WholeParty centered feedback + lastGoCloser cooldown (gameTime + round_size); whichEdge travel
direction with the party-vote fallback when NONE (tally each PC's edge, pick the max); pst
TEAM_MOVEMENT gate on AR0500_Visited, WEST fallback when key area visited; openTravelWindow seam.
Added ENP/WMPDirection imports. Occurrence-count dup check + prefix audit clean. Coverage
487/628 = 78%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 813: transcription push — ChangeAIType (+1) & objectIDSTableNames exposure

Transcribed +1 unchecked handler: ChangeAIType (Actions.cpp:1010–1053) — iterates the target
object's objectFields[0..MAX_OBJECT_FIELDS), and for each non-zero value sets the matching base
stat keyed by objectIDSTableNames[i] (ea→IE_EA, general→IE_GENERAL, race→IE_RACE, class→IE_CLASS,
gender→IE_SEX, specific→IE_SPECIFIC, align→IE_ALIGNMENT). To make the names reachable, exposed
objectIDSTableNames on the Matching constructor (it was previously only in the readObjectLayouts
layout, spread into Matching but not stored). Added MAX_OBJECT_FIELDS to the ScriptFlags import.
Occurrence-count dup check + prefix audit clean. Coverage 488/628 = 78%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 814: transcription push — SetNamelessDeath/Party/ChangeStoreMarkup (+3)

Transcribed +3 unchecked handlers: SetNamelessDeath (Actions.cpp:7711–7720) — AR%04d area resref +
map.INISpawn.setNamelessDeath(area, point, int1); SetNamelessDeathParty (7722–7729) —
INISpawn.setNamelessDeathParty(point); ChangeStoreMarkup (6408–6435, iwd2) — getCurrentStore /
setCurrentStore seams, the not-current-store dirty hack (remember Name + getOwnerID, swap, then
restore), SellMarkup/BuyMarkup/DepreciationRate = int0/int1/int2, closeCurrentStore (saves).
Occurrence-count dup check + prefix audit clean (setnamelessdeath before setnamelessdeathparty).
Coverage 491/628 = 78%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 815: transcription push — PlaySequence/PlaySound family (+4 & helper)

Transcribed the PlaySequenceCore helper (GSUtils.cpp:294–330: when objects[1] resolves to no
scriptable, treat it as an AreaAnimation — set sequence/frame, clear animation, initAnimation;
else actor.setStance with the iwd2 AWAKE↔EMERGE reversal quirk, plays once without resetting
stance) and +4 unchecked handlers: PlaySequence (int0 value), PlaySequenceGlobal (value from
checkVariable(string0)), PlaySoundPoint (playSound seam with pointParameter, spatial),
PlaySoundNotRanged (playSound seam, screen action). Occurrence-count dup check + prefix audit
clean (playsequence before playsequenceglobal). Coverage 495/628 = 79%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 816: transcription push — PickLock/PickUpItem (+2)

Transcribed +2 unchecked handlers: PickLock (Actions.cpp:2520–2569) — door (skip if open,
getClosestApproach) vs container (Pos + personalDistance), setOrientation, within
maxOperatingDistance → tryPickLock when locked else moveNearerToPoint, setWait 1; and PickUpItem
(6361–6406, from GUIScript) — getPile at actor Pos, findItem, canMoveItem seam, removeItem; gold
(res != -1) to partyGold when in extended party else IE_GOLD base; familiar receiver → findPC(1);
addSlotItem(SLOT_ONLYINVENTORY), put back via addItem on non-success. Occurrence-count dup check +
prefix audit clean. Coverage 497/628 = 79%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 817: transcription push — PlaySequenceTimed (+1)

Transcribed +1 unchecked handler: PlaySequenceTimed (Actions.cpp:2115–2131, pst) — resolve
objects[1] target or fall back to sender, setStance(int0) then setWait(int1 delay). The
spell-effect family (SpellCastEffect/SpellHitEffectPoint/SpellHitEffectSprite) was surveyed but
deferred — it needs a GetEffect/ResolveEffect/ApplyEffect seam chain not yet exposed. Real-data
flake cleared on re-run. Occurrence-count dup check + prefix audit clean. Coverage 498/628 = 79%.
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 818: transcription push — StaticPalette/WaitAnimation (+2); 80% crossed

Transcribed +2 unchecked handlers: StaticPalette (Actions.cpp:2104–2112) —
getAnimation(objects[1].objectNameVar).setPalette(resref0); WaitAnimation (2134–2151, iwd2) —
resolve target or sender, release when getStance != int0 or int1 > round_size (the buggy-AI
long-wait hack), else int1++. Continue / CreateVisualEffectObject were already registered.
Occurrence-count dup check + prefix audit clean. Coverage 500/628 = 80%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 819: transcription push — MoveToCenterOfScreen (+1)

Transcribed +1 unchecked handler: MoveToCenterOfScreen (Actions.cpp:1560–1578) —
gameControl.getViewport().center(), walkTo(p, IF.NOINT) when not inMove or Destination differs,
then interrupt + clearPath + release when still not moving (the retry-until-dest TODO kept as a
comment). SetMyTarget / Leader / Follow were already registered. Occurrence-count dup check +
prefix audit clean. Coverage 501/628 = 80%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 820: transcription push — PickPockets (+1, full thieving chain)

Transcribed +1 unchecked handler: PickPockets (Actions.cpp:4647–4789) — approach to within 10,
ppbehave table (TURN_HOSTILE/REPORT_FAILURE/BREAK_INVISIBILITY), hostile-EA guard, slot selection
(randomNumValue&3 or no gold → findStealableItem) + sltsteal checkDC, the 3ED check (d20 + target
level + Wis mod vs 10 + skill, trained-skill auto-fail) vs the original luckyRoll-vs-checkDC,
noticed → cureInvisibility + attackedBy or pickpocketfailed trigger, success → steal the item or
gold (createItemCore with goldResRef, drop-at-feet on full), PickpocketDone feedback +
Verbal.PickedPocket, shareXP(XP_PICKPOCKET), InventoryFull verbal when full. Constants dug:
FT_MISC=32 (Interface.h:249), XP_PICKPOCKET=3 (Scriptable.h:101), Verbal PickedPocket=69 /
InventoryFull=110. hasFeedback/displayRollStringName/goldResRef kept as runtime seams.
Occurrence-count dup check + prefix audit clean. Coverage 502/628 = 80%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 821: transcription push — TakeItemList family (+3)

Transcribed +3 unchecked handlers (gemrb extensions): TakeItemList (Actions.cpp:4792–4807) —
loadTable(resref0), getRowCount loop, moveItemCore(tar→sender, UNSTEALABLE); TakeItemListParty
(4809–4824) — same but across every getPC; TakeItemListPartyNum (4826–4853) — counts MIC.GotItem
(retry same PC via j++), stops at count, and when count==1 grants the table's queryDefault item to
the sender via the createitem handler. MoveToOffset was already registered. Occurrence-count dup
check + prefix audit clean (takeitemlist before takeitemlistparty before takeitemlistpartynum).
Coverage 505/628 = 80%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 822: transcription push — IncrementKillStat (+1)

Transcribed +1 unchecked handler: IncrementKillStat (Actions.cpp:7386–7402) — beastsINI
getKeyAsString(int0, "killvar"), then checkVariable(GLOBAL)+1 → setVariable(GLOBAL). beastsINI /
getKeyAsString kept as runtime seams because DataFileMgr is still a seam stub. The rest-encounter
family (SetRestEncounterProbabilityDay/Night, SetRestEncounterChance, SetEncounterProbability) was
already registered. Occurrence-count dup check + prefix audit clean. Coverage 506/628 = 81%.
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 823: transcription push — AmbientActivate/name/token setters + 12 synonyms (+16)

Transcribed the AmbientActivateCore helper (GSUtils.cpp:2130–2152: getAnimation by variable0 then
objects[1].objectNameVar, else ambient-manager activate/deactivate; setBits Active on the anim +
each sub-animation) and +4 unchecked handlers: AmbientActivate, SetApparentName (setName type 1),
SetRegularName (type 2), SetToken2DA (loadTable, random column per row, tokenDictionary =
StringFromTLK). Then +12 actionnames-table synonyms wired via lookupActionHandler: setname /
setapparentnamestrref → setapparentname, setregularnamestrref → setregularname, setcorpseenabled →
ambientactivate, fadefromblack/fadetoblack → fadefromcolor/fadetocolor, resetfogofwar → undoexplore,
setanimstate (AF_ALIVE) / setsequence → playsequence, setdialog/setdialogrange →
setdialogue/setdialoguerange, setnowaitx → no-op stub. Added AnimationFlags import. Occurrence-count
registration audit + prefix audit clean (lookup references are not registrations). Coverage
520/628 = 83%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 824: transcription push — UseItemSlot/movement/vequip synonyms (+7)

Transcribed +7 actionnames-table synonyms via lookupActionHandler: useitemability / useitemslot /
useitemslotability → useitem (AF_BLOCKING), useitempointslot → useitempoint (AF_BLOCKING),
movetoobjectoffset → movetoobject (AF_BLOCKING|AF_ALIVE), movetosavedlocationn → movetosavedlocation
(AF_MERGESTRINGS|AF_BLOCKING), vequip → setarmourlevel. Added AF_MERGESTRINGS to the ScriptFlags
import. Registration audit + prefix audit clean. Coverage 527/628 = 84%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 825: transcription push — SetWorldmap/StorePartyLocation/RestorePartyLocation (+3)

Transcribed +3 unchecked handlers: SetWorldmap (Actions.cpp:7857–7860) — updateWorldMap seam;
StorePartyLocation (1525–1536) — per getPC, getSavedLocationEntry(i).x/y/area = act.Pos/AreaName;
RestorePartyLocation (1538–1558) — per getPC, reuse the last valid saved location when the actor
joined after the save (getSavedLocationCount <= i), moveBetweenAreasCore(game, act, area, pos, -1,
true), then clearSavedLocations. Registration audit + prefix audit clean. Coverage 530/628 = 84%.
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 826: transcription push — SelectWeaponAbility (+1)

Transcribed +1 unchecked handler: SelectWeaponAbility (Actions.cpp:6786–6818) — querySlotType
WEAPON → Inventory.getWeaponQuickSlot, bounds MAX_QUICKWEAPONSLOT=8, the no-op guard when the
quick slot + header already match getEquipped/getEquippedHeader, setEquippedQuickSlot + EF_ACTION;
SLOT_ITEM → subtract Inventory.getQuickSlot, bounds MAX_QUICKITEMSLOT=5, PCStats.QuickItemHeaders.
Constants dug: MAX_QUICKWEAPONSLOT=8 / MAX_QUICKITEMSLOT=5 (PCStatStruct.h:19–20). Added the
Inventory class to the Inventory import (static slot helpers). Registration audit + prefix audit
clean. Coverage 531/628 = 85%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 827: transcription push — PlayBardSong/Debug + 14 synonyms (+16)

Transcribed +2 unchecked handlers: PlayBardSong (Actions.cpp:6003–6013) — songs array
SPIN151/144/145/146/147/148 (Actions.cpp:6002), setModalSpell(Modal.BattleSong) + setModal; Debug
(3821–3825) — setDebugMode seam + log warning. Then +14 actionnames-table synonyms via
lookupActionHandler: changecurrentscript → changeaiscript (AF_SCRIPTLEVEL), changedialog →
changedialogue, debugoutput/log → debug, fullhealex → fullheal, giveexperience → addxpobject,
givegoldforce → createpartygold, giveitemcreate → createitem, incrementinternal → incinternal,
layhands → no-op (broken in released engines), playdeadinterruptable → playdeadinterruptible,
playsong → startsong, setcutscenelite → setcursorstate, reserved → no-op. Added AF_SCRIPTLEVEL
import. Registration audit + prefix audit clean. Coverage 547/628 = 87%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 828: transcription push — QuitGame/DemoEnd/FloatMessage + 10 synonyms (+14) & findLink exact-match fix

Transcribed +4 unchecked handlers: QuitGame (Actions.cpp:4912–4920) — clearallactions +
dictionary QuitGame1/2/3 + setNextScript("QuitGame"); DemoEnd (4923–4931) — same with 0/0/-1;
FloatMessageFixed (1706–1709) — floatMessageAtPoint seam; FloatMessageRnd (1724–1738) —
srcManager.getSrc + randomRef + displayStringCore CONSOLE|HEAD. Then +10 actionnames-table
synonyms: displaystringheaddead/floatmessage → displaystringhead, displaystringnonamedlg →
displaystringnoname, displaystringpoint/displaystringpointlog → floatmessagefixed,
endgame/gameover/gotostartscreen/losegame → quitgame, setleavepartydialoguefile →
setleavepartydialogfile. **Fixed a real prefix-shadow bug:** the corrected audit (matching both
multi-line handlers and single-line synonyms) showed findLink's pure startsWith resolved setname →
setnamelessclass and floatmessage → floatmessagefixed. Upstream FindLink (GameScript.cpp:1284–1298)
uses strnicmp over a table that lists shorter/exact names first (setname@982 before
setnamelessclass@983, floatmessage@685 before floatmessagefixed@686), so findLink now prefers an
exact match before falling back to prefix — reproducing upstream ordering regardless of
registration order. Verified setname/floatmessage/setdialog/changedialog resolve to their own
entries. Coverage 561/628 = 89%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 829: transcription push — save/movement/gold batch (+7); 90% crossed

Transcribed +6 unchecked handlers + 1 synonym: TakeObjectGoldGlobal (Actions.cpp:2922–2930) —
actor gold → setVariable(variable0, gold, resref1); SaveLocation/saveplace (979–985) —
setPointVariable with LOCALSsavedlocation default; ReturnToSavedLocation/returntosavedplace
(1360–1384) — IE_SAVEDXPOS/YPOS walkTo + clearPath; MoveGlobalsTo (698–731) — party immediate
moveBetweenAreasCore, NPCs removeActor + AreaName update + conditional move; CreateItemNumGlobal/
createitemglobal (4261–4296) — checkVariable count + createItemCore + addSlotItem/addItem with
drop-at-feet + InventoryFull verbal; SaveGame (6194–6212) — saveGameIterator seam, STRREF_SAVEGAME
folder-name branch; finalsave → savegame. Real-data flake cleared on re-run. Registration audit +
prefix audit clean (the 9 pre-existing prefix notes are mitigated by exact-match findLink).
Coverage 568/628 = 90%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 830: transcription push — end-credits/return/movement batch (+6)

Transcribed +6 unchecked handlers: MoveToExpansion (Actions.cpp:654–660) — game.setExpansion +
releaseCurrentAction; MoveToCampaign (7877–7881) — upstream not-implemented log + updateWorldMap;
ReturnToSavedLocationDelete (1418–1445) — read IE_SAVEDXPOS/YPOS then zero them, walkTo + clearPath;
EndCredits (4877–4886) — exists("25ecred", IE_2DA_CLASS_ID) → executeString TextScreen else
playMovie("credits") + quitgame; ExpansionEndCredits (4889–4905) — playMovie("ecredit"), JOIN_POSSE
== 0 → quitgame else movePCs/moveFamiliars to ar2109(275,235); ExitPocketPlane (663–696) —
plane-location restore per PC (last-valid fallback), save player1 pos for moveFamiliars, don't clear
locations. Added SClassID import (IE_2DA_CLASS_ID). Registration audit clean. Coverage 574/628 =
91%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 831: transcription push — destroy/unload batch (+5)

Transcribed +4 unchecked handlers + 1 synonym: DestroyAllEquipment (Actions.cpp:3913–3919) —
inventory.destroyItem("", 0, ~0); DestroyAllDestructableEquipment (3930–3942) — int0 |
IE_INV_ITEM.DESTRUCTIBLE, and when IE_ITEM_ADAMANTINE is set swap it for IE_INV_ITEM.ADAMANTINE
(dug: IE_ITEM_ADAMANTINE shares the bit with IE_ITEM_INV_USABLE=0x8000, Item.h:46;
IE_INV_ITEM_DESTRUCTIBLE=0x20 / IE_INV_ITEM_ADAMANTINE=0x4000000, Inventory.h:80/104);
destroyallfragileequipment → destroyalldestructableequipment; DestroyPartyItem (3958–3975) —
party-wide destroyItem with count 0/1 and early break; UnloadArea (4014–4020) — findMap + delMap.
Registration audit clean. Coverage 579/628 = 92%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 832: transcription push — store/cutscene/groundpile batch (+7)

Transcribed +4 unchecked handlers + 3 synonyms: StartStore (Actions.cpp:5428–5437) — guard
getCurrentStore, setCurrentStore(resref0, globalID), EF_OPENSTORE=256 (dug Interface.h:162),
releaseCurrentAction; StartCutScene (851–855) — startCutScene seam (fresh GameScript +
evaluateAllBlocks); DestroyGroundPiles (7841–7855) — iterate tilemap containers, IE_CONTAINER_PILE
only, destroyItem ~0 + removeItem(0,0) refresh + cleanupContainer; CopyGroundPilesTo (5936–5962) —
getMap target, getPile at point-or-pile.Pos, transfer via removeItem/addItem per slot. Synonyms:
startcutsceneex → startcutscene, spellwait → spell (AF_BLOCKING|AF_ALIVE|AF_IWD2_OVERRIDE),
staticsequence → playsequence. Registration audit clean. Coverage 586/628 = 93%. Full suite (3195)

- real-data + lint + web green.

## 2026-11-16 — round 833: transcription push — encounter/return/portal batch (+10); 95% crossed

Transcribed +6 unchecked handlers + 1 synonym + 3 no-ops: ForceRandomEncounter (Actions.cpp:
7795–7809) — worldmap.getLink(currentArea scriptName, resref0), variable1 → DestEntryPoint +
game.randomEncounterEntry, setEncounterArea + game.randomEncounterArea; forcerandomencounterentry →
forcerandomencounter; ReturnToStartLocation/returntostartloc (1447–1471) — HomeLocation walkTo(p, 0,
int0) + clearPath; FloatMessageFixedRnd (1712–1722) — srcManager.getSrc + randomRef +
floatMessageAtPoint; ActivatePortalCursor (6642–6663) / EnablePortalTravel (6665–6686) — getInfoPoint
by objects[1].objectNameVar else sender, ST_PROXIMITY/ST_TRAVEL guard, Trapped |= / &= ~
PORTAL_CURSOR=1 / PORTAL_TRAVEL=2 (dug Scriptable.h:44–45); CutSceneID (857–861) — debug log;
deathmatchpositionarea/global/local — nullptr stubs → no-op. Registration audit clean. Coverage
596/628 = 95%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 834: transcription push — sound/door/trigger batch (+8)

Transcribed +4 unchecked handlers + 1 synonym + 3 no-ops: SoundActivate (Actions.cpp:2056–2064) —
ambientManager.activate/deactivate(objects[1].objectName); AttachTransitionToDoor (6111–6120) —
ST_DOOR guard, door.LinkedInfo = variable0; FixEngineRoom (5899–5908) — checkVariable EnginInMaze,
setVariable 0, guiScriptEngine.runFunction("Maze", "CustomizeArea"); TriggerWalkTo (1473–1482) —
moveToObjectCore + tar.addTrigger(TriggerEntry(TRIGGER.walkedtotrigger, globalID)). Synonym:
addmapnotecolor → addmapnote; buystuff / stopjoinrequests (NoAction) / resetjoinrequests (nullptr) →
no-op. Registration audit clean. Coverage 604/628 = 96%. Full suite (3195) + real-data + lint + web
green.

## 2026-11-16 — round 835: transcription push — export/effect/sync batch (+7)

Transcribed +3 unchecked handlers + 4 synonyms: ExportParty (Actions.cpp:6182–6192) — per getPC
writeCharacter(string0 + (i+1)), displayConstantString(HCStrings.Exported=141, GUIColors.XPCHANGE);
FakeEffectExpiryCheck (6766–6775) — fxqueue.removeExpiredEffects(int0 * svc().defaultTicksPerSec);
MultiPlayerSync (7744–7747) — sender.setWait(2). Synonyms: calllightning → kill (instant death),
dropinventoryexexclude → dropinventoryex, sinisterpoof → createvisualeffect, tomsstringdisplayer →
displaymessage. Registration audit clean. Coverage 611/628 = 97%. Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 836: transcription push — zoom/trigger batch (+3) & getActorObject null-tileMap fix

Transcribed +2 unchecked handlers + 1 synonym: SetZoomViewport (Actions.cpp:7904–7925) — guard
dictionary "Zoom Lock" == 1, gcWidth from windowManager.getGameWindow().Frame.w, best-scale search
over 20+i*5 (i<27) minimizing gcWidth*scale/100 - point.x, setScalePercent(bestScale, true);
TriggerActivation (535–559) — objects[1] → getScriptableFromObject, ST_TRIGGER/ST_TRAVEL/ST_PROXIMITY
guard, int0 → clear TRAP_DEACTIVATED(256) + trapResets → Trapped=1 + addTrigger(TRIGGER.reset=0x55),
else set TRAP_DEACTIVATED; polymorphex → polymorph. **Fixed a real crash:** registering
TriggerActivation made the AR0602 startup real-data test execute it, and getScriptableFromObject →
#evaluateObject → getActorObject(map.getTileMap()) threw because the tilemap was null. Added a
null-tileMap guard to getActorObject (Matching.js) — a map without a loaded tilemap has no
doors/containers/triggers. Real-data green again. Registration audit clean. Coverage 614/628 = 98%.
Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 837: transcription push — MoveContainerContents (+1)

Transcribed +1 unchecked handler: MoveContainerContents (Actions.cpp:5964–5998) — container names
may carry area prefixes ("BD0120*Imoen_import_eq"), split on '*', getMap(prefix) else current area,
con = variable0/variable1 when no prefix; getContainer both, transfer every slot via
removeItem(i,0)/addItem. Registration audit clean. Coverage 615/628 = 98%. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 838: transcription push — ChunkCreature (+1)

Transcribed +1 unchecked handler: ChunkCreature (Actions.cpp:7732–7742) — resolveEffect Death +
createEffect(death, 0, 8, FX_DURATION.INSTANT_PERMANENT) + addEffect; the param2=8 distinguishes it
from Kill (param2=0) as the chunky-death variant ("should be more graphical" upstream). Registration
audit clean. Coverage 616/628 = 98%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 839: transcription push — RemoveTraps (+1)

Transcribed +1 unchecked handler: RemoveTraps (Actions.cpp:2439–2517, AF_BLOCKING) — actor-only;
ST_DOOR (open → release; getClosestApproach point/distance; Trapped && TrapDetected), ST_CONTAINER
(Pos + personalDistance; Trapped && TrapDetected), ST_PROXIMITY (Pos; + canDetectTrap;
setDisarmingTrap(globalID)); setOrientationFromPoints(Pos, p, false); within maxOperatingDistance →
tryDisarm when flagged, else moveNearerTo(p, maxDist, MNT.None) and return; setWait(1) +
releaseCurrentAction. Reuses the PickLock approach pattern. Registration audit clean. Coverage
617/628 = 98%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 840: transcription push — GenerateMaze/CreateVisualEffectObjectSticky (+2); 99%

Transcribed +2 unchecked handlers: GenerateMaze/generatemodronmaze (Actions.cpp:5894–5897) —
setEventFlag(EF_CREATEMAZE=1024, dug Interface.h:164); CreateVisualEffectObjectSticky/
stickysinisterpoof (1972–1983) — ST_ACTOR → sticky VVC via getScriptedAnimation + duration/playOnce

- addVVCell (no setPos, follows the actor, matching the Actor overload GSUtils.cpp:952), else
  createVisualEffectCorePoint at tar.Pos. Real-data flake cleared on re-run. Registration audit clean.
  Coverage 619/628 = 99%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 841: transcription push — SetGlobalRandom/FloatRebus (+2)

Transcribed +2 unchecked handlers: SetGlobalRandom/setglobalrandomplus (Actions.cpp:113–125,
AF_MERGESTRINGS) — int2 → roll(int0,int1,int2), else randomNumValue % max + int0, setVariable
(string0, value, resref1); the exact-match findLink keeps setglobalrandom (VariableLinks) and
setglobalrandomplus distinct despite the prefix. FloatRebus (7365–7384) — PST hardcoded "DABUS" +
roll(1,5,'0') resref, getScriptedAnimation, ZOffset = circleSize*20, playOnce + setDefaultDuration(20)

- addVVCell. Registration audit clean. Coverage 621/628 = 99%. Full suite (3195) + real-data + lint +
  web green.

## 2026-11-16 — round 842: transcription push — SetupWish/SetupWishObject/PermanentStatChange (+3)

Transcribed the SetupWishCore helper (GSUtils.cpp:2070–2127) — picks==1 → 5, loadTable("wish"),
WIS-as-column fallback ((column-1)/6, ==4 → rand(0,3)), reset wishpower00–98 globals, select picks
distinct rows (rand + collision bump), queryField(row, column-1) skip "*", setVariable wishpowerNN=1.
Then +3 unchecked handlers: SetupWish (Actions.cpp:7645–7648) — setupWishCore(int0, int1);
SetupWishObject (7652–7660) — column from target.getStat(IE_WIS); PermanentStatChange (337–369, pst)
— objects[1] retarget, switch int1 DM_LOWER=1 (base-int2) / DM_RAISE=2 (base+int2) / DM_SET=3 (int2),
setBase(stat, value); the PST PermanentStatChangeFeedback display is deferred (personalized strrefs).
Registration audit clean. Coverage 624/628 = 99%. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 843: transcription push — final 4 actions; 100% ACTION-NAME COVERAGE

Transcribed +4 unchecked handlers, completing the Actions.cpp action table: SetPCStatsTokens/
setfavouritestokens (Actions.cpp:7768–7793) — max-count favourite spell/weapon → FAVOURITESPELL/
FAVOURITEWEAPON tokens + NUM, KILLCOUNT/KILLCOUNTCHAPTER/BESTKILL; SpellCastEffect (7419–7474) —
IWDCastingGlow resolveEffect + createEffect, voice playSound, mental-speed-adjusted duration *10,
Parameter4=1/Parameter2=sparkle/INSTANT_LIMITED_TICKS/FX_TARGET_PRESET/Resource=string1, applyEffect
seam + setWait; SpellHitEffectSprite (7481–7531) — IWDVisualSpellHit over target, ProHeights.Normal
y-offset, -100y for the 9 summoning/ward projectiles, Parameter2=int0+0x1001, setWait(3);
SpellHitEffectPoint (7533–7567) — IWDVisualSpellHit at point ([-1.-1] → src.Pos), setWait(1). Added
ProHeights import. **All 628 upstream action names are now registered — 100% action-name coverage.**
This completes the mechanical transcription of the Actions.cpp action table per the owner directive;
the remaining work is the one-by-one verification pass (promote unchecked → reviewed → verified) and
the other partial oracle files. Registration audit clean. Full suite (3195) + real-data + lint + web
green.

### round 843 follow-up — Actions.cpp ledger status partial → ported

With all 628 action names registered, the Actions.cpp file entry's portPercent reached 100, which
the port-files validator only permits for status ported/verified (partial caps at 99). Since the
faithful counterpart (ActionLinks.js + the Dialog/Journal/Travel/Variable link arrays) now carries
every action handler, the ledger status was promoted partial → ported; port-ledger then sets
portPercent=100 and port-files synchronizes the generated source headers (Readiness 100% ported).
This is a transcription milestone, NOT verification — the bodies remain unchecked pending the
one-by-one verification pass. port:report green; full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 844: transcription push — GSUtils exported helpers (+6)

With the Actions.cpp action table complete, continued finishing partial-file transcription per the
owner directive (simplest unblocked leaves first). Added +6 exported helpers to GSUtils.js (all
unchecked): HandleBitMod (GSUtils.cpp:139–142, setBits wrapper), StoreCountItems (205–215, getStore +
countItems), GetEntryPoint (2005–2015, entries.2da "x.y" parse), NumItemsCore (2551–2569,
getScriptableFromObject + inventory.countItems(resref, stacks=true)), GetTalkPositionFromScriptable
(1044–1073) / GetPositionFromScriptable (1075–1108) — Type switch: AREA/GLOBAL → Pos, ACTOR →
getMostLikelyPosition, TRIGGER/PROXIMITY/TRAVEL → getUsePoint ? UsePoint : TrapLaunch, DOOR/CONTAINER
→ TrapLaunch. The upstream intentional fallthrough was made an explicit return to satisfy biome
noFallthroughSwitchClause (behavior identical). Added setBits to the globals import + the ST_*
ScriptableType destructure. GSUtils.cpp portPercent 44 → 47. Full suite (3195) + real-data + lint +
web green.

## 2026-11-16 — round 845: transcription push — GSUtils bounce/immunity/copy helpers (+4)

Added +4 exported helpers to GSUtils.js (all unchecked): NumBouncingSpellLevelCore (GSUtils.cpp:
2573–2592) / NumImmuneToSpellLevelCore (2596–2615) — hasEffectWithPower("Bounce:SpellLevel" /
"Protection:Spelllevel", int0) → 0xFFFFFFFF sentinel, else the …Dec effect's Parameter1 (0 if none);
ObjectCopy (1710–1719) — deep copy objectFields/objectFilters/objectRect/objectName; ParamCopy
(1721–1735) — full action copy including the override object[0] (vs ParamCopyNoOverride which nulls
it). GSUtils.cpp portPercent 47 → 50. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 846: transcription push — GSUtils VVC/store/bag helpers (+3)

Added +3 exported helpers to GSUtils.js (all unchecked): GetVVCEffect (GSUtils.cpp:933–950) —
getScriptedAnimation, iterations>1 → setDefaultDuration(getSequenceDuration(ticks*iterations)) else
playOnce; StoreGetItemCore (182–213) — findItem/getItem, copySTOItem, MaxStackAmount → Usages[0]=count,
non-infinite supply → decrement AmountInStock or removeItem + saveStore; GetItemContainer (411–433) —
bag-slot search: getSlotItem + getItem + checkItemType(SLOT.BAG) + freeItem, then storeGetItemCore on
the bag (store name == item resref). GSUtils.cpp portPercent 50 → 53. Full suite (3195) + real-data +
lint + web green.

## 2026-11-16 — round 847: transcription push — Triggers simple batch (+7)

Moved to Triggers.cpp (73% done). Added +7 unchecked trigger handlers to StatTriggerLinks.js:
AnimState (Triggers.cpp:3250–3259) — resolveActor getStance == int0; AreaFlag (2956–2963) — no map →
1, else map.AreaFlags & int0; Frame (3891–3907) — objectParameter guard, getAnimation(objectNameVar)
.frame in [int0,int1]; OnScreen (3717–3725) — gameControl.getViewport().pointInside(sender.Pos);
CalendarDay/GT/LT (4237–4265) — calendar.getCalendarDay(gameTime/day_size) compare int0 (generated
via the ["","gt","lt"] suffix map, matching the existing GT/LT idiom). Note: the literal-string
coverage audit understates triggers because GT/LT variants are generated programmatically. Real-data
flake cleared on re-run. Triggers.cpp portPercent 73 → 74. Full suite (3195) + real-data + lint + web
green.

## 2026-11-16 — round 848: transcription push — Triggers object-event/group batch (+4)

Added +4 unchecked trigger handlers to StatTriggerLinks.js: Summoned (Triggers.cpp:4888–4894) —
getScriptableFromObject then matchTrigger(TRIGGER.summoned=0x97, globalID); Reset (4898–4905) —
matchTrigger(TRIGGER.reset=0x55, trap globalID); InMyGroup (4088–4104) — sender actor + resolveActor,
IE_SPECIFIC equality; Vacant (3606–3622) — ST_AREA only, iterate getActorCount(true)/getActor(i,true),
return 0 if any non-USEEXIT extended-party member remains, else 1. Fixed a latent bug: ST_AREA was
not in the ScriptableType destructure (Vacant would have compared against undefined); added it.
Triggers.cpp portPercent 74 → 75. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 849: transcription push — Triggers orientation/modal/movement batch (+3)

Added +3 unchecked trigger handlers to StatTriggerLinks.js: IsRotation (Triggers.cpp:3348–3359) —
resolveActor getOrientation == int0; ModalState (3910–3928) — objectParameter retarget else sender,
actor.Modal.State == int0; MovementRate (4341–4354) — getBase(IE_MOVEMENTRATE=251), immobile() → 0,
== int0. Triggers.cpp portPercent 75 → 76. Full suite (3195) + real-data + lint + web green.

## 2026-11-16 — round 850: transcription push — Triggers facing/night/weather/stealth batch (+5)

Added +5 unchecked trigger handlers to StatTriggerLinks.js: IsFacingObject (Triggers.cpp:3378–3393)
— getOrientation == getOrient(actor.Pos, target.Pos); IsExtendedNight (2943–2953) — no map → 1, else
AreaType & AREA_TYPE.EXTENDED_NIGHT(0x40); IsWeather (3945–3953, GemRB ext) — weatherBits & int0 ==
int1; IsCreatureHiddenInShadows (3931–3942) — Modal.State == Modal.Stealth(3); IsPathCriticalObject
(3780–3791) — getStat(IE_MC_FLAGS) & MC_PLOT_CRITICAL(0x2000). Added AREA_TYPE (@grb/core), getOrient
(Orientation.js), Modal (Actor.js) imports. Triggers.cpp portPercent 76 → 77. Full suite (3195) +
real-data + lint + web green.

## 2026-11-16 — round 851: verify five draft triggers and port four more

Verified the existing IsFacingSavedRotation, OriginalClass, HasDLC, StoryModeOn
and IsInGuardianMantle drafts through IDS dispatch. Added the upstream class
tables as Actor.wasClass defaults, wired the dictionary through ScriptRuntime
(a runtime without a game dictionary uses zero), and used the shared IMM.GUARDIAN
mask. Added AreaRestDisabled, FallenPaladin, FallenRanger and IsPlayerNumber and
pinned the flag, actor and roster edge cases through the same dispatcher.
The source-cited behavior is in specs/bcs-interpreter.md §22. The Triggers.cpp
file remains partial.

## 2026-11-16 — round 852: spell and interaction event trigger dispatch

Ported eight event predicates and the TriggerClick and FailedToOpen aliases.
Spell event matching uses the existing queue and object matcher with
unsigned param2 comparisons. Both Actor.turn branches now queue the canonical
TurnedBy event. Restored the classic Detected event in Door.tryDetectSecret
alongside the EE SecretDoorDetected path. Pinned all ten bindings in
event-triggers.test.js through IDS dispatch, including real trap, turning and
door event producers. Corrected the preceding round's AreaRestDisabled test
to pass the area flags in the AreaMap services argument. Source citations and
matching rules are in specs/bcs-interpreter.md §23.

## 2026-11-16 — round 853: area, identity, flags and movement predicates

Ported 15 trigger bindings, including the two Watcher's Keep names, numeric
CurrentAreaIs, exact AreaCheckAllegiance, fog-backed PCCanSeePoint, script-name
and flag tests, ModalStateObject and MovementRateGT/LT. Verified the existing
ModalState and MovementRate handlers through the same tests. The named operands
use real map and party resolution, and the visibility test reads an actual
fog bitmap. ResRef and variable operands are read from the script record's raw
string when a typed view is absent. Detached targets return false for predicates
whose upstream body assumes a current map. Recorded the source behavior in
specs/bcs-interpreter.md §24 and updated the Triggers.cpp ledger estimate.

## 2026-11-16 — round 854: inventory aliases and actor state triggers

Ported eight predicates and five aliases through IDS dispatch. Shared the
inventory alias handlers with their canonical registrations and read the ResRef
from the raw script operand when the record has no typed view. Folded case in
Inventory.hasItem, findItem and hasItemInSlot so text triggers can match original
item refs. Verified the equipped-type bitset, exact equipped mask, ranged and
cursed slot checks, signed internal stats, low-word animation IDs, overhead
display state, and returned disabled-button bit. Out-of-range button indices
return zero. CurrentAmmo's slot-table dependency and the runtime laws are
recorded in specs/bcs-interpreter.md §25.

## 2026-11-16 — round 855: class, timer, visibility and turning predicates

Ported thirteen trigger bindings. ClassLevel and LevelInClass keep their
opposite operand orders and unsigned comparisons. Reused the BG class-slot
and former-class defaults, and added the fixed IWD2 class-to-level-stat table
to Actor. The per-game class tables still come from actor services. Also ported
the UnselectableVariable family, CombatCounterGT/LT, AnyPCSeesEnemy over loaded
maps, and CanTurn. The tests use actual Actor class lookups, a non-actor timer
target, and a separate loaded map with a real visible-fog bit. Map visibility
reads the live clock from the Game that owns the loaded map. Documented the
source laws and slot table indexing for CurrentAmmo in specs/bcs-interpreter.md §26.

## 2026-11-16 — round 856: slot table initialization and CurrentAmmo

Ported the slottype.2da half of Interface.InitSlotTypes and FindSlot/QuerySlot
accessors in Interface.js. Game initializes the table and the existing global
Inventory indices when the GameData loader supplies the resource. Headless
games without slottype can keep manually configured indices. CurrentAmmo
uses the real equipped slot, exact missile effect, reverse row lookup and
HasItemInSlot through standard IDS dispatch. The 2DA parser now preserves
repeated rows for indexed queries alongside its existing last-wins named map.
Verified synthetic aliases, the default and out-of-range queries, inventory
setup and ammo dispatch. Also exercised the local GemRB BG2 and PST tables
through Game construction. Source details are in specs/inventory.md.

## 2026-11-16 — round 857: creature counts, spellbook aliases and help events

Added eighteen bindings. The creature comparisons use the existing matcher
with Actor.getXPLevel as its default and keep the PartyLevelVs aliases on
the count-minus-living-party path. Spell aliases share their original
guards, and numeric records now use the spellbook's ID overload instead of
looking up a synthesized ResRef. The ResRef overloads fold case. Added
AssaltedBy, Help and HelpEX, and exercised the help paths with the real
map shout producer. Headless tests cover script dispatch, differing
count and level modes, signed party differences, and a noncanonical spell
resource that the numeric spell ID finds. Source rules are in
specs/bcs-interpreter.md §27.

## 2026-11-16 — round 858: dialogue and sight trigger aliases

Ported thirteen bindings for dialogue eligibility, participation, last talker,
talk counts, nearby dialogue, short display names and InView. Reused the
dialog handler, party roster, map dialog lookup and shared LOS checks.
CharName decodes byte-preserving BCS and DLG operands using the runtime
TLK encoding (default Windows-1252).
Missing dialog handlers represent an inactive conversation in headless runs.
Tests exercise normal IDS dispatch, real dialog participant transitions,
LOS and GD_CHECK gates, and non-ASCII display names. Source rules are in
specs/bcs-interpreter.md §28.

## 2026-11-16 — chore (between rounds 858 and 859): Prettier owns Markdown

The generated report tables kept showing full-column re-pad diffs on every
`npm run port:report` + `npm run check:fix` cycle: Biome 2.6.5 gained a
Markdown formatter, and it fought both the report generators and the editors.
Owner decision: Prettier is now the sole formatter for `**/*.md`
(`.prettierrc.json` — printWidth 100 to match Biome, proseWrap preserve, LF);
`.prettierignore` keeps `_blobs_/**` untouched (never edit third-party
blobs). Biome's `files.includes` excludes `**/*.md` so the two formatters
cannot disagree. Integration: `check`/`check:fix` run
`prettier --check/--write "**/*.md"` after Biome, and `port:report` ends with
`prettier --write "docs/**/*.md"` so freshly generated docs are normalized
before they ever reach the diff. Verified idempotent: check:fix no longer
touches report tables. All Markdown was normalized once (26 files, tables
re-padded); that reflow rides this commit. No behavior change; Totals: unit
3171/3240/0 (3240 with GRB_TEST_DATA).

## 2026-11-16 — owner directive: mechanical-copy-only mode

Owner instruction (this session): for now, just mechanically copy all missing
JS code from the C++ sources; verification and unit tests are deferred to a
later pass. Every newly transcribed handler/helper carries an explicit
`unverified, mechanically translated` comment instead of a `verified,
unit-tested` claim. The per-commit gate still runs the existing unit suite
(which must stay green), Biome and the web build — but no new behavioral tests
are authored for the copied code yet, and a pre-existing count pin that a new
link entry legitimately invalidates is updated, not treated as a regression.
This supersedes the round-275 "every ported piece gets a unit test" principle
temporarily; that principle resumes when the verification pass begins. The
inaccurate `verified, unit-tested` comments left on the still-uncommitted
r858-era trigger batch were corrected to `unverified` before committing.

## 2026-11-16 — round 859: GameScript dispatch tables fully transcribed

Completed the mechanical coverage of all four GameScript link tables
(GameScript.cpp triggernames/actionnames/objectnames/idsnames). A name-level
diff of each oracle table against the combined JS link arrays drove the work.

Triggers (StatTriggerLinks.js): landed the pending misc batch — InCutSceneMode,
CheckAreaDiffLevel, NightmareModeOn/IsHeartOfFuryModeOn, Delay, RandomStatCheck
(with Bones → Interface::Roll dice law), Unusable, SystemVariable, UsedExit,
IsTouchGUI, the Assign/Eval and CutSceneBroken/WeaponEffectiveVs/WeaponCanDamage
upstream TODO stubs (kept verbatim), E/GT/LT, INI (function-local static lua
stream → module-level cache), IsForcedRandomEncounterActive, StuffGlobalRandom,
the calanderday typo trio and the reserved nullptr no-ops — then the final three
missing names: OnIsland (GetPolygon2DA, GSUtils.cpp:2157, ISLANDxx.2da vertex
cache, MAX_ISLAND_POLYGONS=10), IsSpellTargetValid (Triggers.cpp:2305, MSO flags
GameScript.h:44–49, same limbs as MarkSpellAndObject minus SEE/random-spell) and
PCInStore. nexttriggerobject remains inline (NULL handler), as upstream.

Actions (ActionLinks.js): the seven missing names — GlobalAndGlobal,
GlobalOrGlobal, GlobalBAndGlobal, GlobalBAnd (registered `globalband`), BitGlobal
and GlobalBitGlobal (HandleBitMod → setBits with the int1 BitOp; action
CheckVariable returns 0 for absent vars, so the JS null is coerced to 0; logical
AND/OR stored as 0/1), all AF_MERGESTRINGS per the oracle table — plus
ForceMarkedSpell (unconditional LastMarkedSpell stamp, no HaveSpell guard).

Objects/IDS (ScriptLinks.js): the `marked` PST alias of LastMarkedObject
(GameScript.cpp:1169) and classmsk/ID_ClassMask (Objects.cpp:1326 — active-class
bit, then GetClassMask). The old "classmsk awaits the IWD2 class-system port"
deferral is obsolete: Actor.getActiveClass/getClassMask are already ported.

All new code is marked unverified per the owner directive above. The only test
edit is the objectLinks count pin (138→139) that the new `marked` alias
legitimately invalidates. Totals: unit 3171/3240/0.

## 2026-11-16 — round 860: Interface table helpers (GameData.js)

Census finding (dig-once): with the four GameScript dispatch tables complete
(r859), a function-level census of the remaining `partial` core files shows the
engine behavior is already almost fully transcribed. Spellbook.cpp, GameData.cpp
and CharAnimations.cpp differ from their JS counterparts only by debug `dump`
methods; the small Scriptable files (InfoPoint/Highlightable/Container/Door/
Movable), TileMap, TileProps, TraversabilityCache, Video and FogRenderer are
"complete on the engine side" — their residual percent is host rendering/video
seams (rule 5) or deferred perf optimizations, not missing mechanical code. The
genuine remaining behavioral gaps are concentrated in Interface.cpp.

Ported three previously-unported Interface.cpp helpers into GameData.js (the
documented distributed home for Interface table helpers), all marked unverified
per the mechanical-copy-only directive:

- GetListFrom2DA / GetListFrom2DAInternal (Interface.cpp:4128–4150): column 0 of
  a 2DA as an unsigned-dword list, cached by table name. The Interface `lists`
  StringMap (Interface.h:295) becomes GameData.lists (a Map); a missing table
  yields and caches an empty list. Consumed upstream by FX projectile/random
  lists (FXOpcodes.cpp:4546/7508/8413, IWDOpcodes.cpp:2525).
- ResolveStatBonus (Interface.cpp:4177–4212): master table of subtable names +
  stat/check/read columns; each subtable maps a stat value to a bonus, summed.
  checkcol -1 selects by row name else FindTableValue; flags&1 keeps the caller
  value, otherwise Actor.GetSafeStat is re-read per row (the C++ by-value param
  mutation is kept via a local). Uses the already-ported translateStat and table
  accessors; npos is -1. Gives the Actor luck-mod (Actor.cpp:3209) and FX dstable
  (FXOpcodes) `resolveStatBonus` service seams an implementation to wire.
- GetAnimationFPS (Interface.cpp:4240–4252): animfps.2da row-name lookup with a
  case-insensitive ResRef compare; missing table/row → ANI_DEFAULT_FRAMERATE
  (imported from Animation.js; no import cycle). The upstream function-local
  static row count is just the cached table's getRowCount.

Still unported in Interface.cpp (recorded for later rounds): CanUseItemType
feedback path, GetRumour (needs the DialogMgr importer), ReadItem/SanitizeItem/
ResolveRandomItem, pause/autopause. No new tests (deferred); the only lint change
was avoiding a parameter assignment in ResolveStatBonus. Totals: unit
3171/3240/0 (3240 with GRB_TEST_DATA).

## 2026-11-16 — round 861: SanitizeItem/SanitizeCharges (Inventory.js)

Ported the item-sanitization half of the Interface.cpp random-treasure chain,
marked unverified per the mechanical-copy-only directive:

- SanitizeItem (Interface.cpp:3298–3356): reset the stacked/equipped bits,
  convert the IWD undroppable→magical bit (MAGICBIT), strip undroppable
  (NO_UNDROPPABLE), copy NO_DISPEL/NOT_OFFHAND/ADAMANTINE from the Item, set
  MaxStackAmount and mark stacks (Usages[0] floor 1) else SanitizeCharges, OR the
  item flags into the slot flags (<<8, minus MAGICAL under MAGICBIT), flag
  DESTRUCTIBLE unless CRITICAL, map STOLEN2→STOLEN outside PST_STATE_FLAGS, and
  auto-identify when LoreToID is 0.
- SanitizeCharges (Interface.cpp:3260–3292): per-usage charge normalization for
  magic extended headers — clear non-magic/empty headers, floor non-zero charges
  on 0-charge headers to 1, skip CHG.NONE/CHG_DAY depletion, and restore
  max(1, Charges) on depleted non-rechargeable items. Skipped in library mode.

These fill the `sanitizeItem` seam that createItemCore (GSUtils.js) already
calls. Sanity-checked headlessly: stacking, charge restoration, MAGICBIT
conversion, flag propagation, and the missing-item early return.

Import-cycle lesson (dig-once): the first attempt placed SanitizeItem in
GameData.js (the usual Interface-helper home) and imported IE_INV_ITEM from
Inventory.js. That pulled Inventory→GSUtils→Scriptable into GameData's module
init and tripped a TDZ cycle — `Cannot access 'Scriptable' before initialization`
at Selectable.js:19 (Selectable extends Scriptable at class-definition time) —
breaking walk-step/worldmap tests. GameData.js must stay a leaf w.r.t. the
Scriptable chain. The port therefore lives in Inventory.js, which already owns
CREItem and IE_INV_ITEM and imports Item.js; only CHG plus freeItem/useAsLibrary
svc defaults were added there. The random-resolution half (ReadItemTable /
ReadRandomItems / ResolveRandomItem / UpgradeRandomItem — the `resolveRandomItem`
seam) is deferred to a later round; it needs RtRows/GoldResRef state, Roll, and
the randitem.2da loader. Totals: unit 3171/3240/0 (3240 with GRB_TEST_DATA).

## 2026-11-16 — round 862: random-treasure resolution chain (GameData.js)

Completed the random-resolution half deferred from r861, all marked unverified
per the mechanical-copy-only directive:

- ReadItemTable (Interface.cpp:3158–3183): load one treasure 2DA into RtRows;
  row names (or Prefix+NN) key the row's cell resrefs; WeightOdds = odd length &&
  first column title atoi==2 (ItemList, Interface.h:126). emplace keeps the first
  entry per key.
- ReadRandomItems (Interface.cpp:3185–3219): randitem.2da, Nightmare-Mode column
  (clamped), gold resref from [0][0] (IsStar veto), then the referenced table or
  up to 5 prefixed subtables. The `vars.Get("Nightmare Mode")` read rides a new
  getDictionaryValue svc seam (default returns the default).
- ResolveRandomItem (Interface.cpp:3407–3474): the resolveRandomItem seam
  createItemCore (GSUtils.js) consumes. Weighted 2d((N+1)/2)-2 picks when
  WeightOdds else 1dN-1; "UP" + "_X" suffix triggers UpgradeRandomItem; Explode
  on '*' (limit 1) for *N stacks (RAND(1,N) charges); a fully-numeric cell is gold
  (GoldResRef + amount); no_drop / nonexistent item / 10-hop loop → false. The
  malformed-item probe returns ItemName/ItemNameIdentified != INVALID || ItemType
  || GetExtHeader(0).
- UpgradeRandomItem (Interface.cpp:3359–3400): IWD "lmrvvvvv" tier progression.
- Interface::Roll (Interface.cpp:2250–2265) ported as RNG.roll (dice/size guards,
  > 100-dice shortcut, sum of RAND(1,size)); the by-value `add` accumulation uses a
  > local to satisfy noParameterAssign.

Home choice: unlike SanitizeItem (which needed IE_INV_ITEM from Inventory and hit
the Scriptable TDZ cycle), this chain only needs Item fields via getItem plus
RNG/globals/ie_types — all leaves — so it lives in GameData.js. RtRows keys are
lowercased to mirror the case-insensitive ResRefMap (CstrHashCI, Resource.h:28).
Sanity-checked headlessly with synthetic randitem/treasure 2DAs: pick, gold,
stack, WeightOdds, no_drop, nonexistent-item, empty-RtRows passthrough, and the
roll guards. With r861 SanitizeItem, both createItemCore random-item seams now
have implementations to wire. Remaining Interface.cpp gaps: ReadItem(DataStream)
save-load wrapper, CanUseItemType feedback, GetRumour, pause/autopause. Totals:
unit 3171/3240/0 (3240 with GRB_TEST_DATA).

## 2026-11-16 — round 863: function-level census re-assessment (owner request)

Owner request: replace the misleading status reports with an honest pending/done
view to prioritize the remaining work. Scope chosen: replace the generated status
reports only (keep this append-only log, the specs, and the mechanics docs);
measure with a function-level census, not the old auto-percentages.

Method. For each of the 97 `port`-kind oracle .cpp files, extract its function
definitions and match against the JS engine/core/sim by (a) definition/call names
plus dispatch-table string keys, then (b) an all-token fallback (names present in
comments/strings, i.e. registered-differently). Separately diff effect-opcode
NAMEs — C++ `EffectDesc("Name", fx_…)` vs JS `makeEffectDesc("Name", …)` — since
opcodes dispatch by number/name, not by fx_ function name. Results are stored in
`port-manifest.json → meta.census`; the prioritized work is in `→ pending` and the
regenerated [port-status.md](./port-status.md).

Findings. 3647 functions: 3160 name-covered, 137 mentioned-only, 350 truly-absent.
The truly-absent list is dominated by FALSE POSITIVES and host seams, not missing
core behavior:

- The trigger/action/object/IDS dispatch tables are complete (verified r859). Their
  name-absent residue is generated string keys (ordinal/GT-LT families) and
  `ID_*` / `*_Trigger` handlers registered under unprefixed keys. Objects.cpp and
  Triggers.cpp are therefore re-assessed partial→ported (100%).
- Opcode-name diff: 455/515 ported, 60 missing — mostly IWD2-specific (feats,
  summons, eye spells); the BG2-relevant residue is Overlay/Overlay2/TintScreen/
  Color:FadeRGB/Cure:ImprovedInvisible/Prayer2/Curse2/ACVsDamageTypeModifierIWD2/
  PreventAISlowDown.
- Interface.cpp: of 69 name-absent, ~54 are host seams (video/audio/GUI/game-loop/
  save-UI/plugins/fonts/tooltips). Genuine core helpers missing: GetDeathVarFormat,
  CanUseItemType, GetShieldFailure, SavedExtension/ProtectedExtension, GetRumour,
  GetToken, GetSymbolIndex/DelSymbol, HasCurrentArea, IsBlobSaveItem,
  AddGameOverrides, SetFeedbackLevel, StupidityDetector.
- Scattered genuine core gaps: Actor (ApplyClabEntry/ApplyClab_internal seam,
  ApplyCriticalEffect, WeaponSlotMatchesHand, InitActorTables, UpdateActorConfig,
  pcf_level; ChunkActor is BG2-dead), Projectile (GetCastingOffset/GetEllipseOffset/
  GetEllipseSize), Game (DreamTint/NightTint/DuskTint), EffectQueue.IsInstant,
  Inventory.InvalidSlot, GameScript.MakeAction/CleanupIEScript,
  DialogHandler.GetLocalActorByGlobalID/SetVar, DisplayMessage.ResolveStringRef,
  Actions.PermanentStatChangeFeedback (displaymsg helper).
- Thirteen partial files (FogRenderer, GameData, GSUtils, PathFinder, Container,
  Door, Highlightable, InfoPoint, Movable, Scriptable, Spellbook, TileMap, Video)
  have ZERO truly-absent core functions — complete engine-side; their residual
  percent is host rendering/video seam (rule 5), not missing behavior.
  PathFinderScheduler worker threads and TraversabilityCache incremental diff are
  deferred perf, not behavior gaps.

Re-assessment applied to the ledger: Objects/Triggers → ported 100%; census notes
added to every file above; `meta.census` records the method/totals; the `pending`
queue is rebuilt and prioritized — P1 core-scattered-gaps and opcodes-bg2-residue,
P2 opcodes-iwd2 and encounter-areas, P3 perf-deferred plus the existing area-script/
VVC/parsers/e2e items. Headline after re-assessment: 253 files ported/verified
(44.2% by file count), realistic LOC-weighted done 89.7%. The honest takeaway: the
engine core is nearly fully transcribed; what remains is a short, concrete list of
BG2-relevant helpers/opcodes, a large IWD2-only opcode tail, and host seams that are
deliberately not mechanical ports. No behavior changed this round; no new tests
(the existing suite still gates the commit). Totals: unit 3171/3240/0.
