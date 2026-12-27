# What is left

[Port status](port-status.md) · [Beyond GemRB](beyond-gemrb.md) · [Open findings](found-issues.md) · [How to do a round](verification/porting-ruleset.md)

Every source file, class method and script name of GemRB has its place here, and what Baldur's Gate II: Enhanced Edition uses is
ported and tested. Copying more of GemRB is therefore no longer the main work. Numbers are only in the generated
[port status](port-status.md).

## For Baldur's Gate II: Enhanced Edition

In this order:

1. **Play the campaign through.** Its parts are tested one by one, also with [prepared saves](verification/debug-saves.md) and
   [150 pictures](../../tests/pictures/README.md). Nobody has played it here from the first dungeon to the end of Throne of Bhaal.
2. **Close the [open findings](found-issues.md)**, those that a player can see first.
3. **Compare with the game, not only with GemRB.** GemRB has faults of its own. A rule counts as right when the game's data, texts and
   art agree with it. What differs is marked in the source, tested and listed in [Beyond GemRB](beyond-gemrb.md).
4. **Looks and speed:** [rendering](../../packages/engine-docs/mechanics/presentation/rendering.md) and [the retina plan](plans/retina-plan.md), whose last open step is
   the map.

## Partial files

A file stays partial until somebody has compared it with GemRB's line by line. The largest real gap is in the creature files: the formats of
classic Icewind Dale and GemRB's own, which no Enhanced Edition uses. The rest are headers whose share was estimated by hand.
The [status report](port-status.md#prioritized-remaining-work-by-remaining-loc) lists them by size.

## After that

BG1:EE with Siege of Dragonspear is worked on next to BG2:EE since 2026-12-27, and Icewind Dale: Enhanced Edition follows (owner requests). It was played by script [from Candlekeep through the Nashkel mines](archive/audits/audit-bgee-campaign-2026-12-27.md); chapters 3 to 7 have not been played. Icewind Dale II and
Planescape: Torment: Enhanced Edition wait until BG2:EE is right (owner directive, 2026-12-23). What was found out about them is in the open findings and in the older plan below.

## The older plan

This page was a plan in nine phases with a report on each round, 3,000 lines long. Phases 0 to 4 and 6 were closed; it was cut
down on 2026-12-25. Read the [older version](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/remaining-parts-plan.md), or
the last one with `git show 23db0751d:docs/engine/remaining-parts-plan.md`.
