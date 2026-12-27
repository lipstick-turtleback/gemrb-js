# Part 5: In the game

[Part 4, the check](4-the-check.md) · [Contents](README.md) · Next: [Part 6, the network in code](6-in-code.md)

## 1. From an icon to a soft shadow

This happens when a player switches on the finer icons:

1. The icon comes out of the game's files. Nothing on the disk is changed.
2. The network marks its shadow, in about 17 ms on an Apple M4. It runs beside the game, so nothing stops; until it is done the icon shows as it is.
3. The [check](4-the-check.md) looks at the answer.
4. The shadow is cut out, and the thing alone is enlarged and gets a smooth edge.
5. A new shadow is made of the old one's shape, blurred over 2 to 3 pixels, and drawn under the thing.

The finished picture is kept in the browser, so this is done once. [Soft shadows](../../../packages/finer-pictures/docs/how-it-works.md#soft-shadows) has the details.

## 2. When the network cannot run

Three kinds of pictures do not go to the network:

- **The figure in the inventory.** Its shadow is half transparent, and nothing else in these pictures is. That alone tells it.
- **Pictures over 72 pixels.** The network learned from icons up to that size, so the rules do these.
- **Everything, if its file does not load.** The rules take over, and the log says why.

## 3. A new network for the game

A trained network is a file of 412 KB with numbers and nothing else, no art. Its way into the game is short: measure it, look at the pictures, copy the file, and raise the version of the kept icons, or players go on seeing the old ones. The steps are in [the README](../../README.md#into-the-game).

A better score is not always a better picture. The network of 2026-12-27 was better in the marks of every kind, yet two lyres lost more strings than before.

Next: [Part 6, the network in code](6-in-code.md)
