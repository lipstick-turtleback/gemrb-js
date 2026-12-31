# @gemrb-js/shadow-finder-training

This package teaches a small neural network to see one thing: which pixels of an old game icon are its shadow. It learns on your own computer, from the icons of the games you own and from icons that scripts draw, and ends up as a file of 412 KB that [GemRB.js](../../README.md) uses while you play.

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
2. **Make it hard.** Move the thing, mirror it, and vary its colors and lighting while preserving highlights and dark lines.
3. **Paint a new shadow**, the way the artists did. The program painted it, so it knows the answer for every pixel.

The network then practices on dark things that the rules themselves would get wrong. It can become better than the rules that helped to teach it.

One example in eight is a picture without any shadow but with dark edges, so that it also learns when to say "none".

### Real icons, generated ones, or both

**The network in the game learned from both.** Of 100 examples about 56 come from icons of the games and 44 are drawn by scripts. Each kind has what the other lacks:

| Learns from                      | Command                                | Needs a game | Good for                                            | Lacks                                           |
| -------------------------------- | -------------------------------------- | ------------ | --------------------------------------------------- | ----------------------------------------------- |
| **Both**, as the one in the game | `node --run train`                     | yes          | the game                                            |                                                 |
| Only real icons                  | `node --run train -- --only real`      | yes          | seeing what the generated ones add                  | thin, dark and open things: the games have few  |
| Only generated icons             | `node --run train -- --only generated` | no           | trying it without a game, workshops, sharing freely | the look of real icons, which it has never seen |

With `--only` the training starts from nothing, since the network in the game has already learned from both, and works in a folder of its own, `_output_/only-real/` or `_output_/only-generated/`. Its score is measured on its own kind of icons, so the scores of the three cannot be compared. `node --run measure -- --only real`
asks all of them the same.

### Things that scripts draw

The games have few harps and spiders, and few examples teach little.

![Every kind of thing that the scripts can draw, 48 in all, each six times in other shapes, sizes and colors: small models such as cloaks, harps, necklaces and flames, then thin and dark things and gems, things on threads, and things with openings](docs/all-kinds.png)

_All 48 kinds, six of each, as the network gets them. Shape, size, turn, colors and shadow are left to chance, so no two are alike. No game art is in this picture; `node --run examples` draws it anew._

