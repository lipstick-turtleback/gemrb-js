# Chapter 4: Networks that enlarge

[Chapter 3, small pictures on large screens](3-small-pictures-on-large-screens.md) · [Contents](README.md) · Next: [Chapter 5, the painted shadow](5-the-painted-shadow.md)

_About 5 minutes._

## 1. Learning what is missing

Here is an exercise that a computer can do a million times without getting tired:

1. Take a large picture.
2. Make it small. Now you have a small picture, **and you know what the large one looked like**.
3. Guess the large one from the small one.
4. Compare, and guess a little better next time.

After enough rounds the guesses are good. Not because anything secret was hidden in the small picture, but because pictures are not random. Where a line enters on one side, it mostly comes out on the other. Hair looks like hair. This is what a neural network for enlarging does; we will look at how one learns in Chapter 7. For now it is a box: a
small picture goes in, a large one comes out.

Keep step 2 in mind. A program spoils something good, and so gets a question whose answer it knows. We will need exactly this trick again.

## 2. Which one?

Such networks exist, finished and free. But they were trained on something, and that decides what they are good at. So we tried them on the game's own art. Take a window or an icon, halve it, let the network enlarge it, and compare with the original. The result is a number in decibels (dB); higher is closer.

| Network                         | Windows, dB | Icons, dB |
| ------------------------------- | ----------- | --------- |
| plain smoothing                 | 27.51       | 25.79     |
| ESRGAN medium, made for photos  | 28.01       | 26.30     |
| **Anime4K, the largest of its** | **29.44**   | **28.15** |

_Three rows of the tables; [all of them](../../../upscalers/docs/how-it-works.md#measured) are with the upscalers._

This was not what we had expected. Our art looks like photos of little models, so the networks for photos should have won. They came out soft. The winner is Anime4K, made for Japanese cartoons, and small: seven layers of twelve values. Perhaps clear edges matter more here than the subject.

Later we tried networks many times as large. The largest had a file of 67 MB and would have taken 87 minutes for all pictures, where Anime4K takes a minute and a half. On windows it was worse. It took the grain of the leather for noise and wiped it away.

> **Lesson 5. Try it on your own data.** What a network was made for, how large it is and how famous are only hints. A table of numbers from our own pictures, and a look at the results, was worth more than all descriptions.

Only on icons one of the larger ones, Real-ESRGAN, drew clearer shapes. So the player can choose it there.

## 3. While somebody is playing

A good picture that comes too late is no good. If the game stops for a tenth of a second whenever you open a bag, you notice that sooner than a finer buckle.

- **First the old, then the new.** The game shows the original at once. The finer one takes its place a moment later.
- **Beside the game.** At first the enlarging held up the picture in large fights. We had claimed that it never did, but had measured it only on icons. Now it runs on a thread of its own.
- **Only once.** What is finished is kept in the browser. On the next visit it is there.
- **Knowing when to stop.** People and monsters were redrawn too, frame by frame. It worked, but they have far more frames than all other art together, and took too much memory for what it gave. It was taken out again.

## 4. The edge that no network could mend

By 25 December windows, portraits and icons were enlarged, and still two things were wrong with the icons. The first were their outlines: they had steps.

The reason is in the files. An icon has a list of up to 256 colors, and each pixel is either one of them **or nothing**. There is no "half there". A slanted edge is therefore a staircase from the start, and every network we tried took the stairs for something that the artist wanted, and drew them larger, very cleanly.

So the outline no longer goes through a network. It is blurred a little, and a smooth line is drawn where the blur has half its height. This is a few lines of arithmetic, and it did what four networks could not.

> **Lesson 6. A network is one tool among others.** Some parts of a problem are better solved by a formula. Take the problem apart first, and then choose for each part.

## 5. The black thing beside the sword

The second was worse. Lay an enlarged icon on something light and look at its lower right side.

There lies a black copy of the thing, hard as cut paper. In the small picture it was a shadow. Enlarged by the best network, it is a **very well enlarged mistake**: the finer the sword, the more the black thing beside it looks like a second sword.

![A dagger and a lantern, each three times: as in the file, with blocks and a black shadow; enlarged as it is, where the shadow has become a hard black shape; and taken apart first, with a sharp thing on a soft shadow](../why-apart.png)

_1: as the file has it. 2: enlarged as it is. 3: thing and shadow taken apart first, then each treated in its own way. A script drew both things._

The third picture is what we wanted. The thing wants to be sharp, the shadow wants to be soft, and nobody can do both to one picture. They have to be taken apart.

That sounds like an hour of work. It is what the rest of this story is about.

Next: [Chapter 5, the painted shadow](5-the-painted-shadow.md)
