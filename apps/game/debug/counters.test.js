// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage } from "../testing/fake-page.js";
import { createCounters } from "./counters.js";

const TIMES = { begun: 0, painted: 4, scaled: 5 };

function counting(t, { rate = false, stats = false, parts = false } = {}) {
	const { byId } = fakePage(t, {
		stored: { "grb.frameRate": rate ? "1" : "0", "grb.renderStats": stats ? "1" : "0" },
	});
	const asked = [];
	const counters = createCounters(byId("stage"), {
		budget: 1000 / 60,
		parts,
		stats: async (all) => {
			asked.push(all);
			throw new Error("no numbers in this test");
		},
	});
	counters.start();
	const [box] = byId("stage").children;
	return { byId, counters, box, asked };
}

function play(counters, { frames, ms, ticks = 1, from = 1000 }) {
	for (let i = 0; i <= frames; i++) {
		counters.begins(from + i * ms);
		for (let k = 0; k < ticks; k++) counters.ticked(2);
		counters.drawn(TIMES, performance.now());
	}
}

test("frames and engine steps of the last second", (t) => {
	const { counters, box } = counting(t, { rate: true });
	play(counters, { frames: 60, ms: 20 });
	assert.match(box.textContent, /^50 fps · 50 tps$/);
});

test("the parts of a frame are shown for ?perf=1", (t) => {
	const { counters, box } = counting(t, { rate: true, parts: true });
	play(counters, { frames: 60, ms: 20 });
	assert.match(box.textContent, /fps · .* tps \| engine \d.* · world \d.* · scale \d.* ms$/);
});

test("both switches off: no numbers, and nothing is measured", (t) => {
	const { counters, box, asked } = counting(t);
	play(counters, { frames: 60, ms: 20 });
	assert.equal(box.textContent, "");
	assert.deepEqual(asked, []);
});

test("numbers that cannot be read do not stop the game", async (t) => {
	const { counters, asked } = counting(t, { stats: true });
	play(counters, { frames: 60, ms: 20 });
	await new Promise(setImmediate);
	play(counters, { frames: 60, ms: 20, from: 4000 });
	assert.ok(asked.length >= 2, "asked again a second later");
});

test("the box goes with the game", (t) => {
	const { byId, counters } = counting(t, { rate: true });
	counters.stop();
	assert.deepEqual(byId("stage").children, []);
});
