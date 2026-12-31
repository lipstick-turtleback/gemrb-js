/**
 * Draws things that hang on a thread or are one: necklaces of beads, chains of links, straps, bags on cords, bowstrings, laces, whips.
 * The network lost pieces of just these. They look as the games paint them: a thread is lit on its upper left and dark on its lower right,
 * and that dark side is a part of the thing, right beside a shadow that looks nearly the same.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { createPen, straight } from "./pen.js";

const LEATHER = [150, 95, 55];

/** Adds to a pen what threads need. */
export function createThreadPen(rgba, side, random, training = false) {
	const pen = createPen(rgba, side, random);
	const { between, chance, whole, put, color, anyColor } = pen;
	/** Leave glints visible even on dark materials in the training mix. */
	const material = () => {
		const own = [LEATHER, [200, 170, 80], [170, 175, 180], color, anyColor()][whole(0, 4)];
		const light = chance(1 / 3)
			? training
				? between(0.48, 0.7)
				: between(0.12, 0.35)
			: between(0.5, 1.15);
		return own.map((c) => c * light);
	};
	/** A thread along `at`: its upper left is lit, its lower right is dark. */
	const thread = (at, thick, own = material()) => {
		const [low, grain] = [between(0.1, 0.6), between(0, 0.35)];
		for (let n = 0; n <= 400; n++) {
			const [px, py] = at(n / 400);
			const uneven = 1 + between(-grain, grain);
			for (let k = 0; k < thick; k++) {
				const light = thick === 1 ? 1 : 1.2 - (1.2 - low) * (k / (thick - 1));
				const shade = own.map((c) => c * light * uneven);
				put(px + k / 2, py + k / 2, shade);
				if (k) put(px + k / 2, py + k / 2 - 1, shade);
			}
		}
	};
	/** Points along `at`, each `far` pixels from the one before, with the direction there. */
	const walk = (at, far) => {
		const points = [];
		let [last, gone] = [at(0), far];
		for (let n = 1; n <= 600; n++) {
			const now = at(n / 600);
			const [dx, dy] = [now[0] - last[0], now[1] - last[1]];
			gone += Math.hypot(dx, dy);
			if (gone >= far) {
				points.push({ x: now[0], y: now[1], turn: Math.atan2(dy, dx) });
				gone = 0;
			}
			last = now;
		}
		return points;
	};
	/** A loop as a necklace lies: uneven, and closed or nearly. `end` is where the pendant hangs. */
	const loop = () => {
		const [a, b, lean] = [between(9, 20), between(9, 20), between(0, 6)];
		const [sway, turns, phase] = [between(0, 0.35), whole(2, 4), between(0, 6)];
		const open = chance(0.3) ? between(0.03, 0.15) : 0;
		const at = (t) => {
			const turn = lean + (open + t * (1 - 2 * open)) * 2 * Math.PI;
			const far = 1 + sway * Math.sin(turns * turn + phase);
			return [pen.x + a * far * Math.cos(turn), pen.y + b * far * Math.sin(turn)];
		};
		return { at, end: at(between(0, 1)) };
	};
	/** A free end that hangs down from a point and sways. */
	const hanging = ([px, py], long) => {
		const [sway, turns, aside] = [between(1, 6), between(0.5, 1.8), between(-0.5, 0.5)];
		return (t) => [px + aside * long * t + sway * Math.sin(t * turns * Math.PI), py + long * t];
	};
	/** What hangs on it: a stone, often with a rim or with points around it. */
	const pendant = ([px, py]) => {
		const [a, b] = [whole(2, 7), whole(2, 7)];
		if (chance(0.3))
			for (let n = 0, count = whole(4, 8), rim = material(); n < count; n++) {
				const turn = (n / count) * 2 * Math.PI;
				const tip = [px + (a + 4) * Math.cos(turn), py + (b + 4) * Math.sin(turn)];
				thread(straight([px, py], tip), whole(1, 2), rim);
			}
		if (chance(0.6)) pen.ball(px, py, a + 2, b + 2, material());
		pen.ball(px, py, a, b, material());
	};
	return { ...pen, material, thread, walk, loop, hanging, pendant };
}