They need not be pretty. What counts is that thing and shadow meet in the way they do in the games. [1,000 of them](docs/generated-icons.md) are on pages of their own, each with and without its shadow. [Chapter 6 of the guide](docs/guide/6-the-examples.md#3-things-that-scripts-draw) says what each group is for.

### How good it is

One item in eight of Baldur's Gate II is never learned from. On 600 test examples made from those, the network in the game and the rules:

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

**Where it is weak.** Its examples are made, not marked by people. Where the rules overlook a bit of shadow or cut off a string, the network is taught that mistake. A good score on made examples is also not yet a good picture in the game. So the last step is always to look at the real icons, and the commands below draw those on which a mistake is most likely.

### Read more

- **[The guide](docs/guide/README.md)** is a story of about an hour: how old games die, an engine that plays them anywhere, their small pictures on 4K screens, networks that enlarge them, and the shadows that stood in the way. It explains the examples, the network, the check, and [why these tools and these twelve layers](docs/guide/8-our-choices.md). [The network in code](docs/guide/11-in-code.md) is an extra for programmers.
- **[The workshop](docs/workshop.md)** is for teaching it to others: a plan for half a day, 25 lessons on one page, questions for choosing tools and a network, exercises that need no game, and points to discuss.
- [The generated icons](docs/generated-icons.md): 1,000 of them, how they are made, and how to draw more.
- [The notes](docs/how-it-learns.md) say why each kind of example is there, what was tried and what came out.
- [The shadow finder](../shadow-finder/docs/how-it-works.md) is the package that the game uses: rules, network and check, in short.

## Train

You need Node.js 26, the project around this folder with its packages (`npm ci` there), and Baldur's Gate II: Enhanced Edition in `_blobs_/`. Four more join in when they are there: Icewind Dale: Enhanced Edition, Baldur's Gate: Enhanced Edition with Siege of Dragonspear, Icewind Dale II in a folder `Icewind Dale II`, and the first Icewind Dale of 2000 in `Icewind Dale Complete`. The more different things, the better.

Run everything in this folder. Once:

```sh
npm install
npx playwright install chromium
node --run extract
```

The training runs in a browser without a window, which is how JavaScript reaches the graphics card; the second line fetches that browser. `extract` takes the icons out of the games, in two seconds, and writes them to `_input_/icons.bin`. All other commands read only that file and need no game. Run it again only after a change to the games or to how icons are read. A game that you deleted keeps its icons in the file; to begin from nothing, delete the file.

### Overnight experiments

Run `npm run overnight` in this folder for eight hours of training plus setup and scoring. Keep the computer powered and the lid open. Each run gets a new directory under `_output_/overnight-*`. It copies the current normal network, normal backups, protected copies and the shipped network into read-only files, verifies their SHA-256 hashes and selects the highest original benchmark IoU. The current normal network is required. Neither it nor the game's network is replaced.

Two one-hour trials compare losses on the normal network. A two-hour trial widens the same starting weights using the better loss. The best candidate including the baseline continues for four hours. See [how it learns](docs/how-it-learns.md#overnight-experiments) for the selection rules.

Read `history.jsonl` for progress and `summary.json` for the final comparison. Use `npm run measure -- --folder overnight-XXXXXX/winner` with the printed directory name to inspect the winner before adopting it. Ctrl+C leaves saved candidates in their own directories. Running again starts a separate experiment.

- `npm run overnight -- --prepare` verifies and scores the starting networks without training.
- `npm run overnight -- --smoke` rehearses all four stages with short training and abbreviated stage scoring. Its results are only a functional check.

### Ordinary training

```sh
node --run train
```

It goes on from the network it made before, or else from the one in the game for normal and large. Mini and small start fresh when their own file is absent. It runs for eight hours, but stop it whenever you like with Ctrl+C: each better network is saved at once, and the same command goes on. The network it started from is kept in `_output_/normal/backup/`, with the date and its score in the name; copy it back if you like it better. Scores can be compared only while the test stays the same. The one in the game changes only when you put another there. A Mac stays awake while it runs.

To train the large network from random weights for eight hours, run this once in a folder with no saved network.

```sh
npm run train -- --size large --new --hours 8
```

Resume with `npm run train -- --size large`. Resumed runs restart from the best average about once an hour. Mixed training uses roughly 50% game artwork and 10% each from Twitter Twemoji, Google Noto, the local color font (Apple on macOS), Microsoft Fluent Emoji Flat and selected procedural drawings. The [artwork credits](docs/emoji-credits.txt) accompany generated previews and reports. The fresh count tracks examples sampled on demand, excluding replays. Open `measured/index.html` to review the same mix on held-out examples. Both commands use [the production settings](docs/how-it-learns.md#production-training). The score now covers 304 examples with realistic shadow colors and plain icons. Compare scores only within the same validation set.

![The first minutes of a training in a terminal: where it starts and saves, the icons of each game, and a line with the score every half a minute](docs/training-run.png)

| Option                      | What it does                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------- |
| `--minutes 2`, `--hours 24` | trains for that long                                                                |
| `--size large`              | trains the [larger network](#the-sizes)                                             |
| `--folder try`              | works in `_output_/try/`, so that nothing you have is touched                       |
| `--only generated`          | learns from [real or from generated icons only](#real-icons-generated-ones-or-both) |
| `--new`                     | starts from nothing; only where there is no network yet, so none gets lost          |

Options come after `--`: `node --run train -- --minutes 2`. To begin again from the network in the game, delete the folder of the network in `_output_/`.

## Train the offline reviewer

Run `npm run reviewer` to train on artificial removals and compare against simple geometry and fixed thresholds on the shipped finder. Use `npm run reviewer -- --train-only` for synthetic training without any game data. Each run writes a fresh local folder and leaves every finder unchanged. See [training, saved weights and comparisons](docs/reviewer.md).

## Look at the result

| Command                 | What it does                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node --run confidence` | [scores confidence and partial removal](docs/confidence.md) on the shipped network, or a checkpoint with `--size` or `--folder`                         |
| `node --run measure`    | measures the network on icons it never learned from, beside the game's and the rules, and draws the real icons on which a mistake is likely             |
| `node --run compare`    | draws the real icons on which the new network and the game's differ; `--icons IBOW26,OHDISMS1` draws those you name                                     |
| `node --run examples`   | draws some of what the network learns from, and all kinds of drawn things on one page; `--count 300` more of it, `--readme` the pictures of this README |
| `node --run generated`  | draws 1,000 [generated icons](docs/generated-icons.md), other ones each time, without a shadow and with one; needs no game                              |
| `node --run icons`      | draws every icon of all games on numbered pages: with a shadow, without, and in doubt; and a table of all, `icons.csv`                                  |

`measure` and `compare` take the same `--size`, `--only` and `--folder` as the training. In the table of `measure`, "shadow left" is the share of the shadow still there, "thing lost" the share of the thing taken away with it, and "nearly perfect" the share of pictures with
at most one wrong pixel in a hundred. The historical "all" score covers only the original 600 ordinary items.

The pictures of both have a title, names, and a text that says what to look for. Those of `measure` are in `_output_/normal/measured/`:

| Pictures     | What they show                                                                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0-marks`    | the table, with what each number means                                                                                                                   |
| `index.html` | 1,000 predictions, filterable by source and mistakes, with an option to sort by error count                                                              |
| `1-made-mix` | 100 examples in training proportions with input, target, prediction and errors. Red marks missed shadows and blue marks lost object pixels.              |
| `2-icons-…`  | real icons on which a mistake is likely: some that were hard before, those that fall into more pieces, those it is unsure of, and those unlike the rules |
| `3-spells-…` | pictures of spells and signs; only scrolls have a shadow                                                                                                 |

Begin with `index.html` to see which kind of thing needs more examples, and with `2-icons-…` to see whether the game would look better.

### All icons of the games

`node --run icons` takes about a minute and writes some 70 pages into `_output_/icons/`, a folder for each game. A picture that several games have is shown once, for the first of them.

| Pages            | What they show                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `with-shadow`    | network and rules both find a shadow; in red what the game takes away                                                                                        |
| `without-shadow` | neither finds one                                                                                                                                            |
| `in-doubt`       | they disagree, or the network found a large shadow that its check did not believe. In red what the network marks, then what the rules mark. Begin with these |

`icons.csv` has a line for every icon, also for those that are there twice.

## What is where

```
commands/    the seven commands
examples/    takes the icons out of the games (extract-icons.js) and makes what the network learns from: make-example.js says how
learning/    trains: lesson.js is the training itself, in a browser page that reaches the graphics card
reports/     measures and draws
test/
settings.js  the folders, the games and the options
_input_/     icons.bin, the icons of all games, which extract writes; not in git
_output_/    all that the other commands write, a folder for each network; only the networks of normal/ and large/ are in git
  normal/
    shadow-finder.bin   the best network so far, as the game reads it
    backup/             the network from before each training: 2026-12-26_17-35_score-0.9311.bin
    measured/           0-marks.png, then the worst mistakes, real icons, and spells and signs
    compared/           most-changed.png and others
  large/                the same for the larger one
  icons/                every icon of the games, a folder for each game, and icons.csv
  examples/             training-mix.png, generated/, all-kinds.png, mixed.png, recolored.png, drawn.png, threads.png, openwork.png, models.png, left.png
docs/        guide/ tells the story and explains everything, workshop.md is for teaching it, how-it-learns.md has the notes
  generated/ 1,000 generated icons, shown by generated-icons.md
  measured/  four pictures of `measure` that hold no game art
```

`icons.bin` and most pictures in `_output_/` are the games' art, so they stay out of git. The summary `0-marks` contains only numbers and labels. Both `1-made-mix` and `index.html` include game artwork. Never add those, nor any `2-icons-…`, `3-spells-…`, picture of `compare` or page in `icons/`. The pages of `generated` hold no game art. The best network, `_output_/normal/shadow-finder.bin`, is in git: it holds only numbers, and hours of training. Commit it after each training that made it better, and every
state of it can be had again. Backups and the networks of other folders stay on your computer.
`icons.bin` is a list of games as Node.js writes it (`v8.serialize`), packed with gzip; `examples/icon-file.js` reads and writes it. Each icon has a name, a width, a height and its pixels (RGBA).

Five packages beside this one are used, and nothing of the engine: [`formats`](../formats/README.md) reads the games' files, [`platform-node`](../platform-node/README.md) opens and unpacks them, [`shadow-finder`](../shadow-finder/README.md) is the game's own code for shadows, so what is measured here is what the game shows, [`upscalers`](../upscalers/README.md) enlarges one picture of the guide, and [`test-kit`](../test-kit/README.md) knows where the games are. This package is not one of the workspaces: `npm ci` in the main folder leaves it out, so nobody gets TensorFlow.js and a second browser with the game.

## Into the game

1. Run `measure` and `compare`, and look at the pictures.
2. If the network is better, copy its `shadow-finder.bin` over `packages/shadow-finder/networks/shadow-finder.bin`.
3. Raise the version of the icons in `PICTURE_VERSIONS` (`packages/finer-pictures/src/making/twin-store.js`), or players go on seeing the icons their browser has kept.
4. Write its marks into the table below, and those by kind into [how the shadow finder works](../shadow-finder/docs/how-it-works.md#how-often-it-is-right).
5. Copy `0-marks.png` to `docs/measured/marks.png` and run `node --run examples -- --readme`.

## The sizes

`SIZES` in `packages/shadow-finder/src/network.js` has them. The numbers in the second column are the values kept for a pixel, at the picture's own size, at half of it, at a quarter and at an eighth.

| Size   | Values          | Numbers | An icon takes |
| ------ | --------------- | ------- | ------------- |
| mini   | 6, 8, 12, 16    | 13,233  | unmeasured    |
| small  | 12, 16, 24, 32  | 51,953  | 5 ms          |
| normal | 24, 32, 48, 64  | 205,857 | 17 ms         |
| large  | 24, 32, 64, 128 | 450,257 | 22 ms         |

Run `npm run train -- --size mini` to train the smallest model. It starts from random weights on the first run and resumes from `_output_/mini/shadow-finder.bin` thereafter. Use `npm run measure -- --size mini` to check the saved model. Mini halves the channels of small at every resolution and stores 26,466 bytes of weights.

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
