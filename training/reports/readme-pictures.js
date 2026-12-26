/**
 * The two pictures of the README. Both show only things that the script draws, so no game art is in them.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { findShadow } from "@gemrb-js/shadow-finder";
import { createExamples, SIDE } from "../examples/make-example.js";
import { IN_GAME } from "../settings.js";
import { pixelImage, writePages } from "./labeled-pictures.js";
import { runNetworks } from "./run-networks.js";

/** Chosen since the difference is easy to see: the example, its name, and what the rules do to it. */
const COMPARED = [
	["drawn", 268, "Cloak", "a hole is torn into it"],
	["openwork", 146, "Harp", "its strings are cut off"],
	["threads", 206, "Necklace", "the shadow stays"],
	["drawn", 30, "Mace", "the shadow stays"],
];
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

/** The `size` pixels around the middle, each drawn `zoom` times as large, without those that `mask` marks. */
function show(one, mask, size, zoom) {
	const [left, top] = middleOf(one).map((at) => at - size / 2);
	return pixelImage(size, size * zoom, (px, py) => {
		const [x, y] = [left + px, top + py];
		const i = y * SIDE + x;
		const isThere = x >= 0 && y >= 0 && x < SIDE && y < SIDE && one.rgba[i * 4 + 3] >= 128;
		return isThere && !mask?.[i] ? one.rgba.subarray(i * 4, i * 4 + 3) : null;
	});
}

async function comparison(example) {
	const things = COMPARED.map(([kind, number, name, wrong]) => ({
		...example([], number, kind),
		w: SIDE,
		h: SIDE,
		name,
		wrong,
	}));
	const answers = await runNetworks([IN_GAME], things);
	const row = (title, text, cell) =>
		`<div><b>${title}</b><br><small>${text}</small></div>${things.map(cell).join("")}`;
	const cell =
		(mask, note = () => "") =>
		(one, n) =>
			`<figure>${show(one, mask(one, n), 64, 3)}${note(one)}</figure>`;
	return `<div style="display: inline-grid; gap: 8px; align-items: center; grid-template-columns: 170px repeat(4, auto)">
		<span></span>${things.map(({ name }) => `<b class="top">${name}</b>`).join("")}
		${row(
			"The icon",
			"with the shadow that is painted into it",
			cell(() => null),
		)}
		${row(
			"By rules",
			"the shadow taken away by code",
			cell(
				({ rgba }) => findShadow(rgba, SIDE, SIDE),
				({ wrong }) => `<span class="bad">✗ ${wrong}</span>`,
			),
		)}
		${row(
			"By the network",
			"the shadow taken away by what this project trains",
			cell(
				(_, n) => answers[n][0].mask,
				() => '<span class="good">✓ whole, and no shadow</span>',
			),
		)}
	</div>`;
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

/** @param {string} folder @returns {Promise<string[]>} the files */
export async function drawReadmePictures(folder) {
	const { example } = createExamples([]);
	return writePages(folder, {
		"rules-and-network": await comparison(example),
		"drawn-examples": drawnThings(example),
	});
}
