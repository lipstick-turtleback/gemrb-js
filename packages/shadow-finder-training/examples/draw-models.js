/**
 * Things made as small models (model-pen.js), each one different: its parts, its size, how it is turned and what it is made of. Lyres,
 * crystals, beads, flames, robes and tiles are here because the network was wrong on such icons of the games.
 *
 * Each kind draws its thing with numbers that it asks for: `vary(9)` is about nine, `count(7, 4, 10)` a whole number, `pick(a, b)` one of
 * them. Without chance they are 9, 7 and a: so the README's first picture shows the same things, always alike (`drawModel`).
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { createModelPen, curve, oval, turned } from "./model-pen.js";

const material = (shine, grain, ...colors) => ({ shine, grain, colors });
/** Five colors, from the dark side to the light one; how much it shines; how uneven it is. */
const GOLD = material(
	0.6,
	0.05,
	[42, 22, 4],
	[122, 74, 12],
	[201, 141, 30],
	[243, 207, 90],
	[255, 246, 192],
);
const STEEL = material(
	0.55,
	0.04,
	[20, 22, 28],
	[71, 77, 90],
	[139, 147, 161],
	[201, 208, 217],
	[255, 255, 255],
);
const IRON = material(
	0.5,
	0.06,
	[7, 8, 10],
	[29, 32, 38],
	[61, 66, 76],
	[115, 122, 135],
	[195, 202, 214],
);
const WOOD = material(
	0.15,
	0.14,
	[28, 13, 5],
	[74, 38, 14],
	[128, 72, 29],
	[182, 118, 54],
	[219, 167, 100],
);
const EBONY = material(
	0.3,
	0.05,
	[5, 4, 4],
	[15, 11, 10],
	[33, 25, 23],
	[64, 51, 46],
	[125, 106, 96],
);
const LEATHER = material(
	0.2,
	0.1,
	[6, 4, 4],
	[21, 14, 11],
	[43, 29, 22],
	[75, 53, 39],
	[128, 96, 74],
);
const VELVET = material(0, 0.07, [5, 3, 8], [13, 8, 21], [27, 18, 43], [53, 37, 80], [93, 70, 136]);
const SCARLET = material(
	0,
	0.08,
	[20, 3, 5],
	[58, 8, 14],
	[102, 18, 26],
	[150, 38, 44],
	[196, 84, 80],
);
const RUBY = material(
	0.9,
	0.02,
	[43, 2, 7],
	[124, 7, 19],
	[200, 26, 40],
	[255, 92, 88],
	[255, 227, 216],
);
const JADE = material(
	0.8,
	0.03,
	[4, 24, 15],
	[12, 74, 44],
	[31, 138, 80],
	[95, 207, 134],
	[220, 255, 226],
);
const SAPPHIRE = material(
	0.7,
	0.06,
	[8, 6, 44],
	[26, 22, 104],
	[48, 52, 170],
	[84, 120, 226],
	[190, 220, 255],
);
const GUT = material(
	0,
	0.05,
	[58, 47, 32],
	[109, 90, 60],
	[161, 138, 96],
	[205, 185, 140],
	[239, 226, 189],
);
const FIRE = material(
	0,
	0.08,
	[92, 36, 4],
	[168, 84, 8],
	[212, 132, 16],
	[238, 186, 60],
	[255, 250, 226],
);

const GLOW = material(
	0,
	0.05,
	[168, 74, 6],
	[226, 128, 30],
	[250, 196, 110],
	[255, 236, 196],
	[255, 255, 246],
);

/** Any color as a material. */
const colored = (color, shine) =>
	material(
		shine,
		0.06,
		...[0.12, 0.42, 0.78, 1.05, 1.2].map((light, n) =>
			color.map((c) => c * light + [0, 0, 4, 20, 70][n]),
		),
	);

