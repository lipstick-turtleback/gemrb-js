# The shadow finder and its training

Networks that find the painted shadow on an icon. `size-2.bin` is the best one so far, and the game has the same. They hold only numbers, no pictures, and are GPL-2.0-or-later like the rest.
How it works: [The shadow finder](../../docs/engine/mechanics/presentation/rendering.md#the-shadow-finder).

| Network      | Numbers | Trained                                       | Shadow left | Thing lost | In the game      |
| ------------ | ------- | --------------------------------------------- | ----------- | ---------- | ---------------- |
| the first    | 51,953  | 10 minutes, 3,629 steps                       | 7.0%        | 1.3%       | until 2026-12-26 |
| `size-2.bin` | 205,857 | 8 minutes, 2,026 steps                        | 4.6%        | 2.1%       | no               |
| `size-2.bin` | 205,857 | 28 minutes, about 6,700 steps                 | 3.2%        | 0.8%       | until 2026-12-26 |
| `size-2.bin` | 205,857 | a night more, two games and drawn thin things | 1.7%        | 0.4%       | until 2026-12-26 |
| `size-2.bin` | 205,857 | two hours more, many drawn things, averaged   | 1.7%        | 0.4%       | yes              |

The training uses the icons of Baldur's Gate II and, if it is in `_blobs_/`, of Icewind Dale (Enhanced Editions).

Go on training for six hours, and stop whenever you like (Ctrl+C). The same command goes on where it was:

```sh
npm run shadows:train -- --minutes 360
```

Measure it beside the one in the game, then look at what it changes on the real icons (`_shadow_training_/compare/`):

```sh
npm run shadows:check
npm run shadows:compare
```

The marks of the last two rows are the same on ordinary items. On drawn things the last one leaves 6.5% of the shadow, the one before 30.6%; on shadows that fall to the left 5.1% and 81.3%.

If it is better, copy `_shadow_training_/shadow-finder.bin` over `size-2.bin` and `apps/game/networks/shadow-finder.bin`, raise the version of the icons in `PICTURE_VERSIONS` (`apps/game/twin-store.js`) and write its marks into the table. `_shadow_training_/` also holds TensorFlow.js and pictures made from the game's art, so it stays out of git.
