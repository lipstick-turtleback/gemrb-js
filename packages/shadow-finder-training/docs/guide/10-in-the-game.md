# Chapter 10: In the game, and what is still open

[Chapter 9, the check](9-the-check.md) · [Contents](README.md) · Next: [Chapter 11, the network in code](11-in-code.md)

_About 5 minutes._

## 1. From an icon to a soft shadow

This happens when a player switches on the finer icons:

1. The icon comes out of the game's files. Nothing on the disk is changed.
2. The network marks its shadow, in about 17 ms on an Apple M4. It runs beside the game, so nothing stops; until it is done the icon shows as it is.
3. The [check](9-the-check.md) looks at the answer.
4. The shadow is cut out, and the thing alone is enlarged and gets a smooth edge.
5. A new shadow is made of the old one's shape, blurred over 2 to 3 pixels, and drawn under the thing.

This is the third picture of the dagger in Chapter 4, for every thing in the game. The finished picture is kept in the browser, so this is done once. [Soft shadows](../../../finer-pictures/docs/how-it-works.md#soft-shadows) has the details.

## 2. Most of the work is not the network

What it took to get from a network that works to one that players use:

- **Fast enough.** 17 ms for an icon. At first the search held up the enlarging, one icon after the other. With threads of its own, preparing all pictures took 82 seconds and not 132.
- **Small enough.** 412 KB, since half as many digits for each number are enough.
- **Not in the way.** An icon keeps its old look until the new one is there.
- **Old pictures.** Browsers keep finished icons. Each new network needs a new version number, or players go on seeing the old ones.
- **Rights.** The games' art never leaves the player's computer. In git are only scripts, numbers, and pictures that scripts drew.
- **Done again by others.** Seven commands and a README. Somebody else can train it tonight.
- **Apart.** The network does not know the game, and the game does not know the training. Each is a package of its own.

> **Lesson 25. Plan for what comes after the training.** Speed, size, rights, versions, and somebody who has to do it again.

## 3. When the network cannot run

Three kinds of pictures do not go to the network:

- **The figure in the inventory.** Its shadow is half transparent, and nothing else in these pictures is. That alone tells it.
- **Pictures over 72 pixels.** The network learned from icons up to that size, so the rules do these.
- **Everything, if its file does not load.** The rules take over, and the log says why.

## 4. A new network for the game

A trained network is a file of 412 KB with numbers and nothing else, no art. Its way into the game is short: measure it, look at the pictures, copy the file, and raise the version of the kept icons, or players go on seeing the old ones. The steps are in [the README](../../README.md#into-the-game).

A better score is not always a better picture. The network of 2026-12-27 was better in the marks of every kind, yet two lyres lost more strings than before.

## 5. What is still open

A story without open ends would not be honest.

**About the shadows:**

- **Nobody has marked real icons by hand.** All marks are for made examples. On real icons we only look. A hundred of them marked by hand would be the most useful next step.
- **The number of layers was never compared,** only their widths ([Chapter 8](8-our-choices.md#4-why-twelve-layers)).
- **A necklace keeps its shadow.** Everybody sees it on `IAMUL02`. The network finds most of it, but not all, so the check does not believe it. Loosening the check would let the dark sides of bottles through, so this has to come from better training. A trial of 20 minutes with the newest examples took the shadow off, all but a few specks.

**About the games:** telephones and tablets wait for somebody to try them. One game is the target, and its relatives wait. There are still things in it that are not right, and [a list of them](../../../../docs/engine/found-issues.md).

## 6. Back to the box

Remember the box in the cupboard, with four discs from the year 2000.

The files on discs like these can be read. The new edition of the same game, bought once, opens in a browser, on a computer with a processor that nobody had thought of when it was made. No shop has to agree. The letters are sharp, the leather has its grain, and under the sword lies a soft shadow, because a formula with 205,857
numbers has learned in two nights what an artist meant.

It took a whole engine and one very small network. Between the two there are more parallels than one would think. Both times the way was the same: look for what lasts, look how others did it, try something small, look at what comes out, and be suspicious of your own cleverness. And both times what counted was not the program. It was the pictures
that people made a quarter of a century ago. We only wanted to go on seeing them.

---

**The story ends here.** Programmers can go on with [Chapter 11, the network in code](11-in-code.md). Whoever wants to try it with others finds exercises and questions in the [workshop](../workshop.md).
