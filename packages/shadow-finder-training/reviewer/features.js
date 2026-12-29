// SPDX-License-Identifier: GPL-2.0-or-later
import { countParts } from "../examples/choose-icons.js";

/** Only measurements available at inference. No labels, example type or generator parameters. */
export function describe(rgba, w, h, q) {
	const visible = (i) => rgba[4 * i + 3] >= 128;
	const kept = (i) => visible(i) && q[i] < 0.5;
	const cut = (i) => visible(i) && q[i] >= 0.5;
	const parts = countParts(w, h, kept);
	const splits = Math.max(0, parts - countParts(w, h, visible));
	let lost = 0,
		left = 0,
		light = 0,
		dark = 0,
		partial = 0,
		bridges = 0,
		border = 0,
		alike = 0;
	let red = 0,
		green = 0,
		blue = 0;
	const colors = new Map();
	for (let i = 0; i < q.length; i++) {
		if (!visible(i)) continue;
		const o = i * 4;
		const [r, g, b] = [rgba[o], rgba[o + 1], rgba[o + 2]];
		const l = (r + g + b) / 3;
		lost += q[i];
		left += 1 - q[i];
		red += r * q[i];
		green += g * q[i];
		blue += b * q[i];
		if (l > 50) light += q[i];
		if (l < 35) dark += 1 - q[i];
		if (q[i] > 0 && q[i] < 1) partial++;
		if (!cut(i)) continue;
		const color = (r << 16) | (g << 8) | b;
		colors.set(color, (colors.get(color) ?? 0) + 1);
		const x = i % w;
		const west = x > 0 && kept(i - 1),
			east = x + 1 < w && kept(i + 1);
		const north = i >= w && kept(i - w),
			south = i + w < q.length && kept(i + w);
		if ((west && east) || (north && south)) bridges++;
		if (west || east || north || south) border++;
	}
	const mass = Math.max(lost, 1);
	let peak = 0,
		spread = 0;
	for (const n of colors.values()) peak = Math.max(peak, n);
	for (let i = 0; i < q.length; i++) {
		if (!visible(i)) continue;
		const o = 4 * i;
		const diff =
			(Math.abs(rgba[o] - red / mass) +
				Math.abs(rgba[o + 1] - green / mass) +
				Math.abs(rgba[o + 2] - blue / mass)) /
			3;
		spread += diff * q[i];
		if (lost && diff <= 6) alike += 1 - q[i];
	}
	const features = [
		lost,
		left,
		parts,
		splits,
		countParts(w, h, cut),
		bridges,
		border,
		partial,
		light,
		dark,
		colors.size,
		peak,
		alike,
		Math.max(0, lost - peak),
	].map(Math.log1p);
	features.push(
		lost / Math.max(1, lost + left),
		peak / mass,
		spread / mass / 255,
		(red + green + blue) / mass / 765,
	);
	return { features, splits, bridges, removed: lost };
}

/** Ground truth is used only for training targets and final scoring. Count broken true item pieces without letting residual shadow join them. */
export function damage({ rgba, label }, w, h, q) {
	let lost = 0,
		left = 0;
	const object = (i) => rgba[4 * i + 3] >= 128 && !label[i];
	for (let i = 0; i < label.length; i++) {
		if (rgba[4 * i + 3] < 128) continue;
		if (label[i]) left += 1 - q[i];
		else lost += q[i];
	}
	const broken = countParts(w, h, (i) => object(i) && q[i] < 0.5) > countParts(w, h, object);
	return { lost, left, broken };
}

export const cost = ({ lost, left }) => 4 * lost + left;
export function least(list, score) {
	return list.reduce((best, row) => (score(row) < score(best) ? row : best));
}

/** Expected pixel costs plus a penalty for new components and cuts between opposite kept neighbors. */
export function geometricCost(logits, q, { splits, bridges }) {
	let risk = 4 * (splits + bridges);
	for (let i = 0; i < q.length; i++) {
		if (logits[i] === -Infinity) continue;
		const p = 1 / (1 + Math.exp(-logits[i]));
		risk += 4 * (1 - p) * q[i] + p * (1 - q[i]);
	}
	return risk;
}
