# Game features and profile defaults

[Executable tests](../../../tests/runtime/game-features.test.js) · [Matrix check](../../../tests/runtime/game-features.matrix.test.js) · [Dispatch check](../../../tests/runtime/game-features.dispatch.test.js) · [Game profiles](game-profiles.md) · [INI reader](../resources/ini-format.md) · [Core settings](configuration.md) · [Specification](../index.md)

Once the game type is known, resolve one setup resource and apply its values to the running engine. The file is GemRB's description of each ruleset. Reading it does not establish how the original game executable handled every rule. A campaign, a GUI alias and a game profile can differ.

## Selection and lifetime

GemRB `core/Interface.cpp:418–428,1387–1399,1497–1513,1584–1591`. After game detection replace the type-specific override and unhardcoded mounts. Resolve gemrb.ini by the [normal search order](../resources/resource-search.md). Failure to obtain a stream raises an exception. Open the selected file with the INI importer and read the first matching resources section. Do not merge missing keys from a lower-priority file.

The game_flags array maps enum ordinals to INI keys. For each ordinal read the Boolean with default false, then explicitly set or clear that slot. Treat these numbers as array indices. A single 32-bit mask cannot store them. Reapplying a shorter setup clears omitted features. Later calls to SetFeature or ClearFeature can change individual values. The matrix below is the initial state before such changes.

In [GemRB.js boot](../../../../packages/engine/src/boot.js), `loadGemRBINI` reads the `gemrb` INI resref through the search path, as `Interface.cpp:1499` does, so a `gemrb.ini` in the game's `override/` beats the mounted `unhardcoded/<GameType>` copy (UE-UA-3, r2171). The mount is the game's own set, so every shipped type reads its own setup; only a type whose search path has no copy falls back to the type-indexed vendored map, with a warning, and an unknown type there uses bg2's. The port installs a new feature set and also allows an injected feature service. The [dispatch check](../../../tests/runtime/game-features.dispatch.test.js) pins that routing: each of the nine shipped types is asserted against a hand-written StepTime/HasEXPTABLE vector and then against all 91 feature keys of its own vendored bytes, so a misrouted entry fails the test. Its [feature and scalar loaders](../../../../packages/engine/src/core/Interface.js) run separately.

## Non-Boolean settings

GemRB `core/Interface.cpp:1511–1604`, `core/Interface.h:194,310–311`, `includes/ie_stats.h:533`. All keys below are read from resources. Integer values use the INI reader's signed decimal prefix.

1. Assign MainCursorsImage, TextCursorBAM, ScrollCursorBAM, ButtonFont, TooltipFont, MovieFont, TooltipBack, TextFont, Palette16, Palette32 and Palette256 as resource names. Each defaults to empty. Set FistStat, default IE_CLASS (232).
2. With a nonempty TooltipBack outside library mode, request its BAM animation factory. On success construct a background from GetFrame(0, 0), GetFrame(0, 1) and GetFrame(0, 2). Apply TooltipSpeed (default 0) and TooltipMargin (default 10).
3. Only when GameName equals the engine's default name, append a space, the word running, a space and WindowTitle. A missing key falls back to the engine name. An empty result uses the words unknown game. An empty assignment normally leaves the key missing.
4. Set the step time, default 566. For GroundCircleBAM1 through GroundCircleBAM3 use the corresponding zero-based slot. A missing string leaves it unchanged. At the first slash split the resource name from a decimal scale divisor. For example wmpickl/3 sets name wmpickl and scale 3. Without a slash assign only the name. The scale array starts at zero.
5. Apply INIConfig if supplied, MaximumAbility (default 25) and TextScreenSpeed (default 100). Install the feature set. When PSTStateFlags is active the engine sets VOODOO_VISUAL_RANGE to 34.
6. Write MaxFXOpcode to the variable dictionary, default 999999. Raise Width and Height independently to at least MinWidth and MinHeight, defaulting to 800 and 600. Every sampled profile explicitly supplies 640 and 480. Given a configured 1024 × 400 the sampled setups produce 1024 × 480, while missing minimum keys produce 1024 × 600.

