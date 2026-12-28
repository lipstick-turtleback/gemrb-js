# Chapter 8: Our choices, and why

[Chapter 7, the network](7-the-network.md) · [Contents](README.md) · Next: [Chapter 9, the check](9-the-check.md)

_About 9 minutes._

Two questions come up whenever this story is told: _why these tools?_ and _why twelve layers, and not ten?_ This chapter answers both, and says each time how sure the answer is. Some choices were measured, some follow from the task, and some are only what is usual. We keep them apart, so that nobody takes a habit for a finding.

## 1. First, what was fixed

Tools are not chosen from a list of the best ones. They are chosen for a place. Ours had four walls:

- **It has to run in the game,** in a browser, on the player's own computer. No server: nobody pays for one in ten years.
- **It has to be small and quick.** An icon waits for the network while somebody is playing.
- **The games' art must not leave the computer.** So the training has to run at home too.
- **Others must be able to do it again.** With few things to install, and no account anywhere.

> **Lesson 18. Begin where the network will run, and go backwards from there to the training.** The other way round one ends with a fine network that fits nowhere.

## 2. The tools

| For               | We took                                         | Why                                                                                                    | What else there is                                                                                                                                           | How sure                                                    |
| ----------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Training          | [TensorFlow.js](https://www.tensorflow.org/js)  | The whole project is JavaScript, so the training uses the game's own code for what the network sees    | [PyTorch](https://pytorch.org) in Python: the usual choice, with far more examples to read. The better one if your project is in Python or the network large | follows from the project; the speed of the two not compared |
| Graphics card     | Chromium without a window, opened by Playwright | It is how JavaScript reaches the graphics card, and the project's picture check uses Playwright anyway | The processor alone                                                                                                                                          | it works, about four steps a second; others not compared    |
| Running it        | Some 60 lines of our own, in plain JavaScript   | The network is only additions and multiplications, about 17 ms for an icon                             | onnxruntime-web: runs nearly any network, but adds 28 MB, for a network of 0.4 MB                                                                            | the sizes were measured                                     |
| Where it runs     | The processor, on threads of its own            | Works on every computer, always gives the same answer, and leaves the graphics card to the game        | A program for the graphics card, as for the upscalers                                                                                                        | quick enough, so the other way was not tried                |
| The file          | Half floats without a header, 412 KB            | Three digits are enough. The length says which size of network it is                                   | ONNX or TensorFlow's own files, which other programs can read                                                                                                | follows from the reader being ours                          |
| Pictures to check | Pages with pictures, drawn by scripts           | People see mistakes that numbers hide                                                                  | TensorBoard and others, which show curves                                                                                                                    | this is how the weak kinds were found                       |

Two of these deserve a word more.

**One function for both sides.** The network does not see a picture, it sees six numbers for each pixel. If the training made these six in one way and the game in a slightly different way, everything learned would be for nothing, and there would be no error message. Now it is the same function in the same file. This is the strongest
reason for training in the language of the game.

**No library in the game.** For a large network this would be foolish: somebody else has already made it quick. For twelve layers of one kind it is a few loops. The upscalers went the same way for the same reason.

> **Lesson 19. A dull tool that fits is better than a famous one that has to be fitted.** Write down what else there was, and what you did not compare. It will be asked.

## 3. What kind of network?

There are many shapes of networks. The question decides which one:

| The question                                   | The usual shape                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| What is in this picture? One answer for all    | One that only gets smaller, down to a single answer                 |
| **Which pixels belong to it?** One answer each | **One that gets smaller and then large again: a U-Net**             |
| What would it look like larger?                | One that keeps its size and doubles it at the end, as the upscalers |

Ours is the second question. The U-Net was [invented in 2015](https://arxiv.org/abs/1505.04597) for pictures of cells under a microscope, where there were few examples and every edge counted. That is close to our case.

> **Lesson 20. Take a known design.** The interesting work is in the examples. We never found a reason for another kind of network.

## 4. Why twelve layers?

**The number follows from how often the picture is halved.** The network must see most of the icon at once, or it cannot tell a handle from its shadow. Each halving doubles what one step spans. With `n` halvings there are `n + 1` sizes with two layers each on the way down, one for each of `n` sizes on the way up, and
one for the answer: `3n + 3`.

| Halvings | Layers | An answer depends on | Fits an icon of 72 pixels?                                                                        |
| -------- | ------ | -------------------- | ------------------------------------------------------------------------------------------------- |
| 2        | 9      | 31 pixels            | It sees less than half of a halberd at once                                                       |
| **3**    | **12** | **63 pixels**        | **Nearly the whole icon; the smallest picture is 9 × 9**                                          |
| 4        | 15     | 127 pixels           | More than there is to see; the smallest would be 5 × 5, and the sides have to be a multiple of 16 |

So 12 is what three halvings give. 10 or 14 would need a layer more or less at some of the sizes. That is possible, but was not tried. The 63 was measured on our network, the other two follow from the same sums.

**The parts:**

| Choice                                           | Why                                                                                               | How sure                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 3 × 3 pixels in each layer                       | Two in a row see as far as one of 5 × 5, with fewer numbers                                       | usual, not compared                    |
| Two layers for each size on the way down         | The first halves, the second looks once more at what is left                                      | usual, not compared                    |
| One on the way up, where the first U-Net has two | A layer at full size is a third of the work, and it has to run while somebody plays               | for speed, not compared                |
| The shortcuts from down to up                    | Without them the edges would have to come out of a picture of 9 × 9; one pixel wrong is seen here | follows from the task                  |
| 24, 32, 48, 64 values                            | See below                                                                                         | measured, but only for short trainings |
| ReLU: what is below zero becomes zero            | Cheap, and its zeros can be skipped                                                               | follows from how it runs               |

## 5. How wide, and how large?

"Wide" is how many values the network keeps for each pixel. This is what we did compare:

| Values at each size | Numbers | What came out                                                                    |
| ------------------- | ------- | -------------------------------------------------------------------------------- |
| 12, 16, 24, 32      | 52,000  | 7.0% of the shadow left after ten minutes                                        |
| **24, 32, 48, 64**  | 206,000 | 3.2% after 28 minutes, so a part of the gain is time; half as fast to run        |
| 24, 32, 64, 128     | twice   | After seven minutes for each the same score as the one above, a third more to do |

So the game kept the one in the middle. The usual rule doubles the width at each halving. Ours grows more slowly, since most numbers would else sit in the smallest picture.

**What speaks for the size:** it leaves as much shadow on icons it learned from as on others (1.9% and 1.8%), so it does not learn them by heart. The same numbers may mean that it is a little too small. Only a long training of the large one can tell: `node --run train -- --size large`.

## 6. The settings of the training

| Setting               | Ours                                                    | Why                                                | How sure                                     |
| --------------------- | ------------------------------------------------------- | -------------------------------------------------- | -------------------------------------------- |
| What counts as wrong  | Cross-entropy: being sure and wrong costs most          | Made for yes-or-no answers                         | usual                                        |
| Who moves the numbers | Adam                                                    | It finds a fitting step for each number by itself  | usual, not compared                          |
| Examples in a step    | 16                                                      | Enough of the kinds in each step, and quick        | not compared                                 |
| Size of the steps     | 0.00015 down to 0.000005, first fresh cycle from 0.0009 | Large ones find, small ones finish                 | usual in kind; the numbers were not compared |
| Rounds                | About two hours                                         | One can stop at any time and lose little           | not measured against one long round          |
| What is kept          | The average over about 2,000 steps                      | The mean of two networks had the strengths of both | seen in a trial                              |
| How many examples     | No end: each step makes new ones                        | It cannot learn by heart what it hardly sees twice | follows from making them                     |

## 7. Is it the best one?

That is not known. It is a sensible one: large enough to see the whole icon, and small enough for 17 ms on a processor. The last column has many a "not compared", and that was a choice as well. What went wrong so far was mended by better examples each time, and not by other layers. If a day comes when better examples no longer
help, this column says where to look next.

**For your own project** the [workshop](../workshop.md#choose-tools-and-a-network) turns this chapter into questions to go through.

Next: [Chapter 9, the check, and how good it is](9-the-check.md)