function beads({ between, chance, whole, ball, material, thread, walk, loop, pendant }) {
	const { at, end } = loop();
	const [size, colors] = [whole(0, 2), [material(), material()]];
	const every = chance(0.3) ? whole(2, 5) : Infinity;
	if (chance(0.5)) thread(at, 1);
	const points = walk(at, size * 2 + between(1, 2.5));
	for (const [n, { x, y }] of points.entries())
		ball(x, y, size, size, colors[n % every === every - 1 ? 1 : 0]);
	if (chance(0.8)) pendant(end);
}

/** One link is seen from the front, the next from its edge. */
function links({ between, chance, whole, put, material, thread, walk, loop, pendant }) {
	const { at, end } = loop();
	const [long, wide, own] = [between(2, 4.5), between(1, 2.5), material()];
	const points = walk(at, long * between(1.3, 1.8));
	for (const [n, { x, y, turn }] of points.entries()) {
		const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
		const flat = n % 2 ? 0 : wide;
		for (let k = 0; k < 24; k++) {
			const [u, v] = [long * Math.cos(k / 3.82), flat * Math.sin(k / 3.82)];
			const [px, py] = [u * cos - v * sin, u * sin + v * cos];
			const light = 0.75 - (px + py) / (3 * long);
			put(
				x + px,
				y + py,
				own.map((c) => c * light),
			);
		}
	}
	if (chance(0.3)) thread(straight(end, [end[0] + between(-4, 4), end[1] + 8]), whole(1, 3));
	else if (chance(0.8)) pendant(end);
}

/** A collar of leather: flat above, with a point below where something hangs. */
function strap({ x, y, between, chance, whole, thread, pendant, material }) {
	const [w, h, thick] = [between(12, 24), between(8, 22), whole(3, 6)];
	const [own, deep] = [material(), between(1, 3)];
	const top = y - h / 2;
	thread((t) => [x - w + 2 * w * t, top - deep * Math.sin(Math.PI * t)], thick, own);
	const half = (way) => (t) => [x + way * w * (1 - t ** 1.6), top + h * t ** 0.8];
	thread(half(-1), thick, own);
	thread(half(1), thick, own);
	if (chance(0.8)) pendant([x, top + h]);
}

/** A bag or flask on two dark cords that end in rings or in nothing. */
function bagOnCords({ x, y, between, chance, whole, ball, hole, thread, material, color }) {
	const [a, b, own] = [whole(4, 9), whole(4, 9), material()];
	const thick = whole(1, 3);
	for (const way of [-1, 1]) {
		const [far, high, sway] = [between(4, 16), between(16, 32), between(2, 7)];
		const at = (t) => [x + way * (a / 2 + far * t + sway * Math.sin(t * 5)), y + 6 - high * t];
		thread(at, thick, own);
		if (chance(0.5)) continue;
		const [px, py] = at(1);
		ball(px, py, 3, 4, material());
		hole(px, py, 1, 2);
	}
	ball(x, y + 8, a, b, chance(0.5) ? color : material());
}

