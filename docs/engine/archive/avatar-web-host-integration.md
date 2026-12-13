# Avatar resolution in the retired web host (2026-11-08)

Moved verbatim from [avatar selection](../mechanics/presentation/avatar-selection.md)
on 2026-12-13 (AGENTS.md rule 25). It describes how the old `apps/web` host
resolved actor bodies and cached per-stance BAMs before the engine port of
`CharAnimations` (`core/CharAnimations.js`) replaced it on 2026-11-20.

## Host integration

- `apps/web/sprites.js` `resolveActorBody`: (1) `animId > 0` →
  `findAvatarRow` → `{ resRef: prefixes[0] + "G1", source: "avatars", row }`
  (the bare-torso first file; e.g. type-0 rows like 0x6300 → `CHMB1`
  already carry the body digit so `CHMB1G1` exists); (2) last-resort
  `AM`+4-hex+`A1|A` probe, guarded `animId ≥ 0x2000` because lower AM files
  are spell effects — with the vendored table present this is reachable
  only when an override table misses the floor (deviation documented in
  decisions 2026-11-08).
- `apps/web/main.js` keeps a **per-stance BAM slot cache** on the sprite
  entry (`bams: Map<resRef, slot>`), so WALK (`MGLCG11`), READY (`MGLCG1`)
  etc. can be different files, unlike the single-BAM old path. Cycles are
  resolved with `stanceAnimRef`; a null law falls back to
  `cycleForStance(entry.bam, …)` on the READY file. Frames are decoded per
  `"resRef:firstFrame"` key; anim clocks re-key per resolved cycle.
  `loadStanceBam` keeps the primary `prefixG1` file in the same map (several
  laws return it as a stance file, e.g. VHR READY) and shares **in-flight
  promises** (`loadingBams`) between the renderer's fire-and-forget load and
  the initial `loadActorSprite` retry, so an orient > 9 actor whose READY
  lives in an `E` half-circle file is drawn on the first frame instead of
  waiting for the second call.
- Debug log (used by e2e): `… → RES (N cycles; avatars TYPE → READY s c …)`.
