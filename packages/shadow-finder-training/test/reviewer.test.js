// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { createExamples } from "../examples/make-example.js";
import { candidates, corrupt } from "../reviewer/candidates.js";
import { compareBatch, summarize } from "../reviewer/compare.js";
import { cost, damage, describe, geometricCost } from "../reviewer/features.js";

test("synthetic removals change the correct class only and keep the label intact", () => {
	const rgba = new Uint8Array(64).fill(255);
	rgba[3] = 0;
	const label = Uint8Array.from({ length: 16 }, (_, i) => Number(i >= 8));
	const picture = { rgba, label };
	const maps = corrupt(picture, 4, 42);
	assert.deepEqual(maps, corrupt(picture, 4, 42));
	assert.deepEqual(maps.clean, Float32Array.from(label));
	assert.equal(maps.cut[0], 0);
	const score = (q) => damage(picture, 4, 4, q);
	assert.equal(cost(score(maps.clean)), 0);
	assert.ok(score(maps.cut).lost > 0);
	assert.equal(score(maps.cut).left, 0);
	assert.ok(score(maps.residue).left > 0);
	assert.equal(score(maps.residue).lost, 0);
	assert.equal(score(maps.keep).left, 8);
	assert.equal(cost(score(maps.mixed)), 4 * score(maps.mixed).lost + score(maps.mixed).left);
	assert.equal(corrupt({ rgba, label: new Uint8Array(16) }, 4, 1).residue.some(Boolean), false);
});

test("geometry notices a one-pixel break between two six-pixel pieces", () => {
	const rgba = new Uint8Array(13 * 4).fill(255);
	const map = new Float32Array(13);
	map[6] = 1;
	const info = describe(rgba, 13, 1, map);
	assert.equal(info.splits, 1);
	assert.equal(info.bridges, 1);
	assert.equal(geometricCost(new Float32Array(13), map, info), 16);
	assert.equal(damage({ rgba, label: new Uint8Array(13) }, 13, 1, map).broken, true);
});

test("reviewer receives no labels and all decisions respect the plausibility veto", () => {
	const logits = Float32Array.of(5, 1, -1);
	const veto = candidates({ mask: null, logits });
	for (const q of Object.values(veto)) assert.ok(q.every((v) => v === 0));
	const pic = { w: 3, h: 1, rgba: new Uint8Array(12).fill(255), kind: "test" };
	const answers = [[{ logits, mask: Uint8Array.of(1, 1, 0) }]];
	const inputs = [];
	const evaluate = (label) =>
		compareBatch([{ ...pic, label }], answers, (rows) => {
			inputs.push(rows);
			return rows.map((_, i) => ({ lost: i === 4 ? 0 : 1, left: 0 }));
		})[0];
	const a = evaluate([1, 1, 0]),
		b = evaluate([0, 0, 0]);
	assert.deepEqual(inputs[0], inputs[1]);
	assert.equal(a.choices.reviewer.name, "current");
	assert.equal(b.choices.reviewer.name, "current");
	assert.equal(b.choices.oracle.name, "keep");
	assert.equal(summarize([a, b]).reviewer.cost4, 8);
});

test("a trained reviewer reloads with the same two nonnegative estimates", async (t) => {
	if (!existsSync(new URL("../node_modules/@tensorflow/tfjs", import.meta.url)))
		return t.skip("install the training dependencies for the reviewer test");
	const { train, predict } = await import("../reviewer/model.js");
	const { example } = createExamples([], { only: "generated" });
	const pics = Array.from({ length: 4 }, (_, i) => example([], i));
	const saved = await train(pics, 1, () => {});
	assert.equal(saved.rows, 20);
	const x = pics.map((pic) => describe(pic.rgba, 72, 72, pic.label).features);
	const before = predict(saved, x);
	assert.deepEqual(predict(JSON.parse(JSON.stringify(saved)), x), before);
	assert.ok(before.every(({ lost, left }) => lost >= 0 && left >= 0));
	assert.throws(() => predict({}, x), /version/);
});
