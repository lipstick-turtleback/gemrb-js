# Part 3: The network and its training

[Part 2, the examples](2-the-examples.md) · [Contents](README.md) · Next: [Part 4, the check](4-the-check.md)

This part explains the idea. The same in code, layer by layer, is in [Part 6](6-in-code.md).

## 1. What a network is

A network is a long formula. The pixels of an icon go in, and one number for each pixel comes out: how much it looks like shadow. In between are 205,857 numbers that say how the pixels are added up. At first they are random and the answers are nonsense. Training means changing them bit by bit until the answers are right.

Nobody writes into the network what a cloak is. Nobody can read it out of the numbers either.

## 2. What it sees

For each pixel it gets six values:

1. Is there anything at all?
2. to 4. Red, green and blue, with the dark colors spread out. Black and nearly black look the same to us, but that small difference often tells a cloak from its shadow.
3. How light it is.
4. How many of the pixels around it have exactly its color. A shadow is flat, and a thing hardly ever is.

## 3. Small, then large again

To tell a handle from its shadow one has to see the whole halberd. To mark the right pixels one has to look closely. The network does both:

- **Down.** It looks at the picture, halves it, looks again, and so on three times. An icon of 72 pixels is only 9 wide then, and one step there spans 8 pixels. This is where it sees what kind of thing it is.
- **Up.** Then it doubles the size three times. Each time it gets back what it had seen at that size on the way down, so the fine edges are not lost.

Drawn on paper this has the shape of a U, and so it is called a U-Net. What it says about a pixel depends on an area of 63 by 63 pixels around it, nearly the whole icon.

## 4. One step of learning

1. Make 16 new examples.
2. Let the network say for each pixel how sure it is that this is shadow, from 0 to 1.
3. Compare that with the right answers. To be sure and wrong counts much more than to be unsure.
4. Work out for each of the 205,857 numbers in which direction it would have made the answers better, and move it a little that way.

This happens about four times a second on an Apple M4, for hours. The graphics card does it, through a browser without a window.

## 5. Rounds, and the average

**Rounds.** Large moves find better ways, small ones finish what was found. So the training goes in rounds of 20 minutes: each begins with large moves and ends with small ones. The score often falls when a round begins and is best when it ends.

**The average.** Learning swings: now it is better at harps, now at cloaks. So the network that is kept is not the latest one but an average over about 2,000 steps. The swings cancel out, and the average is better than most single steps.

## 6. Learned, or only remembered?

A network could learn 3,000 icons by heart and be useless for the next one. So one item in eight of Baldur's Gate II is kept apart, 214 icons, and never learned from. All pictures of one item, and those that look the same, stay together on one side.

Every half minute the network answers examples made from those icons and of all drawn kinds, always the same ones. Its score is the share of pixels that both it and the right answer mark, of all that either marks. Only a better score is saved.

When a kind of example is added to the test, scores before and after cannot be compared. The marks of `measure` can, since each kind has a row of its own ([Part 4](4-the-check.md#4-the-marks)).

Next: [Part 4, the check, and how good it is](4-the-check.md)