function cloak({ rod, ball, surface, vary, pick, dye }) {
	const [cloth, clasp, flare, folds] = [dye(VELVET), dye(GOLD), vary(13), vary(12)];
	const [open, long, deep] = [pick(0.17, 0, 0.35), vary(48, 0.15), vary(1.6, 0.5)];
	const top = 32 - long / 2;
	const height = (x, y) => {
		const v = (y - top) / long;
		if (v < 0 || v > 1) return null;
		const u = (x - 31) / (9 + flare * v ** 0.8);
		const hem = 0.965 + 0.035 * Math.cos(u * 9);
		const isOpen = v > 0.16 && Math.abs(u + 0.04) < open * (v - 0.16);
		if (Math.abs(u) > 1 || v > hem || isOpen) return null;
		return Math.cos(u * folds + 1.5 * v) * (0.5 + deep * v) + 7 * Math.sqrt(1 - u * u);
	};
	surface([8, top, 54, top + long], height, cloth);
	rod(
		curve((t) => [22 + 18 * t, top + 1.5 + 3.5 * Math.sin(Math.PI * t)]),
		2.6,
		cloth,
	);
	rod(
		[
			[27, top + 6],
			[35, top + 6],
		],
		0.9,
		clasp,
	);
	for (const x of [27, 35]) ball(x, top + 6, 2.3, 2.3, clasp);
}

/** A long coat with sleeves: large, dark and of one color, with its shadow along the whole side. */
function robe({ rod, surface, vary, pick, dye }) {
	const [cloth, trim, folds, long] = [dye(SCARLET), dye(GOLD), vary(9), vary(50, 0.12)];
	const [flare, top] = [vary(6), 32 - long / 2];
	for (const way of [-1, 1]) {
		const wrist = [31 + way * vary(17, 0.15), top + vary(24)];
		rod(
			[[31 + way * 7, top + 4], [31 + way * 12, top + 10], wrist],
			(t) => vary(4, 0) + 1.2 * t,
			cloth,
		);
	}
	const height = (x, y) => {
		const v = (y - top) / long;
		const u = (x - 31) / (10 + flare * v);
		if (v < 0 || v > 1 || Math.abs(u) > 1) return null;
		return Math.cos(u * folds) * (0.3 + 0.8 * v) + 7 * Math.sqrt(1 - u * u);
	};
	surface([12, top, 50, top + long], height, cloth);
	if (pick(true, false))
		rod(
			[
				[31, top + 1],
				[31, top + long - 1],
			],
			vary(0.9),
			trim,
		);
	if (pick(true, false))
		rod(
			[
				[21, top + 21],
				[41, top + 21],
			],
			vary(1.5),
			trim,
		);
}

function halberd({ rod, plate, vary, pick, dye }) {
	const [steel, pole, fitting] = [dye(STEEL), dye(EBONY), dye(IRON)];
	const [thick, far, long] = [vary(1.9), vary(16.5, 0.2), vary(36, 0.15)];
	const aslant = (points) => turned(45, points);
	rod(
		aslant([
			[0, 34],
			[0, -14],
		]),
		thick,
		pole,
	);
	if (pick(true, false))
		plate(
			aslant([
				[2, -16],
				[6, -17],
				[13, -13],
				[6, -11],
				[2, -11],
			]),
			9,
			steel,
		);
	const axe = [
		[0, -17],
		[-5, -18],
		[-far + 3.5, -25],
		[-far, -15],
		[-far + 3.5, -5],
		[-5, -11],
		[0, -12],
	];
	plate(aslant(axe), vary(3.5), steel);
	if (pick(true, false))
		plate(
			aslant([
				[-2.6, -18],
				[0, -long],
				[2.6, -18],
			]),
			9,
			steel,
			1.2,
		);
	rod(
		aslant([
			[0, -9],
			[0, -19],
		]),
		thick + 0.7,
		fitting,
	);
	rod(
		aslant([
			[0, 32],
			[0, 35],
		]),
		thick + 0.4,
		fitting,
	);
}

