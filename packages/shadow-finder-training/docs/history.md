# From an idea to a network in the game: a case for a workshop

This is the story of a small neural network, from the wish that started it to the file that players use. It is told for people who can program but have never solved a problem with a network. Each stage says what the problem was, what was tried, what came out, and what can be learned from it. At the end there are
exercises, and questions to discuss.

How the finished thing works is in [the guide](guide/README.md). This page is about how it got there, wrong turns included.

![Eight things: a cloak, a halberd, a harp, a lantern, boots, a flail, keys and a dagger, each with its shadow, then without it by the rules and by the network. The rules get many pixels wrong, the network hardly any](rules-and-network.png)

## The whole way in one table

"Shadow left" is the share of the shadow that is still on the picture, "thing lost" the share of the thing that was cut away with it. Both are for ordinary items that the network never learned from.

| When            | What was new                                              | Shadow left | Thing lost |
| --------------- | --------------------------------------------------------- | ----------- | ---------- |
| 25 Dec, evening | Rules, no network                                         | 16.4%       | 7.4%       |
| 26 Dec, 00:49   | A first network with 52 thousand numbers                  | 7.0%        | 1.3%       |
| 26 Dec, 02:38   | A larger one with 206 thousand, trained for half an hour  | 3.2%        | 0.8%       |
| 26 Dec, morning | A night of training, a second game, things that are drawn | 1.7%        | 0.4%       |
| 27 Dec, morning | A second night, with necklaces, webs and cages            | 1.3%        | 0.4%       |

_The numbers were written down on the day. How many examples were measured changed in between, so read them as a direction and not to the last digit._

The network was hardly touched after the first night. Nearly all of the later progress came from **better examples** and from **looking at mistakes**.

## Stage 0: a wish, and the question behind it

**The wish.** The icons of old games are 32 to 64 pixels large, and an artist painted a hard black shadow into each. Drawn larger, the shadow turns into black stairs. It should be soft.

**The question.** A soft shadow is easy to draw. But first the old one has to go, and the file does not say which pixels it is made of. So the question is: _for each pixel, is it shadow, yes or no?_

> **Lesson 1. Turn the wish into a question with a clear answer.** "Make it prettier" cannot be learned. "Is this pixel shadow?" can: it has a right answer, and one can count how often it is given.

## Stage 1: rules first

A shadow is mostly the shape of the thing itself, moved a little and filled with one dark color. That can be written as code, without any learning. It worked on 1,309 of 1,672 icons at the first try.

Then came the dark things. A black cloak on its black shadow looks like one piece, so the rules tore the cloak and cut the handle off a halberd. Code that looks at shape and color has nothing to tell the two apart by.

> **Lesson 2. Try rules first.** They are quick, need no data, and show where the hard part is. Here they did two more things: they became the mark to beat, and later they made the examples.
>
> **Lesson 3. A network pays off where people see the answer at once but cannot write it down.** Everybody sees where the cloak ends. Nobody can say how in a way that code could follow.

## Stage 2: examples without anybody to mark them

A network learns from examples with the right answer. Nobody had ever marked the shadows of thousands of icons, and doing it by hand would have taken far too long.

The way out was to turn the task around. It is hard to find a shadow, but easy to **paint** one:

1. Take a bright icon, on which the rules can be trusted, and cut its shadow off.
2. Darken the thing, move it, give it other colors. Now it is as hard as the ones on which the rules fail.
3. Paint a new shadow below it. The program painted it, so it knows the answer for every pixel.

![One lantern in six pictures: the thing, its shape painted below it, the right answer, how sure the network is, the answer after the check, and the lantern without its shadow](steps.png)

> **Lesson 4. If the answer is hard to find, look whether the question is easy to make.** The same works for taking noise out of sound, sharpening pictures, reading blurred print: spoil something good, and you know what it was.
>
> **Lesson 5. The network can become better than its teacher.** The rules helped only on easy icons. The network practiced on hard ones made from them.

## Stage 3: the smallest network that could work

The first network had 52 thousand numbers, 104 KB. It was of a kind that is known to do well at marking pixels (a U-Net), nothing invented. After ten minutes it left less than half as much of the shadow as the rules, and it no longer cut the thing: 1.3% lost and not 7.4%.

