# Part 4: The check, and how good it is

[Part 3, the network](3-the-network.md) · [Contents](README.md) · Next: [Part 5, in the game](5-in-the-game.md)

## 1. Why an answer is checked

The network is right most of the time, but not always, and it cannot say when it is wrong. Some of its mistakes can be told by simple tests. An icon that keeps its old shadow looks as it always did. One with a torn thing looks broken. So when in doubt, nothing is taken away.

## 2. What is refused

The check, `plausible` in the code, first mends the answer:

- **A hole.** A part inside the thing that is not of the shadow's color is given back, as in the black glass of a mirror.
- **A string or chain.** Six or more touching pixels that are lighter and more colorful than the shadow, and touch the thing, are given back.
- **Specks.** Up to six dark pixels that lie alone in the shadow go with it.

Then it throws the whole answer away if one of these is true:

- It is less than 4% of the picture. The network likes to nibble at the dark edges of stones.
- It has many colors. A shadow has one.
- It is not clearly darker than the thing.
- The thing would fall into crumbs without it. This saves the legs of a black spider.

## 3. What is taken all the same

These tests are guesses about what a mistake looks like, and some right answers look like that too. Until 2026-12-27 four icons of Baldur's Gate II kept their shadow although the network had found it:

| Icon        | Refused because               | But                                |
| ----------- | ----------------------------- | ---------------------------------- |
| flames      | the thing falls into pieces   | flames are pieces                  |
| purple tile | the shadow is not dark enough | its shadow is purple               |
| green gem   | the shadow is not dark enough | its shadow is green                |
| hammer      | it has many colors            | they are five greens, nearly black |

So there is one more test, and it uses what is special about these shadows: they have **the shape of the thing, only moved**. The check tries every move of up to 14 pixels and counts how well the thing's shape covers what was marked. If at least 60% agree, the answer is taken, even if the thing is in
pieces, the shadow is light, or it has several nearly black colors. The black spider gets 35%, so its legs stay.

## 4. The marks

`node --run measure` compares the network and the rules on examples where the right answer is known for every pixel. It gives three numbers:

- **Shadow left:** the share of the shadow that is still there. Less is better.
- **Thing lost:** the share of the thing that was taken away with it. Less is better, and it matters more: a hole in a sword is worse than a crumb of shadow.
- **Nearly perfect:** the share of pictures with at most one wrong pixel in a hundred. More is better.

![A table of nine kinds of examples, each with the marks of the rules, of the network before and of the new one](../measured/marks.png)

_The marks of 2026-12-27. "New network" is the one in the game since that day. The small models have a row of their own from the next training on._

## 5. Looking at real icons

Good marks are not yet a good picture. The examples are made, and real icons have no known answer. So the last step is always to look. Nobody wants to look at 2,000 icons, so `measure` draws those on which a mistake is likely:

- the thing falls into more pieces without its shadow: a string or a handle may be gone;
- the network is unsure of many pixels;
- the network and the rules say different things;
- and those that were hard before.

What is wrong there again and again is what the next training needs. The threads, the things with openings and the small models were all found this way.

Next: [Part 5, in the game](5-in-the-game.md)