/** A blade with a grip and a guard; a long one is a sword. */
function dagger({ rod, ball, plate, vary, pick, dye }) {
	const [steel, grip, guard, stone] = [dye(STEEL), dye(EBONY), dye(GOLD), dye(RUBY)];
	const [half, end, wide, bend] = [vary(4, 0.35), vary(34, 0.15), vary(22, 0.3), pick(5, 0, -5, 9)];
	const aslant = (points) => turned(45, points);
	plate(
		aslant([
			[-half, -8],
			[0.6 - half, end - 10],
			[0, end],
			[half - 0.6, end - 10],
			[half, -8],
		]),
		9,
		steel,
		1.1,
	);
	rod(
		aslant([
			[0, -9],
			[0, -25],
		]),
		vary(2.3),
		grip,
	);
	rod(aslant(curve((t) => [wide * (t - 0.5), -9 + bend * (2 * t - 1) ** 2])), vary(2), guard);
	const [[x, y]] = aslant([[0, -28]]);
	ball(x, y, vary(3.6), vary(3.6), stone);
}

function harp({ rod, ball, vary, pick, count, dye }) {
	const [gold, wood, gut] = [dye(GOLD), dye(WOOD), dye(GUT)];
	const [high, many] = [vary(5), count(7, 4, 12)];
	const neck = (t) => [13 + 33 * t, 12 - high * Math.sin(Math.PI * t * 1.15) + 5 * t];
	for (let n = 1; n <= many; n++) {
		const t = n / (many + 1);
		const [x, y] = neck(t);
		rod(
			[
				[x, y + 1],
				[20 + 20 * t, 52 - 30.5 * t],
			],
			0.62,
			gut,
		);
	}
	const thick = vary(3.6);
	rod(
		[
			[20, 53],
			[46, 17],
		],
		(t) => thick - 1.4 * t,
		wood,
	);
	rod(
		[
			[13, 13],
			[20, 53],
		],
		vary(2),
		gold,
	);
	rod(curve(neck), (t) => 2.3 + 0.7 * Math.sin(Math.PI * t), gold);
	if (!pick(true, false)) return;
	ball(46, 16.5, 3.4, 3.4, gold);
	ball(13, 12, 3, 3, gold);
	ball(20, 53, 4, 3.4, gold);
}

/** A round box with two arms, a bar and strings close to each other; between them lies the shadow, a pixel wide. */
function lyre({ rod, ball, vary, pick, count, dye }) {
	const [frame, box, gut, bar] = [dye(GOLD), dye(WOOD), dye(pick(STEEL, GUT, IRON)), dye(GOLD)];
	const [wide, belly, many, top] = [vary(10), vary(5, 0.6), count(7, 4, 10), vary(9)];
	const arm = (way) => (t) => [32 + way * (wide + belly * Math.sin(Math.PI * t)), top + 32 * t];
	for (let n = 1; n < many; n++) {
		const across = wide * ((2 * n) / many - 1);
		rod(
			[
				[32 + across, top + 2],
				[32 + across * vary(0.7, 0.2), 45],
			],
			0.6,
			gut,
		);
	}
	for (const way of [-1, 1]) rod(curve(arm(way)), vary(2, 0.35), frame);
	rod(
		[
			[30 - wide, top + 1],
			[34 + wide, top + 1],
		],
		vary(1.6),
		bar,
	);
	ball(32, 47, wide + vary(4), vary(9), box);
	if (pick(true, false)) ball(32, 46, wide * 0.6, vary(4), frame);
	if (pick(false, true)) for (const way of [-1, 1]) ball(...arm(way)(0), 2.6, 2.6, frame);
}

