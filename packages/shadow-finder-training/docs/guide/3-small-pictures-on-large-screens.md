# Chapter 3: Small pictures on large screens

[Chapter 2, the same files anywhere](2-the-same-files-anywhere.md) · [Contents](README.md) · Next: [Chapter 4, networks that enlarge](4-networks-that-enlarge.md)

_About 3 minutes._

## 1. Seventeen times

Around 2000 such a game filled a screen of 800 × 600. That is 480,000 pixels. A 4K screen has 3,840 × 2,160, or 8,294,400. For every pixel that the artists painted there are now **seventeen**.

So what do you do with one pixel and seventeen places? There are two simple answers, and both are wrong:

- **Draw it as it is.** One pixel stays one pixel. Everything is sharp, and so small that you need a magnifying glass to read what the innkeeper says.
- **Stretch it.** Every pixel becomes a block. Now you can read it, but every slanted line is a staircase. Or the blocks are blurred into each other, and the game looks as if you had forgotten your glasses.

## 2. Why nobody can just paint it again

The best way would be to go back to the originals. These maps and people were not painted pixel by pixel; most were built as models in three dimensions, and the computer took a picture of them. One could take the picture again, larger.

One could, if the models were still there. When Beamdog began the first Enhanced Edition, [the original art could not be had any more](https://www.gamedeveloper.com/production/to-build-a-new-i-baldur-s-gate-i-beamdog-had-to-reverse-engineer-the-original). It is the same story as with the program. What was thrown out first is what
nobody needed for the finished game.

What we have are the small pictures. Whatever is to be seen on the large screen has to come out of them.

## 3. What can be drawn anew

Not all of a game is a picture. Some things are only drawn as one, and those can be drawn larger without any loss.

**Letters** are the best example. On 23 December the text became sharp: each letter is drawn at twice the detail. The circle under a selected person and the line around a door followed on the same day, since a circle is a formula and has no pixels until somebody draws it.

**The view** is another. A larger screen can show more of the world in place of larger people.

![The same two moments, on the left as in 2000 and on the right as today: a red dragon, and a talk with it](../../../../gallery/collages/then-and-now.webp)

_Left: the plain look of 2000, drawn at 1,024 × 768 and enlarged. Right: a 4K screen today. The engine draws both sides from the same files. What makes the difference is the subject of this chapter and the next._

What is left are the true pictures: the leather around a window, a portrait, a sword in a bag. There is no formula for a portrait.

## 4. Rules that see a slope

People thought about this long before there were 4K screens, because of old consoles on new televisions. The clever ones among their programs do not look at one pixel but at those around it. If three of them form a slope, then somebody probably meant a slope and not a staircase. So the corner is cut.

One of these is **xBR**, thought out by a person called Hyllian in 2011. We have it among our tools. It has a handful of rules, and for clear shapes with hard edges it is very good.

But it knows only slopes. Between two similar browns there is no edge for it to follow. On painted leather, stone or skin it has little to say. For that somebody would have to know what leather looks like.

Next: [Chapter 4, networks that enlarge](4-networks-that-enlarge.md)
