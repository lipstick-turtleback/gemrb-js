/**
 * Draws things that one can see through or that have many edges: lyres, webs, crossed sticks, shackles, skeletons, heaps of bones,
 * wreaths, thorns and cages. In each opening lies a bit of shadow with a bit of the thing on all sides, and there the network left crumbs
 * of shadow or cut off strings.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { createThreadPen } from "./draw-threads.js";
import { straight } from "./pen.js";

const around =
	(x, y, a, b, from = 0, far = 2 * Math.PI) =>
	(t) => [x + a * Math.cos(from + far * t), y + b * Math.sin(from + far * t)];

/** Two bent arms on a box, a bar above, and strings between. */
function lyre({ x, y, between, chance, whole, thread, material, ball }) {
	const [w, h, own, thick] = [between(9, 16), between(26, 42), material(), whole(3, 5)];
	const [bend, lean] = [between(0, 6), between(-0.35, 0.35)];
	const spot = (u, v) => [x + u - lean * v, y + v];
	const [top, low] = [-h / 2, h / 2 - 8];
	for (const way of [-1, 1])
		thread(
			(t) => spot(way * (w + bend * Math.sin(2 * Math.PI * t)), top + (low - top) * t),
			thick,
			own,
		);
	thread(
		(t) => spot(-w - 2 + (2 * w + 6) * t, top + 3),
		whole(2, 4),
		chance(0.5) ? own : material(),
	);
	const [string, count] = [material(), whole(4, 9)];
	for (let n = 1; n < count; n++) {
		const u = -w + thick / 2 + ((2 * w - thick / 2) * n) / count;
		thread(straight(spot(u, top + 4), spot(u * between(0.6, 1), low)), 1, string);
	}
	if (chance(0.5)) ball(...spot(0, low + 3), Math.round(w) + 1, whole(5, 8), own);
	else
		for (let k = 0; k < 9; k++) thread(straight(spot(-w, low + k), spot(w + 2, low + k)), 1, own);
}

function web({ x, y, between, whole, thread, material }) {
	const [spokes, far, own, lean] = [whole(6, 10), between(14, 25), material(), between(0, 6)];
	const reach = Array.from({ length: spokes }, () => far * between(0.7, 1.1));
	const spot = (n, out) => {
		const turn = lean + (n / spokes) * 2 * Math.PI;
		return [
			x + reach[n % spokes] * out * Math.cos(turn),
			y + reach[n % spokes] * out * Math.sin(turn),
		];
	};
	for (let n = 0; n < spokes; n++) thread(straight([x, y], spot(n, 1)), 1, own);
	for (let ring = 1, rings = whole(2, 5); ring <= rings; ring++)
		for (let n = 0; n < spokes; n++)
			thread(straight(spot(n, ring / rings), spot(n + 1, ring / rings)), 1, own);
}

/** Sticks over each other, all of one kind or each of its own, often with a ring around. */
function crossedSticks({ x, y, between, chance, whole, thread, material }) {
	const [own, mixed, thick] = [material(), chance(0.4), whole(1, 4)];
	for (let n = whole(3, 7); n > 0; n--) {
		const [turn, half] = [between(0, Math.PI), between(12, 24)];
		const [px, py] = [x + between(-7, 7), y + between(-7, 7)];
		const [cos, sin] = [half * Math.cos(turn), half * Math.sin(turn)];
		thread(straight([px - cos, py - sin], [px + cos, py + sin]), thick, mixed ? material() : own);
	}
	if (chance(0.5)) thread(around(x, y, between(9, 17), between(9, 17)), whole(1, 3), own);
}

/** Large rings over each other, on a chain of small ones. */
function shackles({ x, y, between, whole, thread, walk, material }) {
	const [own, thick] = [material(), whole(2, 4)];
	for (let n = whole(2, 3); n > 0; n--)
		thread(
			around(x + between(-10, 6), y + between(-12, 2), between(7, 12), between(7, 12)),
			thick,
			own,
		);
	const path = around(x, y, between(16, 23), between(14, 22), between(-0.6, 0.6), between(2.5, 4));
	for (const [n, one] of walk(path, between(4, 6)).entries())
		thread(around(one.x, one.y, n % 2 ? 1 : 3, 3), 1, own);
}

/** A spine with ribs that get shorter, and most often a skull. */
function skeleton({ x, y, between, chance, whole, thread, walk, ball, material }) {
	const [long, turn, bend] = [between(34, 54), between(0, 1.4), between(-10, 10)];
	const [cos, sin, own] = [Math.cos(turn), Math.sin(turn), material()];
	const spine = (t) => {
		const [along, out] = [long * (t - 0.5), bend * Math.sin(Math.PI * t)];
		return [x + along * cos - out * sin, y + along * sin + out * cos];
	};
	thread(spine, whole(1, 3), own);
	const [ribs, slant, most] = [walk(spine, between(3, 6)), between(0.7, 1.6), between(6, 13)];
	for (const [n, one] of ribs.entries())
		for (const way of [-1, 1]) {
			const far = most * (1 - (0.7 * n) / ribs.length);
			const to = one.turn + way * slant;
			thread(
				straight([one.x, one.y], [one.x + far * Math.cos(to), one.y + far * Math.sin(to)]),
				whole(1, 2),
				own,
			);
		}
	if (chance(0.7)) ball(...spine(0), whole(4, 7), whole(4, 7), own);
}

