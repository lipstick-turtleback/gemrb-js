/**
 * Draws small models: rods, balls, plates and cloth that have a height at every point, with light from the upper left on them. The games'
 * icons were rendered from models, so these look more like them than lines and ovals do.
 *
 * A model is made for a picture of 64 pixels with its middle at 32, 32. The pen turns, sizes, mirrors and moves it as a whole; the light
 * always stays at the upper left.
 */
// SPDX-License-Identifier: GPL-2.0-or-later

/** The model's middle. */
const MIDDLE = 32;
const LIGHT = [-0.5, -0.62, 0.6];

/** Points on a curve that `at` gives for 0 to 1. */
export const curve = (at, steps = 14) => Array.from({ length: steps + 1 }, (_, n) => at(n / steps));
/** An oval or a part of one, from and to as shares of a turn. */
export const oval = (cx, cy, a, b, from = 0, to = 1) =>
	curve((t) => {
		const turn = 2 * Math.PI * (from + (to - from) * t);
		return [cx + a * Math.cos(turn), cy + b * Math.sin(turn)];
	}, 18);
/** Points turned around the middle of the picture, for things that lie aslant. */
export function turned(degrees, points) {
	const turn = (degrees * Math.PI) / 180;
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	return points.map(([x, y]) => [MIDDLE + x * cos - y * sin, MIDDLE + x * sin + y * cos]);
}

/** How far a point is from the line between two, and how far along it that is, 0 to 1. */
function toLine([ax, ay], [bx, by], x, y) {
	const [dx, dy] = [bx - ax, by - ay];
	const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
	return [Math.hypot(x - ax - t * dx, y - ay - t * dy), t];
}

/** What a point of a material looks like when it faces the light by `facing`: a color between two of its five. */
function shade({ colors, shine }, facing, light) {
	const place = 0.16 + 0.55 * facing * light + Math.max(0, facing) ** 12 * shine;
	const at = Math.min(1, Math.max(0, place)) * (colors.length - 1);
	const low = Math.min(colors.length - 2, Math.floor(at));
	return colors[low].map((c, n) => c + (at - low) * (colors[low + 1][n] - c));
}

/**
 * @param {number} side of the picture
 * @param {{turn?: number, size?: number, stretch?: number, isMirrored?: boolean, at?: number[], light?: number, fine?: number}} [how]
 *   `turn` in degrees, `at` the place of the middle, `fine` the points looked at in a pixel on each side
 */
