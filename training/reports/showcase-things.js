/**
 * The things of the README's first picture. The games' icons were rendered from models, so these are too, in small: each thing is made of
 * parts that have a height at every point, and light from the upper left falls on them. No game art is in them, and the training never
 * sees them.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { createRandom } from "../examples/random.js";

/** A part gives its height at a point, or null beside it. The later parts of a thing lie on the earlier ones. */

/** The nearest point of a line through `points`: how far away it is, and how far along the line, 0 to 1. */
function nearest(points, x, y) {
	let [best, along] = [Infinity, 0];
	for (let n = 1; n < points.length; n++) {
		const [[ax, ay], [bx, by]] = [points[n - 1], points[n]];
		const [dx, dy] = [bx - ax, by - ay];
		const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
		const far = Math.hypot(x - ax - t * dx, y - ay - t * dy);
		if (far < best) [best, along] = [far, (n - 1 + t) / (points.length - 1)];
	}
	return [best, along];
}

/** A round rod along `points`; `thick` is its radius, or gives it for each place from 0 to 1. */
const rod = (points, thick) => (x, y) => {
	const [far, along] = nearest(points, x, y);
	const r = typeof thick === "function" ? thick(along) : thick;
	return far < r ? Math.sqrt(r * r - far * far) : null;
};

/** An egg. */
const ball =
	(cx, cy, a, b = a) =>
	(x, y) => {
		const left = 1 - ((x - cx) / a) ** 2 - ((y - cy) / b) ** 2;
		return left > 0 ? Math.sqrt(left) * Math.min(a, b) : null;
	};

/** A flat piece with slanting edges: it rises for `edge` pixels, so a large number gives a blade with a ridge. */
const plate =
	(corners, edge, slope = 1) =>
	(x, y) => {
		let isIn = false;
		for (let n = 0, m = corners.length - 1; n < corners.length; m = n++) {
			const [[ax, ay], [bx, by]] = [corners[n], corners[m]];
			if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) isIn = !isIn;
		}
		if (!isIn) return null;
		return Math.min(edge, nearest([...corners, corners[0]], x, y)[0]) * slope;
	};

/** Points on a curve. */
const curve = (at, steps = 40) => Array.from({ length: steps + 1 }, (_, n) => at(n / steps));
const oval = (cx, cy, a, b, from = 0, to = 1) =>
	curve((t) => {
		const turn = 2 * Math.PI * (from + (to - from) * t);
		return [cx + a * Math.cos(turn), cy + b * Math.sin(turn)];
	});
/** Turns points around the middle of the picture, for things that lie aslant. */
const turned = (degrees, points) => {
	const turn = (degrees * Math.PI) / 180;
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	return points.map(([x, y]) => [32 + x * cos - y * sin, 32 + x * sin + y * cos]);
};

/** Colors from the dark side to the light one, how much it shines, and how uneven it is. */
const GOLD = {
	colors: ["#2a1604", "#7a4a0c", "#c98d1e", "#f3cf5a", "#fff6c0"],
	shine: 0.6,
	grain: 0.05,
};
const STEEL = {
	colors: ["#14161c", "#474d5a", "#8b93a1", "#c9d0d9", "#ffffff"],
	shine: 0.55,
	grain: 0.04,
};
const IRON = {
	colors: ["#07080a", "#1d2026", "#3d424c", "#737a87", "#c3cad6"],
	shine: 0.5,
	grain: 0.06,
};
const WOOD = {
	colors: ["#1c0d05", "#4a260e", "#80481d", "#b67636", "#dba764"],
	shine: 0.15,
	grain: 0.14,
};
const EBONY = {
	colors: ["#050404", "#0f0b0a", "#211917", "#40332e", "#7d6a60"],
	shine: 0.3,
	grain: 0.05,
};
const LEATHER = {
	colors: ["#060404", "#150e0b", "#2b1d16", "#4b3527", "#80604a"],
	shine: 0.2,
	grain: 0.1,
};
const VELVET = {
	colors: ["#050308", "#0d0815", "#1b122b", "#352550", "#5d4688"],
	shine: 0,
	grain: 0.07,
};
const RUBY = {
	colors: ["#2b0207", "#7c0713", "#c81a28", "#ff5c58", "#ffe3d8"],
	shine: 0.9,
	grain: 0.02,
};
const JADE = {
	colors: ["#04180f", "#0c4a2c", "#1f8a50", "#5fcf86", "#dcffe2"],
	shine: 0.8,
	grain: 0.03,
};
const GUT = {
	colors: ["#3a2f20", "#6d5a3c", "#a18a60", "#cdb98c", "#efe2bd"],
	shine: 0,
	grain: 0.05,
};

