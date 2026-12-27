/**
 * The pictures of the README and of the guide (docs/guide/). All show only things that scripts draw, so no game art is in them.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { findShadow, plausible } from "@gemrb-js/shadow-finder";
import { askFinder, marksOf } from "@gemrb-js/shadow-finder/network";
import { castShadow } from "../examples/cast-shadow.js";
import { drawAnyModel, drawModel, MODELS } from "../examples/draw-models.js";
import { drawOpenwork, OPENWORK } from "../examples/draw-openwork.js";
import { drawThing, THINGS } from "../examples/draw-thing.js";
import { drawThreads, THREADS } from "../examples/draw-threads.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { createRandom } from "../examples/random.js";
import { readNetwork } from "../learning/network-file.js";
import { IN_GAME } from "../settings.js";
import { BLUE, pixelImage, RED, writePages } from "./labeled-pictures.js";
import { mistakesOf } from "./measured-pages.js";
import { runNetworks } from "./run-networks.js";

/** The things of the comparison: on these the difference is easy to see. */
const COMPARED = ["cloak", "halberd", "harp", "lantern", "boots", "flail", "keys", "dagger"];
/** The shadow of all in the comparison: how far it falls, and its color. */
const SHADOW = { dx: 9, dy: 8, ink: [14, 8, 10] };
/** Well seen, and of different kinds. */
const DRAWN = [
	{
		kind: "drawn",
		title: "1. Thin, dark, in pieces, or cut like a gem",
		things: {
			1: "gems",
			5: "harp",
			23: "shield",
			31: "spider",
			30: "mace",
			60: "rope",
			46: "twig",
			25: "bow",
		},
	},
	{
		kind: "threads",
		title: "2. On a thread, or a thread itself",
		things: {
			3: "beads",
			24: "chain",
			22: "collar",
			6: "bag on cords",
			0: "bow",
			12: "laces",
			75: "wire",
			9: "whip",
		},
	},
	{
		kind: "openwork",
		title: "3. With openings and many edges",
		things: {
			45: "lyre",
			13: "web",
			2: "sticks",
			16: "shackles",
			23: "skeleton",
			12: "bones",
			17: "thorns",
			20: "cage",
		},
	},
];

/** The middle of a thing with its shadow, so that the thing stays at its place when the shadow is gone. */
function middleOf({ rgba }) {
	const [xs, ys] = [[], []];
	for (let i = 0; i < SIDE * SIDE; i++)
		if (rgba[i * 4 + 3]) {
			xs.push(i % SIDE);
			ys.push(Math.floor(i / SIDE));
		}
	return [xs, ys].map((all) => Math.round((Math.min(...all) + Math.max(...all)) / 2));
}

/**
 * The `size` pixels around the middle, each drawn `zoom` times as large, without those that `mask` marks. Mistakes, when given, are in color.
 */
function show(one, mask, size, zoom, wrong) {
	const [left, top] = middleOf(one).map((at) => at - size / 2);
	return pixelImage(size, size * zoom, (px, py) => {
		const [x, y] = [left + px, top + py];
		const i = y * SIDE + x;
		const isThere = x >= 0 && y >= 0 && x < SIDE && y < SIDE && one.rgba[i * 4 + 3] >= 128;
		if (isThere && wrong?.left[i]) return RED;
		if (isThere && wrong?.lost[i]) return BLUE;
		return isThere && !mask?.[i] ? one.rgba.subarray(i * 4, i * 4 + 3) : null;
	});
}

