# Chapter 6: The examples

[Chapter 5, the painted shadow](5-the-painted-shadow.md) · [Contents](README.md) · Next: [Chapter 7, the network](7-the-network.md)

_About 9 minutes._

## 1. Nobody has the answers

A network learns from examples with the right answer: here a picture, and for each pixel whether it is shadow. Nobody ever marked the shadows of thousands of icons, and doing it by hand would take weeks.

Do you remember the exercise in Chapter 4? Whoever wants to teach enlarging takes a good picture and spoils it. The same trick works here. **Do not look for the shadow, paint it.** Whoever paints a shadow knows where it is.

> **Lesson 10. If the answer is hard to find, look whether the question is easy to make.** It works for taking noise out of sound, sharpening pictures and reading blurred print: spoil something good, and you know what it was.

![One lantern in six pictures: the thing, its shape painted below it, the right answer in red, how sure the network is, its answer after the check, and the lantern without its shadow](../steps.png)

_The whole way for one lantern. Pictures 1 to 3 happen in the training, 4 to 6 in the game._

## 2. How one example is made

1. **Take a bright icon.** There the rules of Chapter 5 find the shadow well, so it can be cut off. Many icons of the first Baldur's Gate never had one, and nothing has to be cut. If the thing falls into more parts by the cut, the rules took a bit of it, and the icon is not used.
2. **Make another thing of it.** It is moved, mirrored in half of the cases, and gets other colors. In 7 of 10 cases it is darkened, some nearly to black. Some get a black lining or a black line around them.
3. **Paint a new shadow below it**, as the artists did: the same shape, up to 12 pixels to the right and down, in one dark color, sometimes a little uneven or with a lighter rim. One in five gets none.

The color follows the games. Of 1,389 shadows in Baldur's Gate II only 41% are pure black. 48% are nearly black with a slight tint, such as 8, 0, 8, and 11% are lighter, such as 33, 24, 16. For a long time 70 of 100 painted ones were pure black, since nobody had counted. Now they have the colors of the games, but are always much darker than the thing.

> **Lesson 11. Compare what you make with what is real.** Count both.

So the network sees a black cloak on a black shadow, on which the rules would fail, together with an answer that is right.

> **Lesson 12. The pupil can become better than the teacher.** The rules helped only on easy icons. The network practiced on hard ones made from them.

Each example is made from a number: the same number always gives the same example. So none has to be stored, and hardly any comes twice.

## 3. Things that scripts draw

The games have few harps and few spiders, and few examples teach little. So nearly half of the examples are things that a script draws. A script can draw as many as are needed, and nothing has to be cut off first, so the answer has no mistake in it.

![Every kind of thing that the scripts can draw, 48 in all, each six times in other shapes, sizes and colors: small models such as cloaks, harps, necklaces and flames, then thin and dark things and gems, things on threads, and things with openings](../all-kinds.png)

_All 48 kinds, six of each. No game art is in this picture._

**Group 1: thin, dark, in pieces, or cut like a gem.** The shadows of bright ones fall to all sides, so that the network looks at the shape and not only at the lower right.

**Group 2: on a thread, or a thread itself.** Necklaces, chains, bags on cords, bowstrings, laces, whips. In the games a thread is lit on its upper left and dark on its lower right. That dark side belongs to the thing, and right beside it lies a shadow that looks nearly the same. These shadows always fall to
the lower right: of a black chain and its black shadow, only the place tells which is which.

**Group 3: with openings and many edges.** Lyres, webs, shackles, skeletons, thorns, cages. In each opening lies a bit of shadow with a bit of the thing on all sides.

**Group 4: small models.** The games' icons were rendered from models, so these are too, in small. Each is built of rods, balls, plates and cloth. Every part has a height at each point, and light from the upper left falls on it. So they have what flat drawings lack: folds, a shine, and a dark side beside the shadow.
Shape, size, turn, material, light and shadow are left to chance each time, and two in five are dark.

