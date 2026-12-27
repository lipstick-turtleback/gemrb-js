# Old games on new screens: how we got from a dying game to a network that sees shadows

This is a story of about an hour. It begins with great old games that stop working, because the program that plays them was never rebuilt for the computers of today. It goes on with an engine that plays them anywhere from the player's own files, with pictures made for 800 × 600 on a 4K screen, and with neural networks that enlarge them. And it
ends with a problem that nobody had expected: the shadows, painted into the icons once and for all.

You need to know nothing about neural networks. It tells what we tried, what went wrong, and 25 lessons that we took from it.

![A dagger and a lantern, each three times: as in the file, enlarged as it is, and taken apart first, with a sharp thing on a soft shadow](../why-apart.png)

_Where it leads. 1: as the old file has it. 2: enlarged as it is. 3: what the network makes possible._

## Contents

| Chapter                                                                    | What it tells                                                                 | Minutes |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------- |
|                                                                            | **Saving the games**                                                          |         |
| [1. Games that stop](1-games-that-stop.md)                                 | Why a game dies though its files are fine, and what we wanted instead         | 4       |
| [2. The same files, anywhere](2-the-same-files-anywhere.md)                | An engine for the browser, a wrong turn, and a list that never ended          | 6       |
|                                                                            | **Making them good to look at**                                               |         |
| [3. Small pictures on large screens](3-small-pictures-on-large-screens.md) | Seventeen pixels for one, and why nobody can paint it again                   | 3       |
| [4. Networks that enlarge](4-networks-that-enlarge.md)                     | Which networks we tried, which won, and the mistake that they enlarge as well | 5       |
|                                                                            | **The shadow in the picture**                                                 |         |
| [5. The painted shadow](5-the-painted-shadow.md)                           | Why it is there, what rules can do, and a halberd without a handle            | 4       |
| [6. The examples](6-the-examples.md)                                       | How to get thousands of right answers that nobody has                         | 9       |
| [7. The network and its training](7-the-network.md)                        | What a network is, what it sees, and how it learned in two nights             | 5       |
| [8. Our choices, and why](8-our-choices.md)                                | Why these tools, why twelve layers, and what we never compared                | 9       |
| [9. The check, and how good it is](9-the-check.md)                         | Marks, looking at mistakes, and a check that was wrong itself                 | 6       |
| [10. In the game, and what is still open](10-in-the-game.md)               | From a network that works to one that players use                             | 5       |
|                                                                            | **Extra**                                                                     |         |
| [11. The network in code](11-in-code.md)                                   | Layers, training loop, file and running it, for programmers                   | 11      |
| [The workshop](../workshop.md)                                             | All lessons on one page, choosing tools and a network, exercises, questions   |         |

**In a hurry?** Chapters 1, 4, 5 and 10 tell the story. For neural networks alone begin with Chapter 5.

## Words

| Word         | What it means here                                                                |
| ------------ | --------------------------------------------------------------------------------- |
| **engine**   | the program that reads a game's files and makes a game of them                    |
| **upscaler** | a program that enlarges pictures, by rules or by a network                        |
| **thing**    | what the icon shows, without its shadow                                           |
| **rules**    | code that finds a shadow by fixed tests, without a network                        |
| **example**  | a picture together with the right answer for each of its pixels                   |
| **network**  | a long formula with 205,857 numbers in it, which the training sets                |
| **check**    | tests on the network's answer; in the code it is called `plausible`               |
| **score**    | one number while training: how much of the marked shadow is right; 1 is perfect   |
| **marks**    | the table that `measure` prints: shadow left, thing lost, nearly perfect pictures |

To train it yourself, go to [the README](../../README.md#train). Why each kind of example is there, with what was tried and measured, is in the [notes](../how-it-learns.md).
