/** What the script draws things with: a pen that has a place, colors, and ways to put them on a picture. */
// SPDX-License-Identifier: GPL-2.0-or-later

/** The points between two, for `line`. */
export const straight = (from, to) => (t) => [0, 1].map((c) => from[c] + t * (to[c] - from[c]));

/** What all kinds draw with: a place, colors, and ways to put them on the picture. */
export function createPen(rgba, side, random) {
	const { between, chance, whole } = random;
	const darkness = chance(0.6) ? whole(0, 12) : whole(12, 70);
	const tint = [whole(0, 14), whole(0, 14), whole(0, 14)];
	const glints = chance(0.5) ? between(0, 0.35) : 0;
	/** Half have one strong color, the others are duller. */
	const anyColor = () => {
		const strong = chance(0.5) ? whole(0, 2) : -1;
		return [0, 1, 2].map((c) => (c === strong ? whole(150, 250) : whole(20, 220)));
	};
	const color = anyColor();
	/** One in three has two colors, in stripes or in halves. */
	const second = chance(1 / 3) ? anyColor() : null;
	const [across, along] = [between(-0.7, 0.7), between(-0.7, 0.7)];
	const colorAt = (x, y) => (second && Math.sin(x * across + y * along) > 0 ? second : color);
	const [x, y] = [between(24, side - 32), between(24, side - 32)];

	const put = (px, py, shade) => {
		const [u, v] = [Math.round(px), Math.round(py)];
		if (u < 0 || v < 0 || u >= side || v >= side) return;
		rgba.set([...shade.map((c) => Math.min(255, Math.max(0, c))), 255], (v * side + u) * 4);
	};
	/** Nearly black, with a glint here and there. */
	const black = () => {
		const light = chance(glints) ? whole(20, 90) : 0;
		return tint.map((c) => darkness + c + light);
	};
	/** The thing's own color, a little uneven. */
	const bright = (px, py) => {
		const light = between(0.5, 1.1);
		return colorAt(px, py).map((c) => c * light);
	};
	/** A line through the points that `at` gives for 0 to 1; `gap` leaves every so many steps out. */
	const line = (at, thick, shade = black, gap = 0) => {
		for (let n = 0; n <= 240; n++) {
			if (gap && Math.floor(n / gap) % 2) continue;
			const [px, py] = at(n / 240);
			for (let k = 0; k < thick; k++) put(px + (k % 2), py + (k >> 1), shade(px, py));
		}
	};
	/** An oval, lit from the upper left. */
	const ball = (px, py, a, b, shade = color) => {
		const [low, grain] = [between(0.15, 0.7), between(0, 0.3)];
		for (let v = -b; v <= b; v++)
			for (let u = -a; u <= a; u++) {
				const [left, up] = [u / (a + 0.5), v / (b + 0.5)];
				if (left * left + up * up > 1) continue;
				const light = low + (1 - low) * (0.5 - (left + up) / 2.8) + between(-grain, grain);
				const own = shade === color ? colorAt(px + u, py + v) : shade;
				put(
					px + u,
					py + v,
					own.map((c) => c * light * 1.3),
				);
			}
	};
	/** An oval through which one sees. */
	const hole = (px, py, a, b) => {
		for (let v = -b; v <= b; v++)
			for (let u = -a; u <= a; u++) {
				const [left, top] = [Math.round(px + u), Math.round(py + v)];
				if ((u / (a + 0.5)) ** 2 + (v / (b + 0.5)) ** 2 > 1) continue;
				if (left < 0 || top < 0 || left >= side || top >= side) continue;
				rgba.fill(0, (top * side + left) * 4, (top * side + left) * 4 + 4);
			}
	};
	return { ...random, x, y, side, color, anyColor, black, bright, put, line, ball, hole };
}
