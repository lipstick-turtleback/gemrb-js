# Part 1: The problem

[Contents](README.md) · Next: [Part 2, the examples](2-the-examples.md)

## 1. A shadow that is painted in

In Baldur's Gate the game does not make the shadow of a sword. An artist painted it into the icon, as dark pixels to the right of the sword and below it. The file knows only pixels: a color, or nothing. It does not say which of them are shadow.

At 32 or 64 pixels that looked fine. Enlarged for a screen of today it does not: the edge of the shadow is a staircase, and the steps grow with the picture. A soft shadow would look right, but for that the old one has to go first. So the question is, for each pixel: thing or shadow?

## 2. What rules can do

Look at many of these icons and a pattern shows. The shadow is nearly always **the shape of the thing itself**, moved a few pixels to the right and down, and filled with one dark color.

Code can look for that. It tries each distance up to 14 pixels. At the right one, the pixels that the thing does not cover are all in one dark color, and the shape fits. This is `findShadow`, and on a bright thing it works well: on 600 made examples it leaves 11% of the shadow of bright things.

## 3. Where rules must fail

Take a black cloak on its black shadow. Both have the same color, and they touch. A rule that takes away what is black takes a part of the cloak too. A rule that is careful leaves the shadow. No single number makes both right.

| Things       | Shadow that the rules leave | Parts of the thing they take |
| ------------ | --------------------------- | ---------------------------- |
| bright       | 11.3%                       | 3.5%                         |
| dark         | 16.6%                       | 9.3%                         |
| nearly black | 25.7%                       | 12.4%                        |

In pictures: halberds lose their handles, cloaks are torn, harps keep black patches between the strings.

![Eight things: a cloak, a halberd, a harp, a lantern, boots, a flail, keys and a dagger. Each is shown as an icon with its shadow, then without it by the rules and by the network, with wrong pixels in color](../rules-and-network.png)

You see at once which part is cloak, since you know what a cloak looks like and how its folds catch the light. That knowledge does not fit into a few rules, but it can be learned from examples. This is what a neural network does.

Next: [Part 2, the examples](2-the-examples.md)
