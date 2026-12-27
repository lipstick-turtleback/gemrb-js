# Chapter 9: The check, and how good it is

[Chapter 8, our choices](8-our-choices.md) · [Contents](README.md) · Next: [Chapter 10, in the game](10-in-the-game.md)

_About 6 minutes._

## 1. The marks

`node --run measure` compares the network and the rules on examples where the right answer is known for every pixel. It gives three numbers:

- **Shadow left:** the share of the shadow that is still there. Less is better.
- **Thing lost:** the share of the thing that was taken away with it. Less is better, and it matters more: a hole in a sword is worse than a crumb of shadow.
- **Nearly perfect:** the share of pictures with at most one wrong pixel in a hundred. More is better.

![A table of nine kinds of examples, each with the marks of the rules, of the network before and of the new one](../measured/marks.png)

_The marks of 2026-12-27. "New network" is the one in the game since that day. The small models have a row of their own from the next training on._

This is the whole way in one table:

| When            | What was new                                              | Shadow left | Thing lost |
| --------------- | --------------------------------------------------------- | ----------- | ---------- |
| 25 Dec, evening | Rules, no network                                         | 16.4%       | 7.4%       |
| 26 Dec, 00:49   | A first network with 52 thousand numbers                  | 7.0%        | 1.3%       |
| 26 Dec, 02:38   | A larger one with 206 thousand, trained for half an hour  | 3.2%        | 0.8%       |
| 26 Dec, morning | A night of training, a second game, things that are drawn | 1.7%        | 0.4%       |
| 27 Dec, morning | A second night, with necklaces, webs and cages            | 1.3%        | 0.4%       |

_For ordinary items that the network never learned from. The numbers were written down on the day. How many examples were measured changed in between, so read them as a direction and not to the last digit._

The network itself was hardly touched after the first night. So where did the later progress come from?

## 2. Looking at mistakes

Good marks are not yet a good picture. The examples are made, and real icons have no known answer. So the last step is always to look. Nobody wants to look at 2,000 icons, so `measure` draws those on which a mistake is likely:

- the thing falls into more pieces without its shadow: a string or a handle may be gone;
- the network is unsure of many pixels;
- the network and the rules say different things;
- and those that were hard before.

What is wrong there again and again is what the next training needs:

| What was seen                                    | What was done                                                                                 | What came out                                                                                                                     |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Thin black things lose pieces                    | A script draws thin black things, one example in ten                                          | Two trainings of four minutes, without them and with: 44% and 28% of the shadow left on thin things, 10% and 4% of the thing lost |
| Shadows that fall to the left stay               | One painted shadow in fifteen falls to the left                                               | 81% left before, 8% after a trial of five minutes                                                                                 |
| Necklaces, webs, cages and lyres are the worst   | Two more scripts, each with a mark of its own                                                 | On threads from 10.0% to 1.6%, with openings from 13.6% to 3.8%, after a night                                                    |
| Flames, crystals, robes and lyres are still weak | Small models with light on them, 17 kinds, and 16 real icons whose answer could be worked out | In the training since 27 December; a long training has not been measured yet                                                      |

> **Lesson 21. Let mistakes choose the next examples.** More of the same did little. A few of the missing kind did much.
>
> **Lesson 22. Change one thing, and compare with and without it.** Two trainings of four minutes were enough to decide.

## 3. Why an answer is checked

The network is right most of the time, but not always, and it cannot say when it is wrong. Some of its mistakes can be told by simple tests. An icon that keeps its old shadow looks as it always did. One with a torn thing looks broken. So when in doubt, nothing is taken away.

## 4. What is refused

The check, `plausible` in the code, first mends the answer:

- **A hole.** A part inside the thing that is not of the shadow's color is given back, as in the black glass of a mirror.
- **A string or chain.** Six or more touching pixels that are lighter and more colorful than the shadow, and touch the thing, are given back.
- **Specks.** Up to six dark pixels that lie alone in the shadow go with it.

Then it throws the whole answer away if one of these is true:

- It is less than 4% of the picture. The network likes to nibble at the dark edges of stones.
- It has many colors. A shadow has one.
- It is not clearly darker than the thing.
- The thing would fall into crumbs without it. This saves the legs of a black spider.

## 5. When the check was wrong

> **Lesson 23. Decide what happens when it is wrong.** Which mistake is worse? What is shown when in doubt? Here an old shadow is no harm, and a sword without its handle is.

These tests are guesses about what a mistake looks like, and some right answers look like that too. Until 2026-12-27 four icons of Baldur's Gate II kept their shadow although the network had found it:

| Icon        | Refused because               | But                                |
| ----------- | ----------------------------- | ---------------------------------- |
| flames      | the thing falls into pieces   | flames are pieces                  |
| purple tile | the shadow is not dark enough | its shadow is purple               |
| green gem   | the shadow is not dark enough | its shadow is green                |
| hammer      | it has many colors            | they are five greens, nearly black |

So there is one more test, and it uses what is special about these shadows: they have **the shape of the thing, only moved**. The check tries every move of up to 14 pixels and counts how well the thing's shape covers what was marked. If at least 60% agree, the answer is taken, even if the thing is in
pieces, the shadow is light, or it has several nearly black colors. The black spider gets 35%, so its legs stay.

Of 2,748 pictures four changed, all for the better. For a day the network had been right, and the check had thrown its answer away.

> **Lesson 24. The code around the network needs tests as well.** When the result is bad, look at every step, not only at the network.

Next: [Chapter 10, in the game](10-in-the-game.md)