/** The bowstring is one or two pixels wide, light or dark, often with a black edge of its own and with gaps. */
function strungBow({ side, between, chance, whole, thread, put, material }) {
	const [long, turn, deep] = [between(36, 64), between(0.6, 1), between(4, 16)];
	const [cos, sin, middle] = [Math.cos(turn), Math.sin(turn), side / 2 - 4];
	const [waves, sway] = [whole(2, 6), chance(0.5) ? between(0.5, 2.5) : 0];
	const spot = (t, out) => {
		const along = long * (t - 0.5);
		return [middle + along * cos + out * sin, middle + along * sin - out * cos];
	};
	const arc = (t) => deep * Math.sin(Math.PI * t) ** 0.65 + sway * Math.sin(waves * Math.PI * t);
	thread((t) => spot(t, arc(t)), whole(2, 5));
	const [string, edge] = [material(), chance(0.5)];
	const pulled = chance(0.2) ? -between(2, 8) : 0;
	const gaps = chance(0.4) ? between(0.05, 0.3) : 0;
	for (let n = 0; n <= 2 * long; n++) {
		const t = n / long / 2;
		const [px, py] = spot(t, pulled * (1 - Math.abs(2 * t - 1)));
		if (edge) put(px, py + 1, [0, 0, 0]);
		if (!chance(gaps)) put(px, py, string);
	}
}

/** A helmet, purse or bottle with loose ends that hang from it. */
function laces({ x, y, between, whole, ball, thread, hanging, material }) {
	const [a, b, own] = [whole(8, 16), whole(7, 14), material()];
	for (let n = whole(1, 4); n > 0; n--) {
		const from = [x + between(-a, a), y + between(-b / 2, b / 2)];
		thread(hanging(from, between(14, 30)), whole(1, 2), own);
	}
	ball(x, y - 6, a, b, material());
}

/** Thin wires or roots that cross each other. */
function tangle({ x, y, between, whole, thread, material }) {
	const [own, thick] = [material(), whole(1, 2)];
	for (let n = whole(3, 7); n > 0; n--) {
		const [a, b, turn] = [between(3, 9), between(8, 22), between(0, Math.PI)];
		const [cos, sin, open] = [Math.cos(turn), Math.sin(turn), between(3.5, 6.3)];
		thread(
			(t) => {
				const [u, v] = [a * Math.sin(open * t), b * (1 - Math.cos(open * t)) - b / 2];
				return [x + u * cos - v * sin, y + u * sin + v * cos];
			},
			thick,
			own,
		);
	}
}

/** A handle and a lash that curls and gets thinner. */
function whip({ x, y, between, whole, thread, material }) {
	const [turns, far, own] = [between(1, 2.6), between(10, 22), material()];
	const at = (t) => {
		const [turn, out] = [t * turns * 2 * Math.PI, far * (1 - 0.7 * t)];
		return [x + out * Math.cos(turn), y + out * Math.sin(turn)];
	};
	const thick = whole(2, 3);
	thread((t) => at(0.6 * t), thick, own);
	thread((t) => at(0.6 + 0.4 * t), thick - 1, own);
	const [px, py] = at(0);
	thread(straight([px, py], [px + between(-4, 8), py - between(12, 24)]), whole(3, 5));
}

/** A stick and strands on its end, each of small pieces. */
function strands({ x, y, between, whole, ball, thread, walk, hanging, material }) {
	const top = [x + between(-10, 0), y - 18];
	thread(straight(top, [x + between(16, 28), y + between(8, 26)]), whole(2, 5));
	const own = material();
	for (let n = whole(2, 5); n > 0; n--) {
		const at = hanging([top[0] - n * 2, top[1] + 2], between(14, 32));
		thread(at, 1, own);
		const size = whole(0, 2);
		for (const one of walk(at, size * 2 + between(1.5, 4))) ball(one.x, one.y, size, size, own);
	}
}

/** A new kind goes to the end; the pictures of the test change then, so their marks start anew. */
// Explicit keys survive function renaming in the bundled training page.
const KINDS = { beads, links, strap, bagOnCords, strungBow, laces, tangle, whip, strands };

export const THREADS = Object.keys(KINDS);

/** Draws one on `rgba`, an empty picture of `side` pixels. `only` is a kind, for one of that. */
export function drawThreads(rgba, side, random, only, training = false) {
	const pen = createThreadPen(rgba, side, random, training);
	const any = THREADS[random.whole(0, THREADS.length - 1)];
	KINDS[only ?? any](pen);
}
