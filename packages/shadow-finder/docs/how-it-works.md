# How the shadow finder works

Old games painted the shadow of a thing into its icon: dark pixels with a stepped edge, to the right and below. To draw the icon larger, or its shadow
soft, one has to know which pixels these are.

## The rules

`findShadow` needs no network and takes pictures of any size.

1. **Half transparent black** is always shadow. The figures of an inventory have it.
2. **A shadow is most often the thing itself**, moved to the right and down by up to 14 pixels and filled with one dark color. So each distance is tried: whatever has
   nothing behind it at that distance is shadow, if it is in one color.
3. Where that finds nothing, **what is black** and ends to the right or below within ten pixels is shadow.
4. The result is checked: nearly one color, not more than twice the thing, no crumbs left.

The rules cannot tell a black thing from its black shadow. They cut handles off halberds and tear dark cloaks.

## The network

It says for each pixel whether it is shadow. It is a small U-Net with 205,857 numbers (412 KB as half floats): down three times to an eighth of the size and up again. Of each pixel it sees whether it is
there, its color with the dark ones spread out, its light, and how many of the pixels around have exactly its color. It runs on the processor, about 17 ms for an icon on an Apple M4, and
learned from icons of up to 72 pixels.

[The training](../../shadow-finder-training/README.md) is a package of its own. [Its guide](../../shadow-finder-training/docs/guide/README.md) explains the whole way step by step, [the network in code](../../shadow-finder-training/docs/guide/6-in-code.md) too.

## Its answer is checked

Some mistakes can be told (`plausible`):

- A part inside the thing that is not of the shadow's color is a hole in it, as in the black glass of a mirror. It is given back.
- Six or more touching pixels that are lighter and clearly more colorful than the shadow, and touch the thing, belong to it: a shadow has one color. So a bow gets its brown string back, an axe the middle of its handle, flails their chains. The gray rim of a
  shadow stays shadow, and so does a brown one, which touches nothing but the shadow. On 900 made-up examples the rule was never wrong.
- What is under 4% of the picture, of many colors, or light and not darker than the thing, is no shadow. Of 819 different pictures of spells and signs 11 are still marked, some of them rightly.
- A thing that would fall into crumbs keeps its own shadow: a black spider, a skeleton, a coil of rope.
- **What has the shape of the thing, only moved, is its shadow**, whatever the last two rules say. All moves of up to 14 pixels are tried; at least 60% of what is marked, and of what should be marked, has to agree. Then the thing may be in pieces, the shadow may be lighter, and it may have several colors if they are nearly black. Before 2026-12-27
  a ring of flames, a hammer, a purple tile and a green gem kept their shadow though the network had found it. Of 2,748 different pictures only these four changed, all for the better; the black spider still keeps its legs (35% agree).
- Loose dark specks of up to six pixels go with the shadow. They are swept away before the crumbs are counted, unless they are over 3% of the thing.

Of 1,929 different icons 1,398 get a new shadow. Still wrong: two lyres without most of their strings, three crystals with a part of their shadow, which falls to the left, and a necklace that keeps all of its own, since the network leaves crumbs of it.

## How often it is right

After two nights of training on an Apple M4, measured on 2026-12-27 with 600 made-up examples from items it never learned from, and 150 of each kind in the last four rows:

| Things           | Shadow left, network | rules | Thing lost, network | rules |
| ---------------- | -------------------- | ----- | ------------------- | ----- |
| all              | 1.3%                 | 16.4% | 0.4%                | 7.4%  |
| bright           | 0.8%                 | 11.3% | 0.3%                | 3.5%  |
| dark             | 1.4%                 | 16.6% | 0.7%                | 9.3%  |
| nearly black     | 2.3%                 | 25.7% | 0.6%                | 12.4% |
| without a shadow | –                    | –     | 0.1%                | 6.4%  |
| drawn            | 5.3%                 | 43.0% | 0.4%                | 4.3%  |
| on threads       | 1.6%                 | 29.0% | 0.7%                | 7.7%  |
| with openings    | 3.8%                 | 35.2% | 0.9%                | 7.7%  |
| to the left      | 4.0%                 | 55.5% | 0.4%                | 7.3%  |

All pictures of one item are either learned from or kept for the test. The last four rows are apart, not a part of "all".