/** A model over its shadow, and 1 for each pixel of the shadow. */
function modelWithShadow(name, { dx, dy, ink }) {
	const random = createRandom();
	random.start(name.length);
	const [rgba, label] = [new Uint8Array(SIDE * SIDE * 4), new Uint8Array(SIDE * SIDE)];
	drawModel(rgba, SIDE, name, random);
	const thing = label.map((_, i) => (rgba[i * 4 + 3] ? 1 : 0));
	for (let i = 0; i < label.length; i++) {
		const [x, y] = [(i % SIDE) - dx, Math.floor(i / SIDE) - dy];
		if (thing[i] || x < 0 || y < 0 || !thing[y * SIDE + x]) continue;
		rgba.set([...ink, 255], i * 4);
		label[i] = 1;
	}
	return { rgba, label };
}

/** The things of the first picture, each with its shadow and with what the rules and the network take for it. */
export async function comparedThings() {
	const things = COMPARED.map((name) => {
		return { ...modelWithShadow(name, SHADOW), w: SIDE, h: SIDE, name };
	});
	const answers = await runNetworks([IN_GAME], things);
	return things.map((one, n) => {
		const judge = (mask) => {
			const { left, lost, count } = mistakesOf(one, mask);
			return { mask, left, lost, wrong: count.left + count.lost };
		};
		return {
			...one,
			rules: judge(findShadow(one.rgba, SIDE, SIDE)),
			network: judge(answers[n][0].mask),
		};
	});
}

const COMPARISON_STYLE = `<style>
	.compared { width: 880px; font-size: 15px; }
	.compared .legend { display: flex; gap: 20px; margin: 0 2px 12px; color: #59636e; }
	.compared i { display: inline-block; width: 12px; height: 12px; margin-right: 6px; border-radius: 3px; vertical-align: -1px; }
	.compared .cards { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
	.compared .card { padding: 10px 13px 9px; border: 1px solid #d1d9e0; border-radius: 10px; }
	.compared .card b { font-size: 18px; }
	.compared .tiles { display: flex; justify-content: space-between; margin-top: 6px; }
	.compared .step { width: 128px; } .compared .step div { margin-bottom: 3px; color: #59636e; font-size: 14px; }
	.compared .step span { display: block; margin-top: 4px; font-size: 13px; font-weight: 600; white-space: nowrap; }
</style>`;

/** For each thing a card: the icon, and what the rules and the network make of it, with their mistakes in color. */
function comparison(things) {
	const step = (title, picture, note = "") =>
		`<figure class="step"><div>${title}</div>${picture}<span>${note}</span></figure>`;
	const answer = (title, one, { mask, left, lost, wrong }, isGood) =>
		step(
			title,
			show(one, mask, 64, 2, { left, lost }),
			`<span class="${isGood ? "good" : "bad"}">${isGood ? "✓" : "✗"} ${wrong || "no"} wrong ${wrong === 1 ? "pixel" : "pixels"}</span>`,
		);
	const cards = things.map(
		(
			one,
		) => `<div class="card"><b>${one.name[0].toUpperCase()}${one.name.slice(1)}</b><div class="tiles">
			${step("The icon", show(one, null, 64, 2))}
			${answer("By rules", one, one.rules, false)}
			${answer("By the network", one, one.network, true)}
		</div></div>`,
	);
	return `${COMPARISON_STYLE}<div class="compared">
		<div class="legend"><span><i style="background: rgb(${RED})"></i>shadow that is left</span>
			<span><i style="background: rgb(${BLUE})"></i>part of the thing that is lost</span></div>
		<div class="cards">${cards.join("")}</div></div>`;
}

