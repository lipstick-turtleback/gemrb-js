# Training the shadow finder

A project of its own inside GemRB.js. It teaches the small network that finds the painted shadow on an icon, from the games' own icons. The game does not need it: it only uses the finished network, `apps/game/networks/shadow-finder.bin`, and the code that runs it, `apps/game/shadow-network.js`.
How the network works and what it learns from: [The shadow finder](../docs/engine/mechanics/presentation/rendering.md#the-shadow-finder).

From the project around it this folder uses the engine's reader, the game files in `_blobs_/` and the game's code for shadows, so what is measured here is what the game shows.

## Commands

Run them in this folder.

| Command            | What it does                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `npm run setup`    | gets TensorFlow.js, once                                                                                   |
| `npm run train`    | teaches the network further for ten minutes, or `-- --minutes 360`                                         |
| `npm run check`    | measures it on items it never learned from, beside the game's and the rules, and draws the hard real icons |
| `npm run compare`  | shows what it would change on all real icons                                                               |
| `npm run examples` | writes the training set as pictures, to look at                                                            |

Go on training for six hours, and stop whenever you like (Ctrl+C). The same command goes on where it was, and the best network is always saved:

```sh
caffeinate -i node --run train -- --minutes 360
```

## A larger one

More than half of the network's work is at full picture size. So it can get wider only where the picture is small: 24, 32, 64 and 128 values in place of 24, 32, 48 and 64 are more than twice the numbers for a third more time, 22 ms an icon and not 17. A network that goes on **grows** and keeps all it has learned.
After seven minutes both are equally good. It does as well on icons it learned from as on others (1.9% and 1.8% of the shadow left), so size, not examples, is what may hold it back; only a long training can show that. This one has its own folder:

```sh
caffeinate -i node --run train -- --minutes 360 --widths 24,32,64,128 --out _data_/wide
npm run check -- --finder _data_/wide/shadow-finder.bin
```

## What it learns from

The icons of Baldur's Gate II and, if it is in `_blobs_/`, of Icewind Dale (Enhanced Editions). All it writes is in `_data_/`. That holds pictures made from the games' art, so it stays out of git.

## Into the game

1. `npm run check`, then `npm run compare`, and look at the pictures in `_data_/compare/`.
2. If it is better, copy `_data_/shadow-finder.bin` over `apps/game/networks/shadow-finder.bin`.
3. Raise the version of the icons in `PICTURE_VERSIONS` (`apps/game/twin-store.js`), or players go on seeing the icons their browser has kept.
4. Write its marks into the table.

## The networks so far

They hold only numbers, no pictures, and are GPL-2.0-or-later like the rest.

| Network       | Numbers | Trained                                       | Shadow left | Thing lost | In the game      |
| ------------- | ------- | --------------------------------------------- | ----------- | ---------- | ---------------- |
| the first     | 51,953  | 10 minutes, 3,629 steps                       | 7.0%        | 1.3%       | until 2026-12-26 |
| the large one | 205,857 | 8 minutes, 2,026 steps                        | 4.6%        | 2.1%       | no               |
| the large one | 205,857 | 28 minutes, about 6,700 steps                 | 3.2%        | 0.8%       | until 2026-12-26 |
| the large one | 205,857 | a night more, two games and drawn thin things | 1.7%        | 0.4%       | until 2026-12-26 |
| the large one | 205,857 | two hours more, many drawn things, averaged   | 1.7%        | 0.4%       | yes              |

The marks of the last two rows are the same on ordinary items. On drawn things the last one leaves 6.5% of the shadow, the one before 30.6%; on shadows that fall to the left 5.1% and 81.3%.
