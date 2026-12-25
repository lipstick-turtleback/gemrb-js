// The training set of the shadow finder (rendering.md § Soft shadows).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { createExamples } from "./shadow-examples.mjs";

const SIDE = 40;
/** A bright square whose own shadow the rules have marked, in the color `red`. */
const icon = (name, red, light = 200) => {
	const [w, h] = [12, 12];
	const rgba = new Uint8Array(w * h * 4);
	const mask = new Uint8Array(w * h);
	for (let i = 0; i < w * h; i++) {
		const shadow = i % w > 9;
		mask[i] = shadow ? 1 : 0;
		rgba.set(shadow ? [0, 0, 0, 255] : [red, light, light, 255], i * 4);
	}
	return { name, w, h, rgba, mask };
};
const icons = Array.from({ length: 40 }, (_, i) => [
	icon(`ITEM${i}#0`, 100 + i),
	icon(`ITEM${i}#1`, 200 - i),
]).flat();

test("all pictures of an item, and those that look the same, are either learned from or kept for the test", () => {
	const same = { ...icon("OTHER#0", 100), name: "OTHER#0" };
	const dark = icon("DARK#0", 10, 10);
	const { known, kept } = createExamples([...icons, same, dark], SIDE);
	const names = (list) => new Set(list.map(({ name }) => name.split("#")[0]));
	assert.equal(known.length + kept.length, 81, "the dark one is not used");
	assert.ok(kept.length >= 8);
	for (const name of names(kept)) assert.ok(!names(known).has(name), name);
	assert.equal(names(kept).has("ITEM0"), names(kept).has("OTHER"));
});

test("the same number gives the same example, and its answer is what was painted below the thing", () => {
	const { known, example } = createExamples(icons, SIDE);
	let shadows = 0;
	for (let number = 0; number < 100; number++) {
		const { rgba, label } = example(known, number, true);
		assert.deepEqual(example(known, number, true), { rgba, label });
		const first = label.indexOf(1);
		if (first < 0) continue;
		shadows++;
		const there = (i) => rgba[i * 4 + 3] === 255;
		let thing = 0;
		for (let i = 0; i < label.length; i++) {
			if (label[i]) assert.ok(there(i), "it can be seen");
			else if (there(i)) thing++;
		}
		assert.ok(thing >= 120, `the thing is whole: ${thing}`); // 10 x 12 without its old shadow
	}
	assert.ok(shadows > 60 && shadows < 95, `one in five has none: ${shadows}`);
});

test("some examples are pictures as they are: a stone without a shadow, a bright icon with the one the rules found", () => {
	const stone = icon("STONE", 7, 9);
	const { known, example } = createExamples(icons, SIDE, [{ ...stone, mask: null }]);
	let [stones, real] = [0, 0];
	for (let number = 0; number < 200; number++) {
		const { rgba, label } = example(known, number);
		const size = label.reduce((a, b) => a + b);
		const count = rgba.reduce((sum, v, i) => sum + (i % 4 === 3 && v ? 1 : 0), 0);
		const isStone = rgba.some((v, i) => i % 4 === 0 && v === 7 && rgba[i + 1] === 9);
		if (isStone && count === 144) {
			assert.equal(size, 0);
			stones++;
		} else if (count === 144 && size === 24) real++;
	}
	assert.ok(stones > 10 && stones < 45, `${stones}`);
	assert.ok(real > 10 && real < 60, `${real}`);
});

test("a thing that the rules cut in two is not taught", () => {
	const halberd = icon("HALBERD#0", 220);
	for (let i = 0; i < 144; i++) halberd.mask[i] = i % 12 === 5 ? 1 : 0;
	const { known, kept } = createExamples([...icons, halberd], SIDE);
	assert.equal(known.length + kept.length, 80);
});
