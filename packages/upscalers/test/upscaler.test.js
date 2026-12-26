// How the work of a network is spread over the pictures that a program draws.
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import { anime4k, createUpscaler, opacity } from "@gemrb-js/upscalers";

/** A runner that needs eight steps for a picture and notes when each was done. */
function stage(fail) {
	const clock = { picture: 0 };
	const steps = [];
	const begun = [];
	const said = [];
	const create = () => {
		if (fail) throw new Error("no card");
		return {
			ready: () => clock.ready !== false,
			begin: (pixels, w, h) => {
				begun.push(pixels);
				let left = 8;
				return {
					pixels: w * h,
					get drawn() {
						return left === 0;
					},
					step: () => {
						left--;
						steps.push(clock.picture);
					},
					result: () => new Uint8Array(w * h * 16).fill(200),
				};
			},
		};
	};
	return {
		upscaler: createUpscaler({
			network: { ...anime4k, create },
			clock,
			log: (why) => said.push(why),
		}),
		clock,
		steps,
		begun,
		said,
	};
}

test("a whole window is spread over eight drawn pictures, small ones share one", () => {
	const { upscaler, clock, steps } = stage();
	const large = upscaler.start(new Uint8Array(1000 * 600 * 4).fill(255), 1000, 600);
	for (; clock.picture < 7; clock.picture++) assert.equal(large(), null);
	assert.ok(large());
	assert.deepEqual(steps, [0, 1, 2, 3, 4, 5, 6, 7]);
	clock.picture++;
	steps.length = 0;
	for (let i = 0; i < 6; i++)
		assert.ok(upscaler.start(new Uint8Array(30 * 30 * 4).fill(255), 30, 30)());
	assert.deepEqual(new Set(steps), new Set([8]));
});

test("nothing waits for the shaders: the work stands in line until they are ready", () => {
	const { upscaler, clock, steps } = stage();
	clock.ready = false;
	assert.equal(upscaler.prepare(), false);
	const finish = upscaler.start(new Uint8Array(4).fill(255), 1, 1);
	assert.equal(finish(), null);
	assert.deepEqual(steps, []);
	clock.ready = true;
	assert.equal(upscaler.prepare(), true);
	assert.ok(finish());
});

test("many small pictures at once are spread as well", () => {
	const { upscaler, clock, steps } = stage();
	const icons = Array.from({ length: 60 }, () =>
		upscaler.start(new Uint8Array(64 * 64 * 4).fill(255), 64, 64),
	);
	assert.equal(steps.length, 85, "of 480 steps");
	for (; clock.picture < 10; clock.picture++) for (const icon of icons) icon();
	assert.ok(icons.every((icon) => icon()));
});

test("what shows through is enlarged as a picture of its own", () => {
	const { upscaler, begun } = stage();
	const rgba = new Uint8Array(3 * 4);
	rgba.set([200, 100, 0, 255], 4);
	assert.ok(upscaler.start(rgba, 3, 1)());
	assert.deepEqual([...begun[0]], [200, 100, 0, 255, 200, 100, 0, 255, 200, 100, 0, 255]);
	assert.deepEqual([...begun[1]], [0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
	assert.deepEqual(begun[1], opacity(rgba));
});

test("without a graphics card for it the art stays as it is, and it is said once", () => {
	const { upscaler, said } = stage(true);
	const art = new Uint8Array(16).fill(255);
	assert.equal(upscaler.start(art, 2, 2)(), undefined);
	assert.equal(upscaler.start(art, 2, 2)(), undefined);
	assert.deepEqual(said, ["no card"]);
});

test("a program without a loop of its own waits for a promise", async () => {
	const { upscaler, clock } = stage();
	clock.ready = false;
	const large = upscaler.upscale(new Uint8Array(12 * 12 * 4).fill(255), 12, 12);
	clock.ready = true;
	assert.equal((await large).length, 24 * 24 * 4);
	const broken = stage(true);
	await assert.rejects(broken.upscaler.upscale(new Uint8Array(4), 1, 1), /no card/);
	assert.deepEqual(broken.said, ["no card"]);
});

test("without a clock of the program's own the work goes on by itself", async () => {
	const steps = [];
	const create = () => ({
		ready: () => true,
		begin: () => ({
			pixels: anime4k.pixels, // a whole share for each step
			get drawn() {
				return steps.length === 3;
			},
			step: () => steps.push(performance.now()),
			result: () => new Uint8Array(16),
		}),
	});
	const upscaler = createUpscaler({ network: { ...anime4k, create } });
	await upscaler.upscale(new Uint8Array(4).fill(255), 1, 1);
	assert.equal(steps.length, 3);
	assert.ok(steps[2] - steps[0] > 10, "not all at once");
});