/** Beads around a loop, that get larger to where the stone hangs, with or without the thread between them. */
function necklace({ rod, ball, vary, pick, count, dye }) {
	const [bead, other, rim, stone] = [dye(GOLD), dye(RUBY), dye(GOLD), dye(RUBY)];
	const [a, b, many, every] = [vary(17), vary(17), count(22, 12, 30), pick(0, 2, 3, 5)];
	const [small, more] = [vary(1.7, 0.35), vary(0.9, 0.9)];
	const [turnOf, cy] = [(n) => ((n + 0.5) / many) * 2 * Math.PI + Math.PI / 2, vary(24, 0.1)];
	if (pick(false, true)) rod(oval(32, cy, a, b), 0.7, dye(IRON));
	for (let n = 0; n < many; n++) {
		const turn = turnOf(n);
		const size = small + more * Math.max(0, Math.sin(turn));
		const own = every && n % every === 0 ? other : bead;
		ball(32 + a * Math.cos(turn), cy + b * Math.sin(turn), size, size, own);
	}
	const [w, h] = [vary(6.6, 0.4), vary(7.6, 0.4)];
	ball(32, cy + b + h, w, h, rim);
	ball(32, cy + b + h, w * 0.67, h * 0.7, stone);
}

/** Pointed columns that spread from one foot, the middle one in front; each has a side to the light and one from it. */
function crystals({ plate, vary, count, dye }) {
	const own = dye(SAPPHIRE);
	const [foot, many, spread] = [vary(51, 0.05), count(5, 1, 7), vary(13, 0.5)];
	const middle = (many - 1) / 2;
	const order = Array.from({ length: many }, (_, n) => n - middle).sort(
		(m, n) => Math.abs(n) - Math.abs(m),
	);
	for (const at of order) {
		const [low, wide] = [32 + at * vary(5.5, 0.2), vary(5.2)];
		const high = vary(at === 0 ? 40 : 34 - 6 * Math.abs(at) + 4 * Math.sign(at), 0.2);
		const [x, top, ridge] = [low + (at * spread) / 2, foot - high, vary(1.2, 1)];
		const [left, right] = [top + vary(8), top + vary(6)];
		const [peak, base] = [
			[x + ridge, top],
			[low + ridge, foot + 2],
		];
		plate([[low - wide, foot], [x - wide, left], peak, base], vary(4), own, vary(0.4));
		plate([base, peak, [x + wide, right], [low + wide, foot]], vary(4), own, vary(1.5));
	}
}

/** Tongues of fire that do not touch, pale below, some around an opening. */
function flames({ rod, ball, hole, vary, pick, count, dye }) {
	const [fire, glow] = [dye(FIRE), dye(GLOW)];
	const many = count(7, 3, 9);
	for (let n = 0; n < many; n++) {
		const [isLow, place] = [n > 2, n > 2 ? (n - 3) / Math.max(1, many - 4) : n / 2];
		const x = isLow ? 13 + 38 * place : 15 + 34 * place + vary(1, 2);
		const y = isLow ? 56 - 5 * (2 * place - 1) ** 2 : 38 + 6 * Math.sin(Math.PI * place);
		const [high, sway] = [vary(isLow ? 9 : 27, 0.2), vary(3.4, 0.8) * (n % 2 ? 1 : -1)];
		const wide = vary(isLow ? 2.4 : 5.5, 0.2);
		const at = (t) => [x + sway * Math.sin(Math.PI * 1.7 * t) * t, y - high * t];
		rod(curve(at), (t) => wide * (1 - t) ** 0.7, fire);
		ball(x, y, wide, wide * 1.2, glow);
		if (!isLow && pick(true, false)) hole(x, y, wide * 0.5, wide * 0.6);
	}
}