Which kinds are worth drawing was found by looking at the real icons that still went wrong; Chapter 9 tells how.

> **Lesson 13. Examples need not be pretty.** What the scripts draw is crude. It only has to be right in what matters: how a thing and its shadow meet.

![Twenty-four of the drawn things of groups 1 to 3, each with its shadow and without](../drawn-examples.png)

_Some of groups 1 to 3 as the network gets them, and beside each the right answer._

## 4. Real icons with a known answer

On some real icons the network was wrong though the right answer can be worked out. If one knows how far the shadow was moved, a pixel is shadow when it has the shadow's color and the thing lies just as far before it. That works even between the strings of a lyre, a pixel wide.

16 icons are given like this, with their names and distances and no art ([`known-shadows.js`](../../examples/known-shadows.js)). Each answer was looked at first. Of 36 that were tried, 20 were left out: on black things, and on black holes inside a thing, this way is wrong too.

## 5. Pictures without a shadow, and a good question

One example in eight has no shadow at all: a stone behind a spell, or a carved sign. They have dark edges that look like one. From them the network learns to say "none".

Late in the project somebody who had not written the code asked: **how do we know that these pictures have no shadow?** The honest answer was that the rules had said so, and nobody had looked.

The rules decide it like this. When they find no dark copy of the thing beside it, and no black that ends at its lower right, the picture counts as having none. For the carved signs it is simply set. For bright icons this is good enough, and only those are used.

But where the rules miss a shadow, it would be taught as a part of the thing. So the network was asked about the 1,255 icons without a shadow by the rules. It found one on 34. Most of these are only dark outlines, and there the rules were right. On three there was a real shadow: a skull, a gauntlet and a bow. They are not learned from
any more, nor are bracers with a pink shadow found earlier. This cannot find every mistake, since the network had learned from the same icons. So the other 1,254 were then looked through by eye. One had a shadow, a copy of the same skull in another game. Copies are left out now too.

The same look at everything found something worse. A part of the pictures "without a shadow" were meant to be carved signs. Of the 35 in that group 24 were gears and dials of the game's clock, 8 were text cursors, and 3 were signs. They had been picked by a list made for another purpose, and nobody had looked. Now they are 39 signs and nothing else.

> **Lesson 14. Wrong answers in the examples are taught like right ones, and nobody tells you.** Let the network point at the doubtful ones. Then look yourself, at _all_ of it. A simple question from somebody who does not know the code can be worth more than an hour of training.

## 6. The mix

| Of 100 examples | What they are                                                              |
| --------------- | -------------------------------------------------------------------------- |
| 31              | icons of the games, recolored, with a new shadow                           |
| 15              | drawn, group 1: thin, dark, in pieces, gems                                |
| 15              | drawn, group 4: small models                                               |
| 8               | drawn, group 2: on threads                                                 |
| 6               | drawn, group 3: with openings                                              |
| 12 or 13        | icons as they are, with the shadow the rules find or the one that is known |
| 12 or 13        | pictures without a shadow                                                  |

Of the icons, both recolored and as they are, 15 in 100 are one of the 16 with a known answer. One recolored or group 1 shadow in fifteen, and one in eight of the models, falls to the left, as on a few crystals of the game.

## 7. What is left out on purpose

- **Turning or resizing real icons.** At 32 to 64 pixels every pixel counts. Turned by some angle, or resized, edges blur and strings of one pixel break, and the network would learn from pictures that do not look like icons. The models are turned and sized as shapes, before they become pixels, so nothing breaks.
- **Icons that the rules cut in two.** Their mistake would be taught as the right answer.
- **The test icons.** 214 icons are never learned from ([Chapter 7](7-the-network.md#7-learned-or-only-remembered)).

The weak spot stays step 1: where the rules overlook a bit of shadow, the network is taught that it belongs to the thing. Drawn things and icons that never had a shadow do not have that problem.

Now there were as many examples as anybody could want. What was missing was somebody to learn from them.

Next: [Chapter 7, the network and its training](7-the-network.md)
