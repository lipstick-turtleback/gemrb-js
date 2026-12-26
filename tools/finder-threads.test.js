// SPDX-License-Identifier: GPL-2.0-or-later
// The networks of the shadow finder in threads (docs/engine/mechanics/presentation/rendering.md § The shadow finder).
import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { answersOf, openFinder } from "./finder-threads.mjs";

const NETWORK = resolve(import.meta.dirname, "../apps/game/networks/shadow-finder.bin");

/** A bright box of `side` pixels with its black shadow at the lower right, or without. */
const box = (side, shadow) => {
	const w = 24;
	const rgba = new Uint8Array(w * w * 4);
	const fill = (at, color) => {
		for (let y = at; y < at + side; y++)
			for (let x = at; x < at + side; x++) rgba.set([...color, 255], (y * w + x) * 4);
	};
	if (shadow) fill(6, [0, 0, 0]);
	fill(2, [210, 160, 90]);
	return { rgba, w, h: w };
};

test("threads give each picture the answer it gets alone, in the same order", async () => {
	const pictures = [box(8, true), box(8, false), box(10, true), box(12, true), box(14, false)];
	const find = await openFinder(NETWORK);
	const alone = pictures.map((one) => find(one));
	const size = (mask) => mask?.reduce((sum, one) => sum + one, 0) ?? 0;
	assert.ok(size(alone[0]) && size(alone[2]) && size(alone[3]), "the shadows are found");
	assert.equal(size(alone[1]) + size(alone[4]), 0);
	assert.equal(new Set(alone.map(size)).size, 4, "the answers differ, so their order shows");
	const answers = await answersOf([NETWORK, NETWORK], pictures, 2);
	assert.deepEqual(
		answers,
		alone.map((mask) => [mask, mask]),
	);
});
