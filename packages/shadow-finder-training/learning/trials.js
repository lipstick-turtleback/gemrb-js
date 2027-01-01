// SPDX-License-Identifier: GPL-2.0-or-later
/** Keep the old benchmark unchanged. Fresh renders use the colors used in training. */
export const TEST = { recolored: 128, drawn: 32, left: 16, threads: 32, openwork: 32, models: 32 };

export function* pictures({ example, toTest }, plain, seed = 0, copies = 1, only) {
	const counts = plain?.length ? { ...TEST, plain: 32 } : TEST;
	for (const [kind, count] of Object.entries(counts)) {
		if (only && ["recolored", "left"].includes(kind) !== (only === "real")) continue;
		for (let i = 0; i < count * copies; i++)
			yield { kind, ...example(kind === "plain" ? plain : toTest, seed + i, kind) };
	}
}

/** Group exact copies (including repeated signs) before holding out every tenth distinct picture. */
export function splitPlain(plain) {
	const groups = new Map();
	const train = [],
		held = [];
	for (const icon of plain) {
		const key = icon.rgba.join();
		if (!groups.has(key)) {
			groups.set(key, groups.size % 10 === 0);
			if (groups.get(key)) held.push(icon);
		}
		if (!groups.get(key)) train.push(icon);
	}
	if (!train.length || !held.length)
		throw new Error("Need distinct plain icons for training and validation");
	return { train, held, distinct: groups.size - held.length };
}

/** Ties stay with the earlier, smaller model. */
export function winner(results) {
	return results.reduce((best, next) => (next.score > best.score ? next : best));
}
