# How the shadow finder works: a guide

An old game icon has its shadow painted in. The shadow finder says for every pixel whether it is shadow, so that the game can draw the thing sharp and its shadow soft. This guide explains the whole of it, from the painted icon to the picture on your screen. Parts 1 to 5 need no knowledge of neural
networks. Part 6 is for programmers.

![One lantern in six pictures: the thing; the thing with its shape painted below it, moved and dark; the right answer, with the shadow in red; how sure the network is of each pixel; its answer after the check; and the lantern without its shadow](../steps.png)

_The whole way, for one lantern that a script drew. Pictures 1 to 3 happen in the training, 4 to 6 in the game._

How it came about is told in [From an idea to a network in the game](../history.md), a case for a workshop.

## Contents

**[Part 1: The problem](1-the-problem.md)**

1. A shadow that is painted in
2. What rules can do
3. Where rules must fail

**[Part 2: The examples](2-the-examples.md)**

1. Nobody has the answers
2. How one example is made
3. Things that scripts draw
4. Real icons with a known answer
5. Pictures without a shadow
6. The mix
7. What is left out on purpose

**[Part 3: The network and its training](3-the-network.md)**

1. What a network is
2. What it sees
3. Small, then large again
4. One step of learning
5. Rounds, and the average
6. Learned, or only remembered?

**[Part 4: The check, and how good it is](4-the-check.md)**

1. Why an answer is checked
2. What is refused
3. What is taken all the same
4. The marks
5. Looking at real icons

**[Part 5: In the game](5-in-the-game.md)**

1. From an icon to a soft shadow
2. When the network cannot run
3. A new network for the game

**[Part 6: The network in code](6-in-code.md)**

1. The layers
2. From a picture to numbers
3. The model in TensorFlow.js
4. How wrong is it?
5. The training loop
6. The file
7. Running it without a library
8. Try it yourself
9. References

## Words

| Word        | What it means here                                                                |
| ----------- | --------------------------------------------------------------------------------- |
| **thing**   | what the icon shows, without its shadow                                           |
| **rules**   | code that finds a shadow by fixed tests, without a network                        |
| **example** | a picture together with the right answer for each of its pixels                   |
| **network** | a long formula with 205,857 numbers in it, which the training sets                |
| **check**   | tests on the network's answer; in the code it is called `plausible`               |
| **score**   | one number while training: how much of the marked shadow is right; 1 is perfect   |
| **marks**   | the table that `measure` prints: shadow left, thing lost, nearly perfect pictures |

To train it yourself, go to [the README](../../README.md#train). Why each kind of example is there, with what was tried and measured, is in the [notes](../how-it-learns.md).
