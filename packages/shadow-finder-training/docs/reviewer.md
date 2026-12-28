# Shadow removal reviewer

The reviewer is an offline quality check in the training package. The game has no dependency on it. Run from `packages/shadow-finder-training` with its dependencies installed.

```sh
npm run reviewer
npm run reviewer -- --train-only --batches 32 --epochs 25
npm run reviewer -- --model _output_/review-XXXXXX/reviewer.json --size large
```

The first command trains and compares on the shipped finder. The second needs no game files. The third reuses a reviewer with a different finder. Substitute the printed folder for `review-XXXXXX`. Comparisons require the local icon file from `npm run extract`. Use `--folder` for a custom finder directory. The reviewer never updates the finder.

Each run writes a unique directory under `_output_`. The model file includes the dimensions, training counts and weights. Comparison runs also keep a read-only finder snapshot, `comparison.json` with its SHA-256, overall totals, groups and original-icon checks, and `choices.json` with the decisions in render order. These local files stay out of git.

## Training

One batch of source images means 32 each of drawn objects, threads, openwork and shaded models. The default 32 batches yield 4,096 pictures. These use only the script generators, starting at seed 26000000. Training never queries the finder. Each picture has a known mask because the generator paints the shadow last.

For each picture, make five removal maps. Start with the correct removal, cut out part of the item, restore a patch of shadow, combine both errors twice, or keep the original. Each patch starts at an eligible pixel. Radius ranges from zero to seven, some cuts are narrow, and a quarter of patches transfer only part of the pixel. Empty classes leave the mask unchanged. The set includes correct and duplicate candidates.

The network has 18 inputs, two hidden layers of 32 and 16 ReLUs, two linear outputs and 1,170 parameters. It sees measurements of the proposed removal and the source colors, including components, narrow gaps, edge contacts, color concentration, retained darkness and partial coverage. Neither the correct label nor the candidate name enters these features. Targets are item pixels removed and shadow pixels left, counting fractional coverage. Adam minimizes squared error on log(1 + count) with 128 rows per update. Predictions are converted back to pixel counts before ranking. Training uses a deterministic shuffle and 25 epochs by default. Limits are 128 source batches and 200 epochs.

## Comparison

After training, freeze the reviewer and evaluate real finder outputs on 912 labeled renders with a separate seed (59000000). They include recolored held-out icons, generated items and plain pictures. All five choices respect the plausibility veto. They are the untouched icon, the 90% cutoff, the 80% cutoff, the 70–90% fade and the current mask. See [the confidence report](confidence.md) for definitions. The first minimum wins a tie.

- The reviewer minimizes four times predicted item loss plus predicted shadow left.
- The geometry baseline uses the same cost with raw sigmoid probabilities. It adds four per extra component and per removed pixel between two opposite surviving neighbors. This is a fixed heuristic.
- The oracle picks the lowest true cost among those same five choices. Only evaluation uses the known masks.

Lower cost is better. The fourfold penalty is a provisional preference. A break means an increase in the number of eight-connected true item components larger than four pixels after removing pixels with at least half coverage. This misses detached specks and complete deletions. Untouched includes vetoed masks. Scores measure source pixels before the game draws the soft shadow.

Report original icons separately. Their reference masks come from checked shadow displacements in `examples/known-shadows.js`. The finder may have trained on them. They are a diagnostic sample, not a blind test.

## First comparison, 2026-12-28

The default reviewer trained on 20,480 candidates. Reloading its weights reproduced all 912 choices on the shipped finder. The same reviewer was used with both finder snapshots. Counts below are rounded.

| Finder                 | Selector | Item lost | Shadow left | Breaks |   Cost |
| ---------------------- | -------- | --------: | ----------: | -----: | -----: |
| Shipped `626091bfb054` | Current  |     2,283 |       5,250 |      9 | 14,382 |
| Shipped                | 80%      |       759 |       9,487 |      2 | 12,523 |
| Shipped                | Geometry |       686 |      10,035 |      1 | 12,779 |
| Shipped                | Reviewer |     1,001 |      12,377 |      1 | 16,381 |
| Large `0cbebbd31eb1`   | Current  |     4,462 |       6,550 |     14 | 24,398 |
| Large                  | 80%      |     1,976 |      11,784 |      6 | 19,688 |
| Large                  | Geometry |     1,820 |      12,603 |      3 | 19,883 |
| Large                  | Reviewer |     2,492 |      13,120 |      3 | 23,090 |

Geometry preserved more item detail and left less shadow than the reviewer on both sets of renders. The 80% cutoff had slightly lower total cost and more breaks. On the 16 original icons, geometry and the reviewer scored 2,929 and 2,940 with the shipped finder, and 439 and 468 with large. Keep the reviewer offline. The next comparison should test more realistic damage around dark contours and fine strings and use a new evaluation seed.
