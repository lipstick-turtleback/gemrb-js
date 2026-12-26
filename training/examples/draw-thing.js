/**
 * Draws a thing of a kind that is hard for the network: thin, dark, in pieces, or with a dark rim. The games have few of them.
 * Each kind is a function that gets a pen (createPen) and draws one thing with it.
 */
// SPDX-License-Identifier: GPL-2.0-or-later

const straight = (from, to) => (t) => [0, 1].map((c) => from[c] + t * (to[c] - from[c]));

/** What all kinds draw with: a place, colors, and ways to put them on the picture. */
function createPen(rgba, side, random) {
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

/** A loop that sways, whole or open at the top, often with a pendant. */
function cord({ x, y, between, chance, whole, line, ball, black, bright }, gap = 0) {
	const [a, b] = [between(8, 22), between(8, 22)];
	const [sway, turns, phase] = [between(0, 3), whole(2, 5), between(0, 6)];
	const open = chance(0.4) ? between(0.05, 0.2) : 0;
	const at = (t) => {
		const turn = (open + t * (1 - 2 * open)) * 2 * Math.PI - Math.PI / 2;
		const far = 1 + (sway / 12) * Math.sin(turns * turn + phase);
		return [x + a * far * Math.cos(turn), y + b * far * Math.sin(turn)];
	};
	line(at, whole(1, 3), chance(0.8) ? black : bright, gap);
	if (chance(0.7)) ball(x, y + b, whole(2, 5), whole(2, 6));
}

const chain = (pen) => cord(pen, pen.whole(3, 6));

function spider({ x, y, between, chance, whole, line, ball, black, color }) {
	const [legs, thick, reach] = [whole(4, 9), whole(1, 2), between(12, 24)];
	for (let leg = 0; leg < legs; leg++) {
		const turn = ((leg + between(-0.3, 0.3)) / legs) * 2 * Math.PI;
		const [bend, long] = [between(-0.9, 0.9), reach * between(0.7, 1.1)];
		line((t) => {
			const now = turn + bend * t;
			return [x + long * t * Math.cos(now), y + long * t * Math.sin(now)];
		}, thick);
	}
	ball(x, y, whole(3, 8), whole(3, 8), chance(0.3) ? color : black());
}

function harp({ x, y, between, whole, line, bright }) {
	const [w, h, strings] = [whole(16, 34), whole(18, 38), whole(4, 9)];
	const [left, top, lean] = [x - w / 2, y - h / 2, between(-0.4, 0.4)];
	const spot = (u, v) => [left + u * w, top + v * h + lean * u * w];
	const wide = whole(3, 6);
	line((t) => spot(t, 0), wide, bright);
	line((t) => spot(t, 1), wide, bright);
	line((t) => spot(0, t), wide, bright);
	line((t) => spot(1, t), wide, bright);
	for (let n = 1; n < strings; n++) line((t) => spot(n / strings, t), 1);
}

/** Its string is a pixel wide, often brown and broken by black ones. */
function bow({ side, between, chance, whole, line, put, black, bright }) {
	const [long, turn, deep] = [between(34, 62), between(0.6, 1), between(5, 15)];
	const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
	const spot = (t, out) => {
		const along = long * (t - 0.5);
		return [side / 2 - 4 + along * cos + out * sin, side / 2 - 4 + along * sin - out * cos];
	};
	const wood = chance(0.8) ? bright : black;
	line((t) => spot(t, deep * Math.sin(Math.PI * t) ** 0.65), whole(2, 5), wood);
	const brown = [whole(50, 170), whole(35, 130), whole(20, 110)];
	const broken = chance(0.6) ? between(0.1, 0.6) : 0;
	for (let n = 0; n <= 2 * long; n++)
		put(...spot(n / long / 2, 0), chance(broken) ? black() : brown);
}

/** A black handle with a head. */
function mace({ side, between, chance, whole, line, ball }) {
	const [long, turn] = [between(30, 60), between(0.5, 1.1) * (chance(0.5) ? -1 : 1)];
	const [a, b] = [-1, 1].map((end) => [
		side / 2 - 4 + (end / 2) * long * Math.cos(turn),
		side / 2 - 4 + (end / 2) * long * Math.sin(turn),
	]);
	line(straight(a, b), whole(2, 6));
	ball(...b, whole(3, 8), whole(3, 8));
	if (chance(0.5)) ball(...a, 2, 2);
}

/** A dark round frame with something bright in it, an eye or a mirror, or with nothing, a ring. */
function darkFrame({ x, y, next, whole, ball, hole, black }) {
	const [a, b, rim] = [whole(8, 22), whole(8, 22), whole(2, 6)];
	const [metal, inner] = [black().map((c) => c + whole(0, 50)), next()];
	ball(x, y, a, b, metal);
	if (inner < 0.7) ball(x, y, a - rim, b - rim);
	else hole(x, y, a - rim, b - rim);
	if (inner < 0.35) ball(x, y, whole(2, 5), whole(2, 5), black());
}

function coilOfRope({ x, y, between, put, black, bright }) {
	const [turns, far, flat] = [between(2, 4.5), between(14, 25), between(0.6, 1)];
	for (let n = 0; n <= 900; n++) {
		const [turn, out] = [(n / 900) * turns * 2 * Math.PI, far * (0.3 + 0.7 * (n / 900))];
		const [px, py] = [x + out * Math.cos(turn), y + out * flat * Math.sin(turn)];
		put(px, py + 1, black());
		put(px, py, bright(px, py));
	}
}

function smallPieces({ x, y, between, chance, whole, ball, black, color }) {
	const [count, most, own] = [whole(3, 14), whole(2, 7), chance(0.4) ? black() : color];
	for (let n = 0; n < count; n++)
		ball(
			x + between(-18, 22),
			y + between(-18, 22),
			whole(1, most),
			whole(1, most),
			own.map((c) => c * between(0.6, 1.2)),
		);
}

/** A handle, chains, and what hangs on them. */
function flail({ x, y, between, chance, whole, line, ball, black, bright, color }) {
	const top = [x + between(-6, 6), y - 18];
	const end = [x + between(14, 28), y + between(6, 26)];
	line(straight(top, end), whole(2, 5), chance(0.5) ? black : bright);
	for (let n = whole(1, 3); n > 0; n--) {
		const low = [top[0] - between(2, 16), top[1] + between(14, 30)];
		line(straight(top, low), 1, chance(0.5) ? black : bright, whole(4, 9));
		ball(...low, whole(2, 5), whole(3, 7), chance(0.5) ? color : black());
	}
}

/** Dark, with folds, open at the front or not. */
function cloak({ x, y, between, chance, whole, put, black, color }) {
	const [w, h, flare] = [whole(16, 28), whole(28, 46), between(1.2, 2)];
	const [folds, phase] = [between(2, 6), between(0, 6)];
	const gap = chance(0.6) ? between(2, 8) : 0;
	const cloth = chance(0.6) ? black() : color.map((c) => c * 0.4);
	const glint = whole(10, 60);
	for (let v = 0; v < h; v++) {
		const half = (w / 2) * (1 + ((flare - 1) * v) / h);
		for (let u = -half; u <= half; u++) {
			if (gap && v > h / 4 && Math.abs(u) < (gap * v) / h) continue;
			const fold = Math.max(0, Math.sin((u / half) * folds + phase + v / 30)) ** 6;
			const hem = half - Math.abs(u) < 1 || v < 1 || v > h - 2 ? 0.7 : 0;
			const light = Math.max(fold, hem) * glint + between(0, 6);
			put(
				x + u,
				y - h / 2 + v,
				cloth.map((c) => c + light),
			);
		}
	}
}

/** One gem: oval, square, or with five to nine corners, each facet of one shade. */
function gem({ x, y, between, chance, whole, put, color, anyColor }) {
	const corners = [4, 5, 6, 7, 8, 9, 24][whole(0, 6)];
	const [a, b, turn] = [between(5, 17), between(5, 20), between(0, Math.PI)];
	const [px, py] = [x + between(-8, 8), y + between(-8, 8)];
	const [cos, sin, step] = [Math.cos(turn), Math.sin(turn), (2 * Math.PI) / corners];
	const table = chance(0.85) ? between(0.35, 0.7) : 0;
	const facets = Array.from({ length: corners + 1 }, () => between(0.25, 1.15));
	const own = chance(0.5) ? color : anyColor();
	const reach = Math.ceil(Math.max(a, b));
	for (let v = -reach; v <= reach; v++)
		for (let u = -reach; u <= reach; u++) {
			const [left, up] = [(u * cos + v * sin) / a, (v * cos - u * sin) / b];
			const angle = Math.atan2(up, left) + Math.PI;
			const facet = Math.floor(angle / step) % corners;
			// how far out, 1 at the straight sides
			const far = (Math.hypot(left, up) * Math.cos((angle % step) - step / 2)) / Math.cos(step / 2);
			if (far > 1) continue;
			const light = facets[far < table ? corners : facet] + (far > 0.9 ? 0.15 : 0);
			put(
				px + u,
				py + v,
				own.map((c) => c * light),
			);
		}
}
function gems(pen) {
	for (let n = pen.whole(1, 3); n > 0; n--) gem(pen);
}

/** One that branches. */
function twig({ x, y, between, chance, whole, line, black, bright }) {
	const shade = chance(0.5) ? black : bright;
	const grow = (from, turn, long, thick) => {
		const to = [from[0] + long * Math.cos(turn), from[1] + long * Math.sin(turn)];
		line(straight(from, to), thick, shade);
		if (long < 7) return; // each is at most .75 of the one before, so it ends
		for (let n = whole(1, 2); n > 0; n--)
			grow(to, turn + between(-0.9, 0.9), long * between(0.5, 0.75), Math.max(1, thick - 1));
	};
	grow([x - 16, y + 18], between(-1.3, -0.4), between(14, 22), whole(1, 4));
}

/** A new kind goes to the end; the drawn pictures of the test change then, so their marks start anew. */
const KINDS = [
	cord,
	chain,
	spider,
	harp,
	bow,
	mace,
	darkFrame,
	coilOfRope,
	smallPieces,
	flail,
	cloak,
	gems,
	twig,
];

/** Draws one on `rgba`, an empty picture of `side` pixels. */
export function drawThing(rgba, side, random) {
	const pen = createPen(rgba, side, random);
	KINDS[random.whole(0, KINDS.length - 1)](pen);
}
