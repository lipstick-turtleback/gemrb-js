# Decision log — 2026-11-21, action and effect rules

## 2026-11-21 — Fatigue, weapon-slot and portrait-icon constants

- UpdateFatigue passed an unset `statConFatigue` as the hpconbon column. GetConstitutionBonus then
  returned undefined, and the `>=` compare zeroed IE_FATIGUE on every check. It now uses
  STAT_CON_FATIGUE 4 (Interface.h:208; Actor.cpp:3194–3205).
- The weapon test passed `slotWeapon ?? 1` (SLOT_HELM) to CheckItemType. It now passes
  SLOT_WEAPON 256 (Inventory.h:48).
- The quiver check compared with an unset `slotEffectMissile`. It now uses SLOT_EFFECT_MISSILE 5
  (Interface.h:225).
- Portrait icons PI::DRUNK, PI::FATIGUE and PI::PROJIMAGE (opcode_params.h:210+) came from unset
  services and so were never shown.

## 2026-11-21 — Action bar rows, DefaultButtons and the static CFGCache fields

- InitButtons read unset `guibTDefaults`/`otherGUIButtons`, so every PC's QSlots stayed at the
  uninitialized 0xff marker.
- Now ported:
  - The qslots.2da/qslot2.2da pass of InitActorTables (Actor.cpp:1837–1864), as
    `loadActionButtonTables`.
  - The static `DefaultButtons` row (:166–168).
  - `GUIBT_COUNT = MAX_QSLOTS + 3`; the old code used `services.guibTCount ?? 32`.
- Demo check on AR0703, against qslots.2da: the fighter gets weapons 1–4 + Defend, the mage quick
  spells + Cast, and the cleric Turn + quick spells.
- `setFistStat` and `setDefaultActions` wrote into the memoised per-instance `svc()` object. They now
  write GemRB's static CFGCache (`fistStat` default IE_CLASS, `qSlotTranslation`, Actor.cpp:110–114)
  and the static DefaultButtons.
- SetupFist's `getBase(svc().fistStat)` used to read `BaseStats[undefined]`.
- Tests are rewritten for the static model and restore the shared state afterwards.

## 2026-11-21 — FX handler context: cutscene mode, spell-ability die, monk level

- `buildFxOpcodes` fills its `ctx` with fallbacks, and boot's `fxctx` never overrode three of them,
  so the live game ran on constants:
  - `inCutSceneMode: () => false`. The six upstream `core->InCutSceneMode()` checks (FXOpcodes.cpp:1499,
    2402, 4097, 5324, 6083, 6727) never fired. They include MovementRateModifier's cutscene no-op and
    the kill opcode's no-XP-in-cutscenes rule. Now `gameControl.inCutSceneMode()`.
  - `getSpellAbilityDie: () => 6`. Now `gamedata->GetSpellAbilityDie` (:1532, 2347, 2369).
  - `getMonkLevel: () => 0`. Diamond Soul now reads `target->GetMonkLevel()` (:5177).
- Checked live and fine: the Map/Game/Scriptable/Inventory constant service reads. They are
  test-only overrides with upstream fallbacks (RAND, MISC07, RandomFlip default, the documented
  cover-anims product call), or audio/video seams.

## 2026-11-21 — Op 17 special heals and resurrect bit; Seven Eyes spellbook removal

- `fx_current_hp_modifier`'s special heal types went through an unset `ctx.getSpecialHealAmount`,
  so they healed 0:
  - lay on hands (IE_LAYONHANDSAMOUNT);
  - wholeness of body (monk level ×2);
  - Lathander's renewal (cleric level ×2).
    GetSpecialHealAmount (FXOpcodes.cpp:1592–1607) is now ported.
- The 0x10000 resurrect bit went through an unset `ctx.resurrect`. It now calls the already-ported
  `resurrectCore` (Resurrect, :942–953, :1613).
- The Seven Eyes preludes went through an unset `ctx.spellbookRemoveSpell` and so never removed the
  eye spell. They now call `target.spellbook.removeSpell(SevenEyes[…])` (:1161, 1424, 1878, 1930).
- The unused fallbacks `resurrect`, `getSpecialHealAmount` and `spellbookRemoveSpell` are dropped
  from `buildFxOpcodes`.

## 2026-11-21 — Spellbook bonus spells and NoClone through gamedata; script runtime audit

- `Spellbook.bonusSpells` read an unset `services.getBonusSpells`, so priests never got
  Wisdom-based bonus slots. `copyFrom`'s NoClone check read an unset `getSpecialSpell`. Both now
  call `gameData` as upstream does: gamedata->GetBonusSpells (Spellbook.cpp:662) and
  GetSpecialSpell (:80).
- Demo check on AR0703: the level-7, WIS 17 cleric goes from 3/3/2/1 priest slots to 5/5/3/1
  (mxsplwis +2/+2/+1).
- Audited the script runtime live. Every optional `runtime.X?.()` hook used by
  ActionLinks/Triggers/GSUtils is provided except GUIScript, music, movie and debug seams
  (OpenTravelWindow, SetNextScript("QuitGame"), playlists, PlayMovie, the PST bestiary). Those
  belong to the GUI milestone.
- Not changed: `FindSpellType` is IWD2-only (CREImporter, Spellbook.cpp:476).
- GameData.modifyColor, used by the SetTextColor action (Actions.cpp:3757–3763), named the color
  through an unset `getColorName` hook. Every override was stored under "". Boot now gives it
  displaymsg.getColorName (GameData.cpp:573–576), and the demo check shows no "" key.
- GameData.getFactoryResource's hook has no callers (maps use the cache's BAM factory directly).
- Projectile.addTrail (Projectile.cpp:650–680) asked an unset `services.getVEFObject`, so no
  projectile trail ever spawned. Projectile services now forward to GameData.getVEFObject (:652).
  Demo check: a trail VVC spawns, with duration 12. The Projectile's own optional calls
  (setupWall, getSmokeAnim, setFrames, …) all resolve to existing methods.