That was the moment to go on, not the moment of being done. A larger one, four times the numbers, came two hours later.

> **Lesson 6. Go once through everything with something small.** Examples, training, measuring and showing it in the game: all of it existed after one evening. From then on every idea could be tried in minutes.
>
> **Lesson 7. Take a known design.** The interesting work is in the examples. We later compared other widths and found little, and never found a reason for another kind of network.

## Stage 4: marks that can be trusted

One item in eight is never learned from, and only these are measured. All pictures of an item, and all that look the same, are on one side: otherwise the test would ask what was taught.

The test then stayed **the same** for the whole project. When new kinds of examples came, each got a mark of its own beside the old ones. So the 7.0% of the first night can still be set beside the 1.3% of today.

> **Lesson 8. Fix the test before you improve anything, and never change it to look better.** When something new has to be measured, add a mark.

## Stage 5: looking at mistakes

A good mark hides what is wrong. So after each training the worst mistakes were drawn, and somebody looked. What they had in common said what to teach next:

| What was seen                                    | What was done                                                                                 | What came out                                                                                                                                               |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thin black things lose pieces                    | A script draws thin black things, one example in ten                                          | Two trainings of four minutes, with and without: 28% and 44% of the shadow left on thin things, 4% and 10% of the thing lost. Ordinary items did not change |
| Shadows that fall to the left stay               | One painted shadow in fifteen falls to the left                                               | 81% left before, 8% after a trial of five minutes                                                                                                           |
| Necklaces, webs, cages and lyres are the worst   | Two more scripts, each with a mark of its own                                                 | On threads from 10.0% to 1.6%, with openings from 13.6% to 3.8%, after a night                                                                              |
| Flames, crystals, robes and lyres are still weak | Small models with light on them, 17 kinds, and 16 real icons whose answer could be worked out | In the training since 27 December; a long training has not been measured yet                                                                                |

![All 48 kinds of things that the scripts draw, six of each](all-kinds.png)

> **Lesson 9. Let mistakes choose the next examples.** More of the same did little. A few of the missing kind did much.
>
> **Lesson 10. Change one thing, and compare with and without it.** The two trainings of four minutes were enough to decide.
>
> **Lesson 11. Examples need not be pretty.** What the scripts draw is crude. It only has to be right in what matters: how a thing and its shadow meet.

## Stage 6: two steps forward, one step back

One training was better at drawn things, but a little worse at ordinary items: 2.2% of the shadow left, 1.7% before. Then somebody took the mean of the two networks, number by number, and it had the strengths of both.

So the training now keeps a running average of its numbers, and scores and saves that one. It also goes in rounds of 20 minutes, from large steps to small ones, and saves only what is better than before. It can be stopped at any time.

> **Lesson 12. Training is noisy.** The latest network is not the best one. Keep the best, and keep a copy of the one before.

## Stage 7: a network is never sure to be right

In the game the answer is checked before it is used. When the thing would fall to pieces, or the "shadow" is not dark, the icon stays as the artist drew it. An old shadow is no harm; a sword without its handle is.

The check itself had mistakes, too. For a day it refused right answers: flames _are_ in pieces, and a purple tile _has_ a purple shadow. It now takes an answer that has the shape of the thing, only moved. Of 2,748 pictures four changed, all for the better.

> **Lesson 13. Decide what happens when it is wrong.** Which mistake is worse? What is shown when in doubt?
>
> **Lesson 14. The code around the network needs tests as well.** When the result is bad, look at every step, not only at the network.

## Stage 8: from a trial to something players use

Most of the work of a product is not the network:

- **Fast enough:** about 17 ms for an icon, in plain JavaScript, on up to four threads of their own. When the search held up the enlarging, this alone took the preparation from 132 to 82 seconds.
- **Small enough:** 412 KB, since half as many digits for each number are enough.
- **Not in the way:** an icon keeps its old look until the new one is there.
- **Pictures that were kept:** browsers keep finished icons. Each new network needs a new version number, or players go on seeing the old ones.
- **Rights:** the games' art never leaves the computer of the player. In git are only scripts, numbers, and pictures that scripts drew.
- **Can be repeated:** seven commands and a README. Somebody else can train it tonight.
- **A package of its own:** the network does not know the game, and the game does not know the training.

