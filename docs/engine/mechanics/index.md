# Baldur’s Gate II gameplay mechanics

This reference follows a game from character creation through the opening
dungeon, combat, magic, equipment, commerce, progression, and persistence.
It covers classic BG2: Shadows of Amn as implemented by GemRB, with Throne of
Bhaal called out where it changes the rules. Within each page, **GemRB**
describes the upstream rule and **grb-js** describes the JavaScript port observed when the page was written. The real-data tests use the original BG2 demo, which has a smaller
resource set than a full installation.

For Enhanced Edition, see the [BG2:EE rules review](bg2ee/README.md). It compares 30 chapters of the supplied research draft with GemRB, flags conflicting examples and links to the relevant rules and tests.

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
detailed edge cases and tests. The [opening encounter audit](../specs/feature-audit.md#integrated-dungeon-encounter)
traces a playable slice using original data. Use [port status](../port-status.md) for current implementation priorities.

The [worked examples](worked-examples.md) trace concrete starting positions,
combat rolls, saving throws, effect clocks, merchant prices, and the Waste
Golem quest. Use the [verification checklist](../specs/mechanics-verification-checklist.md)
to compare these and other mechanics with GemRB. The
[HUD behavior spec](../../web/hud-parity.md) covers how the same actions
are presented and dispatched in the browser.
