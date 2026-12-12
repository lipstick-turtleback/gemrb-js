# Decision log archive · 2026-11-21 inventory and actor rules

## 2026-11-21 — CRE import fills the actor's own inventory; seam cleanup

- CREImporter no longer replaces the actor's inventory. ReadInventory (CREImporter.cpp:1088–1145)
  now sizes the Actor's own constructor-made creature inventory (Actor.cpp:267–270) to 38+1 slots.
  The actor is built with the same import services, so behaviour is unchanged.
- With every actor owning an inventory, the `actor.inventory ?? services.inventory` fallbacks are
  removed. They were in Actor (7 sites), Game.checkExpiry, StatTriggerLinks.invOf,
  GSUtils.numItemsCore, ActionLinks and the FXOpcodes handlers.
- The constructor's injected `services.inventory` remains the only headless-test stand-in.
- The gsutils-cores case that pinned the removed fallback is dropped.
- `Video/Pixels.js` was reformatted, formatter only, so `npm run check` has no errors.

## 2026-11-21 — Actor::Panic ported; PanicMode values fixed

- `Actor.panic` was an unset `services.panic` hook, so morale breaks, turn undead and the panic
  action did nothing. It is now Actor::Panic (Actor.cpp:4040–4090):
  - the already-panicked guard (action ids 184/85/124/29);
  - party deselect;
  - MoraleBerserk+mode-1 feedback and the Panic verbal;
  - RunAway degrading to RandomWalk without an actor attacker;
  - RunAwayFromNoInterrupt (RunAwayFrom under IWD_MAP_DIMENSIONS), RandomWalk or Berserk;
  - STATE_PANIC, or IE_CHECKFORBERSERK=3 for Berserk;
  - ReleaseCurrentAction + AddActionInFront.
- Actors now get the global GenerateAction/GenerateActionDirect from the script compiler.
- Added `PanicMode` (Actor.h:93–98: None, Berserk, RunAway, RandomWalk). Turn's two calls passed
  `1 /* RunAway */`, which is Berserk upstream. They now pass `PanicMode.RunAway` (Actor.cpp:5422,
  5451).
- Demo check on AR0703: panicking an NPC from a PC queues action 184 and sets STATE_PANIC.

## 2026-11-21 — ResetCommentTime from Rest/WalkTo; real CFGCache.boredTimeout

- `Actor.rest` and `Actor.walkTo` called an unset `services.resetCommentTime` hook. They now call
  the ported ResetCommentTime (Actor.cpp:11359–11368, called from Rest :9878 and WalkTo :8321).
