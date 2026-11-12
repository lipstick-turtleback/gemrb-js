# Baldur’s Gate II gameplay mechanics

This reference follows a game from character creation through the opening
dungeon, combat, magic, equipment, commerce, progression, and persistence.
It covers classic BG2: Shadows of Amn as implemented by GemRB, with Throne of
Bhaal called out where it changes the rules. Within each page, **GemRB**
describes the upstream rule and **grb-js** describes the JavaScript port (current
as of round 231). The real-data tests use the original BG2 demo, which has a smaller
resource set than a full installation.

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

## How to verify a rule

The source locations use paths relative to the read-only GemRB checkout's
`gemrb/` directory. The linked [engine specs](../overview.md#spec-index) carry
detailed edge cases and tests. The [opening encounter audit](../specs/feature-audit.md#integrated-dungeon-encounter)
traces a playable slice using original data. Use the port status on each page
when deciding whether a mechanic can be exercised in the browser, through
scripted actions, or only in synthetic fixtures.

The [remaining coverage](coverage.md) page lists larger BG2 mechanics for
which this reference has entry points or partial findings. It also points to
presentation and data-format references for lower-priority systems.

The [worked examples](worked-examples.md) trace concrete starting positions,
combat rolls, saving throws, effect clocks, merchant prices, and the Waste
Golem quest. Use the [verification checklist](../specs/mechanics-verification-checklist.md)
to compare these and other mechanics with GemRB. The
[HUD behavior spec](../../web/hud-parity.md) covers how the same actions
are presented and dispatched in the browser.
