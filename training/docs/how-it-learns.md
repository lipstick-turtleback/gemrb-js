# How the shadow finder learns

**What it learns from.** Nobody marked the shadows of the game's icons, so the examples are made (`examples/make-example.js`): a bright icon, whose shadow the rules find well, loses it, is darkened, tinted or given a black
lining, and gets a new shadow the way the artists did it. The answer is then known for each pixel. One example in four is a picture as it is: a bright icon, a stone behind a spell or a carved sign, which have dark edges and
no shadow. Icons that fall apart when the rules cut them are left out, or their mistakes would be taught.

- **More games** (owner request 2026-12-26). Icewind Dale's icons are painted the same way and join in when the game is in the folder of the games. Of its 1,019 icons 304 show a new thing; the others are Baldur's Gate's, some in another color,
  or scrolls that all look alike (`newOnes`). They are only learned from: the test keeps its 214 icons, so marks can be compared.
- **Icons that never had a shadow** (owner request 2026-12-26). Baldur's Gate (Enhanced Edition) adds 483 of its 1,355 icons. Most are small, and 386 have no shadow at all, unlike those of Baldur's Gate II. They are the best to learn from: nothing has
  to be cut off first, so the thing below the new shadow is exactly what the artist painted. One is left out, bracers with a pink shadow that the rules do not know (`WRONG`). Its
  expansion, Siege of Dragonspear, adds 218 more, 101 of them without a shadow.
- **Icewind Dale II** (owner request 2026-12-26) adds the most, 604 of its 1,290 icons: potions, wands, keys, necklaces. They are painted the same way, and 290 have a shadow.
- **The first Icewind Dale** of 2000 has 272 that its Enhanced Edition lacks, 208 of them without a shadow.
- **Scrolls that show a spell** (`SPWI…`, `SPPR…`, and `ISCR…` that fill their whole square) are pictures and not things, about 180 in Icewind Dale II alone. A shadow painted on such a square teaches little, so those of the added games are examples of pictures without a shadow.
- **Things drawn by the script** (owner request 2026-12-26). 15 examples in a hundred, one in five until 2026-12-27: cords, chains, spiders, harps, bows, black handles, dark round frames, coils of rope, handfuls of small
  pieces, cut gems with four to nine corners, flails, cloaks and twigs, in many colors. Their shadows fall to all sides, and some are gray, brown or blue, as those of gems. A dark one keeps its shadow at the lower right: only the
  place tells the two apart. The games have few of them, and the network got them wrong most.
- **Things on threads** (owner request 2026-12-26, `examples/draw-threads.js`). One example in twelve: necklaces of beads, chains of links, collars, bags on cords, strung bows, laces, tangled wire, whips and strands. Of 1,840 large real icons 40 fell into more pieces without their shadow, among them a bag that lost its cords (OHNISL1) and a bow that lost its string (IBOW19B). The chain among the drawn things is only a dashed line, and those of the games are beads or rings. Their shadows are always at the lower right. They have their own mark, and 32 of them are in the score; so the score is not comparable with one from before (the network in the game had 0.9718, 0.9593 with these in the test, and 0.9311 since things with openings are in it too), but all marks of `measure` are.
- **Things with openings** (owner request 2026-12-26, `examples/draw-openwork.js`). One example in 16: lyres, webs, crossed sticks, shackles, skeletons, heaps of bones, wreaths, thorns and cages. They were chosen by looking at 1,840 large real icons and at the marks of each drawn kind. Harps (20% of the shadow left) and links (21%) were the worst, and of the real icons a lyre (ILYRE), shackles (BDSHACKL), a web (BDSILK01) and crossed sticks (IMISC8G). Handfuls of small pieces were not worth more examples: 6.3% left and 0.5% lost. Their shadows are at the lower right too, and they have their own mark.
- **Small models** (owner request 2026-12-27, `examples/draw-models.js` on `examples/model-pen.js`). 15 examples in a hundred: 17 kinds of things made of rods, balls, plates and cloth, each part with a height at every point, and light from the upper left on them. Shape, size, turn, stretch, mirroring, material, light and shadow are left to chance; one takes about a thousandth of a second.
  Without chance the same things are the first picture of the README. They have a mark of their own and 32 of them are in the score, so the score is again not comparable with one from before; the marks are.
- **Known shadows** (owner request 2026-12-27, `examples/known-shadows.js`). 16 real icons whose answer follows from how far the shadow was moved: harps, lyres, flames, crystals, sticks, ropes. Of the icons used, 15 in a hundred are one of these, as they are or recolored. Of 36 looked at 16 were good. The way fails on black things and on black holes in a thing (helmets, eyes, dark cloaks), so those are not among them,
  nor are the necklace IAMUL02 and the robe OHRICLK1, whose answers had wrong bits; drawn necklaces and robes stand in for them. An item that the test has is never taken.
- **Shadows to the left.** One in fifteen falls to the left, as on three crystals of the game; of the models one in eight.
- **The average is kept, not the latest.** Learning swings: it gets better at one kind and a little worse at another. So what is scored and saved is the average of the numbers over the last 2,000 steps or so (`learning/average.js`).
  It was found by mixing two networks: the average did as well as the better of the two at nearly everything.

**Rounds.** Large steps find better ways, small ones finish what was found. So the training goes in rounds of about 20 minutes, each from large steps to small ones (`learning/pace.js`), and one can stop at any time and lose little.

**Which real icons to look at.** They have no known answer, but where a mistake is likely can be told: the thing falls into more pieces without its shadow, the network is unsure of many pixels, or it differs from the rules. `measure` draws the
first 50 of each kind and 46 that were hard before (`reports/hard-icons.js`), each kind on a picture of its own with a text that says what to look for. It found a purple tile that keeps its purple shadow (IMISC85) and a pendant that loses its cord (OHNISL1).

The examples are made from the game's art, so they stay out of git. The numbers of the network have no picture in them.