function flail({ rod, ball, plate, vary, pick, count, dye }) {
	const [iron, spike, pole, cap] = [dye(IRON), dye(STEEL), dye(EBONY), dye(GOLD)];
	const [cx, cy, size] = [vary(16, 0.15), vary(41, 0.08), vary(8)];
	const [links, spikes] = [count(7, 4, 9), pick(10, 0, 7, 13)];
	for (let n = 0; n < links; n++) {
		const t = (n + 0.5) / links;
		rod(oval(24 + (cx - 24) * t, 10 + (cy - size - 10) * t, n % 2 ? 1.2 : 2.1, 2.3), 0.75, iron);
	}
	for (let n = 0; n < spikes; n++) {
		const turn = (n / spikes) * 2 * Math.PI + 0.2;
		const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
		const at = (far, way) => [cx + cos * far - sin * 2 * way, cy + sin * far + cos * 2 * way];
		plate([at(size - 2, 1), at(size + 4.5, 0), at(size - 2, -1)], 4, spike);
	}
	ball(cx, cy, size, size, iron);
	const thick = vary(2.4);
	rod(
		[
			[25, 9],
			[52, 51],
		],
		thick,
		pole,
	);
	rod(
		[
			[25, 9],
			[28, 13.6],
		],
		thick + 0.6,
		cap,
	);
	rod(
		[
			[49, 46.4],
			[52, 51],
		],
		thick + 0.6,
		cap,
	);
}

function boots({ rod, ball, vary, pick, dye }) {
	const [leather, sole, buckle] = [dye(LEATHER), dye(EBONY), dye(GOLD)];
	const [far, high] = [vary(15, 0.2), vary(7, 0.9)];
	const [thick, toe, hasStrap] = [vary(7, 0.15), vary(20, 0.12), pick(true, false)];
	for (const [x, y] of [
		[8 + far, 15 - high],
		[8, 15],
	]) {
		rod(
			[
				[x + 2, y + 37],
				[x + toe + 3, y + 37],
			],
			1.6,
			sole,
		);
		rod(
			[
				[x + 6, y + 31],
				[x + 13, y + 32],
				[x + toe, y + 34],
			],
			(t) => 5.5 - 2.3 * t,
			leather,
		);
		const leg = curve((t) => [x + 7 - 1.5 * Math.sin(Math.PI * t), y + 8 + 21 * t]);
		rod(leg, (t) => thick - 1.4 * Math.sin(Math.PI * t), leather);
		ball(x + 7, y + 4, thick + 1, 3.6, leather);
		ball(x + 7, y + 3, thick - 0.7, 2, sole);
		if (!hasStrap) continue;
		rod(
			[
				[x + 1, y + 26],
				[x + 7, y + 27.5],
				[x + 13, y + 25],
			],
			1.3,
			sole,
		);
		ball(x + 9, y + 27, 2.3, 2.3, buckle);
	}
}

function lantern({ rod, ball, plate, vary, pick, count, dye }) {
	const [iron, light] = [dye(IRON), dye(JADE)];
	const [wide, belly, many, thick] = [vary(9), vary(0.45, 0.8), count(5, 3, 7), vary(0.95)];
	rod(oval(32, 10, vary(5), vary(5)), 1, iron);
	if (pick(true, true, false)) ball(32, 35, vary(4.6, 0.4), vary(7, 0.4), light);
	for (let n = 0; n < many; n++) {
		const u = wide * ((2 * n) / (many - 1) - 1);
		rod(
			curve((t) => [32 + u * (1 + belly * Math.sin(Math.PI * t)), 19 + 27 * t]),
			thick,
			iron,
		);
	}
	rod(
		[
			[32 - wide, 18],
			[32 + wide, 18],
		],
		2.3,
		iron,
	);
	plate(
		[
			[33 - wide, 17],
			[32, 10],
			[31 + wide, 17],
		],
		5,
		iron,
	);
	rod(
		[
			[30 - wide, 47],
			[34 + wide, 47],
		],
		2.6,
		iron,
	);
	if (pick(true, false)) rod(oval(32, 32, wide * (1 + belly), 2.6, 0, 0.5), 0.9, iron);
}