export function createModelPen(
	side,
	{
		turn = 0,
		size = 1,
		stretch = 1,
		isMirrored = false,
		at = [MIDDLE, MIDDLE],
		light = 1,
		fine = 2,
	} = {},
) {
	const wide = side * fine;
	const heights = new Float32Array(wide * wide);
	/** Which part is on top at a point; 0 is none. */
	const owners = new Uint16Array(wide * wide);
	const materials = [null];
	const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
	const [across, down] = [size * stretch * (isMirrored ? -1 : 1), size / stretch];
	const place = ([x, y]) => {
		const [u, v] = [(x - MIDDLE) * across, (y - MIDDLE) * down];
		return [at[0] + u * cos - v * sin, at[1] + u * sin + v * cos];
	};
	const back = (x, y) => {
		const [u, v] = [x - at[0], y - at[1]];
		return [MIDDLE + (u * cos + v * sin) / across, MIDDLE + (v * cos - u * sin) / down];
	};

	/** Looks at each point of a box, and puts what `height` gives there on top of all before; null is beside the part. */
	const cover = (owner, [left, top, right, bottom], height) => {
		const from = (low) => Math.max(0, Math.floor(low * fine));
		const to = (high) => Math.min(wide - 1, Math.ceil(high * fine));
		for (let v = from(top); v <= to(bottom); v++)
			for (let u = from(left); u <= to(right); u++) {
				const here = height((u + 0.5) / fine, (v + 0.5) / fine);
				if (here === null) continue;
				const i = v * wide + u;
				heights[i] = owners[i] === owner ? Math.max(heights[i], here) : here;
				owners[i] = owner;
			}
	};
	const add = (material) => materials.push(material) - 1;
	const boxOf = (points, more = 0) => {
		const [xs, ys] = [0, 1].map((c) => points.map((one) => one[c]));
		return [
			Math.min(...xs) - more,
			Math.min(...ys) - more,
			Math.max(...xs) + more,
			Math.max(...ys) + more,
		];
	};

	/** A round rod along `points`; `thick` is its radius, or gives it for each place from 0 to 1. */
	const rod = (points, thick, material) => {
		const owner = add(material);
		const placed = points.map(place);
		const radius = (t) => Math.max(0.55, (typeof thick === "function" ? thick(t) : thick) * size);
		for (let n = 1; n < placed.length; n++) {
			const [a, b] = [placed[n - 1], placed[n]];
			const [from, to] = [n - 1, n].map((one) => radius(one / (placed.length - 1)));
			cover(owner, boxOf([a, b], Math.max(from, to)), (x, y) => {
				const [far, t] = toLine(a, b, x, y);
				const r = from + t * (to - from);
				return far < r ? Math.sqrt(r * r - far * far) : null;
			});
		}
	};
	/** An egg, `a` wide and `b` high from its middle, turned by `lean` degrees. */
	const ball = (cx, cy, a, b, material, lean = 0) => {
		const [far, high] = [Math.max(a, b), Math.min(a, b) * size];
		const [c, s] = [Math.cos((lean * Math.PI) / 180), Math.sin((lean * Math.PI) / 180)];
		cover(
			add(material),
			boxOf([place([cx, cy])], far * size * Math.max(stretch, 1 / stretch)),
			(x, y) => {
				const [u, v] = back(x, y);
				const [p, q] = [(u - cx) * c + (v - cy) * s, (v - cy) * c - (u - cx) * s];
				const left = 1 - (p / a) ** 2 - (q / b) ** 2;
				return left > 0 ? Math.sqrt(left) * high : null;
			},
		);
	};
	/** A flat piece with slanting edges: it rises for `edge` pixels, so a large number gives a blade with a ridge. */
	const plate = (corners, edge, material, slope = 1) => {
		const placed = corners.map(place);
		cover(add(material), boxOf(placed), (x, y) => {
			let [isIn, far] = [false, Infinity];
			for (let n = 0, m = placed.length - 1; n < placed.length; m = n++) {
				const [a, b] = [placed[n], placed[m]];
				if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
					isIn = !isIn;
				far = Math.min(far, toLine(a, b, x, y)[0]);
			}
			return isIn ? Math.min(edge * size, far) * slope : null;
		});
	};
	/** Anything else: `height` gives it for a point of the model, or null beside it. `box` is where to look. */
	const surface = ([left, top, right, bottom], height, material) => {
		const corners = [
			[left, top],
			[right, top],
			[left, bottom],
			[right, bottom],
		].map(place);
		cover(add(material), boxOf(corners), (x, y) => {
			const here = height(...back(x, y));
			return here === null ? null : here * size;
		});
	};
	/** An opening through all that is there. */
	const hole = (cx, cy, a, b) => {
		cover(
			0,
			boxOf([place([cx, cy])], Math.max(a, b) * size * Math.max(stretch, 1 / stretch)),
			(x, y) => {
				const [u, v] = back(x, y);
				return ((u - cx) / a) ** 2 + ((v - cy) / b) ** 2 < 1 ? 0 : null;
			},
		);
	};

	/** Paints the model on `rgba`. A pixel is there when half of its points are. `between` makes the colors a little uneven. */
	const paint = (rgba, between) => {
		const heightAt = (owner, u, v) => {
			if (u < 0 || v < 0 || u >= wide || v >= wide) return 0;
			const i = v * wide + u;
			return owners[i] === owner ? heights[i] : 0;
		};
		for (let i = 0; i < side * side; i++) {
			const [left, top] = [(i % side) * fine, Math.floor(i / side) * fine];
			const [sum, uneven] = [[0, 0, 0], between(-1, 1)];
			let hits = 0;
			for (let n = 0; n < fine * fine; n++) {
				const [u, v] = [left + (n % fine), top + Math.floor(n / fine)];
				const owner = owners[v * wide + u];
				if (!owner) continue;
				hits++;
				const slope = (du, dv) =>
					((heightAt(owner, u + du, v + dv) - heightAt(owner, u - du, v - dv)) * fine) / 2;
				const [nx, ny] = [-slope(1, 0), -slope(0, 1)];
				const facing = (nx * LIGHT[0] + ny * LIGHT[1] + LIGHT[2]) / Math.hypot(nx, ny, 1);
				const color = shade(materials[owner], facing, light);
				for (let c = 0; c < 3; c++) sum[c] += color[c] * (1 + uneven * materials[owner].grain);
			}
			if (hits < (fine * fine) / 2) continue;
			rgba.set([...sum.map((c) => Math.min(255, c / hits)), 255], i * 4);
		}
	};
	return { rod, ball, plate, surface, hole, paint };
}
