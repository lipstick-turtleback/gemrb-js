# Infinity Engine specification

[Reconstruction plan](../specification-plan.md) · [Source policy](../reference-sources.md) · [Proposed rules](proposals.md) · [Port status](../port-status.md)

## Reading the specification

Check the [chapter migration map](coverage.md) for historical implementation references. Use the subsystem chapters for exact behavior. The gameplay paths below connect them. Archived research and historical progress notes can disagree with the maintained rules. Check the game profile before transferring a result.

### Implementation paths

- **From bytes to a running area.** [KEY and BIFF](resource-archives.md) → [boot](boot-order.md) → [area initialization](area-boot-sequence.md) → [simulation clocks](tick-loop.md).
- **From command to damage.** [Script dispatch](bcs-interpreter.md) → [attack scheduling](combat.md#from-attack-order-to-swing) → [hit and fumble gates](combat.md#hit-roll-and-defense) → [resistances](stat-mods.md).
- **From a disputed claim to evidence.** [Source hierarchy](../reference-sources.md) → [verification checklist](mechanics-verification-checklist.md) → [unresolved proposals](proposals.md) or [implementation findings](../found-issues.md).

### Campaign walkthrough

This reference follows a game from character creation through the opening
dungeon, combat, magic, equipment, commerce, progression, and persistence.
It covers classic BG2: Shadows of Amn as implemented by GemRB, with Throne of
Bhaal called out where it changes the rules. Within each page, **GemRB**
describes the upstream rule and **grb-js** describes the JavaScript port observed when the page was written. Data checks use separate installations. Distinguish the classic BG2 demo from BG2:EE and IWD:EE. The [archive survey](resource-archives.md#reproducible-installation-observations) records the exact EE index fingerprints.

For historical comparisons, see the [BG2:EE rules review](../archive/bg2ee/README.md). It compares 30 chapters of the supplied research draft with GemRB, flags conflicting examples and links to the relevant rules and tests.

## Gameplay order

| Priority | Mechanic                                                       | Start here                                                                                                                                                      |
| -------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | [Character creation and campaign start](character-creation.md) | Race, class, kit, alignment, ability rolls, starting XP and level, derived stats, skills, spells, gear, gold, and exact starting area, coordinates, and facing. |
| 2        | [Party, movement, and exploration](exploration.md)             | Selection and orders, clocks and pause, pathfinding, visibility, doors, traps, travel, and encounters.                                                          |
| 3        | [Combat and survival](combat.md)                               | Weapon reach, attacks per round, THAC0, AC, damage, ranged attacks, defenses, death, and recovery.                                                              |
| 4        | [Spells, saving throws, and effects](magic.md)                 | Learning and memorization, cast time, targeting, projectiles, saves, effect stacking, and status changes.                                                       |
| 5        | [Inventory, equipment, and loot](inventory.md)                 | Item records, charges, stacking, wielding, worn effects, containers, random treasure, and consumables.                                                          |
| 6        | [Merchants, inns, and temples](commerce.md)                    | Buy/sell prices, stock and restrictions, identification, stealing, drinks, rooms, cures, and donations.                                                         |
| 7        | [Dialogue, quests, and advancement](progression.md)            | Scripted choices, recruitment, journal entries, XP sharing, level-up, class progression, and reputation.                                                        |
| 8        | [Saving and restoring a campaign](persistence.md)              | Save eligibility, autosave, quicksave, area state, portable files, and the state that survives reload.                                                          |
| 9        | [Rendering the game world](rendering.md)                       | Tiles, EE water composition, grey and sepia (pause, Time Stop, dreams), and the port's rendering deviations from GemRB.                                         |

## How to verify a rule

The source locations use paths relative to the read-only GemRB checkout's
`gemrb/` directory. The linked [engine specs](../overview.md#spec-index) carry
detailed edge cases and tests. The [opening encounter audit](../archive/audits/feature-audit.md#integrated-dungeon-encounter)
traces a playable slice using original data. Use [port status](../port-status.md) for current implementation priorities.

The [worked examples](worked-examples.md) trace concrete starting positions,
combat rolls, saving throws, effect clocks, merchant prices, and the Waste
Golem quest. Use the [verification checklist](mechanics-verification-checklist.md)
to compare these and other mechanics with GemRB. The
[HUD behavior spec](../../web/hud-parity.md) covers how the same actions
are presented and dispatched in the browser.

## Engine law, by subsystem

The detailed rules the port is written against, each with GemRB cites (AGENTS.md rules
10 and 25). The gameplay pages above summarise and link to these. When a topic is
covered twice, merge it into one page instead of adding a second.

| Page                                                                       | Content                                                                                      |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [tick-loop.md](tick-loop.md)                                               | host loop, ticks, clocks, pause/fade, update order, actor scheduling                         |
| [pause.md](pause.md)                                                       | soft pause: what freezes, what greys, what keeps running                                     |
| [boot-order.md](boot-order.md)                                             | process start → Start script → LoadGame/EnterGame; how every host entry maps onto it         |
| [area-boot-sequence.md](area-boot-sequence.md)                             | area activation, script stagger, persistent NPCs at campaign boot                            |
| [area-placement.md](area-placement.md)                                     | entrance placement, live area transfer and return trips                                      |
| [bcs-interpreter.md](bcs-interpreter.md)                                   | BCS format, slots, block/trigger/action evaluation, action queue                             |
| [are-entities.md](are-entities.md)                                         | ARE layout + every entity record (verified strides from real BG2 data)                       |
| [cre-format.md](cre-format.md)                                             | CRE V1.0/V1.1 layout, quirks, round-trip contract (3154/3154 real)                           |
| [effects.md](effects.md)                                                   | effect record, timing modes, queue lifecycle, opcode dispatch                                |
| [stat-mods.md](stat-mods.md)                                               | combat hit chain: THAC0/APR/GetDefense/LuckyRoll, typed damage, ability rows                 |
| [saving-throws.md](saving-throws.md)                                       | SavingThrowType bitmask, five-d20 cache, C-unsigned halving                                  |
| [equipment-effects.md](equipment-effects.md)                               | ITM equipping fx, AC/weapon dice, regeneration, poison                                       |
| [projectiles.md](projectiles.md)                                           | PRO decode, flight, impact, cast-through-projectile                                          |
| [movement-pathfinding.md](movement-pathfinding.md)                         | DoStep math, navmap, searchmap flags, pathfinding, LOS                                       |
| [doors.md](doors.md)                                                       | door state machine, bash/pick/disarm, art swap                                               |
| [containers.md](containers.md)                                             | ground containers, random treasure, TileMap pick law                                         |
| [item-icons-and-trade.md](item-icons-and-trade.md)                         | stack model, slot-matrix equip, icons, paperdoll                                             |
| [thieving.md](thieving.md)                                                 | lockpick/bash/trap-detect/disarm/pickpocket laws                                             |
| [interaction.md](interaction.md)                                           | GemRB click law, cursor, right-click menu, mouse controls                                    |
| [dialog.md](dialog.md)                                                     | DLG runtime model + DialogHandler flow                                                       |
| [banter.md](banter.md)                                                     | banter + area-comment timer, verbal constants                                                |
| [rendering-order.md](rendering-order.md)                                   | draw/z-order stack, ground circles                                                           |
| [logging.md](logging.md)                                                   | LogEvent shape, fixed categories, live dev-console filter, every log site                    |
| [map-loading-and-drawing.md](map-loading-and-drawing.md)                   | area load/memory, terrain tiles, wall stencils, lighting, area animations, caches, host gaps |
| [actor-animations.md](actor-animations.md)                                 | stance/facing/orientation enum, walk cycles                                                  |
| [avatar-animation.md](avatar-animation.md)                                 | avatars.2da lookup, BAM blocks, horizontal reflection                                        |
| [savegame.md](savegame.md)                                                 | save dir layout, GAM/ARE/WMP, compression, port round-trip                                   |
| [casting-time.md](casting-time.md)                                         | casting-time initiative, speed factor, interruption window                                   |
| [casting-window.md](casting-window.md)                                     | spell-cast timing/sequencer window, concentration                                            |
| [spell-cast-opcode.md](spell-cast-opcode.md)                               | Spell:Cast (op 146) forced casts via the action bridge                                       |
| [spell-disruption.md](spell-disruption.md)                                 | hit/damage disruption, concentration checks                                                  |
| [spell-protection.md](spell-protection.md)                                 | spell protections, op 146/147 interactions, spell shield                                     |
| [spellbook-learning.md](spellbook-learning.md)                             | known/memorized bookkeeping, learn/scribe rules                                              |
| [wild-surge.md](wild-surge.md)                                             | wild surge roll, surge table, Nahal's reckoning                                              |
| [modal-states.md](modal-states.md)                                         | modal actions (bard song, turn undead, stealth), timing                                      |
| [condition-states.md](condition-states.md)                                 | STATE_* bitmask, condition application/removal                                               |
| [feats.md](feats.md)                                                       | IWD2 feat table, feat effects on combat/saves                                                |
| [weapon-immunity.md](weapon-immunity.md)                                   | weapon immunity, enchantment threshold, damage type                                          |
| [resurrection.md](resurrection.md)                                         | raise dead / resurrection, constitution loss                                                 |
| [area-spawns.md](area-spawns.md)                                           | spawn points, schedules, creature appearance                                                 |
| [fog-exploration.md](fog-exploration.md)                                   | fog of war, exploration, visibility rays                                                     |
| [game-area-lookup.md](game-area-lookup.md)                                 | area lookup, master area, area transitions                                                   |
| [script-object-matching.md](script-object-matching.md)                     | BCS object selectors, IDS matching, target resolution                                        |
| [journal.md](journal.md)                                                   | journal entries, sections, quest grouping                                                    |
| [mechanics-verification-checklist.md](mechanics-verification-checklist.md) | gameplay-rule audit sequence + evidence format                                               |
| [message-window-hud.md](message-window-hud.md)                             | message-window CHU geometry, MWinBG art, scrollbar + display resize laws                     |
| [gui-controls-draw.md](gui-controls-draw.md)                               | Button/ScrollBar DrawSelf + GUIAnimation laws, DI seams                                      |
| [gui-draw-chain.md](gui-draw-chain.md)                                     | View::Draw chain, screen-absolute convert terminus, event-space law, WM composition          |
| [gui-fonts.md](gui-fonts.md)                                               | fonts.2da + LoadFonts/GetFont resolution, glyph/color blit laws                              |
| [audio-system.md](audio-system.md)                                         | Audio system — architecture law, port map, and polish plan (r1625)                           |
| [bitmap-resources.md](bitmap-resources.md)                                 | MOS and BAM resources backed by PVRZ                                                         |
| [cre-v22.md](cre-v22.md)                                                   | CRE V2.2 (IWD2) — the record, as three sources describe it                                   |
| [gamedata-tables.md](gamedata-tables.md)                                   | Spec: GameData table-driven lookups                                                          |
| [interface-config.md](interface-config.md)                                 | Interface configuration law — `CoreSettings`, the CFG parse, and the clamps                  |
| [movies.md](movies.md)                                                     | Movie law — the player seam, `Interface::PlayMovie`, and the two codecs                      |
| [sdl-compat.md](sdl-compat.md)                                             | SDL compatibility layer — GemRB's SDL 2 driver on a JS SDL2                                  |
