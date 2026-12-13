# Thieving host seam in the retired sim

Moved verbatim from [thieving](../mechanics/characters/thieving.md) on 2026-12-13
(AGENTS.md rule 25). It describes the retired `@grb/sim` stand-ins for thieving
stats and slot lookups, not the engine.

## Host seam

- Model stats: `actor.thieving = {lockpicking, traps, pickpocket, luck}`
  (explicit — the legacy ×10 CRE skill bytes are **not** read, see
  cre-format spec). `packages/sim/src/interaction.js` menu gating reads
  `actor.thieving` (falls back to a host-attached `cre.skills`).
- Synthetic web PC: thieving 18/15/18/0, STR 18/00, level 1, gold 0
  (logged synthetic, like its HP).
- `findSlot` seam: victim `cre.itemSlots` (0xffff empty) + `cre.items` +
  SLOTTYPE layout. CRE record flags stand in for ITM header flags until the
  inventory UI round lands real ITM parsing.
- Deviations: no audio (sounds are events), no PC inventory (stolen items
  are events; gold pays into `pc.gold`), `GroundContainer` is not a
  `Scriptable` so trigger lists are recorded, not consumed, and hostility
  tables (`AttackedBy`) are logged until the combat round.
