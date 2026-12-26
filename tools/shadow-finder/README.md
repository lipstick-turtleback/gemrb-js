# Shadow finders in training

Networks that find the painted shadow on an icon, on their way to being good enough for the game. They hold only numbers, no pictures, and are GPL-2.0-or-later like the rest.
How it works: [The shadow finder](../../docs/engine/mechanics/presentation/rendering.md#the-shadow-finder).

| File                                   | Numbers | Trained                 | Shadow left | Thing lost | In the game                              |
| -------------------------------------- | ------- | ----------------------- | ----------- | ---------- | ---------------------------------------- |
| `apps/game/networks/shadow-finder.bin` | 51,953  | 10 minutes, 3,629 steps | 7.0%        | 1.3%       | yes                                      |
| `size-2.bin`                           | 205,857 | 8 minutes, 2,026 steps  | 4.6%        | 2.1%       | not yet, it takes too much of the things |

Go on training for six hours, and stop whenever you like (Ctrl+C). The same command goes on where it was:

```sh
npm run shadows:train -- --minutes 360
```

Measure it beside the one in the game:

```sh
npm run shadows:check
```

If it is better, copy `_shadow_training_/shadow-finder.bin` over `size-2.bin` and write its marks into the table. `_shadow_training_/` also holds TensorFlow.js and pictures made from the game's art, so it stays out of git.