### Profile settings

These are stored strings. For example the BG2 opcode setting has a numeric prefix 317 and a note about 297. The loader reads 317. The note does not perform an expansion check.

| Key              | bg1                     | bg2                   | iwd                    | how                           | bgee               | bg2ee              | iwdee              |
| ---------------- | ----------------------- | --------------------- | ---------------------- | ----------------------------- | ------------------ | ------------------ | ------------------ |
| buttonfont       | STONESML                | STONESML              | STONESML               | STONESML                      | STONESML           | STONESML           | STONESML           |
| fiststat         | 232                     | 232                   | 232                    | 232                           | 232                | 232                | 232                |
| iniconfig        | baldur.ini              | baldur.ini            | icewind.ini            | icewind.ini                   | baldur.ini         | baldur.ini         | baldur.ini         |
| maincursorsimage | CURSORS                 | CURSORS               | CURSORS                | CURSORS                       | CURSORS            | CURSORS            | CURSORS            |
| maxfxopcode      | 191 ; 175 without totsc | 317 ; 297 without tob | 265                    | 296                           | 367 ; 383 in pstee | 367 ; 383 in pstee | 367 ; 383 in pstee |
| maximumability   | 25                      | 25                    | 25                     | 25                            | 25                 | 25                 | 25                 |
| minheight        | 480                     | 480                   | 480                    | 480                           | 480                | 480                | 480                |
| minwidth         | 640                     | 640                   | 640                    | 640                           | 640                | 640                | 640                |
| moviefont        | STONESML                | STONESML              | REALMS2                | NORMAL                        | STONESML           | STONESML           | STONESML           |
| palette16        | MPALETTE                | MPALETTE              | MPALETTE               | MPALETTE                      | MPALETTE           | MPALETTE           | MPALETTE           |
| palette256       | MPAL256                 | MPAL256               | MPAL256                | MPAL256                       | MPAL256            | MPAL256            | MPAL256            |
| palette32        | MPALETTE                | MPALETTE              | MPALETTE               | MPALETTE                      | MPALETTE           | MPALETTE           | MPALETTE           |
| scrollcursorbam  | CURSARW                 | CURSARW               | CURSARW                | CURSARW                       | CURSARW            | CURSARW            | CURSARW            |
| steptime         | 425                     | 566                   | 637                    | 637                           | 566                | 566                | 566                |
| textcursorbam    | CAROT                   | CAROT                 | CAROT                  | CAROT                         | CAROT              | CAROT              | CAROT              |
| textfont         | TOOLFONT                | FLOATTXT              | INFOFONT               | INFOFONT                      | FLOATTXT           | FLOATTXT           | FLOATTXT           |
| textscreenspeed  | 100                     | 175                   | 100                    | 100                           | 175                | 175                | 175                |
| tooltipback      | TOOLTIP                 | TOOLSCRL              | TOOLTIP                | TOOLTIP                       | TOOLSCRL           | TOOLSCRL           | TOOLSCRL           |
| tooltipfont      | TOOLFONT                | TOOLFONT              | TOOLFONT               | TOOLFONT                      | TOOLFONT           | TOOLFONT           | TOOLFONT           |
| tooltipmargin    | 5                       | 5                     | 2                      | 2                             | 5                  | 5                  | 5                  |
| tooltipspeed     | 10                      | 10                    | 0                      | 0                             | 10                 | 10                 | 10                 |
| windowtitle      | Baldur's Gate 1         | Baldur's Gate 2       | Icewind Dale (vanilla) | Icewind Dale: Heart of Winter | Baldur's Gate 1 EE | Baldur's Gate 2 EE | Icewind Dale EE    |

## Feature matrix

Read columns as initial Boolean values. A dash means no stored key, resulting in false. Zero means an explicitly stored false value. Equal numbers of active flags do not imply identical behavior.