function cloak() {
	const half = (v) => 9 + 13 * v ** 0.8;
	const cloth = (x, y) => {
		const v = (y - 7) / 48;
		if (v < 0 || v > 1) return null;
		const u = (x - 30) / half(v);
		const hem = 0.965 + 0.035 * Math.cos(u * 9);
		if (Math.abs(u) > 1 || v > hem || (v > 0.16 && Math.abs(u + 0.04) < 0.17 * (v - 0.16)))
			return null;
		const folds = Math.cos(u * 12 + 1.5 * v) * (0.5 + 1.6 * v);
		return folds + 7 * Math.sqrt(1 - u * u);
	};
	return [
		[cloth, VELVET],
		[
			rod(
				[
					[21, 8.5],
					[25, 11],
					[30, 12],
					[35, 11],
					[39, 8.5],
				],
				2.6,
			),
			VELVET,
		],
		[
			rod(
				[
					[26, 13],
					[34, 13],
				],
				0.9,
			),
			GOLD,
		],
		[ball(26, 13, 2.3), GOLD],
		[ball(34, 13, 2.3), GOLD],
	];
}

function harp() {
	const neck = curve((t) => [13 + 33 * t, 12 - 5 * Math.sin(Math.PI * t * 1.15) + 5 * t]);
	const box = [
		[13, 13],
		[20, 53],
	];
	const strings = Array.from({ length: 7 }, (_, n) => {
		const t = (n + 1) / 8;
		const x = 13 + 33 * t;
		return [
			rod(
				[
					[x, 13 - 5 * Math.sin(Math.PI * t * 1.15) + 5 * t],
					[20 + 21 * t * 0.95, 52 - 29 * t * 1.05],
				],
				0.62,
			),
			GUT,
		];
	});
	return [
		...strings,
		[
			rod(
				[
					[20, 53],
					[46, 17],
				],
				(t) => 3.6 - 1.4 * t,
			),
			WOOD,
		],
		[rod(box, 2), GOLD],
		[rod(neck, (t) => 2.3 + 0.7 * Math.sin(Math.PI * t)), GOLD],
		[ball(46, 16.5, 3.4), GOLD],
		[ball(13, 12, 3), GOLD],
		[ball(20, 53, 4, 3.4), GOLD],
	];
}

function halberd() {
	const axe = [
		[0, -17],
		[-5, -18],
		[-13, -25],
		[-16.5, -15],
		[-13, -5],
		[-5, -11],
		[0, -12],
	];
	return [
		[
			rod(
				turned(45, [
					[0, 34],
					[0, -14],
				]),
				1.9,
			),
			EBONY,
		],
		[
			plate(
				turned(45, [
					[2, -16],
					[6, -17],
					[13, -13],
					[6, -11],
					[2, -11],
				]),
				9,
			),
			STEEL,
		],
		[plate(turned(45, axe), 3.5), STEEL],
		[
			plate(
				turned(45, [
					[-2.6, -18],
					[0, -36],
					[2.6, -18],
				]),
				9,
				1.2,
			),
			STEEL,
		],
		[
			rod(
				turned(45, [
					[0, -9],
					[0, -19],
				]),
				2.6,
			),
			IRON,
		],
		[
			rod(
				turned(45, [
					[0, 32],
					[0, 35],
				]),
				2.3,
			),
			IRON,
		],
	];
}

