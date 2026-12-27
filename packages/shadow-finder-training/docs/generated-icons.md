# The generated icons

The training does not live on the games' icons alone. Scripts draw icons too, as many as are wanted, and here are 1,000 of them. **No game art is in them**, so they may be shown, shared and used to try things out.

[![180 generated icons with numbers and names, each without its shadow on the left and with it on the right: lanterns, robes, keys, necklaces, webs, flails and more](generated/page-1.png)](generated/page-1.png)

_Page 1 of 6. The others: [2](generated/page-2.png), [3](generated/page-3.png), [4](generated/page-4.png), [5](generated/page-5.png), [6](generated/page-6.png). Of each pair the left one is the thing alone, the right one the same thing with a painted shadow._

## What they are for

A network learns from a question with its answer. The right picture of a pair is the question: _which pixels are shadow?_ The left one is the answer. For the games' own icons nobody ever wrote that answer down. For these it is always known, since the script that painted the shadow knows each pixel of it.

They are needed for what the games have too few of. There are hardly any spiders, harps or cages among the real icons, and these are what the network got wrong. A script draws a hundred of them in a moment.

They need not be pretty. What counts is how a thing and its shadow meet.

## What there is

48 kinds, from four scripts in `packages/shadow-finder-training/examples/`:

| Script             | What it draws                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `draw-models.js`   | small models with light on them: cloak, robe, halberd, dagger, harp, lyre, necklace, crystals, flames, flail, boots, lantern, keys, bow, tile, helmet, bottle |
| `draw-thing.js`    | thin, dark, in pieces, or cut like a gem: cord, chain, spider, harp, bow, mace, dark frame, coil of rope, small pieces, flail, cloak, gems, twig              |
| `draw-threads.js`  | on a thread, or a thread itself: beads, links, strap, bag on cords, strung bow, laces, tangle, whip, strands                                                  |
| `draw-openwork.js` | with openings and many edges: lyre, web, crossed sticks, shackles, skeleton, heap, wreath, thorns, cage                                                       |

[All 48 kinds on one page](all-kinds.png), six of each.

## How one is made

1. **A number is all it starts from.** The same number always gives the same icon, so none has to be stored.
2. **The number chooses a kind**, then its shape, size, turn, material and colors. Two in five models are dark, since dark things are the hard ones.
3. **The shadow is painted** (`cast-shadow.js`): the thing's own shape, moved by some pixels, in one dark color, below the thing. How far and which color is left to chance, in the way of the games: 40 in 100 are pure black, most others nearly black with a tint, a few lighter. Some have a lighter rim or are a little uneven.

In the training one drawn icon in five gets no shadow at all, so that the network learns to say "none". On these pages all have one, to have something to compare.

## Draw new ones

In the folder `packages/shadow-finder-training/`, after `npm install` and `npx playwright install chromium`. No game is needed:

```sh
node --run generated
```

That draws 1,000 others each time, in a few seconds, into `_output_/examples/generated/`.

| Option         | What it does                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| `--count 200`  | so many, up to 10,000                                                                                      |
| `--first 5000` | begins with the icon of this number: the same pages again. Each page says how it was made                  |
| `--readme`     | draws the pages of this document again, always the same icons. Needed after a change to how they are drawn |

## Train with them alone

```sh
node --run train -- --only generated --minutes 10
```

This needs no game either. How good such a network is on real icons only `measure` can tell, and that needs a game. More on it in [the README](../README.md#real-icons-generated-ones-or-both), and as an exercise in [the workshop](history.md#the-workshop).
