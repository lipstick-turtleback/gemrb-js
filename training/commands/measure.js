/** `npm run measure`: how good is the network? README.md says what the numbers and the pictures mean. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { resolve } from "node:path";
import { findShadow } from "@gemrb-js/shadow-finder";
import { withShadow } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { chooseHardIcons, chooseSpellsAndSigns } from "../reports/hard-icons.js";
import { createMarks, kindOf } from "../reports/marks.js";
import { writeSheet } from "../reports/picture-sheet.js";
import { runNetworks } from "../reports/run-networks.js";
import { filesOf, IN_GAME, networkToMeasure, readArguments, run, shown } from "../settings.js";

/** How many examples of each kind. Only the first count in "all", so that marks can be compared with older ones. */
const COUNTS = { recolored: 600, drawn: 150, left: 150, threads: 150, openwork: 150 };
/** What the others are called in the table. */
const GROUPS = {
	drawn: ["drawn"],
	left: ["to the left"],
	threads: ["threads"],
	openwork: ["openwork"],
};

/** Made-up examples from icons it never learned from: the right answer is known for every pixel. */
async function measureExamples(items, networks) {
	const { toTest, example } = createExamples(items);
	const kinds = Object.entries(COUNTS).flatMap(([kind, count]) => Array(count).fill(kind));
	const examples = kinds.map((kind, number) => ({
		...example(toTest, number, kind),
		kind,
		w: SIDE,
		h: SIDE,
	}));
	const answers = await runNetworks(Object.values(networks), examples);
	const table = new Map();
	const add = (name, one, mask) => {
		if (!table.has(name)) table.set(name, createMarks());
		table.get(name).add(one, mask);
	};
	for (const [n, one] of examples.entries()) {
		const found = Object.keys(networks).map((name, i) => [name, answers[n][i].mask]);
		found.push(["the rules", findShadow(one.rgba, SIDE, SIDE)]);
		const groups = GROUPS[one.kind] ?? ["all", kindOf(one)];
		for (const [name, mask] of found)
			for (const group of groups) add(`${group}, ${name}`, one, mask);
	}
	const rows = [...table].sort(([a], [b]) => (a < b ? -1 : 1));
	console.table(Object.fromEntries(rows.map(([name, marks]) => [name, marks.row()])));
}

/** Real icons have no known answer: one has to look, at those where a mistake is likely. */
async function drawRealIcons(items, others, network, folder) {
	const all = [...items, ...others].filter(({ w, h }) => w <= SIDE && h <= SIDE);
	const answers = await runNetworks([network], all);
	const answered = all.map((icon, n) => ({ ...icon, rules: icon.mask, ...answers[n][0] }));
	const isItem = new Set(items.map(({ name }) => name));
	const sheets = {
		"hard-icons": chooseHardIcons(answered.filter(({ name }) => isItem.has(name))),
		"spells-and-signs": chooseSpellsAndSigns(answered.filter(({ name }) => !isItem.has(name))),
	};
	console.log("Look at these. Each icon: as it is, by the rules, by the network. From the top:");
	for (const [name, groups] of Object.entries(sheets)) {
		const path = resolve(folder, `${name}.png`);
		await writeSheet(
			path,
			Object.values(groups).map((group) =>
				group.map(({ rules, mask, ...icon }) => ({ ...icon, masks: [null, rules, mask] })),
			),
		);
		console.log(`  ${shown(path)}`);
		for (const [group, { length }] of Object.entries(groups))
			console.log(`    ${String(length).padStart(3)} ${group}`);
	}
}

await run(async (argv) => {
	const args = readArguments(argv, { size: undefined, folder: undefined });
	const network = networkToMeasure(args);
	const isInGame = network === IN_GAME;
	console.log(
		isInGame ? "The network in the game" : `${shown(network)}, beside the one in the game`,
	);
	const [game] = await readIcons();
	const items = withShadow(game.items);
	await measureExamples(
		items,
		isInGame ? { "in the game": IN_GAME } : { "in the game": IN_GAME, new: network },
	);
	const others = withShadow([...game.signs, ...game.spells]);
	await drawRealIcons(items, others, network, filesOf(args).measured);
});