function keys({ rod, vary, count, dye }) {
	const metals = [STEEL, GOLD, IRON, GOLD].map(dye);
	const [ring, many, long] = [vary(11), count(3, 1, 4), vary(34, 0.15)];
	rod(oval(25, 17, ring, ring), vary(1.3), dye(IRON));
	for (let n = 0; n < many; n++) {
		const at = (points) => turned(vary(-52 + 34 * n, 0.1), points).map(([x, y]) => [x - 7, y - 12]);
		// one turn for all parts of a key
		const [shaft, bow, ...teeth] = ((all) => {
			const flat = at(all.flat());
			return all.map((points) => flat.splice(0, points.length));
		})([
			[
				[0, 6],
				[0, long],
			],
			oval(0, 3, 4.4, 4.4),
			[
				[0, long - 1.5],
				[6, long - 1.5],
			],
			[
				[0, long - 6.5],
				[5, long - 6.5],
			],
		]);
		rod(shaft, 1.5, metals[n]);
		for (const tooth of teeth) rod(tooth, 1.4, metals[n]);
		rod(bow, 1.5, metals[n]);
	}
}

function bow({ rod, vary, pick, dye }) {
	const [wood, string, grip, tip] = [dye(WOOD), dye(GUT), dye(LEATHER), dye(GOLD)];
	const [deep, half, thick, back] = [vary(22, 0.3), vary(30, 0.12), vary(1.6), pick(0, 0, 4)];
	const at = (t) => [
		half * (2 * t - 1),
		13 - deep * Math.sin(Math.PI * t) ** 0.75 + back * Math.sin(3 * Math.PI * t),
	];
	const arc = turned(45, curve(at, 28));
	rod([arc[0], arc.at(-1)], 0.62, string);
	rod(arc, (t) => 1.1 + thick * Math.sin(Math.PI * t), wood);
	rod(arc.slice(12, 17), thick + 1.4, grip);
	if (pick(true, false)) for (const end of [arc.slice(0, 3), arc.slice(-3)]) rod(end, 1.8, tip);
}

/** A flat square or a round plate with something raised on it: tiles, shields, medals. */
function tile({ rod, ball, plate, vary, pick, count, dye }) {
	const [own, rim, mark] = [dye(VELVET), dye(GOLD), dye(STEEL)];
	const [w, h, corners] = [vary(17), vary(17), pick(4, 4, 6, 8, 20)];
	const outline = Array.from({ length: corners }, (_, n) => {
		const turn = ((n + 0.5) / corners) * 2 * Math.PI;
		const far = corners === 4 ? Math.SQRT2 : 1.1;
		return [32 + w * far * Math.cos(turn), 32 + h * far * Math.sin(turn)];
	});
	plate(outline, vary(3, 0.6), own, vary(1));
	if (pick(true, false)) rod([...outline, outline[0]], vary(1.2), rim);
	const rays = count(8, 0, 10);
	for (let n = 0; n < rays; n++) {
		const [cos, sin] = [Math.cos((n / rays) * 2 * Math.PI), Math.sin((n / rays) * 2 * Math.PI)];
		rod(
			[
				[32 + 5 * cos, 32 + 5 * sin],
				[32 + 0.8 * w * cos, 32 + 0.8 * h * sin],
			],
			1,
			own,
		);
	}
	ball(32, 32, vary(4.5, 0.5), vary(5, 0.5), mark);
}

/** Open below or in front, and black inside: that black belongs to it. */
function helmet({ rod, ball, plate, vary, pick, dye }) {
	const [steel, inside, trim] = [dye(STEEL), dye(EBONY), dye(GOLD)];
	const [wide, high] = [vary(14), vary(17)];
	ball(32, 28, wide, high, steel);
	plate(
		[
			[32 - wide, 28],
			[32 + wide, 28],
			[30 + wide, 50],
			[34 - wide, 50],
		],
		6,
		steel,
	);
	const eye = vary(25, 0.08);
	plate(
		[
			[36 - wide, eye],
			[28 + wide, eye],
			[26 + wide, 50.5],
			[38 - wide, 50.5],
		],
		1,
		inside,
		0.2,
	);
	if (pick(true, false))
		plate(
			[
				[29.5, eye - 2],
				[34.5, eye - 2],
				[33.5, vary(42, 0.1)],
				[30.5, 42],
			],
			3,
			steel,
		);
	if (pick(true, false))
		rod(
			[
				[32, 28 - high],
				[32, eye],
			],
			vary(1.5),
			trim,
		);
	if (pick(false, true))
		for (const way of [-1, 1]) {
			const horn = curve((t) => [32 + way * (wide + 9 * Math.sin(1.6 * t)), 26 - 18 * t]);
			rod(horn, (t) => 3.6 - 2.8 * t, trim);
		}
}