function links(from, to, count, sag) {
	return Array.from({ length: count }, (_, n) => {
		const t = (n + 0.5) / count;
		const [x, y] = [
			from[0] + t * (to[0] - from[0]),
			from[1] + t * (to[1] - from[1]) + sag * Math.sin(Math.PI * t),
		];
		return [rod(oval(x, y, n % 2 ? 1.2 : 2.1, 2.3), 0.75), IRON];
	});
}

function flail() {
	const [cx, cy] = [16, 41];
	const spikes = Array.from({ length: 10 }, (_, n) => {
		const turn = (n / 10) * 2 * Math.PI + 0.2;
		const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
		const side = [-sin * 2, cos * 2];
		const at = (far, way) => [cx + cos * far + side[0] * way, cy + sin * far + side[1] * way];
		return [plate([at(6, 1), at(12.5, 0), at(6, -1)], 4), STEEL];
	});
	return [
		...links([23, 10], [17, 33], 7, 0),
		...spikes,
		[ball(cx, cy, 8), IRON],
		[
			plate(
				[
					[cx - 1.6, cy + 1],
					[cx, cy - 4],
					[cx + 1.6, cy + 1],
				],
				4,
			),
			STEEL,
		],
		[
			rod(
				[
					[25, 9],
					[52, 51],
				],
				2.4,
			),
			EBONY,
		],
		[
			rod(
				[
					[25, 9],
					[28, 13.6],
				],
				3,
			),
			GOLD,
		],
		[
			rod(
				[
					[49, 46.4],
					[52, 51],
				],
				3,
			),
			GOLD,
		],
	];
}

function boots() {
	const boot = (x, y) => {
		const leg = curve((t) => [x + 7 - 1.5 * Math.sin(Math.PI * t), y + 8 + 21 * t]);
		return [
			[
				rod(
					[
						[x + 2, y + 37],
						[x + 23, y + 37],
					],
					1.6,
				),
				EBONY,
			],
			[
				rod(
					[
						[x + 6, y + 31],
						[x + 13, y + 32],
						[x + 20, y + 34],
					],
					(t) => 5.5 - 2.3 * t,
				),
				LEATHER,
			],
			[rod(leg, (t) => 7 - 1.4 * Math.sin(Math.PI * t)), LEATHER],
			[ball(x + 7, y + 4, 8, 3.6), LEATHER],
			[ball(x + 7, y + 3, 6.3, 2), EBONY],
			[
				rod(
					[
						[x + 1, y + 26],
						[x + 7, y + 27.5],
						[x + 13, y + 25],
					],
					1.3,
				),
				EBONY,
			],
			[ball(x + 9, y + 27, 2.3), GOLD],
		];
	};
	return [...boot(23, 8), ...boot(8, 15)];
}

function lantern() {
	const bars = [-9, -4.5, 0, 4.5, 9].map((u) => [
		rod(
			curve((t) => [30 + u * (1 + 0.45 * Math.sin(Math.PI * t)), 19 + 27 * t]),
			0.95,
		),
		IRON,
	]);
	return [
		[rod(oval(30, 10, 5, 5), 1), IRON],
		[ball(30, 35, 4.6, 7), JADE],
		...bars,
		[
			rod(
				[
					[21, 18],
					[39, 18],
				],
				2.3,
			),
			IRON,
		],
		[
			plate(
				[
					[22, 17],
					[30, 10],
					[38, 17],
				],
				5,
			),
			IRON,
		],
		[
			rod(
				[
					[19, 47],
					[41, 47],
				],
				2.6,
			),
			IRON,
		],
		[rod(oval(30, 32, 13, 2.6, 0, 0.5), 0.9), IRON],
	];
}

function keys() {
	const key = (turn, metal) => {
		const at = (points) => turned(turn, points).map(([x, y]) => [x - 9, y - 12]);
		return [
			[
				rod(
					at([
						[0, 6],
						[0, 34],
					]),
					1.5,
				),
				metal,
			],
			[
				rod(
					at([
						[0, 32.5],
						[6, 32.5],
					]),
					1.5,
				),
				metal,
			],
			[
				rod(
					at([
						[0, 27.5],
						[5, 27.5],
					]),
					1.3,
				),
				metal,
			],
			[rod(at(oval(0, 3, 4.4, 4.4)), 1.5), metal],
		];
	};
	return [
		[rod(oval(23, 17, 11, 11), 1.3), IRON],
		...key(-52, STEEL),
		...key(-18, GOLD),
		...key(16, IRON),
	];
}