- GemRB sources are `includes/globals.h:37–131`, `core/Interface.cpp:1402–1494` and `unhardcoded/<type>/gemrb.ini` for bg1, bg2, iwd, how, bgee and bg2ee. Match by array position, including the key 3EdRules at RULES_3ED. Comments beside the array can use obsolete enum spellings.
- The iwdee column uses the [port's composition](../../../../packages/engine/src/data/unhardcoded/iwdee.js) and its [patch](../../../../packages/engine/src/data/unhardcoded/iwdee-patch.js). GemRB supplies no iwdee file in this checkout. Only SpawnIni changes as a Boolean from bg2ee. WindowTitle also changes.
- In column order the active counts are 20, 29, 30, 31, 31, 31 and 32. For verification extract the keys in source order, parse each setup, run loadGemRBFeatures, compare membership at each index, and separately check missing keys against the raw string lookup. All 637 cells were checked, and the [matrix check](../../../tests/runtime/game-features.matrix.test.js) now re-derives them on every run: it reads this page's own table, parses each `unhardcoded/<type>/gemrb.ini` from the oracle checkout (the iwdee column from the port's composition) and compares cell by cell, so a flipped cell or a drifted vendored INI fails `node --test docs/tests/runtime/game-features.matrix.test.js`. [Feature tests](../../../../packages/engine/test/gemrb-ini-features.test.js) and [scalar tests](../../../../packages/engine/test/interface-gemrbini.test.js) exercise the production readers.

