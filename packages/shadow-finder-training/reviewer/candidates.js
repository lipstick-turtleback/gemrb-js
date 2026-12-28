// SPDX-License-Identifier: GPL-2.0-or-later
import { createRandom } from "../examples/random.js";
import { removal } from "../reports/confidence.js";

/** A removal map holds the fraction of each pixel transferred to the shadow. */
export function candidates({ mask, logits }) {
	const result = { keep: new Float32Array(logits.length) };
	for (const name of ["strict", "cut80", "fade", "current"]) {
		result[name] = Float32Array.from(logits, (z, i) =>
			mask?.[i] ? removal(name, 1 / (1 + Math.exp(-z))) : 0,
		);
	}
	return result;
}

/** Start at an actual item or shadow pixel so that a small cut does not fall in empty space. */
function patch(map, indices, w, random, remove) {
	if (!indices.length) return;
	const at = indices[random.whole(0, indices.length - 1)];
	const x = at % w,
		y = Math.floor(at / w);
	const r = random.whole(0, 7);
	const narrow = random.chance(0.35);
	const strength = random.chance(0.75) ? 1 : random.between(0.15, 0.95);
	for (const i of indices) {
		const dx = (i % w) - x,
			dy = Math.floor(i / w) - y;
		if (dx * dx + dy * dy <= r * r && (!narrow || Math.abs(dx) <= 1))
			map[i] = remove ? strength : 1 - strength;
	}
}

/** Synthetic supervision only. The finder never supplies the target or training candidates. */
export function corrupt({ rgba, label }, w, seed) {
	const random = createRandom();
	random.start(seed);
	const item = [],
		shadow = [];
	for (let i = 0; i < label.length; i++) {
		if (rgba[4 * i + 3] < 128) continue;
		if (label[i]) shadow.push(i);
		else item.push(i);
	}
	const clean = Float32Array.from(label);
	const cut = clean.slice(),
		residue = clean.slice(),
		mixed = clean.slice();
	patch(cut, item, w, random, true);
	patch(residue, shadow, w, random, false);
	for (let i = 0; i < 2; i++) {
		patch(mixed, item, w, random, true);
		patch(mixed, shadow, w, random, false);
	}
	return { clean, cut, residue, mixed, keep: new Float32Array(label.length) };
}