function dagger() {
	return [
		[
			plate(
				turned(45, [
					[-4, -8],
					[-3.4, 24],
					[0, 34],
					[3.4, 24],
					[4, -8],
				]),
				9,
				1.1,
			),
			STEEL,
		],
		[
			rod(
				turned(45, [
					[0, -9],
					[0, -25],
				]),
				2.3,
			),
			EBONY,
		],
		[
			rod(
				turned(
					45,
					curve((t) => [22 * (t - 0.5), -9 + 5 * (2 * t - 1) ** 2]),
				),
				2,
			),
			GOLD,
		],
		[ball(...turned(45, [[0, -28]])[0], 3.6), RUBY],
	];
}

/** All that can be drawn, by name. */
export const THINGS = { cloak, halberd, harp, lantern, boots, flail, keys, dagger };

const LIGHT = [-0.5, -0.62, 0.6];
/** Points looked at in each pixel, on each side. */
const FINE = 4;
const toRgb = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

function shade(height, x, y, { colors, shine }) {
	const [here, step] = [height(x, y), 0.3];
	const slope = (dx, dy) =>
		((height(x + dx, y + dy) ?? 0) - (height(x - dx, y - dy) ?? 0)) / (2 * step);
	const normal = [-slope(step, 0), -slope(0, step), 1];
	const long = Math.hypot(...normal);
	const facing = normal.reduce((sum, one, n) => sum + (one * LIGHT[n]) / long, 0);
	const glint = Math.max(0, facing) ** 12 * shine;
	const place = Math.min(1, Math.max(0, 0.16 + 0.55 * facing + glint)) * (colors.length - 1);
	const low = Math.min(colors.length - 2, Math.floor(place));
	const [from, to] = [toRgb(colors[low]), toRgb(colors[low + 1])];
	return here === null ? null : from.map((c, n) => c + (place - low) * (to[n] - c));
}

/**
 * @param {string} name one of `THINGS`
 * @param {number} side of the picture
 * @param {{dx: number, dy: number, ink: number[]}} shadow how far it falls, and its color
 * @returns {{rgba: Uint8Array, label: Uint8Array}} the thing over its shadow, and 1 for each pixel of the shadow
 */
export function drawShowcase(name, side, { dx, dy, ink }) {
	const parts = THINGS[name]();
	const random = createRandom();
	random.start(name.length);
	const [rgba, label] = [new Uint8Array(side * side * 4), new Uint8Array(side * side)];
	for (let i = 0; i < side * side; i++) {
		const [sum, uneven] = [[0, 0, 0], random.between(-1, 1)];
		let hits = 0;
		for (let n = 0; n < FINE * FINE; n++) {
			const x = (i % side) + ((n % FINE) + 0.5) / FINE;
			const y = Math.floor(i / side) + (Math.floor(n / FINE) + 0.5) / FINE;
			const part = parts.findLast(([height]) => height(x, y) !== null);
			if (!part) continue;
			hits++;
			const color = shade(part[0], x, y, part[1]);
			for (let c = 0; c < 3; c++) sum[c] += color[c] * (1 + uneven * part[1].grain);
		}
		if (hits < (FINE * FINE) / 2) continue;
		rgba.set([...sum.map((c) => Math.min(255, c / hits)), 255], i * 4);
	}
	const isThing = (x, y) =>
		x >= 0 && y >= 0 && rgba[(y * side + x) * 4 + 3] > 0 && !label[y * side + x];
	const falls = [];
	for (let i = 0; i < side * side; i++)
		if (!rgba[i * 4 + 3] && isThing((i % side) - dx, Math.floor(i / side) - dy)) falls.push(i);
	for (const i of falls) {
		rgba.set([...ink, 255], i * 4);
		label[i] = 1;
	}
	return { rgba, label };
}
