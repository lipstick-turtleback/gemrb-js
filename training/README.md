# Training the shadow finder

This project teaches a small neural network to see one thing: which pixels of an old game icon are its shadow. It learns on your own computer, from the icons of the games you own, and ends up as a file of 412 KB that [GemRB.js](../README.md) uses while you play.

![Eight things: a cloak, a halberd, a harp, a lantern, boots, a flail, keys and a dagger. Each is shown as an icon with its shadow, then without it by the rules and by the network, with wrong pixels in color. The rules get 38 to 378 pixels wrong, the network none to 8](docs/rules-and-network.png)

_The network in the game never trained on such things. They were chosen because the difference is easy to see; how often each is wrong stands below. A script drew them, so no game art is shown here._

## The idea

In Baldur's Gate and its relatives the shadow of a sword is not made by the game. An artist painted it into the icon, as dark pixels to the right and below, with hard steps at the edge. That was fine at 32 or 64 pixels. Drawn larger, on a screen of today, the
steps grow with the picture.

GemRB.js wants to draw the thing sharp and its shadow soft. For that it has to take the two apart, and the file does not say which pixel is which: a black pixel may be the shadow, or the handle of the axe.

**Rules get far, but not all the way.** A shadow is most often the shape of the thing itself, moved a little and filled with one dark color. Code can look for that, and on a bright thing it works well. On a dark one it fails: a black cloak on its black shadow looks like one
piece, so the rules tear the cloak or cut the handle off a halberd. People see the difference at once, since they know what a cloak looks like. A network can learn that too.

## The logic

A network learns from examples with the right answer. Here is the problem: nobody ever marked the shadows of thousands of icons. So the training makes its own examples, and that is the trick behind the project:

1. **Start where the answer is easy.** Take a bright icon. The rules find its shadow well, so it can be cut off. Many icons of the first Baldur's Gate never had a shadow, and nothing has to be cut.
2. **Make it hard.** Move the thing, mirror it, change its colors, and most often darken it, some nearly to black.
3. **Paint a new shadow**, the way the artists did. The program painted it, so it knows the answer for every pixel.

The network then practices on dark things that the rules themselves would get wrong. It can become better than the rules that helped to teach it.

Some of the examples are of other kinds, each against a mistake that was seen. Nearly half are things that scripts draw; the next part shows them. One in eight is a picture without any
shadow but with dark edges, so that it also learns when to say "none".

### Things that the script draws

![Every kind of thing that the scripts can draw, 48 in all, each six times in other shapes, sizes and colors: small models such as cloaks, harps, necklaces and flames, then thin and dark things and gems, things on threads, and things with openings](docs/all-kinds.png)

_All 48 kinds, six of each, as the network gets them. No two are alike in the training: shape, size, turn, colors and shadow are left to chance. `node --run examples` draws this page._

![Twenty-four drawn things in three groups, each with its shadow and without. First gems, a harp, a shield, a spider, a mace, a coil of rope, a twig and a bow; then beads, a chain, a collar, a bag on cords, a bow, laces, a tangle of wire and a whip; last a lyre, a web, crossed sticks, shackles, a skeleton, a heap of bones, thorns and a cage](docs/drawn-examples.png)

_Here some are shown twice: as the network gets them, and without their shadow, which is the right answer. No game art is in these pictures._

**Why draw them?** The games have few thin and dark things, and few examples teach little. The network got just these wrong: it cut the string off a bow and the cord off a bag, or it left the shadow of a harp's strings. Code can draw as many as are needed, each a little different.

**Why is the answer right?** The script draws the thing first and its shadow after that, below it. So it knows for each pixel which of the two it is. With an icon of a game the thing itself comes from cutting off the old shadow, and that cut can be wrong. Here nothing is cut.

**Group 1** has things that are thin, dark, in pieces, or cut like a gem. The shadows of bright ones fall to all sides, so that the network looks at the shape and not only at the lower right.

