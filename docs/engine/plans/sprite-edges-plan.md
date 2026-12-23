# Softer edges and coloured glows for creatures

Status: idea, nothing built. Owner request (2026-12-23), for later. Related: [sharp text](retina-plan.md).

## Why

Creature frames are 8-bit pictures: a pixel is either drawn or not. At 4K the staircase along a horn or a
wing is the hardest edge left on the screen.

## What to build

One pass over the frame's own shape can serve both wishes:

- **Soft edge.** A pixel at the rim becomes partly transparent, so the ground shows through it.
- **Glow.** The same rim, one or two pixels outside the shape, tinted green for friends, grey for neutrals
  and red for enemies. The outline that exists today is Debug → World → Overlays → Highlight creatures.

## How it stays cheap

- The rim is found in the shader that already draws the sprite, from the four or eight neighbours of a pixel
  in the frame's texture. No blur pass and no extra picture per creature.
- Frames need one empty pixel of margin, or the glow is cut off at the frame's border.
- The step runs when the creature is drawn into the world, before the picture is enlarged and before FSR.

## To find out first

- FSR sharpens edges again. Compare softening at normal size with drawing creatures at twice the size.
- Shadows, invisible and blurred creatures already use transparency. Their rim must not become darker.
- Creatures are drawn in parts (body, weapon, helmet, shield). A glow belongs to the whole, not to each part.
- Walls cover creatures by dithering. The glow must not shine through a wall.
- Measure the frame time in the Saradush fight, with the pass on and off, on normal and sharp-text settings.

The engine keeps asking for a plain blit. Like sharp text, this belongs in the drawing layer (`@grb/sdl`),
behind a switch, off until it has been compared side by side.
