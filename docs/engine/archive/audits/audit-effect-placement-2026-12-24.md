# Audit: where spell effects stand (2026-12-24)

The owner saw that many effects stand too high above the characters, asked for their place to be worked out from the middle
of the character's picture, and then for the math behind every effect and particle to be checked again. GemRB was
read as one source among several, not as the measure.

**Method.** For each of the 250 `VVC` records of BG2:EE, and each plain picture that a spell shows, the brightness-weighted
middle, top and bottom of its first 60 frames were measured against its anchor point. Opcodes 41, 140, 141 and 215 of all
spells were listed (some 1,300 uses). Two fights were replayed on a held clock, with every effect, projectile and particle asked for its place.
IESDP (`vvc_v1`, `pro_v1`, opcodes 41 and 141) says what the fields mean.

## Findings

1. **BODYMIDDLE-1. "Modify for height" means the middle of the body.** 69 records have that flag. Upstream adds the
   height of the bounding box (`Actor.cpp:8656`, `:8723`, `:8848`), which holds the weapon at its widest: 62 pixels for a fighter who
   stands, 138 for an orc priest and over 200 in some attacks. The pictures say otherwise. Shields, flames, sparks and swirls are painted
   around the anchor (their middle is within 8 pixels of it), and the signs that belong above the head (confusion, feeblemind,
   Larloch's hands) ask for exactly 32 more. Counted from the middle of a standing human, 26 above the feet, the first kind
   stands at 20 to 37 and the second at 57 to 60. IESDP calls the anchor the head; then every shield would be around the head.
2. **BODYMIDDLE-1, effects that are not attached.** Opcode 215 with parameter 0 puts the effect on the map at the target's feet, and the map draws it
   with a height of 0. Records with the flag, among them Dispel Magic (36 spells), stood on the ground.
3. **SPELLHIT-1. A height added twice.** `fx_visual_spell_hit` adds 45 to every picture (`FXOpcodes.cpp:4632`, "empirical"). That is right for the
   plain pictures of earth and water, whose anchor is at their top. Air (`SHAIR`, 98 uses) has a record with its own 32, so
   its middle was 106 above the feet. Flame Strike and Holy Smite stand on the ground and were lifted off it.
4. **SPARKTRAIL-1. The sparks of a projectile were somewhere else.** `Projectile.cpp:2019` and `:1820` hand over the place on the screen,
   and `Map::Sparkle` (`Map.cpp:3330`) takes it for a place on the map. So the trail hung as far from the flight as the view was
   scrolled, and the height of the flight was taken off twice. Inside its column the sparks were placed 11 to 30 pixels to the right of
   the middle (`Particles.cpp:212`).
5. **SPARKTRAIL-1, their life.** They sank in rows, one pixel per tick, at full brightness for some seven seconds. Four of the five
   colors of `sprklclr.2da` were shown in the last five ticks only, and the first is nearly white, so every spark was a white dot.
   IESDP: a projectile's sparks look like the shower of opcode 41.
6. **SPARKTRAIL-1, orange.** The table has 12 rows for 13 numbers, of which 0 is unused. Upstream counts the rows and stops one short, so
   orange (12) is never read and orange sparks are black.

7. **LIGHTSPOT-1.** The glow on the ground below a projectile (flag 0x40, 30 records) goes through the projectile's palette
   (`Projectile.cpp:1968`). Its 128 steps of brightness are then colors of the sparks, which makes a colored ring.

**In order.** The casting glow (hands, 24 above the feet), projectiles in flight, effects attached without the flag (their middle
is 5 to 45 above the feet, as painted), explosions (EXPLCUSTOM-1) and the frame rates of the records.
