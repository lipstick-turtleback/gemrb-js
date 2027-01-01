# Chapter 11: The network in code

[Chapter 10, in the game](10-in-the-game.md) · [Contents](README.md)

_An extra for programmers, about 11 minutes. The story is complete without it._

How the network is set up, trained and run, with the code that does it. The excerpts are from the project, some a little shortened; each says where it is from. You should know JavaScript. The numbers in brackets lead to the [references](#9-references).

The network exists twice. The training builds it with TensorFlow.js, which can work out how to change its numbers. The game runs it with about 60 lines of plain JavaScript and no library. Both have the same layers in the same order, and the file of numbers is all that goes from one to the other.

```mermaid
flowchart LR
  A[Examples<br>make-example.js] --> B[Training<br>lesson.js, TensorFlow.js]
  B --> C[shadow-finder.bin<br>205,857 half floats]
  C --> D[Game<br>network.js, no library]
  D --> E[Check<br>plausible.js]
```

## 1. The layers

Twelve layers. Each is a **convolution**: a value of the result is a weighted sum of the 3 × 3 pixels around its place, over all values that each of them has, plus a constant. The weights are the same everywhere on the picture. What comes out below zero becomes zero (a "ReLU"); without that, twelve sums in a row
would be no more than one.

A layer with `in` values per pixel going in and `out` coming out has `(9 × in + 1) × out` numbers:

| Layer | Size of the picture | In      | Out | Numbers | Share of the work |
| ----- | ------------------- | ------- | --- | ------- | ----------------- |
| 1     | 72                  | 6       | 24  | 1,320   | 4%                |
| 2     | 72                  | 24      | 24  | 5,208   | 15%               |
| 3     | 72 → 36             | 24      | 32  | 6,944   | 5%                |
| 4     | 36                  | 32      | 32  | 9,248   | 7%                |
| 5     | 36 → 18             | 32      | 48  | 13,872  | 3%                |
| 6     | 18                  | 48      | 48  | 20,784  | 4%                |
| 7     | 18 → 9              | 48      | 64  | 27,712  | 1%                |
| 8     | 9                   | 64      | 64  | 36,928  | 2%                |
| 9     | 9 → 18              | 64 + 48 | 48  | 48,432  | 9%                |
| 10    | 18 → 36             | 48 + 32 | 32  | 23,072  | 17%               |
| 11    | 36 → 72             | 32 + 24 | 24  | 12,120  | 35%               |
| 12    | 72                  | 24      | 1   | 217     | 1%                |

Together 205,857 numbers, and at most 180 million multiplications for an icon of 72 pixels. The two numbers added in layers 9 to 11 are what comes from below and what was seen at that size on the way down. These shortcuts are what makes it a U-Net [1].

**What a pixel's answer depends on** was measured by changing the input and watching one pixel: an area 63 pixels wide.

Why there are twelve, and why they are as wide as they are, is told in [Chapter 8](8-our-choices.md#4-why-twelve-layers).

## 2. From a picture to numbers

`seen` turns a picture into six values for each pixel ([`network.js`](../../../shadow-finder/src/network.js)):

```js
out[o] = 1; // it is there
let light = 0;
for (let c = 0; c < 3; c++) {
  const value = rgba[i * 4 + c];
  out[o + 1 + c] = Math.log2(1 + value) / 8;
  light += value;
}
out[o + 4] = light / 765;
out[o + 5] = alike / 9; // pixels around with exactly this color, itself too
```

The logarithm spreads out the dark colors. Between 0 and 15 lies half of the whole range: `log2(16) / 8 = 0.5`. So 3 and 9, which both look black, are far apart for the network. A pixel that is not there stays at six zeros.

Training and game call this same function. If they saw a picture in two ways, all learning would be for nothing.

## 3. The model in TensorFlow.js

From [`model.js`](../../learning/model.js), where `widths` is `[24, 32, 48, 64]` and `layer` a convolution of 3 × 3 with a ReLU:

```js
export function buildModel(widths, side) {
  const input = tf.input({ shape: [side, side, CHANNELS] });
  const seen = [];
  let at = input;
  for (const [i, width] of widths.entries()) {
    at = layer(width, i ? { strides: 2 } : {}).apply(at); // strides: 2 halves the size
    at = layer(width).apply(at);
    seen.push(at);
  }
  for (const [i, width] of [...widths.slice(0, -1).entries()].reverse()) {
    at = tf.layers.upSampling2d({ size: [2, 2] }).apply(at);
    at = layer(width).apply(tf.layers.concatenate().apply([at, seen[i]]));
  }
  const answer = layer(1, { activation: "linear", kernelInitializer: "glorotNormal" }).apply(at);
  return tf.model({ inputs: input, outputs: answer });
}
```

- **Going up, each value is simply taken four times**, and a convolution follows. The other common way, a "transposed convolution", tends to leave a checkerboard in the picture [2].
- **The last layer gives a logit.** A positive value means shadow. The Dice loss uses a sigmoid to turn the logit into a probability.
- **The first numbers are random**, but not of any size. Too large or too small, and after twelve layers nothing useful is left. `heNormal` [3] suits layers with a ReLU, `glorotNormal` [4] the last one.

## 4. How wrong is it?

From [`lesson.js`](../../learning/lesson.js):

```js
const logits = model.apply(input, { training: true });
return fineLoss(logits, answer, thereOf(input), true);
```

The loss combines 80% binary **cross-entropy** with 20% soft Dice. Dice rewards overlap between the predicted and labeled shadows. For a shadow pixel the cross-entropy term is the negative logarithm of its predicted shadow probability.

| The network says | It counts |
| ---------------- | --------- |
| 0.99             | 0.01      |
| 0.5              | 0.69      |
| 0.01             | 4.6       |

So being sure and wrong costs most. `there` leaves out the empty pixels: there is nothing to decide about them. `softplus` computes the cross-entropy directly from logits so even confident mistakes give a gradient.

This is what is made smaller. The **score** that you see in the terminal is another one: the pixels that both mark, divided by those that either marks. It is easier to understand, but it moves in jumps, so nothing can be learned from it directly.

## 5. The training loop

The heart of [`lesson.js`](../../learning/lesson.js), shortened:

```js
const optimizer = tf.train.adam(stepSize(0, minutes, !start));
for (let last = begun; performance.now() < until; step++) {
  optimizer.learningRate = stepSize((performance.now() - begun) / 60_000, minutes, !start);
  const made = Array.from({ length: BATCH }, (_, n) => example(toLearn, first + step * BATCH + n));
  const batch = toTensors(made);
  const wrong = optimizer.minimize(() => howWrong(model, batch, true), true);
  if (step % FOLLOW === FOLLOW - 1) follow(step);
  if (performance.now() - last > PAUSE) {
    last = performance.now();
    await save(await score(average)); // only if it is better
  }
  tf.dispose([batch, wrong]);
}
```

**`optimizer.minimize`** does the learning. TensorFlow.js remembers every calculation inside `howWrong`, goes through them backwards, and so knows for each number how the error would change with it. This is called backpropagation. Then **Adam** [5] moves the numbers. It keeps for each one how steady its direction
has been, and moves the steady ones further.

**`stepSize`** says how far ([`pace.js`](../../learning/pace.js)). Cycles take about two hours from scratch or one hour when resuming regular training from the best average. Only a fresh start gets a higher initial rate. The cosine curve and warm restarts [6] work like this.

```js
const rounds = restarts ?? countRounds(minutes);
const at = Math.min(passed / minutes, 1) * rounds;
const round = Math.min(Math.floor(at), rounds - 1);
const peak = isNew && round === 0 ? 0.0009 : 0.00015;
const floor = 0.000005;
return floor + ((peak - floor) * (1 + Math.cos(Math.PI * (at - round)))) / 2;
```

**`follow`** keeps the average [7]. Every ten steps, each number of the kept network moves a little towards the latest one, as much as if each step counted for 1/2,000:

```js
average.getWeights().map((mean, i) => mean.add(latest[i].sub(mean).mul(share)));
```

**`tf.dispose`** frees the memory of the graphics card. JavaScript cannot do that by itself, and without it the training would stop after some minutes.

Two decisions around it:

- **Why a browser?** It is how JavaScript reaches the graphics card. [`run-lesson.js`](../../learning/run-lesson.js) opens Chromium without a window and hands it the icons.
- **Why drawn examples help with real icons.** Things drawn with much left to chance prepare a network for real pictures, as long as reality looks like one more variation. In robotics this is called domain randomization [8].

## 6. The file

`shadow-finder.bin` has no header: only the numbers, layer after layer, first the weights as `[3][3][in][out]`, then the constants. Its length alone says which size of network it is.

Each is a **half float**, a number in 16 bits in place of 32. It keeps about three digits, which is enough here, and halves the file to 411,714 bytes. Writing it is one line of [`network-file.js`](../../learning/network-file.js):

```js
return new Uint8Array(globalThis.Float16Array.from(numbers).buffer);
```

## 7. Running it without a library

In the game a library of some megabytes for one small network would be a waste. A convolution is a few loops, so [`network.js`](../../../shadow-finder/src/network.js) has its own. Its middle:

```js
for (let i = 0; i < into; i++) {
  const value = from[base + i];
  if (value === 0) continue; // most are
  const first = row + i * out;
  for (let o = 0; o < out; o++) sum[o] += value * weights[first + o];
}
```

- **Zeros are skipped.** A ReLU makes many of them, and empty pixels are zeros too.
- **The weights lie in the order in which they are used**, so the processor reads them one after the other.
- **The sides are filled up to a multiple of 8**, since the picture is halved three times.
- **There is no sigmoid at the end.** The sigmoid of a number is over 0.5 just when the number is over 0. So the game asks only for that:

```js
export const marksOf = (answers) => Uint8Array.from(answers, (answer) => (answer > 0 ? 1 : 0));
```

`measure` and `compare` use this code too, not TensorFlow.js. So what they measure is what the game shows.

## 8. Try it yourself

Save this as a file in the folder `_tmp_/` of the project and run it with `node`, from the project's folder. It draws a bright square on its black shadow and asks the network:

```js
import { readFile } from "node:fs/promises";
import { plausible, takeApart } from "@gemrb-js/shadow-finder";
import { askFinder, marksOf, readFinder } from "@gemrb-js/shadow-finder/network";

const file = await readFile("packages/shadow-finder/networks/shadow-finder.bin");
const finder = readFinder(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));

const size = 24;
const rgba = new Uint8Array(size * size * 4);
const square = (at, color) => {
  for (let y = at; y < at + 10; y++)
    for (let x = at; x < at + 10; x++) rgba.set([...color, 255], (y * size + x) * 4);
};
square(7, [0, 0, 0]); // the shadow
square(3, [210, 160, 90]); // the thing, over it

const answers = askFinder(finder, rgba, size, size);
console.log("in the thing", answers[5 * size + 5].toFixed(1)); // below 0: not shadow
console.log("in the shadow", answers[15 * size + 15].toFixed(1)); // above 0: shadow

const mask = plausible(marksOf(answers), rgba, size, size);
console.log(
  "pixels of shadow",
  mask.reduce((sum, one) => sum + one),
); // 10 × 10 less the 6 × 6 under the thing
const { clean, shade } = takeApart(rgba, mask); // the thing alone, and its shadow alone
```

It prints:

```
in the thing -17.9
in the shadow 13.5
pixels of shadow 64
```

A later network gives other numbers in the first two lines, but the signs stay. To watch it learn, run `node --run train -- --minutes 2 --folder try` in `packages/shadow-finder-training/`; that touches nothing you have.

**Where to change what:**

| To change                          | Look in                                                          |
| ---------------------------------- | ---------------------------------------------------------------- |
| what it learns from, and the mix   | `examples/make-example.js`                                       |
| the models of group 4              | `examples/draw-models.js`; a new kind goes to the end of `KINDS` |
| the width of the layers            | `SIZES` in `packages/shadow-finder/src/network.js`               |
| how long a round is, and the steps | `learning/pace.js`                                               |
| what the score counts              | `TEST` in `learning/lesson.js`                                   |
| the check                          | `packages/shadow-finder/src/plausible.js`                        |

## 9. References

1. O. Ronneberger, P. Fischer, T. Brox: [U-Net: Convolutional Networks for Biomedical Image Segmentation](https://arxiv.org/abs/1505.04597), 2015. The shape of the network. Ours is much smaller.
2. A. Odena, V. Dumoulin, C. Olah: [Deconvolution and Checkerboard Artifacts](https://distill.pub/2016/deconv-checkerboard/), 2016. Why it doubles the size first and then looks.
3. K. He, X. Zhang, S. Ren, J. Sun: [Delving Deep into Rectifiers](https://arxiv.org/abs/1502.01852), 2015. The first random numbers (`heNormal`).
4. X. Glorot, Y. Bengio: [Understanding the difficulty of training deep feedforward neural networks](https://proceedings.mlr.press/v9/glorot10a.html), 2010. The same for the last layer (`glorotNormal`).
5. D. P. Kingma, J. Ba: [Adam: A Method for Stochastic Optimization](https://arxiv.org/abs/1412.6980), 2014. How the numbers are moved.
6. I. Loshchilov, F. Hutter: [SGDR: Stochastic Gradient Descent with Warm Restarts](https://arxiv.org/abs/1608.03983), 2016. The rounds. We also restore the best average on resumed training runs.
7. P. Izmailov and others: [Averaging Weights Leads to Wider Optima and Better Generalization](https://arxiv.org/abs/1803.05407), 2018. Why an average is better. They average equally over chosen moments, we let older steps fade.
8. J. Tobin and others: [Domain Randomization for Transferring Deep Neural Networks from Simulation to the Real World](https://arxiv.org/abs/1703.06907), 2017. Learning from drawn things for real ones.

[TensorFlow.js](https://www.tensorflow.org/js) has guides of its own to models, training and memory.
