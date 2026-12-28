// SPDX-License-Identifier: GPL-2.0-or-later
/** Compare ownership of source pixels. The blurred shadow underneath is a separate rendering step. */
export function confidenceReport() {
	const bins = Array.from({ length: 10 }, () => ({ pixels: 0, predicted: 0, shadows: 0 }));
	const totals = {};
	let count = 0,
		brier = 0;
	function add(name, q, y) {
		totals[name] ??= { lost: 0, left: 0, squared: 0 };
		const row = totals[name];
		row.lost += q * (1 - y);
		row.left += (1 - q) * y;
		row.squared += (q - y) ** 2;
	}
	return {
		record(logits, mask, label) {
			for (let i = 0; i < logits.length; i++) {
				const z = logits[i];
				if (z === -Infinity) continue; // askFinder excludes transparent pixels
				if (!Number.isFinite(z)) throw new Error(`Invalid shadow logit at pixel ${i}`);
				const p = 1 / (1 + Math.exp(-z));
				const y = label[i];
				const bin = bins[Math.min(9, Math.floor(10 * p))];
				bin.pixels++;
				bin.predicted += p;
				bin.shadows += y;
				count++;
				brier += (p - y) ** 2;
				const approved = mask?.[i] ?? 0;
				add("raw", z > 0 ? 1 : 0, y);
				for (const name of ["current", "cut80", "fade", "strict"])
					add(name, approved ? removal(name, p) : 0, y);
				// Keep explicit cleanup edits by plausible. Only soften pixels that both stages mark.
				add("partial", approved && z > 0 && p < 0.95 ? p : approved, y);
			}
		},
		summary() {
			if (!count) throw new Error("No visible pixels to score");
			return {
				pixels: count,
				brier: brier / count,
				policies: Object.fromEntries(
					Object.entries(totals).map(([name, { lost, left, squared }]) => [
						name,
						{
							lost,
							left,
							mse: squared / count,
							cost2: 2 * lost + left,
							cost4: 4 * lost + left,
							cost8: 8 * lost + left,
						},
					]),
				),
				bins: bins.map(({ pixels, predicted, shadows }, i) => ({
					from: i / 10,
					pixels,
					mean: pixels ? predicted / pixels : null,
					observed: pixels ? shadows / pixels : null,
				})),
			};
		},
	};
}

/** Shared by the confidence report and offline reviewer, after the plausibility check. */
export function removal(name, p) {
	switch (name) {
		case "current":
			return 1;
		case "strict":
			return p > 0.9 ? 1 : 0;
		case "cut80":
			return p > 0.8 ? 1 : 0;
		case "fade":
			return Math.max(0, Math.min(1, (p - 0.7) / 0.2));
		default:
			throw new Error(`Unknown removal policy ${name}`);
	}
}