/** One thing on its whole way: how the example is made, and what becomes of it. */
async function steps() {
	const one = modelWithShadow("lantern", SHADOW);
	const answers = askFinder(await readNetwork(IN_GAME), one.rgba, SIDE, SIDE);
	const found = plausible(marksOf(answers), one.rgba, SIDE, SIDE);
	/** The same place on the picture, in colors of their own. */
	const painted = (colorAt) => {
		const rgba = one.rgba.slice();
		for (let i = 0; i < SIDE * SIDE; i++) if (rgba[i * 4 + 3]) rgba.set(colorAt(i), i * 4);
		return show({ rgba }, null, SIDE, 2);
	};
	const mix = (share) => RED.map((c) => Math.round(235 + share * (c - 235)));
	const { rgba, label } = one;
	const all = [
		["1. A thing", show(one, label, SIDE, 2)],
		["2. Its shape, moved and dark", show(one, null, SIDE, 2)],
		["3. The right answer", painted((i) => mix(label[i]))],
		["4. How sure the network is", painted((i) => mix(1 / (1 + Math.exp(-answers[i]))))],
		["5. After the check", painted((i) => mix(found?.[i] ?? 0))],
		["6. The thing, without it", show({ rgba }, found, SIDE, 2)],
	];
	const cells = all.map(
		([title, picture]) =>
			`<figure><div style="display: inline-block">${picture}</div><br><small>${title}</small></figure>`,
	);
	return `<div style="display: inline-grid; gap: 12px 40px; grid-template-columns: repeat(3, auto)">${cells.join("")}</div>`;
}

function drawnThings(example) {
	const pair =
		(kind) =>
		([number, name]) => {
			const one = example([], Number(number), kind);
			return `<figure><div class="pair">${show(one, null, 72, 2)}${show(one, one.label, 72, 2)}</div>${name}</figure>`;
		};
	const heads = '<small class="top">with shadow &nbsp;→&nbsp; the right answer</small>'.repeat(4);
	const groups = DRAWN.map(
		({ kind, title, things }) =>
			`<h2>${title}</h2>${heads}${Object.entries(things).map(pair(kind)).join("")}`,
	);
	return `<div style="display: inline-grid; gap: 8px 16px; align-items: center; grid-template-columns: repeat(4, auto)">${groups.join("")}</div>`;
}

/** Each script with the names of what it draws; `isLowerRight` as the training has it. */
const SCRIPTS = [
	["Small models with light on them", drawAnyModel, MODELS, false],
	["Thin, dark, in pieces, or cut like a gem", drawThing, THINGS, false],
	["On a thread, or a thread itself", drawThreads, THREADS, true],
	["With openings and many edges", drawOpenwork, OPENWORK, true],
];
/** How often each kind is on the page. */
const TIMES = 6;
const inWords = (name) => name.replace(/[A-Z]/g, (one) => ` ${one.toLowerCase()}`);

/** Every kind of thing that the scripts can draw, each a few times, as the training gets it. */
function allKinds() {
	const random = createRandom();
	const one = (draw, kind, isLowerRight, number) => {
		const rgba = new Uint8Array(SIDE * SIDE * 4);
		random.start(number);
		draw(rgba, SIDE, random, kind);
		castShadow(rgba, SIDE, { isDrawn: true, isLeft: false, isLowerRight, isTaught: true }, random);
		return show({ rgba }, null, SIDE, 1.5);
	};
	const groups = SCRIPTS.map(([title, draw, kinds, isLowerRight]) => {
		const rows = kinds.map((kind, row) => {
			const all = Array.from({ length: TIMES }, (_, n) =>
				one(draw, kind, isLowerRight, row * TIMES + n),
			);
			return `<figure><div class="pair">${all.join("")}</div>${inWords(kind)}</figure>`;
		});
		return `<h2>${title}</h2>${rows.join("")}`;
	});
	return `<div style="display: inline-grid; gap: 10px 22px; grid-template-columns: repeat(2, auto)">${groups.join("")}</div>`;
}

/** @param {string} folder @returns {Promise<string[]>} the file */
export const drawAllKinds = (folder) => writePages(folder, { "all-kinds": allKinds() });

/** @param {string} folder @returns {Promise<string[]>} the files */
export async function drawReadmePictures(folder) {
	const { example } = createExamples([]);
	return writePages(folder, {
		"rules-and-network": comparison(await comparedThings()),
		"drawn-examples": drawnThings(example),
		"all-kinds": allKinds(),
		steps: await steps(),
	});
}