**Group 2** has things on threads: necklaces, chains, collars, bags on cords, bowstrings, laces and whips. A thread in the games is lit on its upper left and dark on its lower right, and that dark side belongs to the thing. Right beside it lies a shadow that looks nearly
the same. Their shadows always fall to the lower right, as in the games: of a black chain and its black shadow only the place tells which is which.

**Group 3** has things that one can see through or that have many edges: lyres, webs, crossed sticks, shackles, skeletons, heaps of bones, wreaths, thorns and cages. In each opening lies a bit of shadow with a bit of the thing on all sides. There the network left crumbs of
shadow, or cut off strings.

**Group 4** has small models: cloaks, robes, halberds, daggers, harps, lyres, necklaces, crystals, flames, flails, boots, lanterns, keys, bows, tiles, helmets and bottles. Each is built of rods, balls and plates with light from the upper left on them, much as the games' icons were
rendered. So they have what flat drawings lack: a dark side that belongs to the thing and lies right beside its shadow. Two in five are dark, some nearly black. Lyres, necklaces, crystals, flames, robes and tiles are among them because the network was wrong on such icons.

They need not be pretty. What counts is that thing and shadow meet in the way they do in the games. Which kinds are worth drawing is found by looking at the real icons that still go wrong.

### A few real icons with a known answer

On some real icons the network was wrong though the right answer can be told. A shadow is the thing itself, moved, in one dark color. Where it is known how far it was moved, a pixel is shadow when it has that color and the thing lies just as far before it. That works even between the
strings of a lyre. 16 icons are given like this in `examples/known-shadows.js`: only names and distances, no art. Each answer was looked at first, and those with a wrong bit were left out.

The network sees them more often than others. So on these 16 a good result only shows that it remembers them. The test has none of them.

### Learning and measuring

**How it learns.** The network looks at 16 examples, compares what it says with the answers, and moves its 205,857 numbers a little towards being right. Then it gets 16 new ones. This goes on for hours, about four times a second on an Apple M4, and hardly any example comes twice.

**How we know that it learned, and did not only remember.** One item in eight of Baldur's Gate II is never learned from. The network is scored on examples made from those 214 icons, always the same ones, and it is saved only when it beats its best score. So the numbers of today can be compared with those of
last week.

**What comes out.** On 600 test examples, the network in the game and the rules:

|                                              | Rules | Network |
| -------------------------------------------- | ----- | ------- |
| Shadow that is left on the picture           | 16.4% | 1.3%    |
| Parts of the thing that are lost             | 7.4%  | 0.4%    |
| Pictures with at most 1 wrong pixel in a 100 | 29.5% | 84.0%   |

![A table of nine kinds of examples, each with the marks of the rules, of the network before and of the new one. The new one leaves the least shadow in every kind but bright things, where both leave the same](docs/measured/marks.png)

_All marks of 2026-12-27, as `measure` draws them. "New network" is the one in the game since that day, "network in the game" the one before it._

**What it still gets wrong.** These are its worst mistakes on drawn things with openings, 30 of 150. Red is shadow that it left, blue a part of the thing that it took. Two keep their whole shadow; most others are wrong in a few pixels.

![Thirty drawn things, among them skeletons, cages, webs, shackles and thorns. Each is shown as the network gets it, with the right answer, with the answer of the network, and with the wrong pixels in red and blue](docs/measured/drawn-3.png)

The same for [thin and dark things and gems](docs/measured/drawn-1.png) and for [things on threads](docs/measured/drawn-2.png). A script drew all of these.

**Where it is weak.** Its examples are made, not marked by people. Where the rules overlook a bit of shadow or cut off a string, the network is taught that mistake. A good score on made examples is also not yet a good picture in the game. So the last step is always to look at the
real icons, and the commands below draw those on which a mistake is most likely.

More of this is in [how it learns](docs/how-it-learns.md). [How the network works](../packages/shadow-finder/docs/how-it-works.md), with the rules and the checks on its answers, is in the package of the shadow finder.

## Train

You need Node.js 26, the project around this folder with its packages (`npm ci` there), and Baldur's Gate II: Enhanced Edition in `_blobs_/`. Four more join in when they are there: Icewind Dale: Enhanced Edition, Baldur's Gate: Enhanced Edition with Siege of Dragonspear, Icewind Dale II in a folder `Icewind Dale II`, and the first Icewind Dale of 2000 in `Icewind Dale Complete`. The more different things, the better.