|   # | INI key                    | GFFlags                        | bg1 | bg2 | iwd | how | bgee | bg2ee | iwdee |
| --: | -------------------------- | ------------------------------ | --: | --: | --: | --: | ---: | ----: | ----: |
|   0 | HasKaputz                  | `HAS_KAPUTZ`                   |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|   1 | AllStringsTagged           | `ALL_STRINGS_TAGGED`           |   1 |   0 |   1 |   1 |    0 |     0 |     0 |
|   2 | HasSongList                | `HAS_SONGLIST`                 |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|   3 | TeamMovement               | `TEAM_MOVEMENT`                |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|   4 | UpperButtonText            | `UPPER_BUTTON_TEXT`            |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|   5 | LowerLabelText             | `LOWER_LABEL_TEXT`             |   1 |   0 |   0 |   0 |    0 |     0 |     0 |
|   6 | HasPartyIni                | `HAS_PARTY_INI`                |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|   7 | SoundFolders               | `SOUNDFOLDERS`                 |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|   8 | IgnoreButtonFrames         | `IGNORE_BUTTON_FRAMES`         |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|   9 | OneByteAnimationID         | `ONE_BYTE_ANIMID`              |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  10 | HasDPLAYER                 | `HAS_DPLAYER`                  |   1 |   1 |   1 |   1 |    1 |     1 |     1 |
|  11 | HasEXPTABLE                | `HAS_EXPTABLE`                 |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  12 | HasBeastsIni               | `HAS_BEASTS_INI`               |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  13 | HasEEEffects               | `HAS_EE_EFFECTS`               |   0 |   0 |   0 |   0 |    1 |     1 |     1 |
|  14 | HasPickSound               | `HAS_PICK_SOUND`               |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  15 | IWDMapDimensions           | `IWD_MAP_DIMENSIONS`           |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  16 | AutomapINI                 | `AUTOMAP_INI`                  |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  17 | SmallFog                   | `SMALL_FOG`                    |   1 |   0 |   0 |   0 |    0 |     0 |     0 |
|  18 | ReverseDoor                | `REVERSE_DOOR`                 |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  19 | ProtagonistTalks           | `PROTAGONIST_TALKS`            |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  20 | HasSpellList               | `HAS_SPELLLIST`                |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  21 | IWD2ScriptName             | `IWD2_SCRIPTNAME`              |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  22 | DialogueScrolls            | `DIALOGUE_SCROLLS`             |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  23 | KnowWorld                  | `KNOW_WORLD`                   |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  24 | ReverseToHit               | `REVERSE_TOHIT`                |   1 |   1 |   1 |   1 |    1 |     1 |     1 |
|  25 | SaveForHalfDamage          | `SAVE_FOR_HALF`                |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  26 | CharNameIsGabber           | `CHARNAMEISGABBER`             |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  27 | MagicBit                   | `MAGICBIT`                     |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  28 | CheckAbilities             | `CHECK_ABILITIES`              |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  29 | ChallengeRating            | `CHALLENGERATING`              |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  30 | SpellBookIconHack          | `SPELLBOOKICONHACK`            |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  31 | EnhancedEffects            | `ENHANCED_EFFECTS`             |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  32 | DeathOnZeroStat            | `DEATH_ON_ZERO_STAT`           |   1 |   1 |   0 |   0 |    1 |     1 |     1 |
|  33 | SpawnIni                   | `SPAWN_INI`                    |   0 |   0 |   1 |   1 |    0 |     0 |     1 |
|  34 | IWD2DeathVarFormat         | `IWD2_DEATHVARFORMAT`          |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  35 | HasResDataIni              | `RESDATA_INI`                  |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  36 | BreakableWeapons           | `BREAKABLE_WEAPONS`            |   1 |   0 |   0 |   0 |    0 |     0 |     0 |
|  37 | 3EdRules                   | `RULES_3ED`                    |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  38 | LevelslotPerClass          | `LEVELSLOT_PER_CLASS`          |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  39 | SelectiveMagicRes          | `SELECTIVE_MAGIC_RES`          |   0 |   1 |   0 |   1 |    1 |     1 |     1 |
|  40 | HasHideInShadows           | `HAS_HIDE_IN_SHADOWS`          |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  41 | AreaVisitedVar             | `AREA_VISITED_VAR`             |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  42 | ProperBackstab             | `PROPER_BACKSTAB`              |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  43 | OnScreenText               | `ONSCREEN_TEXT`                |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  44 | HasSpecificDamageBonus     | `SPECIFIC_DMG_BONUS`           |   0 |   0 |   0 |   1 |    0 |     0 |     0 |
|  45 | StrrefSaveGame             | `STRREF_SAVEGAME`              |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  46 | SimplifiedDisruption       | `SIMPLE_DISRUPTION`            |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  47 | BiographyIsRes             | `BIOGRAPHY_RES`                |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  48 | NoBiography                | `NO_BIOGRAPHY`                 |   – |   – |   – |   – |    – |     – |     – |
|  49 | StealIsAttack              | `STEAL_IS_ATTACK`              |   1 |   1 |   0 |   0 |    1 |     1 |     1 |
|  50 | CutsceneAreascripts        | `CUTSCENE_AREASCRIPTS`         |   1 |   0 |   0 |   0 |    0 |     0 |     0 |
|  51 | FlexibleWorldmap           | `FLEXIBLE_WMAP`                |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  52 | AutoSearchHidden           | `AUTOSEARCH_HIDDEN`            |   1 |   1 |   1 |   1 |    1 |     1 |     1 |
|  53 | PSTStateFlags              | `PST_STATE_FLAGS`              |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  54 | NoDropCanMove              | `NO_DROP_CAN_MOVE`             |   1 |   0 |   0 |   0 |    0 |     0 |     0 |
|  55 | JournalHasSections         | `JOURNAL_HAS_SECTIONS`         |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  56 | CastingSounds              | `CASTING_SOUNDS`               |   0 |   1 |   1 |   1 |    1 |     1 |     1 |
|  57 | EnhancedCastingSounds      | `CASTING_SOUNDS2`              |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  58 | ForceAreaScript            | `FORCE_AREA_SCRIPT`            |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  59 | AreaOverride               | `AREA_OVERRIDE`                |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  60 | NoNewVariables             | `NO_NEW_VARIABLES`             |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  61 | HasSoundsIni               | `SOUNDS_INI`                   |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  62 | HasNoNPCFlag               | `USEPOINT_400`                 |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  63 | HasUsePointFlag            | `USEPOINT_200`                 |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  64 | HasFloatMenu               | `HAS_FLOAT_MENU`               |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  65 | NoUndroppable              | `NO_UNDROPPABLE`               |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  66 | StartActive                | `START_ACTIVE`                 |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  67 | HasInfopointDialogs        | `INFOPOINT_DIALOGS`            |   0 |   1 |   1 |   1 |    1 |     1 |     1 |
|  68 | ImplicitAreaAnimBackground | `IMPLICIT_AREAANIM_BACKGROUND` |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  69 | HealOn100Plus              | `HEAL_ON_100PLUS`              |   1 |   1 |   1 |   1 |    1 |     1 |     1 |
|  70 | InPartyAllowsDead          | `IN_PARTY_ALLOWS_DEAD`         |   1 |   0 |   1 |   1 |    0 |     0 |     0 |
|  71 | ZeroTimerIsValid           | `ZERO_TIMER_IS_VALID`          |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  72 | ShopsRechargeItems         | `SHOP_RECHARGE`                |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  73 | MeleeHeaderUsesProjectile  | `MELEEHEADER_USESPROJECTILE`   |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  74 | ForceDialogPause           | `FORCE_DIALOGPAUSE`            |   1 |   0 |   1 |   1 |    0 |     0 |     0 |
|  75 | RandomBanterDialogs        | `RANDOM_BANTER_DIALOGS`        |   1 |   0 |   0 |   0 |    0 |     0 |     0 |
|  76 | FixedMoraleOpcode          | `FIXED_MORALE_OPCODE`          |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  77 | Happiness                  | `HAPPINESS`                    |   1 |   1 |   1 |   1 |    1 |     1 |     1 |
|  78 | EfficientORTrigger         | `EFFICIENT_OR`                 |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  79 | LayeredWaterTiles          | `LAYERED_WATER_TILES`          |   – |   1 |   1 |   1 |    1 |     1 |     1 |
|  80 | ClearingActionOverride     | `CLEARING_ACTIONOVERRIDE`      |   0 |   1 |   0 |   0 |    1 |     1 |     1 |
|  81 | DamageInnocentRep          | `DAMAGE_INNOCENT_REP`          |   0 |   1 |   1 |   – |    1 |     1 |     1 |
|  82 | HasWeaponSets              | `HAS_WEAPON_SETS`              |   0 |   0 |   0 |   0 |    0 |     0 |     0 |
|  83 | HighlightOutlineOnly       | `HIGHLIGHT_OUTLINE_ONLY`       |   1 |   0 |   0 |   0 |    0 |     0 |     0 |
|  84 | IWDRestSpawns              | `IWD_REST_SPAWNS`              |   0 |   0 |   1 |   1 |    0 |     0 |     0 |
|  85 | HasContinuation            | `HAS_CONTINUATION`             |   1 |   1 |   0 |   0 |    1 |     1 |     1 |
|  86 | SellableCritsNoConv        | `SELLABLE_CRITS_NO_CONV`       |   1 |   0 |   1 |   1 |    0 |     0 |     0 |
|  87 | BetterOfHearing            | `BETTER_OF_HEARING`            |   0 |   1 |   1 |   1 |    1 |     1 |     1 |
|  88 | GreyDisabledControls       | `GREY_DISABLED_CONTROLS`       |   1 |   0 |   0 |   0 |    0 |     0 |     0 |
|  89 | NameEveryoneOnTab          | `NAME_EVERYONE_ON_TAB`         |   0 |   0 |   0 |   0 |    1 |     1 |     1 |
|  90 | OrderedKnownSpells         | `ORDERED_KNOWN_SPELLS`         |   0 |   1 |   0 |   0 |    1 |     1 |     1 |