function bottle({ rod, ball, vary, pick, dye }) {
	const [glass, cork, trim] = [dye(JADE), dye(WOOD), dye(GOLD)];
	const [a, b, neck] = [vary(12, 0.35), vary(13, 0.25), vary(3.4)];
	rod(
		[
			[32, 40 - b],
			[32, 14],
		],
		neck,
		glass,
	);
	ball(32, 40, a, b, glass);
	rod(
		[
			[32, 13],
			[32, 9],
		],
		neck - 0.4,
		cork,
	);
	if (pick(true, false))
		rod(
			[
				[32 - neck, 15],
				[32 + neck, 15],
			],
			1.4,
			trim,
		);
	if (pick(false, true)) rod(oval(32 + a, 32, 6, 8), 1, trim);
}

/** All kinds. A new one goes to the end; the pictures of the test change then, so their marks start anew. */
const KINDS = {
	cloak,
	robe,
	halberd,
	dagger,
	harp,
	lyre,
	necklace,
	crystals,
	flames,
	flail,
	boots,
	lantern,
	keys,
	bow,
	tile,
	helmet,
	bottle,
};
export const MODELS = Object.keys(KINDS);

/** A thing as it is without chance, for the README. */
export function drawModel(rgba, side, kind, { between }) {
	const pen = createModelPen(side, { fine: 4 });
	KINDS[kind]({
		...pen,
		vary: (one) => one,
		count: (one) => one,
		pick: (one) => one,
		dye: (one) => one,
	});
	pen.paint(rgba, between);
}

/** Draws any of them on `rgba`, an empty picture of `side` pixels: with other parts, of other stuff, turned, small or large. `only` is a kind, for one of that. */
export function drawAnyModel(rgba, side, random, only, training = false) {
	const { between, chance, whole } = random;
	const any = MODELS[whole(0, MODELS.length - 1)];
	const kind = only ?? any;
	const size = between(0.45, 1.1);
	const space = Math.max(0, side / 2 - 30 * size);
	const pen = createModelPen(side, {
		// most lie as an artist would lay them, some in any way
		turn: chance(0.5) ? between(-25, 25) : between(0, 360),
		size,
		stretch: between(0.88, 1.14),
		isMirrored: chance(0.5),
		at: [side / 2 + between(-space, space) - 3, side / 2 + between(-space, space) - 3],
		light: between(0.75, 1.15),
	});
	/** Keep the extreme dimming only for legacy measurements. */
	const dark = chance(0.4) ? (training ? between(0.6, 0.9) : between(0.12, 0.6)) : 1;
	const dye = (one) => {
		const isOther = chance(0.45);
		const strong = whole(0, 2);
		const color = [0, 1, 2].map((c) => (c === strong ? whole(110, 240) : whole(20, 200)));
		const { shine, grain, colors } = isOther ? colored(color, one.shine) : one;
		const own = dark * between(0.8, 1.15);
		return {
			shine,
			grain: grain * between(0.5, 2.5),
			colors: colors.map((c) => c.map((v) => v * own)),
		};
	};
	KINDS[kind]({
		...pen,
		vary: (one, by = 0.25) => one * (1 + between(-by, by)),
		count: (_, low, high) => whole(low, high),
		pick: (...all) => all[whole(0, all.length - 1)],
		dye,
	});
	pen.paint(rgba, between);
}