Run everything in this folder. Once:

```sh
npm install
npx playwright install chromium
node --run extract
```

The training runs in a browser without a window, which is how JavaScript reaches the graphics card; the second line fetches that browser. `extract` takes the icons out of the games, in half a minute, and writes them to `_input_/icons.bin`. All other commands read only that file and need no game. Run it again only after a change to the games or to how icons are read. A game that you deleted keeps its icons in the file; to begin from nothing, delete the file.

Then:

```sh
node --run train
```

It goes on from the network it made before, or else from the one in the game. It runs for eight hours, but stop it whenever you like with Ctrl+C: each better network is saved at once, and the same command goes on. The network it started from is kept in `_output_/normal/backup/`, with the date and its score in the name; copy it back if you like it better. Scores can be compared only while the test stays the same. The one in the game changes only when you put another there. A Mac stays awake while it runs.

The training goes in rounds of 20 minutes. The score falls when a round begins and is best when it ends. 1 is perfect.

![The first minutes of a training in a terminal: where it starts and saves, the icons of each game, and a line with the score every half a minute](docs/training-run.png)

| Option                      | What it does                                                               |
| --------------------------- | -------------------------------------------------------------------------- |
| `--minutes 2`, `--hours 24` | trains for that long                                                       |
| `--size large`              | trains the [larger network](#the-sizes)                                    |
| `--folder try`              | works in `_output_/try/`, so that nothing you have is touched              |
| `--new`                     | starts from nothing; only where there is no network yet, so none gets lost |

Options come after `--`: `node --run train -- --minutes 2`. To begin again from the network in the game, delete the folder of the network in `_output_/`.

## Look at the result

| Command               | What it does                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node --run measure`  | measures the network on icons it never learned from, beside the game's and the rules, and draws the real icons on which a mistake is likely             |
| `node --run compare`  | draws the real icons on which the new network and the game's differ; `--icons IBOW26,OHDISMS1` draws those you name                                     |
| `node --run examples` | draws some of what the network learns from, and all kinds of drawn things on one page; `--count 300` more of it, `--readme` the pictures of this README |

`measure` and `compare` take the same `--size` and `--folder` as the training. In the table of `measure`, "shadow left" is the share of the shadow still there, "thing lost" the share of the thing taken away with it, and "nearly perfect" the share of pictures with
at most one wrong pixel in a hundred. Drawn things and shadows to the left are not counted in "all".

The pictures of both have a title, names, and a text that says what to look for. Those of `measure` are in `_output_/normal/measured/`:

| Pictures     | What they show                                                                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0-marks`    | the table, with what each number means                                                                                                                   |
| `1-made-…`   | the 30 worst mistakes on made examples of each kind: the example, the right answer, what the network says, and its wrong pixels in red and blue          |
| `2-icons-…`  | real icons on which a mistake is likely: some that were hard before, those that fall into more pieces, those it is unsure of, and those unlike the rules |
| `3-spells-…` | pictures of spells and signs; only scrolls have a shadow                                                                                                 |

Begin with `1-made-…` to see which kind of thing needs more examples, and with `2-icons-…` to see whether the game would look better.

## What is where

```
commands/    the five commands
examples/    takes the icons out of the games (extract-icons.js) and makes what the network learns from: make-example.js says how
learning/    trains: lesson.js is the training itself, in a browser page that reaches the graphics card
reports/     measures and draws
tests/
settings.js  the folders, the games and the options
_input_/     icons.bin, the icons of all games, which extract writes; not in git
_output_/    all that the other commands write, a folder for each network; only the networks of normal/ and large/ are in git
  normal/
    shadow-finder.bin   the best network so far, as the game reads it
    backup/             the network from before each training: 2026-12-26_17-35_score-0.9311.bin
    measured/           0-marks.png, then the worst mistakes, real icons, and spells and signs
    compared/           most-changed.png and others
  large/                the same for the larger one
  examples/             all-kinds.png, mixed.png, recolored.png, drawn.png, threads.png, openwork.png, models.png, left.png
docs/        how it learns, and the pictures of this README
  measured/  four pictures of `measure` that hold no game art
```

`icons.bin` and most pictures in `_output_/` are the games' art, so they stay out of git. Of those that `measure` draws, only five hold none: `0-marks`, a table, and `1-made-drawn-1` to `-4`, which a script drew. `1-made-items` and `1-made-left` are called made
as well, but they are icons of the games with a new shadow. Never add those, nor any `2-icons-…`, `3-spells-…` or picture of `compare`. The best network, `_output_/normal/shadow-finder.bin`, is in git: it holds only numbers, and hours of training. Commit it after each training that made it better, and every
state of it can be had again. Backups and the networks of other folders stay on your computer.
`icons.bin` is a list of games as Node.js writes it (`v8.serialize`), packed with gzip; `examples/icon-file.js` reads and writes it. Each icon has a name, a width, a height and its pixels (RGBA). From the project around it this folder uses the engine, which reads them, and the
game's code for shadows, so what is measured here is what the game shows.

## Into the game

1. Run `measure` and `compare`, and look at the pictures.
2. If the network is better, copy its `shadow-finder.bin` over `packages/shadow-finder/networks/shadow-finder.bin`.
3. Raise the version of the icons in `PICTURE_VERSIONS` (`packages/finer-pictures/src/making/twin-store.js`), or players go on seeing the icons their browser has kept.
4. Write its marks into the table below, and those by kind into [how the shadow finder works](../packages/shadow-finder/docs/how-it-works.md#how-often-it-is-right).
5. Copy `0-marks.png` and the four `1-made-drawn-….png` over those in `docs/measured/`, without the number in front and without `made-`, and run `node --run examples -- --readme`.

## The sizes

`SIZES` in `packages/shadow-finder/src/network.js` has them. The numbers in the second column are the values kept for a pixel, at the picture's own size, at half of it, at a quarter and at an eighth.

| Size   | Values          | Numbers | An icon takes |
| ------ | --------------- | ------- | ------------- |
| small  | 12, 16, 24, 32  | 51,953  | 5 ms          |
| normal | 24, 32, 48, 64  | 205,857 | 17 ms         |
| large  | 24, 32, 64, 128 | 450,257 | 22 ms         |

More than half of the work is at the picture's own size, so the large one is wider only where the picture is small. A smaller network grows into it and keeps all it has learned. After seven minutes both were equally good. The normal one does as well on
icons it learned from as on others (1.9% and 1.8% of the shadow left), so its size, not the examples, may hold it back; only a long training can show that.

## The networks so far

They hold only numbers, no pictures. They are under the MIT license, as the package they go into.

| Size   | Trained                                       | Shadow left | Thing lost | In the game      |
| ------ | --------------------------------------------- | ----------- | ---------- | ---------------- |
| small  | 10 minutes, 3,629 steps                       | 7.0%        | 1.3%       | until 2026-12-26 |
| normal | 8 minutes, 2,026 steps                        | 4.6%        | 2.1%       | no               |
| normal | 28 minutes, about 6,700 steps                 | 3.2%        | 0.8%       | until 2026-12-26 |
| normal | a night more, two games and drawn thin things | 1.7%        | 0.4%       | until 2026-12-26 |
| normal | two hours more, many drawn things, averaged   | 1.6%        | 0.4%       | until 2026-12-27 |
| normal | a night more, things on threads, openings     | 1.3%        | 0.4%       | yes              |

The last one learned from things on threads and with openings, groups 2 and 3 of the drawn things, and there it gained most: 1.6% of the shadow is left on threads (10.0% before) and 3.8% in openings (13.6%), and less of the thing is lost.

On real icons it is not better everywhere. A blue eye, helmets, a lamp and the cords of a bag are cleaner or more whole than before. But two lyres lose more of their strings (IMISC3N, IMISC3O), three crystals keep a part of their shadow (OHDISMS1 to 3), and a necklace (IAMUL02) keeps all of it.
