// The network and the rules together, with the numbers of the package.
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createShadowFinder, suitsNetwork, takeApart } from "@gemrb-js/shadow-finder";

const load = async () => {
	const { buffer, byteOffset, length } = await readFile(
		new URL("../networks/shadow-finder.bin", import.meta.url),
	);
	return buffer.slice(byteOffset, byteOffset + length);
};

/** A shaded golden shield, 36 wide and high, over its black shadow, which is thrown 5 to the right and 4 down. */
function shield() {
	const [w, h] = [48, 48];
	const rgba = new Uint8Array(w * h * 4);
	const shadow = new Uint8Array(w * h);
	const inside = (x, y) => (x - 20) ** 2 + (y - 20) ** 2 < 18 ** 2;
	for (let y = 0, i = 0; y < h; y++)
		for (let x = 0; x < w; x++, i++) {
			const light = 1.1 - Math.hypot(x - 14, y - 13) / 45 + ((x * 7 + y * 13) % 11) / 90;
			if (inside(x, y)) rgba.set([200 * light, 160 * light, 70 * light, 255], i * 4);
			else if (inside(x - 5, y - 4)) {
				rgba[i * 4 + 3] = 255;
				shadow[i] = 1;
			}
		}
	return { rgba, w, h, shadow };
}

test("the shadow of a thing is found and taken out, and the thing stays whole", async () => {
	const { rgba, w, h, shadow } = shield();
	const mask = await createShadowFinder({ load, log: assert.fail }).find(rgba, w, h);
	const wrong = mask.filter((v, i) => v !== shadow[i]).length;
	const size = shadow.reduce((a, b) => a + b);
	assert.ok(wrong <= size * 0.05, `${wrong} pixels of ${size} are wrong`);
	const { clean, shade } = takeApart(rgba, mask);
	for (let i = 0; i < mask.length; i++) {
		assert.equal(
			clean[i * 4 + 3] + shade[i * 4 + 3],
			rgba[i * 4 + 3],
			"each pixel is in one of them",
		);
		if (!mask[i])
			assert.deepEqual(clean.subarray(i * 4, i * 4 + 4), rgba.subarray(i * 4, i * 4 + 4));
	}
});

test("without its numbers the rules do it, and it is said once", async () => {
	const said = [];
	const finder = createShadowFinder({
		load: () => Promise.reject(new Error("404")),
		log: (why) => said.push(why),
	});
	const { rgba, w, h, shadow } = shield();
	assert.deepEqual(await finder.find(rgba, w, h), shadow);
	await finder.find(rgba, w, h);
	assert.equal(finder.start(rgba, w, h)(), undefined);
	assert.equal(said.length, 1);
	assert.match(said[0], /finds shadows cannot run.*404/);
});

test("a program that does not wait is told to ask again until the numbers are there", async () => {
	const { rgba, w, h } = shield();
	const finder = createShadowFinder({ load, log: assert.fail });
	const ask = finder.start(rgba, w, h);
	assert.equal(ask(), null);
	await finder.find(rgba, w, h);
	assert.equal(ask().length, w * h);
});

test("large pictures and half transparent shadows are for the rules", () => {
	const opaque = new Uint8Array(4).fill(255);
	assert.equal(suitsNetwork(opaque, 72, 72), true);
	assert.equal(suitsNetwork(opaque, 73, 10), false);
	assert.equal(suitsNetwork(Uint8Array.of(0, 0, 0, 128), 1, 1), false);
});
