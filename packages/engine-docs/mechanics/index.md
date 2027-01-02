# Infinity Engine specification

[Executable tests](../test/README.md) · [Reconstruction plan](../specification-plan.md) · [Source policy](../reference-sources.md) · [Proposed rules](proposals.md) · [Port status](../../../docs/engine/port-status.md)

## Reading the specification

Check the [chapter migration map](verification/migration-map.md) for historical implementation references. Use the subsystem chapters for exact behavior. The gameplay paths below connect them. Archived research and historical progress notes can disagree with the maintained rules. Check the game profile before transferring a result.

### Implementation paths

- **From bytes to a running area.** [KEY and BIFF](resources/resource-archives.md) → [boot](runtime/boot-order.md) → [area initialization](world/area-activation.md) → [simulation clocks](runtime/tick-loop.md).
- **From command to damage.** [Script dispatch](scripting/bcs-interpreter.md) → [attack scheduling](combat/attack-resolution.md#from-attack-order-to-swing) → [hit and fumble gates](combat/attack-resolution.md#hit-roll-and-defense) → [resistances](characters/stat-modifiers.md).
- **From a disputed claim to evidence.** [Source hierarchy](../reference-sources.md) → [verification checklist](verification/checklist.md) → [unresolved proposals](proposals.md) or [implementation findings](../../../docs/engine/found-issues.md).

### Campaign walkthrough

This reference follows a game from character creation through the opening
dungeon, combat, magic, equipment, commerce, progression, and persistence.
It covers classic BG2: Shadows of Amn as implemented by GemRB, with Throne of
Bhaal called out where it changes the rules. Within each page, **GemRB**
describes the upstream rule and **GemRB.js** describes the JavaScript port observed when the page was written. Data checks use separate installations. Distinguish the classic BG2 demo from BG2:EE and IWD:EE. The [archive survey](resources/resource-archives.md#reproducible-installation-observations) records the exact EE index fingerprints.

For historical comparisons, see the [BG2:EE rules review](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/bg2ee/README.md). It compares 30 chapters of the supplied research draft with GemRB, flags conflicting examples and links to the relevant rules and tests.

## Gameplay order

| Priority | Mechanic                                                                  | Start here                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | [Character creation and campaign start](characters/character-creation.md) | Race, class, kit, alignment, ability rolls, starting XP and level, derived stats, skills, spells, equipment, gold, and the starting area, coordinates and facing. |
| 2        | [Party, movement, and exploration](world/exploration.md)                  | Selection and orders, clocks and pause, searchmap, visibility, doors, traps, travel, encounters and map notes                                                     |
| 3        | [Combat and survival](combat/attack-resolution.md)                        | Weapon reach, attacks per round, THAC0, AC, damage, ranged attacks, defenses, death, and recovery.                                                                |
| 4        | [Spells, saving throws, and effects](magic/spellcasting.md)               | Learning and memorization, cast time, targeting, projectiles, saves, effect stacking, and duration.                                                               |
| 5        | [Inventory, equipment, and loot](items/inventory.md)                      | Item records, charges, stacking, equipment slots, worn effects, containers, random treasure, and consumed items.                                                  |
| 6        | [Merchants, inns, and temples](items/commerce.md)                         | Buy/sell prices, stock and restrictions, identification, theft, drinks, rooms, cures, and donations.                                                              |
| 7        | [Dialogue, quests, and advancement](characters/progression.md)            | Scripted recruitment, journal entry, XP sharing, level-up, class progression, and reputation.                                                                     |
| 8        | [Saving and restoring a campaign](persistence/campaign-state.md)          | Save refusal order, `AF_NOSAVE`, the travel autosave, quicksave, area state, save slots and files, and the state that survives reload.                            |
| 9        | [Rendering the game world](presentation/rendering.md)                     | Tiles, water layering, grey and sepia (pause, Time Stop, dreams), and the port's rendering deviations from GemRB.                                                 |

## How to verify a rule

The source locations use paths relative to the read-only GemRB checkout's
`gemrb/` directory. The linked [engine specs](../overview.md#spec-index) carry
detailed edge cases and tests. The [opening encounter audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/feature-audit.md#integrated-dungeon-encounter)
traces a playable slice using original data. Use [port status](../../../docs/engine/port-status.md) for current implementation priorities. `npm run test:docs:coverage` prints, per chapter, whether an executable check pins it (`test`), a checked example (`example`), or neither (`gap`) — a `gap` chapter is prose a reader can only take on trust. This page is checked too, from the other side: [index.test.js](../test/index.test.js) reads this file and fails when a mechanics page has no row below, when a row links a page the tree does not have, when a page is listed twice, or when an `#anchor` names a heading that no longer exists — a table of contents is a claim about the tree.

The [worked examples](verification/worked-examples.md) trace concrete starting positions,
combat rolls, saving throws, effect clocks, merchant prices, and the Waste
Golem quest. Use the [verification checklist](verification/checklist.md)
to compare these and other mechanics with GemRB. See [HUD and action bar](interface/message-window-and-action-bar.md)
for presentation and [interaction](interface/interaction.md) for command dispatch.

## Engine law, by subsystem

The detailed rules the port is written against, each with GemRB cites (AGENTS.md rules
10 and 25). The gameplay pages above summarise and link to these. When a topic is
covered twice, merge it into one page instead of adding a second.

[Runtime and host services](#runtime-and-host-services) · [Resource formats and tables](#resource-formats-and-tables) · [Areas and exploration](#areas-and-exploration) · [Characters and progression](#characters-and-progression) · [Combat and survival](#combat-and-survival) · [Magic and effects](#magic-and-effects) · [Items and trade](#items-and-trade) · [Scripts, dialogue and quests](#scripts-dialogue-and-quests) · [Saving and loading](#saving-and-loading) · [Rendering, animation and media](#rendering-animation-and-media) · [User interface and input](#user-interface-and-input) · [Examples and verification](#examples-and-verification)

### Runtime and host services

| Chapter                                                     | Scope                                                                                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [Game profiles](runtime/game-profiles.md)                   | BG1, BG2, IWD and EE detection, the GUI alias table, table overlays and expansion checks                               |
| [Corrections for one game](runtime/per-game-corrections.md) | What this port corrects for BG1:EE, BG2:EE or IWD:EE only: one profile for each game, and the shared code that asks it |
| [Random draws](runtime/random-draws.md)                     | MT19937-64, bounded integers, dice, shared script values and exact seeded replay                                       |
| [Simulation clocks](runtime/clocks.md)                      | Tick units, frame gates, time conversion, camera movement, fade counters and replay                                    |
| [Game features](runtime/game-features.md)                   | All 91 features, setup order, defaults and their effects across the game profiles                                      |
| [Boot order](runtime/boot-order.md)                         | process start → Start script → LoadGame/EnterGame; how every host entry maps onto it                                   |
| [Configuration](runtime/configuration.md)                   | Interface configuration law — `CoreSettings`, the CFG parse, and the clamps                                            |
| [Tick loop](runtime/tick-loop.md)                           | host loop, ticks, clocks, pause/fade, update order, actor scheduling                                                   |
| [Pause](runtime/pause.md)                                   | soft pause: what freezes, what greys, what keeps running                                                               |
| [Logging](runtime/logging.md)                               | LogEvent shape, fixed categories, the live dev-console filter, what is logged where, rule 12's two gates               |
| [SDL compatibility](runtime/sdl-compatibility.md)           | SDL compatibility layer — GemRB's SDL 2 driver on a JS SDL2                                                            |
| [Integer law](runtime/integer-law.md)                       | The signedness rule: `ieDword` storage, the `signedStat` cast, a typed reader, and the gate                            |

### Resource formats and tables

| Chapter                                             | Scope                                                                                                |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [Resource search](resources/resource-search.md)     | Mount priority, mod overrides, cached directories and descriptor dispatch                            |
| [2DA format](resources/2da-format.md)               | Stream decoding, row and column boundaries, defaults and numeric search                              |
| [IDS symbols](resources/ids-symbols.md)             | Header probes, duplicate entries, lookup direction, script prototypes and the port table             |
| [Talk tables](resources/talk-tables.md)             | TLK V1, string selection, sound playback, tokens and localized strings                               |
| [INI files](resources/ini-format.md)                | Section parsing, duplicate sections, the last value of a key, typed lookups and the `;` comment rule |
| [Resource archives](resources/resource-archives.md) | KEY, BIFF and compressed wrappers, locator masks and EE archive measurements                         |
| [Game data tables](resources/game-data-tables.md)   | `GameData` table cache: `FindTableValue`, resref tables, fists, item sounds and use                  |
| [CRE V1](resources/cre-v1.md)                       | CRE V1.0/V1.1 layout, quirks, round-trip contract (3152 of 3155 demo, 4733 of 4735 BG2:EE)           |
| [CRE V1.2](resources/cre-v1-2.md)                   | CRE V1.2 (PST) and PST:EE's V1.1 — header, item table, writer                                        |
| [CRE V2.2](resources/cre-v2-2.md)                   | CRE V2.2 (IWD2) — the record, as three sources describe it                                           |
| [ARE entities](resources/are-entities.md)           | ARE layout + every entity record (verified strides from real BG2 data)                               |
| [SPL spells](resources/spl-format.md)               | SPL V1/V2 header, ability and casting-effect tables, flag normalization, BG2:EE archive observations |
| [Bitmap resources](resources/bitmap-resources.md)   | MOS and BAM resources backed by PVRZ                                                                 |

### Areas and exploration

| Chapter                                                       | Scope                                                                                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| [Exploration](world/exploration.md)                           | Selection and orders, clocks and pause, searchmap, visibility, doors, traps, travel, encounters and map notes |
| [Area activation](world/area-activation.md)                   | area activation, script stagger, persistent NPCs at campaign boot                                             |
| [Area lookup and object identity](world/area-lookup.md)       | runtime IDs, lookup scopes, ownership, starting rosters and area transitions                                  |
| [Area placement](world/area-placement.md)                     | entrance placement, live area transfer and return trips                                                       |
| [The Black Pits](world/black-pits.md)                         | the arena campaign: the raise, the death window and the closing talk                                          |
| [Campaigns](world/campaigns.md)                               | `CAMPAIGN.2DA`, Siege of Dragonspear, `MoveToCampaign`                                                        |
| [Area spawns](world/area-spawns.md)                           | ARE spawn records, the fog-refresh gate, the XP budget, `spawngrp.2da` groups and the `spawn.ini` pipeline    |
| [Rest encounters](world/rest-encounters.md)                   | ARE rest record, interrupt chances, spawn budgets, IWD timing and EE extension fields                         |
| [Party rest](world/party-rest.md)                             | Eligibility, roster order, item and spell recharge, automatic healing, repeats and dreams                     |
| [Movement and pathfinding](world/movement-and-pathfinding.md) | DoStep arithmetic, navmap, searchmap flags, pathfinding, LOS                                                  |
| [Fog of war](world/fog-of-war.md)                             | fog of war, exploration, the visible mask and its rays                                                        |
| [Doors](world/doors.md)                                       | door state machine, BashDoor/pick/disarm, art swap                                                            |
| [Containers](world/containers.md)                             | ground containers, random treasure, TileMap pick law, map notes                                               |
| [World map](world/worldmap.md)                                | WMP records, area and link tables, reveal bits, distances, and the travel/encounter path                      |

### Characters and progression

| Chapter                                                         | Scope                                                                                                                                                             |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Character creation](characters/character-creation.md)          | Race, class, kit, alignment, ability rolls, starting XP and level, derived stats, skills, spells, equipment, gold, and the starting area, coordinates and facing. |
| [Making a hero in Icewind Dale II](characters/iwd2-creation.md) | The order of its pages, the spells each class learns and prepares, turning undead, colours, voices, ready parties.                                                |
| [Progression](characters/progression.md)                        | Scripted recruitment, journal entry, XP sharing, level-up, class progression, and reputation.                                                                     |
| [Stat modifiers](characters/stat-modifiers.md)                  | combat hit chain: THAC0/APR/GetDefense/LuckyRoll, typed damage, ability rows                                                                                      |
| [Conditions](characters/conditions.md)                          | STATE_* bits, condition apply and remove                                                                                                                          |
| [Modal states](characters/modal-states.md)                      | modal actions (bard song, turn undead, stealth) and their per-tick processing                                                                                     |
| [Feats](characters/feats.md)                                    | the IE_FEATS bitfield, the BlindFight Dexterity AC bonus and the Fortitude save                                                                                   |
| [Thieving](characters/thieving.md)                              | lockpick/bash/trap-detect/disarm/pickpocket laws                                                                                                                  |

### Combat and survival

| Chapter                                          | Scope                                                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| [Attack resolution](combat/attack-resolution.md) | Weapon reach, attacks per round, THAC0, AC, damage, ranged attacks, defenses, death, and recovery. |
| [Saving throws](combat/saving-throws.md)         | Resistance gates, cached dice, competing interpretations, save modifiers and halving               |
| [Weapon immunity](combat/weapon-immunity.md)     | weapon immunity, enchantment threshold, damage type                                                |
| [Resurrection](combat/resurrection.md)           | Cure:Death (op 32), Raise Dead, the 1 HP law, morale and the death variable                        |

### Magic and effects

| Chapter                                                      | Scope                                                                                                                                                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Spellcasting](magic/spellcasting.md)                        | Learning and memorization, cast time, targeting, projectiles, saves, effect stacking, and duration.                                                                                         |
| [Spellbook and learning](magic/spellbook-and-learning.md)    | known/memorized books, the learn roll and scribable scrolls                                                                                                                                 |
| [Casting time](magic/casting-time.md)                        | mental speed and the CastingSpeedModifier cap in how SpellCast computes casting time                                                                                                        |
| [Time Stop](magic/time-stop.md)                              | Opcode 231, duration preparation, the actor's immune stat, projectile freeze and expiry                                                                                                     |
| [Sequencer and contingency windows](magic/casting-window.md) | GUIMG sequencer and contingency editors, stored-spell confirmation, `CountEffects`                                                                                                          |
| [Spell disruption](magic/spell-disruption.md)                | hit/damage disruption, concentration checks                                                                                                                                                 |
| [Spell protection](magic/spell-protection.md)                | spell-level absorption (op 102), the decrementing twin (op 201), globe overlay markers (op 155/156)                                                                                         |
| [Spell cast opcode](magic/spell-cast-opcode.md)              | Spell:Cast (op 146) forced casts via the action bridge                                                                                                                                      |
| [Wild surge](magic/wild-surge.md)                            | wild surge roll, wildmag.2da surge table, EFFECT_TAMING opcodes, HandleHardcodedSurge                                                                                                       |
| [Effects](magic/effects.md)                                  | effect record, timing modes, queue add and remove, opcode dispatch, the protection setters, spell removal, the colour writes, the visual-hit family, the stored-spell and sequencer opcodes |
| [Projectiles](magic/projectiles.md)                          | PRO decode, travel, impact, cast-through-projectile                                                                                                                                         |
| [Opcode census](magic/opcode-census.md)                      | per-opcode usage measured from the shipped SPL/ITM data, with the section that derives each one                                                                                             |

### Items and trade

| Chapter                                               | Scope                                                                                                            |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [Inventory](items/inventory.md)                       | Item records, charges, stacking, equipment slots, worn effects, containers, random treasure, and consumed items. |
| [Equipment effects](items/equipment-effects.md)       | ITM equipping fx, AC/weapon dice, regeneration, poison                                                           |
| [Item icons and trade](items/item-icons-and-trade.md) | stack model, slot-matrix equip, icons, paperdoll                                                                 |
| [Commerce](items/commerce.md)                         | Buy/sell prices, stock and restrictions, identification, theft, drinks, rooms, cures, and donations.             |

### Scripts, dialogue and quests

| Chapter                                            | Scope                                                                                                                                                                                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [BCS interpreter](scripting/bcs-interpreter.md)    | BCS format, slots, block/trigger/action evaluation, action queue                                                                                                                                                              |
| [Script registrations](scripting/registrations.md) | [Action](scripting/registrations/actions.md) and [trigger](scripting/registrations/triggers.md) declaration tables, the [object-filter](scripting/registrations/objects.md) identifier fields and their IDS slots, by profile |
| [Cutscenes](scripting/cutscenes.md)                | Runner selection, conditional dispatch, control restore, EE skip rules and BG2:EE opening data                                                                                                                                |
| [Action queue](scripting/action-queue.md)          | Response dispatch, overrides, waits, the interruptible flag and cancellation                                                                                                                                                  |
| [Script events](scripting/events.md)               | Event records, delivery, matching, LastTrigger, effect visibility and clearing                                                                                                                                                |
| [Script variables](scripting/variables.md)         | Scope resolver, quest flags, arithmetic, bit tests, GAM and ARE records, actor locals                                                                                                                                         |
| [Script timers](scripting/script-timers.md)        | Numeric IDs, deadline variables, random duration, expiry, wrap and save behavior                                                                                                                                              |
| [Object selectors](scripting/object-selectors.md)  | BCS operands, allegiance and class predicates, visibility, ranked targets and stored targets                                                                                                                                  |
| [Dialog](scripting/dialog.md)                      | DLG runtime + DialogHandler transitions                                                                                                                                                                                       |
| [Banter](scripting/banter.md)                      | party selection, area comments, boredom and voice slots                                                                                                                                                                       |
| [Journal](scripting/journal.md)                    | journal entries, sections, quest grouping                                                                                                                                                                                     |

### Saving and loading

| Chapter                                         | Scope                                                                                                                                  |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [Campaign state](persistence/campaign-state.md) | Save refusal order, `AF_NOSAVE`, the travel autosave, quicksave, area state, save slots and files, and the state that survives reload. |
| [Save files](persistence/save-files.md)         | save dir layout, GAM/ARE/WMP, compression, port round-trip                                                                             |

### Rendering, animation and media

| Chapter                                                | Scope                                                                                                             |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| [Rendering](presentation/rendering.md)                 | Tiles, water layering, grey and sepia (pause, Time Stop, dreams), and the port's rendering deviations from GemRB. |
| [Draw order](presentation/draw-order.md)               | draw/z-order stack, ground circles                                                                                |
| [Map rendering](presentation/map-rendering.md)         | area load/memory, terrain tiles, wall stencils, lighting, area animations, caches, and the frame as a call list   |
| [Animation stances](presentation/animation-stances.md) | stance/facing/orientation enum, walk cycles                                                                       |
| [Avatar selection](presentation/avatar-selection.md)   | avatars.2da lookup, BAM blocks, horizontal reflection                                                             |
| [Audio](presentation/audio.md)                         | Audio system — architecture law, port map, and polish plan (r1625)                                                |
| [Movies](presentation/movies.md)                       | Movie law — the player seam, `Interface::PlayMovie`, the two codecs and the `.wbm` video element                  |
| [Light and weather](presentation/lighting.md)          | lightmap light levels, day/night tint phases, dream tint, weather words and rolls                                 |

### User interface and input

| Chapter                                                                     | Scope                                                                                         |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [Interaction](interface/interaction.md)                                     | GemRB click law, cursor, right-click menu, mouse controls                                     |
| [Message window and action bar](interface/message-window-and-action-bar.md) | message-window CHU geometry, MWinBG art, scrollbar + display resize laws                      |
| [Window drawing](interface/window-drawing.md)                               | View::Draw chain, screen-absolute convert terminus, event-space law, WM composition           |
| [Control drawing](interface/control-drawing.md)                             | Button/ScrollBar DrawSelf + GUIAnimation laws, DI seams                                       |
| [Fonts](interface/fonts.md)                                                 | fonts.2da + how LoadFonts/GetFont resolves, glyph/color blit laws                             |
| [GUIScript bindings](interface/guiscript-bindings.md)                       | `GemRB`/`_GemRB` PyMethodDef tables, the duplicate row and the port arity split               |
| [The options window](interface/options-window.md)                           | GUIOPT pages, `SUB_WIN`/borderless recipe, buddy labels, slider actions, the difficulty store |
| [Places in the windows of IWD:EE](interface/window-places.md)               | Titles on their planks, creation pages, gold in the stores, the chapter in the journal        |
| [Records and names](interface/records-and-names.md)                         | the four actor names, which surface shows which, the biography page's two arms                |

### Examples and verification

| Chapter                                            | Scope                                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [Worked examples](verification/worked-examples.md) | Worked examples for a fresh campaign, attack resolution, casting and saves, merchant price and a quest |
| [Checklist](verification/checklist.md)             | gameplay-rule audit sequence + evidence format                                                         |
| [Migration map](verification/migration-map.md)     | Chapters with retired code references and the current modules to verify                                |

### Open proposals

| Chapter                        | Scope                                                       |
| ------------------------------ | ----------------------------------------------------------- |
| [Proposed rules](proposals.md) | The open proposal register: what is not yet a rule, and why |