/** Short bones or straws in a heap, some beside it. */
function heap({ x, y, between, chance, whole, thread, ball, material }) {
	const [own, far, thick] = [material(), between(9, 17), whole(1, 3)];
	for (let n = whole(12, 34); n > 0; n--) {
		const [out, at, turn] = [far * Math.sqrt(between(0, 1.4)), between(0, 6.3), between(0, 3.2)];
		const [px, py, half] = [x + out * Math.cos(at), y + out * Math.sin(at), between(2, 7)];
		const [cos, sin] = [half * Math.cos(turn), half * Math.sin(turn)];
		const shade = own.map((c) => c * between(0.6, 1.1));
		thread(straight([px - cos, py - sin], [px + cos, py + sin]), thick, shade);
		if (chance(0.15)) ball(px, py, whole(2, 4), whole(2, 4), shade);
	}
}

/** A crown or a wreath from a little above: the far side is seen from inside and is dark. */
function wreath({ x, y, between, chance, whole, thread, walk, ball, material }) {
	const [a, b, thick, own] = [between(15, 24), between(6, 13), whole(3, 7), material()];
	const inside = own.map((c) => c * between(0.05, 0.45));
	thread(around(x, y, a, b, Math.PI, Math.PI), thick, inside);
	const front = around(x, y, a, b, 0, Math.PI);
	thread(front, thick, own);
	const [points, berry, high] = [chance(0.6), material(), between(4, 10)];
	for (const one of walk(front, between(4, 9))) {
		if (points) thread(straight([one.x, one.y], [one.x, one.y - high]), whole(1, 3), own);
		if (chance(0.5)) ball(one.x + 1, one.y + between(0, thick), 1, 1, berry);
	}
}

/** Thorns, leaves or rays that end in a point, around something round or on a stalk. */
function thorns({ x, y, between, chance, whole, put, thread, ball, material }) {
	const [own, count, wide] = [material(), whole(7, 18), between(1, 3.5)];
	const [a, b] = [whole(2, 9), whole(2, 9)];
	if (chance(0.4)) thread(straight([x, y], [x + between(-14, 14), y + 26]), whole(2, 4));
	for (let n = 0; n < count; n++) {
		const [turn, far] = [((n + between(-0.3, 0.3)) / count) * 2 * Math.PI, between(10, 24)];
		const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
		for (let out = 0; out < far; out += 0.5) {
			const half = wide * (1 - out / far);
			for (let side = -half; side <= half; side += 0.5) {
				const light = 0.65 - (0.35 * (cos * side - sin * side)) / wide;
				put(
					x + out * cos - side * sin,
					y + out * sin + side * cos,
					own.map((c) => c * light),
				);
			}
		}
	}
	if (chance(0.7)) ball(x, y, a, b, material());
}

/** Bars around something: a lantern, a cage, a basket. */
function cage({ x, y, between, chance, whole, thread, ball, material }) {
	const [w, h, own] = [between(9, 17), between(12, 22), material()];
	if (chance(0.7)) ball(x, y + 2, whole(3, 8), whole(3, 9), material());
	const [bars, thick, belly] = [whole(3, 7), whole(1, 3), between(0, 5)];
	for (let n = 0; n <= bars; n++) {
		const across = (2 * n) / bars - 1;
		thread(
			(t) => [x + across * (w + belly * Math.sin(Math.PI * t)), y - h + 2 * h * t],
			thick,
			own,
		);
	}
	for (const at of [-h, h, ...(chance(0.5) ? [0] : [])])
		thread(around(x, y + at, w + (at ? 1 : belly), whole(1, 4)), thick, own);
	if (chance(0.6))
		thread(around(x, y - h - 2, between(4, 9), between(4, 9), Math.PI, Math.PI), 1, own);
}

/** A new kind goes to the end; the pictures of the test change then, so their marks start anew. */
// Explicit keys survive function renaming in the bundled training page.
const KINDS = { lyre, web, crossedSticks, shackles, skeleton, heap, wreath, thorns, cage };

export const OPENWORK = Object.keys(KINDS);

/** Draws one on `rgba`, an empty picture of `side` pixels. `only` is a kind, for one of that. */
export function drawOpenwork(rgba, side, random, only, training = false) {
	const pen = createThreadPen(rgba, side, random, training);
	const any = OPENWORK[random.whole(0, OPENWORK.length - 1)];
	KINDS[only ?? any](pen);
}
