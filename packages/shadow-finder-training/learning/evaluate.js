// SPDX-License-Identifier: GPL-2.0-or-later
import { SIDE } from "../examples/make-example.js";
import { runNetworks } from "../reports/run-networks.js";
import { pictures } from "./trials.js";

/** Evaluate the packed weights with the game's CPU convolutions, before plausibility filtering. */
export async function evaluate(path, examples, held, smoke = false) {
	const groups = {};
	let both = 0,
		fp = 0,
		fn = 0;
	const batch = [];
	async function count() {
		const answers = await runNetworks([path], batch);
		for (const [i, { kind, label }] of batch.entries()) {
			const { marks } = answers[i][0];
			groups[kind] ??= { both: 0, fp: 0, fn: 0 };
			const group = groups[kind];
			for (let j = 0; j < label.length; j++) {
				if (marks[j] && label[j]) group.both++;
				else if (marks[j]) group.fp++;
				else if (label[j]) group.fn++;
			}
		}
		batch.length = 0;
	}
	for (const one of pictures(examples, held, held ? 8300000 : 0, held ? 3 : 1)) {
		batch.push({ ...one, w: SIDE, h: SIDE });
		if (smoke && batch.length === 16) break;
		if (batch.length === 304) await count();
	}
	if (batch.length) await count();
	for (const group of Object.values(groups)) {
		both += group.both;
		fp += group.fp;
		fn += group.fn;
	}
	if (!both && !fp && !fn) throw new Error(`Empty evaluation for ${path}`);
	return { score: both / (both + fp + fn), fp, fn, groups };
}
