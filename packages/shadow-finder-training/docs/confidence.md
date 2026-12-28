# How much of a painted shadow to remove

## Measure before changing the drawing

Run these commands in the training package. The first reads the shipped network. The second takes a snapshot of the saved large network even during training. Neither writes weights.

```sh
node --run confidence
node --run confidence -- --size large
```

The report identifies the file by SHA-256. It scores the same 912 renders as the overnight comparison (seed 8300000, including 96 plain placements). These are generated labels and reused validation icons. A previous model may have learned from some plain icons. Do a final check on independent item families and real icons before choosing a policy.

- **Calibration.** For each tenth of the sigmoid score range, compare the mean prediction with the observed shadow fraction. The Brier score averages squared probability error over visible pixels. Lower is better. Ignore empty bins.
- **Removal.** Let q be the share taken from the item, from zero to one. Lost item mass is the sum of q on object pixels. Shadow left is the sum of 1 − q on shadow pixels. Both have units of equivalent source pixels. MSE averages squared error of q against the binary labels. It does not measure final appearance.
- **Policies.** Raw uses positive logits. Current applies the game's plausibility check. Strict keeps only approved pixels above 90%. Partial keeps the same check, including explicit cleanup edits. For accepted network hits below 95%, it removes the sigmoid score's share. The 95% cutoff is a candidate for evaluation.

## Favor intact items

Use `cost4 = 4 × lost + left` as a provisional comparison, with `cost2` and `cost8` showing sensitivity. Lower is better on the same images. Four is a design choice, not a measured preference. With calibrated probability p, erasing a pixel costs 4 × (1 − p) in expectation and keeping it costs p. The two agree at 80%. This calculation assumes a binary decision and constant costs. It motivates the midpoint, not the width of a fade.

Compare `cut80` with `fade`. Both respect all vetoes. They also require evidence for removing pixels added by cleanup. The fade keeps approved pixels intact up to 70%, transfers half at 80% and transfers all at 90% or above. Inspect whether this protects thin features. A single cut through a cord can matter more than many isolated specks. Record newly disconnected item components and the worst individual icons alongside pixel cost before making a release decision.

## Proposed drawing path

1. Keep the network's raw answer through the worker. Use one byte per pixel for the score, with negative or zero logits mapped to 0–127 and positive logits to 128–255. This preserves the exact binary decision and the current 256-entry cache bound. Give this result a distinct API so existing callers of `markShadow` and `find` still receive binary masks.
2. Reconstruct the binary mask and run `plausible` once. On a veto leave the whole icon alone. A protected object pixel stays intact. Keep the rules-only path and inventory figures unchanged.
3. For each approved pixel use the conservative fade as the first candidate. Retain the original straight RGB and scale its alpha A to A × (1 − q). Assign the complementary alpha to the black shadow source. Round once and compute the other share by subtraction. Clear RGB only at zero alpha. At a score of 75%, an opaque pixel keeps alpha 191 and supplies 64 to the shadow source.
4. In `icon-shadow.js`, keep the existing blur and normalization by uncovered area. Composite the blurred shadow behind the item once. Never add a second copy of the original. The final opacity includes the underlying shadow. For an opaque pixel in a solid shadow field the normalization can restore full opacity. Inspect those interiors, edge halos and the outline generated from the partially transparent item.
5. Compare the resulting images against a reference made by splitting the same input with the known label and applying the same upscaler, outline and blur. Check light, dark and textured backgrounds, thin cords, holes and shadowless signs. Include cases where the whole mask was rejected. Verify the zero and one endpoints against existing drawing tests.

## Training and release criteria

Keep binary labels for ownership. A score of 60% describes uncertainty about which layer owns a pixel. It gives no evidence that the artist used 60% opacity. Keep the existing logits and mixed BCE/Dice loss initially. Do not feed the renderer's partial masks back as training targets.

Retain raw IoU for continuity. Evaluate saved half-float weights after plausibility checks and report both error directions separately by icon family. Compare per-icon outcomes and worst cases too, since a broken string can cost only a few pixels. Select calibration or cutoffs on a separate development split grouped by source item, then freeze them. Check the final choice once on untouched families. If confidence remains biased, compare a fitted logit scale and offset against the identity before revisiting the loss.

Require less item loss without a visible increase in residual shadows, missing outlines or false shadows on plain icons. Review real examples side by side before enabling partial removal. A lower pixel MSE alone cannot establish that the rendered result is better.

## Initial comparison, 2026-12-28

The shipped network `626091bfb054` scored 726,948 visible pixels. Brier score was 0.00785. Of 1,607 predictions in the 50–60% bin, 961 were shadows (59.8%). The large checkpoint `0cbebbd31eb1` had 1,180 shadows among 2,345 such predictions (50.3%). Calibration can change with the weights.

| Policy  | Item lost | Shadow left | Removal MSE |
| ------- | --------: | ----------: | ----------: |
| Raw     |     2,744 |       4,720 |     0.01027 |
| Current |     2,674 |       5,602 |     0.01138 |
| Strict  |       538 |      13,336 |     0.01909 |
| Partial |     2,047 |       7,745 |     0.01072 |

Partial removal preserved about 627 additional item pixels while leaving about 2,143 more shadow pixels. The plausibility stage itself left 882 more shadow pixels than the raw network while saving 70 item pixels. Review its whole-icon vetoes separately before attributing those misses to the model.

At four times the cost for item damage, the current mask scored 16,298. The 80% cutoff scored 13,518 (965 lost, 9,658 left). The fade scored 13,826 (963 lost, 9,974 left). Use the cutoff as the baseline for visual review. Compare the fade at thin edges where a fractional pixel may look better. At twice the cost the current policy beats both candidates. These are aggregate costs before drawing.

## Would a second network help?

The [offline reviewer](reviewer.md) tests this proposal using synthetic damage and separate evaluation on finder predictions.

A useful reviewer would rank alternatives for the same icon, including leaving it untouched. Start with a simple baseline. Flag newly disconnected components, severed narrow bridges, changes on strong color edges and disagreement between the rules and network. A removed shadow can itself connect separate parts, so a flag calls for inspection rather than proving damage.

For a learned reviewer, freeze the finder and collect its real mistakes on held-out icons. Include overconfident mistakes, shadowless examples and older checkpoints. Train on the original icon, proposed removal map and resulting foreground. Predict item damage and residual shadow separately. Start with generated examples, where the clean foreground is known. Add paired human preferences on real rendered icons to learn which changes matter visually. Keep every variant of an item in the same split and reserve entire families for final evaluation.

Compare against the fixed cutoff and simple checks at the same amount of residual shadow. Count severe breaks, missed shadows, icons left untouched and added time per icon. Ship a reviewer only if it reduces severe damage on unseen real icons. If candidates are close, prefer keeping the original. Use a reviewer offline for triage first, avoiding a second runtime model until the gain is clear.