## Consequences that cross subsystems

| Input change                           | Observable consequence                                                                                                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bg1 to bgee                            | AllStringsTagged turns off. An unmarked [talk table](../resources/talk-tables.md) entry now needs explicit tag resolution. The EE profile also turns on HasEEEffects.                                                                          |
| bg2 to bg2ee                           | The only Boolean additions are HasEEEffects and NameEveryoneOnTab. StepTime stays 566. The maximum opcode setting rises from 317 to 367.                                                                                                       |
| iwd to how                             | SelectiveMagicRes and HasSpecificDamageBonus turn on. DamageInnocentRep becomes absent and therefore off. Both profiles use classic rest interruptions.                                                                                        |
| iwd to the port's iwdee                | SpawnIni stays enabled. After loading persistent actors and initializing the area, update fog before loading INI spawns. IWDRestSpawns turns off, selecting the budget branch of [rest encounters](../world/rest-encounters.md).               |
| IWDRestSpawns enabled                  | The flag also grants a saving throw bonus of 2 to an actor with a nonzero druid level against a damage opcode whose Parameter2 high word contains the fire or electricity bit. Changing this flag solely to tune encounters changes saves too. |
| EfficientORTrigger off in every column | The script interpreter still evaluates subsequent triggers inside a successful OR block. An implementation using short-circuit Boolean expressions can lose side effects.                                                                      |

