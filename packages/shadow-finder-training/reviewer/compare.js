// SPDX-License-Identifier: GPL-2.0-or-later
import { candidates } from "./candidates.js";
import { cost, damage, describe, geometricCost, least } from "./features.js";

/** Freeze decisions before looking at labels. The oracle is a lower bound limited to these same candidates. */
export function compareBatch(pictures, answers, predict) {
	const rows = pictures.map(({ rgba, w, h }, i) => {
		const [answer] = answers[i];
		return Object.entries(candidates(answer)).map(([name, q]) => {
			const info = describe(rgba, w, h, q);
			return {
				name,
				q,
				features: info.features,
				geometry: geometricCost(answer.logits, q, info),
				removed: info.removed,
			};
		});
	});
	const estimates = predict(rows.flatMap((list) => list.map((row) => row.features)));
	let at = 0;
	return rows.map((list, i) => {
		for (const row of list) row.estimate = estimates[at++];
		const geometry = least(list, (row) => row.geometry);
		const reviewer = least(list, (row) => cost(row.estimate));
		const picture = pictures[i];
		for (const row of list) row.truth = damage(picture, picture.w, picture.h, row.q);
		const oracle = least(list, (row) => cost(row.truth));
		const choices = {
			...Object.fromEntries(list.map((row) => [row.name, row])),
			geometry,
			reviewer,
			oracle,
		};
		return {
			kind: picture.kind,
			choices: Object.fromEntries(
				Object.entries(choices).map(([method, row]) => [
					method,
					{ name: row.name, untouched: row.removed === 0, ...row.truth },
				]),
			),
		};
	});
}

export function summarize(records) {
	const totals = {};
	for (const { choices } of records) {
		for (const [method, result] of Object.entries(choices)) {
			totals[method] ??= { lost: 0, left: 0, cost4: 0, broken: 0, untouched: 0, choices: {} };
			const row = totals[method];
			row.lost += result.lost;
			row.left += result.left;
			row.cost4 += cost(result);
			row.broken += Number(result.broken);
			row.untouched += Number(result.untouched);
			row.choices[result.name] = (row.choices[result.name] ?? 0) + 1;
		}
	}
	return totals;
}
