# Chapter 7: The network and its training

[Chapter 6, the examples](6-the-examples.md) · [Contents](README.md) · Next: [Chapter 8, our choices](8-our-choices.md)

_About 5 minutes._

This chapter explains the idea. Why the network has this shape and what else we could have used is in [Chapter 8](8-our-choices.md). The same in code, layer by layer, is in [Chapter 11](11-in-code.md).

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

## 4. The first night

It was a little before one in the morning on 26 December when the first network went into the game. It was a small one, with 52 thousand numbers, and it had trained for ten minutes. It left 7.0% of the shadow on ordinary items, where the rules leave 16.4%. And it took 1.3% of the thing, not 7.4%. The halberd had its handle back.

At 02:38 a larger one took its place, with 206 thousand numbers and about half an hour of training: 3.2% and 0.8%. Then the computer went on through the night.

> **Lesson 15. Go once through everything with something small.** Examples, training, measuring, and showing it in the game: all of it existed after one evening. From then on every idea could be tried in minutes.

What does a computer do in such a night?

## 5. One step of learning

1. Make 16 new examples.
2. Let the network say for each pixel how sure it is that this is shadow, from 0 to 1.
3. Compare that with the right answers. To be sure and wrong counts much more than to be unsure.
4. Work out for each of the 205,857 numbers in which direction it would have made the answers better, and move it a little that way.

This happens about four times a second on an Apple M4, for hours. The graphics card does it, through a browser without a window.

## 6. Rounds, and the average

**Rounds.** The learning rate falls along a cosine curve over about two hours. A new network starts with larger steps in the first round. Resumed training uses smaller steps and restores the best average with fresh Adam state about once an hour.

**The average.** Learning swings: now it is better at harps, now at cloaks. We noticed it on 26 December, when a new training was better at drawn things but a little worse at ordinary items: 2.2% of the shadow left, 1.7% before. Somebody took the mean of the two networks, number by number, and it had the strengths of both.

So the network that is kept is not the latest one but an average over about 2,000 steps. The swings cancel out, and the average is better than most single steps.

> **Lesson 16. Training is noisy.** The latest network is not the best one. Keep the best, and keep a copy of the one before.

## 7. Learned, or only remembered?

A network could learn 3,000 icons by heart and be useless for the next one. So one item in eight of Baldur's Gate II is kept apart, 214 icons, and never learned from. All pictures of one item, and those that look the same, stay together on one side.

Every half minute the network answers examples made from those icons and of all drawn kinds, always the same ones. Its score is the share of pixels that both it and the right answer mark, of all that either marks. Only a better score is saved.

When a kind of example is added to the test, scores before and after cannot be compared. The marks of `measure` can, since each kind has a row of its own ([Chapter 9](9-the-check.md#1-the-marks)). So the 7.0% of the first night can still be set beside the 1.3% of today.

> **Lesson 17. Fix the test before you improve anything, and never change it to look better.** When something new has to be measured, add a mark.

Next: [Chapter 8, our choices: the tools and the shape of the network](8-our-choices.md)
