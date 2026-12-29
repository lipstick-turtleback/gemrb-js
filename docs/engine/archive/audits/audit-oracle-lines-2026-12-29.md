# GemRB 0.9.6 citation review

Ranges that collapsed to one line during the source refresh included deleted functions.
The byte-swap helpers, ownership transfer in VEFObject, path cost defaults and palette helper
need the previous revision as provenance. The unused spell depletion overload disappeared.
Other ranges need the current definitions for modal windows, class abilities, healing,
paperdoll materials, blur and ground circles.

Four differences affect the port beyond citation maintenance. See
[closed findings](../../found-issues-archive.md) for movement probes, cutscene recovery,
one-way encounters and light sprites.

## Applicability to this port

The previous archive (`cf82209b`) was already development code after 0.9.5.
Its NEWS lists pathfinding, audio occlusion, intoxication, effect stacking,
modal feats and hidden options. The port already has the path scheduler,
SpatialMonitor, EffectQueue stacking checks, portrait snapping and GUIOPTExtra.
The 0.9.6 release list alone is insufficient reason to replace them.

Compared with the [local corrections](../../beyond-gemrb.md), these four changes
are useful and compatible with the following safeguards.

- Probe the actual next pixel once. The older scan can bump an actor several
  steps away. Keep fractional carry, range checks and the four-pixel wall test.
- Step directly after the backoff check. Proximity alone should not trigger a
  replan or grant a scripted effect. Keep explicit NPCBump effects and normal
  collision recovery.
- Preserve the forward link even where there is no return. Copy each direction's
  metadata separately, including the independent encounter arrays (WALK-1).
- Store alpha directly in ARGB32 light pixels. Keep the port's row fill for
  circles (LIGHTROUND-1) and isolation from the sparks' palette (LIGHTSPOT-1).
  At four bytes per pixel a 255 by 255 light needs 260,100 bytes.

Both light callers pass fields wider than the byte argument of CreateLight.
Scripted animations also check nonzero brightness before allocation
(`ScriptedAnimation.cpp:460–462`). Projectiles check just the light flag
(`Projectile.cpp:323–325`). Preserve the two different gates.

## Docks occlusion (FLIGHTWALL-1)

The full-size BG2:EE projectile strip revealed a diagonal gap across the flying
spark. At 90 ms the BGLRY projectile in AR0300 was at (4297, 3126) and its
height was 50. The WED barrel outline at (4281, 3062), size 85 by 62, has
baseline (4281, 3107) to (4366, 3124). The engine classified the projected
sprite at (4297, 3076) behind the barrels despite the projectile passing in front.
The ground glow was intact. Use the ground position for the side of a baseline,
keep the sprite's vertical offset and check both sides of the line.