> **Lesson 15. Plan for what comes after the training.** Speed, size, rights, versions, and somebody who has to do it again.

## Stage 9: distrust your own data

Late in the project somebody asked: _how do we know that the icons "without a shadow" have none?_ The rules had said so, and nobody had looked.

1. The network was asked about all 1,255 of them. It found a shadow on 34, and on three it was right.
2. These three were left out. The other 1,254 were drawn on seven pages, and a person looked through them all. One more had a shadow.
3. That one was a copy, from another game, of one that had just been taken out. So copies are left out now, too.

The same look at everything found something worse. A tenth of the pictures "without a shadow" were meant to be carved signs from the empty slots. Of 35 pictures in that group 24 were gears and dials of the clock, 8 were text cursors, and 3 were signs. Files had been chosen by the beginning of their names, and nobody had looked at them. Now it is 39 signs and nothing else.

On the same day the painted shadows were measured. 70 of 100 were pure black, but only 41 of 100 in the real game are. The training now has the colors of the games.

> **Lesson 16. Wrong answers in the examples are taught like right ones.** Let the network point at the doubtful ones, then look yourself, at _all_ of it, on pages like [these](generated-icons.md). A simple question from somebody who does not know the code can be worth more than an hour of training.
>
> **Lesson 17. Compare what you make with what is real.** Count both.

## What is still open

A case without open ends would not be honest:

- **Nobody has marked real icons by hand.** All marks are for made examples. On real icons we only look. A hundred of them marked by hand would be the most useful next step.
- **The number of layers was never compared,** only their widths ([why these layers](guide/6-in-code.md#why-these-layers-and-not-others)).
- **A necklace keeps its shadow.** Everybody sees it on `IAMUL02`. The network finds most of it, but not all, so the check does not believe it. Loosening the check would let the dark sides of bottles through, so this has to come from better training. A trial of 20 minutes with the newest examples took the shadow off, all but a few specks.
- **Real icons improve and worsen at once.** The network of 27 December has the best marks so far, and still two lyres lost more strings than before.

## The workshop

Everything here can be done **without owning a game**: scripts draw the icons. [The README](../README.md#train) says what to install.

1. **Look at the task.** Open [a page of generated icons](generated/page-1.png). On each pair the left one is what we want, the right one what we get. How would you write a rule for it? On which icons does it fail?
2. **Make examples.** `node --run generated -- --count 60` draws new ones. Then look at `castShadow` in `packages/shadow-finder-training/examples/cast-shadow.js`. What does it leave to chance, and why?
3. **Train.** `node --run train -- --only generated --minutes 10`. It starts from nothing. Watch the score: when does it climb fast, and when does it stop to?
4. **Spoil it.** In `chooseShadow` of `cast-shadow.js`, write `if (isTaught) [dx, dy] = [5, 5];` above its last line. Now every shadow it learns from falls to the same place, while those of the test still fall anywhere. Train again with `--only generated --folder spoiled --new --minutes 10`. What does the score say, and why?
5. **With a game:** `node --run extract`, then the same with `--only real`, and with both. Compare the three with `node --run measure`.

`--only` can be `real` or `generated`; without it both are used, as for the network in the game. Each has a folder of its own, so nothing is overwritten. The score of a training is measured on its own kind of icons, so only `measure` can compare the three.

### To discuss

- Which mistake is worse here: shadow that stays, or a piece of the thing that is lost? Where would that be in your own work?
- A network trained only on generated icons has never seen a real one. What will it be bad at?
- The rules made some of the examples. How can their mistakes get into the network, and how would you notice?
- When would you have stopped?

### Is my problem one for a network?

| Ask                                                          | Here                                  |
| ------------------------------------------------------------ | ------------------------------------- |
| Can people do it at a glance, and cannot say how?            | Yes                                   |
| Have rules been tried, and is it known where they fail?      | Yes: at dark things                   |
| Can examples with answers be had, or made?                   | Made, as many as wanted               |
| Can success be counted, on examples that were never learned? | Yes: two shares, on one item in eight |
| Is there a safe way out when it is wrong?                    | Yes: the icon stays as it was         |
| Is it small and fast enough where it has to run?             | Yes: 412 KB and 17 ms                 |

If two or more answers are no, work on these first. A network will not solve them.