Consumers are in GemRB `core/Interface.cpp:1354–1373`, `core/Game.cpp:888–897`, `core/Map.cpp:2959–2985`, `core/EffectQueue.cpp:1019–1037` and `core/GameScript/GameScript.cpp:2026–2048`. IESDP, NearInfinity and WeiDU provide [independent INI format evidence](../resources/ini-format.md#why-different-tools-report-different-values). The GemRB-specific flag names and their ordering are internal engine interfaces.

## An unset feature seam reads the one store (r2175)

Upstream has one `GameFeatures` bitset on `Interface` (`Interface.h:306`), and `HasFeature`
(`Interface.cpp:1397–1400`) can never be missing. The port injects `hasFeature` as a seam, and 16
seams across `core/` and `plugins/` used to default an unset seam to `() => false`. A store, tile
overlay, world map or CRE read built without the seam then ran the base rules whatever `gemrb.ini`
said (UE-UA-5). Each now defaults to the canonical store. Its bits live in `core/globals.js` beside
`GFFlags`, a structural deviation: `Scriptable.js` and `Spellbook.js` are loaded by `Interface.js`'s
own import graph, so an import back into it left their classes and constants uninitialised.
`Interface.js` imports and re-exports `setGameFeatures`/`setFeature`/`clearFeature`/`hasFeature`, so
its API is unchanged. Pinned by `r2175-feature-seam-default.test.js`, which drives
`Store.acceptableItemType` without a seam under both feature sets and scans `src/` for any
constant-false fallback.

## A feature flag is read live, never cached in a field (r2116)

`TextArea`'s four `GFFlags::DIALOGUE_SCROLLS` arms (`TextArea.cpp:254`, `:326`, `:348`, `:647`) each
call `core->HasFeature`, so the port asks the canonical feature set at each use. It used to keep a
`dialogueScrolls` field that nothing wrote: `GFFlags.DIALOGUE_SCROLLS` had **zero** references in
`packages/engine/src` while `unhardcoded/pst/gemrb.ini` sets `DialogueScrolls = 1`, so PST and PST:EE
took BG2's arm at all four sites — a speaker portrait was installed (and the text container shifted
right by its width, `TextArea.cpp:300–306`) and the options block scrolled without the 500 ms
animation instead of to `dialogScrollTarget`/`dialogBeginNode` (`GS-1`). Two tests armed the field by
hand, which is exactly why the wiring was never noticed; they now arm the feature set.

The same round swept the flag surface for parity and found it clean: the `GFFlags` enum 91 names +
values + `count`, the 91-key `game_flags` ini table, both games' `gemrb.ini` vendored
**byte-identical**, and the enabled set per profile 92/92 for iwd2 and pst. `pstee` and `iwdee` are
port-only profiles with no oracle directory to compare, and their measured sets are recorded.

Two more defects from this round's game-specific lane are the same shape — a value's _type_ or its
_presence_ decided by truthiness: `CheckFeatCondition`'s op default tested the value where
`GUIScript.cpp:10238` tests the pointer (a present `0` is `LESS_OR_EQUALS`, not `GREATER_OR_EQUALS`;
shipped `featreq.2da` only uses `*`/1/2, so it was latent), and `ModalFeat` was transcribed with 8 of
its 16 `PCStatStruct.h:78–97` names.
