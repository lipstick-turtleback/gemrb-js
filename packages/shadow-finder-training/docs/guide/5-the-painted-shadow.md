# Chapter 5: The painted shadow

[Chapter 4, networks that enlarge](4-networks-that-enlarge.md) · [Contents](README.md) · Next: [Chapter 6, the examples](6-the-examples.md)

_About 4 minutes._

## 1. Why the shadow is in the picture

In Baldur's Gate the game does not make the shadow of a sword. An artist put it into the icon, as dark pixels to the right of the sword and below it. The file knows only pixels: a color, or nothing. It does not say which of them are shadow.

For a computer of that time this made good sense. Two pictures for each thing, one of them half transparent, would have meant more room on the disc, more memory, and more work for each drawing: a half transparent pixel has to be mixed with what lies below it. One picture with everything in it is simply copied. At 32 or 64 pixels
it even looked fine.

It is a bargain that was right for twenty years and is wrong now. The room that was saved then is nothing today, and what was lost for it is the one thing that we need: to know what is sword and what is shadow.

## 2. From a wish to a question

The wish was: _the shadows of the icons should be soft._ Drawing a soft shadow is easy. Take the shape, blur it, lay it below the thing. But first the old one has to go. So behind the wish there is a question, and it is a small one:

**For each pixel: is it shadow, yes or no?**

> **Lesson 7. Turn the wish into a question with a clear answer.** "Make it prettier" cannot be learned. "Is this pixel shadow?" can: it has a right answer, and one can count how often it is given.

## 3. What rules can do

Nobody began with a network. Look at many of these icons and a pattern shows: the shadow is nearly always **the shape of the thing itself**, moved a few pixels to the right and down, and filled with one dark color.

Code can look for that. It tries each distance up to 14 pixels. At the right one, the pixels that the thing does not cover are all in one dark color, and the shape fits. This is `findShadow`. On the evening of 25 December it found the shadow of 1,309 of 1,672 icons, at the first try. Swords stood on soft shadows, rings too. It
looked as if the matter was closed.

> **Lesson 8. Try rules first.** They are quick, need no data, and show where the hard part is. Here they did two more things: they became the mark to beat, and later they helped to make the examples.

## 4. Where rules must fail

Then came the halberds. One of them stood there without its handle.

The handle was black. So was the shadow, and the two touched. A black cloak on its black shadow is the same: it came out torn, with holes where its folds had been darkest. A rule that takes away what is black takes a part of the cloak too. A rule that is careful leaves the shadow. No single number makes both right.

This is how often it went wrong, on 600 made examples of each kind:

| Things       | Shadow that the rules leave | Parts of the thing they take |
| ------------ | --------------------------- | ---------------------------- |
| bright       | 11.3%                       | 3.5%                         |
| dark         | 16.6%                       | 9.3%                         |
| nearly black | 25.7%                       | 12.4%                        |

![Eight things: a cloak, a halberd, a harp, a lantern, boots, a flail, keys and a dagger. Each is shown as an icon with its shadow, then without it by the rules and by the network, with wrong pixels in color](../rules-and-network.png)

_Rules and network on the same eight things. Wrong pixels are in color. The network is the one of today._

## 5. You see it at once

Look at the cloak in the picture above. You have no trouble with it. You see where the cloth ends, because you know what a cloak looks like and how its folds catch the light. Now try to write that down, so that a program could follow it. "The edge is where …" Where what?

> **Lesson 9. A network pays off where people see the answer at once but cannot say how.** If you can say how, write the rule. It is shorter, and you can repair it.

We could have left it there. The choice on that evening was: leave the old shadows on everything dark, or find something that can learn what a cloak is. We looked for a finished network that takes shadows off small painted icons. We found none.

So we had to teach one ourselves. It takes three things: a question, which we had; a computer, which we had; and thousands of examples with the right answer, which nobody had.

Next: [Chapter 6, the examples](6-the-examples.md)
