# The workshop: solving a problem with a small neural network

For people who can program but have never solved a problem with a network, and for whoever wants to teach them. The case is [our own story](guide/README.md): how old game icons lost their painted shadows. This page has what one needs to work with it: a plan, all lessons, the questions behind each choice, exercises and points to discuss. Everything here can be
done **without owning a game**.

![Eight things: a cloak, a halberd, a harp, a lantern, boots, a flail, keys and a dagger, each with its shadow, then without it by the rules and by the network. The rules get many pixels wrong, the network hardly any](rules-and-network.png)

## A plan for half a day

| Time    | What                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------ |
| 60 min. | Tell or read the story, [Chapters 1 to 10](guide/README.md#contents). With less time: 1, 4, 5 and 10   |
| 30 min. | [Is my problem one for a network?](#is-my-problem-one-for-a-network) Everybody brings one of their own |
| 30 min. | [Choose tools and a network](#choose-tools-and-a-network) for one of these problems                    |
| 75 min. | [The exercises](#exercises), in pairs. Install everything the day before                               |
| 30 min. | [Discuss](#to-discuss)                                                                                 |

## All lessons on one page

| Lesson |                                                                                         | Told in                                         |
| ------ | --------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1      | Look for what lasts, and build on that.                                                 | [Chapter 1](guide/1-games-that-stop.md)         |
| 2      | When you rebuild something large that works, copy its shape first and improve it later. | [Chapter 2](guide/2-the-same-files-anywhere.md) |
| 3      | Before you build something clever, look how the simple thing does it.                   | [Chapter 2](guide/2-the-same-files-anywhere.md) |
| 4      | An error that nobody sees costs more than one that stops everything.                    | [Chapter 2](guide/2-the-same-files-anywhere.md) |
| 5      | Try it on your own data.                                                                | [Chapter 4](guide/4-networks-that-enlarge.md)   |
| 6      | A network is one tool among others.                                                     | [Chapter 4](guide/4-networks-that-enlarge.md)   |
| 7      | Turn the wish into a question with a clear answer.                                      | [Chapter 5](guide/5-the-painted-shadow.md)      |
| 8      | Try rules first.                                                                        | [Chapter 5](guide/5-the-painted-shadow.md)      |
| 9      | A network pays off where people see the answer at once but cannot say how.              | [Chapter 5](guide/5-the-painted-shadow.md)      |
| 10     | If the answer is hard to find, look whether the question is easy to make.               | [Chapter 6](guide/6-the-examples.md)            |
| 11     | Compare what you make with what is real.                                                | [Chapter 6](guide/6-the-examples.md)            |
| 12     | The pupil can become better than the teacher.                                           | [Chapter 6](guide/6-the-examples.md)            |
| 13     | Examples need not be pretty.                                                            | [Chapter 6](guide/6-the-examples.md)            |
| 14     | Wrong answers in the examples are taught like right ones, and nobody tells you.         | [Chapter 6](guide/6-the-examples.md)            |
| 15     | Go once through everything with something small.                                        | [Chapter 7](guide/7-the-network.md)             |
| 16     | Training is noisy.                                                                      | [Chapter 7](guide/7-the-network.md)             |
| 17     | Fix the test before you improve anything, and never change it to look better.           | [Chapter 7](guide/7-the-network.md)             |
| 18     | Begin where the network will run, and go backwards from there to the training.          | [Chapter 8](guide/8-our-choices.md)             |
| 19     | A dull tool that fits is better than a famous one that has to be fitted.                | [Chapter 8](guide/8-our-choices.md)             |
| 20     | Take a known design.                                                                    | [Chapter 8](guide/8-our-choices.md)             |
| 21     | Let mistakes choose the next examples.                                                  | [Chapter 9](guide/9-the-check.md)               |
| 22     | Change one thing, and compare with and without it.                                      | [Chapter 9](guide/9-the-check.md)               |
| 23     | Decide what happens when it is wrong.                                                   | [Chapter 9](guide/9-the-check.md)               |
| 24     | The code around the network needs tests as well.                                        | [Chapter 9](guide/9-the-check.md)               |
| 25     | Plan for what comes after the training.                                                 | [Chapter 10](guide/10-in-the-game.md)           |

## Is my problem one for a network?

| Ask                                                          | Here                                  |
| ------------------------------------------------------------ | ------------------------------------- |
| Can people do it at a glance, and cannot say how?            | Yes                                   |
| Have rules been tried, and is it known where they fail?      | Yes: at dark things                   |
| Can examples with answers be had, or made?                   | Made, as many as wanted               |
| Can success be counted, on examples that were never learned? | Yes: two shares, on one item in eight |
| Is there a safe way out when it is wrong?                    | Yes: the icon stays as it was         |
| Is it small and fast enough where it has to run?             | Yes: 412 KB and 17 ms                 |

If two or more answers are no, work on these first. A network will not solve them.

## Choose tools and a network

Go through these questions for your own problem, from the top. Each answer narrows the next one. What we answered, with reasons and with what we did not compare, is in [Chapter 8](guide/8-our-choices.md).

**The tools**

| Ask                                                | If so                                                                                             | Here                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Where will it run in the end?                      | This decides most. Begin here and go backwards                                                    | In a browser, on the player's own computer  |
| Has somebody trained a network for this already?   | Take it, and measure it on your own data                                                          | For enlarging yes, for shadows no           |
| In which language is the program that will use it? | Training in the same one lets both share the code that prepares the data                          | JavaScript, so TensorFlow.js                |
| Is there no such program, or is the network large? | Python with PyTorch: most examples and most help are there                                        | Not our case                                |
| May the data leave the computer?                   | If not, no service in the cloud                                                                   | No, it is the games' art                    |
| How large is the network beside a library for it?  | A small one of a few simple layers can do without. For a large one a library is quicker and safer | 0.4 MB beside 28 MB, so 60 lines of our own |

**The network**

| Ask                                                        | It decides                                                                                           | Here                                                 |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| One answer for all, or one for each pixel?                 | [The kind of network](guide/8-our-choices.md#3-what-kind-of-network)                                 | One for each pixel: a U-Net                          |
| How much must it see at once to be right?                  | How often to halve the picture, and with that the number of layers                                   | Nearly the whole icon: three halvings, twelve layers |
| How long may it take, and how large may it be?             | How many values for each pixel                                                                       | 17 ms and 412 KB: 24, 32, 48, 64                     |
| Is it as good on new examples as on those it learned from? | Much worse on new ones: more examples, or a smaller network. Bad on both: a larger one, or more time | 1.8% and 1.9%, so there is room for more             |
| What do people see that the numbers may hide?              | What it gets to see of each pixel                                                                    | Dark colors spread out, and how flat a color is      |

**Then write down three lists:** what you measured, what follows from the task, and what is only usual. The third is where you look when you are stuck, and where the first good question from the audience will come from.

## Exercises

Everything here can be done **without owning a game**: scripts draw the icons. [The README](../README.md#train) says what to install.

1. **Look at the task.** Open [a page of generated icons](generated/page-1.png). On each pair the left one is what we want, the right one what we get. How would you write a rule for it? On which icons does it fail?
2. **Make examples.** `node --run generated -- --count 60` draws new ones. Then look at `castShadow` in `packages/shadow-finder-training/examples/cast-shadow.js`. What does it leave to chance, and why?
3. **Train.** `node --run train -- --only generated --minutes 10`. It starts from nothing. Watch the score: when does it climb fast, and when does it stop to?
4. **Spoil it.** In `chooseShadow` of `cast-shadow.js`, write `if (isTaught) [dx, dy] = [5, 5];` above its last line. Now every shadow it learns from falls to the same place, while those of the test still fall anywhere. Train again with `--only generated --folder spoiled --new --minutes 10`. What does the score say, and why?
5. **With a game:** `node --run extract`, then the same with `--only real`, and with both. Compare the three with `node --run measure`.

`--only` can be `real` or `generated`; without it both are used, as for the network in the game. Each has a folder of its own, so nothing is overwritten. The score of a training is measured on its own kind of icons, so only `measure` can compare the three.

## To discuss

- Which mistake is worse here: shadow that stays, or a piece of the thing that is lost? Where would that be in your own work?
- A network trained only on generated icons has never seen a real one. What will it be bad at?
- The rules made some of the examples. How can their mistakes get into the network, and how would you notice?
- Which row of the tables in [Chapter 8](guide/8-our-choices.md) would you compare first, and how long would you train for it?
- When would you have stopped?
