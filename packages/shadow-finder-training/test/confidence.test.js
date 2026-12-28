// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { confidenceReport } from "../reports/confidence.js";

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12);

test("soft removal charges fractional object loss and shadow left on visible pixels", () => {
	const report = confidenceReport();
	report.record([Math.log(3), Math.log(3), -Infinity, 0, 50], [1, 1, 0, 0, 1], [0, 1, 0, 1, 1]);
	const { pixels, brier, policies, bins } = report.summary();
	assert.equal(pixels, 4);
	assert.equal(policies.current.lost, 1);
	assert.equal(policies.current.left, 1);
	assert.equal(policies.strict.left, 2);
	near(policies.partial.lost, 0.75);
	near(policies.partial.left, 1.25);
	near(policies.partial.mse, (0.75 ** 2 + 0.25 ** 2 + 1) / 4);
	near(brier, (0.75 ** 2 + 0.25 ** 2 + 0.5 ** 2) / 4);
	assert.equal(bins[7].observed, 0.5);
	near(bins[7].mean, 0.75);
	assert.equal(bins[9].pixels, 1);
	assert.equal(bins[0].mean, null);
});
test("partial removal honors vetoes and explicit cleanup and refuses invalid scores", () => {
	const report = confidenceReport();
	assert.throws(() => report.summary(), /No visible/);
	assert.throws(() => report.record([NaN], null, [0]), /Invalid/);
	report.record([10], null, [0]);
	report.record([-2, 1], [1, 0], [1, 0]);
	const { policies } = report.summary();
	near(policies.partial.mse, 0);
	assert.equal(policies.raw.mse, 1);
});

test("the conservative fade keeps low scores and prices item damage separately", () => {
	const report = confidenceReport();
	report.record(
		[0.6, 0.8, 0.95].map((p) => Math.log(p / (1 - p))),
		[1, 1, 1],
		[0, 0, 1],
	);
	const { fade, current } = report.summary().policies;
	near(fade.lost, 0.5);
	near(fade.left, 0);
	near(fade.cost2, 1);
	near(fade.cost4, 2);
	near(fade.cost8, 4);
	assert.equal(current.cost4, 8);
});
