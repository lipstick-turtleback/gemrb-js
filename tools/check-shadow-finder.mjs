/**
 * How good is a trained shadow finder (train-shadow-finder.mjs)? It runs the code of the game, apps/game/shadow-network.js.
 *
 *   npm run shadows:check -- [--finder FILE.bin] [--count 600] [--out DIR]
 *
 * Without `--finder` it is the network in training (_shadow_training_/), beside the one of the game.
 *
 * First on made-up examples (shadow-examples.mjs), where the answer is known for every pixel, from items the network never learned
 * from. "left" is the share of the shadow still there, "lost" the share of the thing taken away with it, "clean" the share of pictures
 * without a wrong pixel in a hundred. "drawn" are cords, bows, cloaks and more drawn by the script, "to the left" are shadows
 * that fall there; neither counts in "all". The rules of apps/game/icon-shadow.js do the same examples, for comparison.
 * Then on real icons, which have no answer: `hard.png` shows difficult ones as they are, by the rules, by the network. `spells.png` shows the
 * pictures of spells and the signs on empty slots it finds a shadow on: scrolls have one, stones do not. Look at both.
 */
// SPDX-License-Identifier: GPL-2.0-or-later
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { findShadow } from "../apps/game/icon-shadow.js";
import { openHarness, parseArgs } from "./chu-harness.mjs";
import { answersOf } from "./finder-threads.mjs";
import { slotSigns, spellIcons } from "./icon-shadow-sheet.mjs";
import { createExamples, readIcons, SIDE, sheetOf, TRAINING } from "./shadow-examples.mjs";

const IN_GAME = "apps/game/networks/shadow-finder.bin";
const APART = { drawn: ["drawn"], left: ["to the left"] };
/** Black things, thin things, and a few easy ones that must not get worse. */
export const HARD =
	"OHRICLK3,OHRICLK4,ICLCK11,IHALB06,IBLUN23,IBDBLN16,ISCALEB,ISLNG01,IMISC3E,IHAMM10,IHELM14,IKEY21,IMISC4R,OHRIBLT2,FAMIMP,IDDUST01,IDPLAT01,IBOW01,ISHLD01,OHNIROB3,OHHICLK,OHNIAML1,IBELTTY,ICLCK31,IBOW19B,IMISC8G,ISW1H01,IPOTN08,ISTAF19,ICLCK28,ICLCK17,IBELTSH,IXBOW08,IHARM,IGEM01,IAMUL01".split(
		",",
	);
/** Each as it is, without what the rules take, and without what the network takes. @param maskOf `(icon) => mask` of the network */
export function hardOnes(pictures, maskOf) {
	const shown = HARD.flatMap((ref) => pictures.find(({ name }) => name === `${ref}#0`) ?? []);
	return sheetOf(
		shown.map(({ mask, ...icon }) => ({ ...icon, masks: [null, mask, maskOf(icon)] })),
		5,
	);
}

/** How dark the thing is that casts the shadow. */
function kindOf(rgba, label) {
	let [sum, count] = [0, 0];
	for (let i = 0; i < label.length; i++)
		if (rgba[i * 4 + 3] && !label[i]) {
			sum += rgba[i * 4] + rgba[i * 4 + 1] + rgba[i * 4 + 2];
			count++;
		}
	const light = sum / count / 3;
	if (!label.includes(1)) return "without a shadow";
	return light < 25 ? "nearly black" : light < 60 ? "dark" : "bright";
}

/** Counts for one kind of example. */
function tally() {
	const all = { examples: 0, clean: 0, shadow: 0, left: 0, thing: 0, lost: 0 };
	return {
		add(rgba, label, mask) {
			let [wrong, there] = [0, 0];
			for (let i = 0; i < label.length; i++) {
				if (!rgba[i * 4 + 3]) continue;
				there++;
				const marked = mask?.[i] ? 1 : 0;
				if (marked !== label[i]) wrong++;
				all[label[i] ? "shadow" : "thing"]++;
				if (label[i] && !marked) all.left++;
				if (!label[i] && marked) all.lost++;
			}
			all.examples++;
			if (wrong <= there / 100) all.clean++;
		},
		row() {
			const share = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : "-");
			return {
				examples: all.examples,
				left: share(all.left, all.shadow),
				lost: share(all.lost, all.thing),
				clean: share(all.clean, all.examples),
			};
		},
	};
}

async function main() {
	const args = parseArgs(process.argv.slice(2), {
		count: "600",
		out: `${TRAINING}/check`,
	});
	const trained = `${TRAINING}/shadow-finder.bin`;
	const path = args.finder ?? (existsSync(trained) ? trained : IN_GAME);
	console.log(`network: ${path}${path === IN_GAME ? ", as in the game" : `; game: ${IN_GAME}`}`);
	const networks = path === IN_GAME ? { network: path } : { network: path, game: IN_GAME };
	const { engine } = await openHarness();
	const pictures = readIcons(engine);
	const { kept, example } = createExamples(pictures, SIDE);
	const rows = new Map();
	const start = performance.now();
	const count = Number(args.count);
	// the last two apart, so that the other marks stay comparable
	const asked = [
		...Array(count).fill("painted"),
		...Array(count / 4).fill("drawn"),
		...Array(count / 4).fill("left"),
	];
	const examples = asked.map((only, number) => ({
		only,
		...example(kept, number, only),
		w: SIDE,
		h: SIDE,
	}));
	const answers = await answersOf(Object.values(networks), examples);
	for (const [number, { only, rgba, label }] of examples.entries()) {
		const masks = Object.fromEntries(
			Object.keys(networks).map((way, n) => [way, answers[number][n]]),
		);
		masks.rules = findShadow(rgba, SIDE, SIDE);
		for (const [way, mask] of Object.entries(masks)) {
			for (const kind of APART[only] ?? ["all", kindOf(rgba, label)]) {
				const key = `${kind}, ${way}`;
				if (!rows.has(key)) rows.set(key, tally());
				rows.get(key).add(rgba, label, mask);
			}
		}
	}
	console.table(
		Object.fromEntries(
			[...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, one]) => [key, one.row()]),
		),
	);
	console.log(
		`${args.count} examples from ${kept.length} icons it never learned from, ${Math.round((performance.now() - start) / 1000)} s`,
	);
	await mkdir(args.out, { recursive: true });
	const sheet = resolve(args.out, "hard.png");
	const hard = pictures.filter(({ name }) => HARD.includes(name.split("#")[0]));
	const marks = new Map((await answersOf([path], hard)).map(([mask], n) => [hard[n].name, mask]));
	await writeFile(
		sheet,
		hardOnes(hard, ({ name }) => marks.get(name)),
	);
	console.log(`the hard real ones: ${sheet}`);
	const spells = [...readIcons(engine, slotSigns), ...readIcons(engine, spellIcons)];
	const found = await answersOf([path], spells);
	const taken = spells
		.map(({ mask, ...icon }, n) => ({ ...icon, masks: [null, mask, found[n][0]] }))
		.filter(({ masks: [, , mask] }) => mask?.reduce((a, b) => a + b) >= 20);
	const others = resolve(args.out, "spells.png");
	await writeFile(others, sheetOf(taken, 5));
	console.log(
		`it finds a shadow on ${taken.length} of ${spells.length} pictures of spells and signs: ${others}`,
	);
	process.exit(0);
}
if (import.meta.main) await main();