- ResetCommentTime read `services.boredTimeout ?? 0`, so it always took the "no timeout" branch and
  zeroed party boredom. It now reads the ported `CFGCache.boredTimeout` (default 3000, "Bored
  Timeout" in UpdateActorConfig, :98, 1583).
- Tests now set CFGCache explicitly.

## 2026-11-21 — Actors use the engine DisplayMessage; backstab feedback; token writes

- Actors had a three-method `displaymsg` facade, so GetStringReference, DisplayConstantString and
  DisplayConstantStringValue were unset hooks. Boot now gives actors the engine's DisplayMessage
  (the one the script runtime already uses), and the facade is removed.
- Backstab/sneak-attack feedback (Actor.cpp:9764, 9784–9813) now goes through it. That includes
  ieStrRef::TOB_SEPTUPLE for ×7 and up, which was an unset `tobSeptuple` hook.
- The multiplier line passed a TLK strref number to a text sink. It now uses
  `displayStringNameRef`, the ieStrRef overload of DisplayStringName (DisplayMessage.cpp:343–348,
  364–367), with STRING_FLAGS::SOUND.
- `DisplayMessage.displayStringName` gains the GUIColors overload (:369–372). Callers passed
  GUIColors values, which the facade had hidden; through the real object they threw on
  `color.packed`.
- The damage feedback tokens and LEVELDIF went through an unset `setTokenAsString` hook. They now
  write the token dictionary directly, like SetTokenAsString (Interface.h:747–750).
- Demo check on AR0703: BackstabDouble resolves to TLK 16471 through strings.2da.
- The ledger JSON files are reformatted, with data unchanged, so `npm run check` has no errors.

## 2026-11-21 — Turn Undead sees and judges alignment; touch rolls; SeeAnyOne range

- `Actor.turn` began with `if (!services.canSee?.(…)) return`. That hook was never set, so Turn
  Undead and the paladin/evil-cleric branch never did anything.
- It now calls the ported GSUtils `canSee` (CanSee, Actor.cpp:5399) and StatTriggerLinks
  `idAlignment(cleric, AL_EVIL)` (GameScript::ID_Alignment, :5404). The alignment check was an unset
  `idAlignment`/`alEvil` hook pair.
- Demo check on AR0703: the party cleric at turn level 20 records TurnedBy on an undead and destroys
  a level-1 one.
- The touch roll (Actor.cpp:11890) now uses `this.isReverseToHit()` instead of an unset hook.
  Without the hook it always took the non-reversed branch.
- SeeAnyOne's seen-by check (:7560, :8320) now calls Core `withinRange` instead of an unset hook.
- Tests: the TurnedBy test's map now supplies line of sight and the cleric has a real evil
  alignment, instead of `canSee`/`idAlignment` stubs. A new test pins "no line of sight, no
  turning".

## 2026-11-21 — InvalidSpellTarget, one GetSpellDistance, HasSource case, CreateDerivedStats bonus spells

- `Actor.invalidSpellTarget(spellnum, caster, range)` (Actor.cpp:11262–11278) got the spell from an
  unset `resolveSpellName` hook and the range from an unset `getSpellDistance` hook. The spell was
  always "" and the distance always 0, so any ranged check failed. It now uses Spell.js
  `resolveSpellNameFromNumber` (GSUtils.cpp:167–177) and `getSpellDistance`.
- GetSpellDistance (GSUtils.cpp:2019–2046) was implemented twice, in Spell.js and ActionLinks.js.
  - Spell.js keeps the single implementation and gains upstream's "Spell couldn't be found" error
    log.
  - The ActionLinks export is now a delegate that turns the runtime's point or null into a Point.
- `EffectQueue.hasSource` compared SourceRef with `!==`. Upstream ResRef != is case-insensitive
  (EffectQueue.cpp:2108–2118, ie_types.h:104).
- `createDerivedStats` called `services.addBonusSpells`. That is unset; the default lives on
  `svc()`, which RefreshEffects already uses. So AddBonusSpells (Actor.cpp:6209) never ran there.

## 2026-11-21 — Gold feedback and tracking feedback through DisplayMessage

- `Game.addGold` raised an unset `goldFeedback` hook. It now shows HCStrings.GotGold or LostGold in
  GUIColors.GOLD through displaymsg (Game.cpp:1414–1427), with the clamped delta.
- `Map.displayTrackString` (Map.cpp:3406–3431) used unset `displayConstantStringName`, `setToken`
  and `displayStringName` hooks. It now:
  - shows TrackingFailed or Tracking in LIGHTGREY;
  - writes `<CREATURE>` into the token dictionary;
  - shows the raw tracking strref through DisplayStringName(ieStrRef).
- Boot hands maps the token dictionary and getString.
- Skipped: `Map.getItemByDialog` is PST-only (Morte's head, dmhead/mertwyn) and stays a stub.

## 2026-11-21 — ExecuteScript calls OverrideActions/IdleActions on the actor

- `Scriptable.executeScript` reached `act->OverrideActions()` and `act->IdleActions(...)`
  (Scriptable.cpp:340, 367) through `services` hooks.
  - `idleActions` was never provided, so Actor::IdleActions did not run. That covers the
    combat/cutscene comment-timer resets, existence sounds and the idle head-turn stance.
  - `overrideActions` only worked because the Actor constructor wrote it into the shared services
    object.
- Both are now direct method calls on the actor, and the constructor no longer writes into the
  services object.
- `panicMode` is declared as in Actor.h:511. Upstream never assigns it, so IdleActions' panic guard
  always passes.
- The script-tick test now overrides the instance methods instead of passing services.

## 2026-11-21 — Autopause, GetRandomEnemySeen, ActorSpottedByPlayer

- Autopause was fully inert:
  - actors had `autopause: () => {}`;
  - their flag constants (`autopauseDead` …) were unset;
  - the script runtime and maps had no hook.
- Ported Interface::Autopause (Interface.cpp:4076–4101) once in boot and gave it to actors, the
  script runtime and maps:
  - it checks the "Auto Pause State" bit and calls SetPause(On, PF_QUIET);
  - it shows ApUnusable+flag in red;
  - with "Auto Pause Center" it centres on the target and selects it.
- The AUTOPAUSE enum (Interface.h:170–182) now lives in Interface.js. Callers pass AUTOPAUSE.X
  instead of service constants.
- Demo check: "Auto-Paused: Enemy Sighted" appears only with the ENEMY bit set.
- Map.getRandomEnemySeen (Map.cpp:417–438) used an unset `getGroup` hook, so every origin counted as
  neutral and it returned null. That made the Static Charge opcode always dissipate. It now uses
  GSUtils `getGroup` (GSUtils.cpp:1920–1929) and the engine `RAND` instead of Math.random.
- Map.generateQueues called an unset `actorSpottedByPlayer` hook. It now calls the ported
  Map.actorSpottedByPlayer (Map.cpp:1684–1698, the bestiary).

## 2026-11-21 — Actor constants and InitActorTables tables that were unset services

A live check found 84 values that Actor reads from `this.services` that were undefined in the real
game. Fixed in this pass:

- **Upstream constants, now module constants.**
  - DR_IMMUNE already existed, but a local `services.drImmune ?? -1` shadowed it, so the immunity
    branches never matched.
  - WEAPON_BYPASS (Actor.h:254), FX_TARGET.PRESET, and IE.SEX_SUMMON/EA_CONTROLLED. Because of
    the last two, a controlled summon's kills never granted XP (Actor.cpp:5596).
  - Turn's ControlCreature/ControlUndead2 effect refs (:233, 238). They were undefined, so an evil
    cleric's turn would create an Effect with `Opcode: undefined`.
- **core->Time.** round_sec, round_size, hour_size and day_size now come from the game's TimeStruct
  (BG2 table when headless).
  - Corpses had `removalTime = now + 0` instead of a day (:5913).
  - The fatigue clock assumed a 300-tick hour instead of 4500 (:3185).
- **The clskills.2da/clswpbon.2da pass of InitActorTables** (:1676–1768) is ported as
  `loadClassSkills`: isclass, TURNLEVEL, BOOKTYPE, CASTING/SPLTYPE (3ed only) and ZERO_SKILL_THAC0.
  - CreateDerivedStatsBG's turn-undead level (:10485–10495) was 0 for every class. The demo cleric
    at level 7 now gets 7.
  - The non-proficiency penalty was 0 (:6877).
  - The monk AC check indexed isclass[10], which is ISSORCERER; ISMONK is 7.
- **Other tables.**
  - `xpCap` from initActorTables is now handed to actors.
  - ReadModalStates (:1634–1652) loads modal.2da: BARDSONG, FINDTRAP, SNEAK and TURN with their AoE
    flags. Bard song previously had no spell.
  - lvlmodwm.2da wild-magic modifiers (:2134–2148), as written upstream, including reading the
    default value past the last row.
- **Remaining unset reads** are IWD2/PST/HOW-only (feats, booksiwd2, csound, PST strings, dmginfo
  detail feedback), audio, or have exact upstream defaults inline.
