# Training the shadow finder

A project of its own inside GemRB.js. It teaches the small network that finds the painted shadow on an icon, from the games' own icons. The game does not need it: it only uses the finished network, `packages/shadow-finder/networks/shadow-finder.bin`.
[How it learns](docs/how-it-learns.md) is here; [how the network works](../packages/shadow-finder/docs/how-it-works.md) is in the package of the shadow finder.

## Train

Run everything in this folder. Once:

```sh
npm install
node --run extract
```

`extract` takes the icons out of the games in `_blobs_/`, in half a minute, and writes them to `_input_/icons.bin`. All other commands read only that file and need no game. Run it again only after a change to the games or to how icons are read.

Then:

```sh
node --run train
```

It goes on from the network it made before, or else from the one in the game. It runs for eight hours, but stop it whenever you like with Ctrl+C: each better network is saved at once, and the same command goes on. A Mac stays awake while it runs.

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

| Command               | What it does                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `node --run extract`  | takes the icons out of the games again                                                                                                      |
| `node --run measure`  | measures the network on icons it never learned from, beside the game's and the rules, and draws the real icons on which a mistake is likely |
| `node --run compare`  | draws the real icons on which the new network and the game's differ; `--icons IBOW26,OHDISMS1` draws those you name                         |
| `node --run examples` | draws some of what the network learns from; `--count 300` more of it                                                                        |

`measure` and `compare` take the same `--size` and `--folder` as the training. In the table of `measure`, "shadow left" is the share of the shadow still there, "thing lost" the share of the thing taken away with it, and "nearly perfect" the share of pictures with
at most one wrong pixel in a hundred. Drawn things and shadows to the left are not counted in "all".

## What is where

```
commands/    the five commands
examples/    takes the icons out of the games (extract-icons.js) and makes what the network learns from: make-example.js says how
learning/    trains: lesson.js is the training itself, in a browser page that reaches the graphics card
reports/     measures and draws
tests/
settings.js  the folders, the games and the options
_input_/     icons.bin, the icons of all games, which extract writes; not in git
_output_/    all that the other commands write, a folder for each network; not in git
  normal/
    shadow-finder.bin   the best network so far, as the game reads it
    measured/           hard-icons.png, spells-and-signs.png
    compared/           most-changed.png and others
  large/                the same for the larger one
  examples/             mixed.png, recolored.png, drawn.png, left.png
```

`icons.bin` and the pictures are the games' art, so they stay out of git. The icons are those of Baldur's Gate II and, if they are in `_blobs_/`, of Icewind Dale and Baldur's Gate (Enhanced Editions), the last with Siege of Dragonspear, which `extract` takes out of its zip.
`icons.bin` is a list of games as Node.js writes it (`v8.serialize`), packed with gzip; `examples/icon-file.js` reads and writes it. Each icon has a name, a width, a height and its pixels (RGBA). From the project around it this folder uses the engine, which reads them, and the
game's code for shadows, so what is measured here is what the game shows.

## Into the game

1. Run `measure` and `compare`, and look at the pictures.
2. If the network is better, copy its `shadow-finder.bin` over `packages/shadow-finder/networks/shadow-finder.bin`.
3. Raise the version of the icons in `PICTURE_VERSIONS` (`packages/finer-pictures/src/making/twin-store.js`), or players go on seeing the icons their browser has kept.
4. Write its marks into the table below.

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

They hold only numbers, no pictures, and are under the MIT license, as the package they go into.

| Size   | Trained                                       | Shadow left | Thing lost | In the game      |
| ------ | --------------------------------------------- | ----------- | ---------- | ---------------- |
| small  | 10 minutes, 3,629 steps                       | 7.0%        | 1.3%       | until 2026-12-26 |
| normal | 8 minutes, 2,026 steps                        | 4.6%        | 2.1%       | no               |
| normal | 28 minutes, about 6,700 steps                 | 3.2%        | 0.8%       | until 2026-12-26 |
| normal | a night more, two games and drawn thin things | 1.7%        | 0.4%       | until 2026-12-26 |
| normal | two hours more, many drawn things, averaged   | 1.6%        | 0.4%       | yes              |

The last two are the same on ordinary items. On drawn things the last one leaves 6.5% of the shadow, the one before 30.6%; on shadows that fall to the left 5.1% and 81.3%.
