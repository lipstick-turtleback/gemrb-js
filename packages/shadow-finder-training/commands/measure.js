/** `npm run measure`: how good is the network? README.md says what the numbers and the pictures mean. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { findShadow } from "@gemrb-js/shadow-finder";
import { build } from "esbuild";
import { chromium } from "playwright";
import { withShadow } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { chooseHardIcons, chooseSpellsAndSigns } from "../reports/hard-icons.js";
import { writePages } from "../reports/labeled-pictures.js";
import { createMarks, kindOf } from "../reports/marks.js";
import { madePages, marksPage, realPages } from "../reports/measured-pages.js";
import { runNetworks } from "../reports/run-networks.js";
import { filesOf, IN_GAME, networkToMeasure, readArguments, run, shown } from "../settings.js";

/** How many examples of each kind. Only the first count in "all", so that marks can be compared with older ones. */
const COUNTS = { recolored: 600, drawn: 150, left: 150, threads: 150, openwork: 150, models: 150 };
/** What the others are called in the table. */
const GROUPS = {
	emoji: ["emoji"],
	drawn: ["drawn"],
	left: ["to the left"],
	threads: ["threads"],
	openwork: ["openwork"],
	models: ["models"],
};

/** Use the training browser's local font, keeping its pixels out of the repository. */
async function emojiIcons() {
	const bundle = await build({
		entryPoints: [resolve(import.meta.dirname, "../examples/emoji.js")],
		bundle: true,
		format: "iife",
		globalName: "emoji",
		write: false,
	});
	const browser = await chromium.launch({ channel: "chromium" });
	try {
		const page = await browser.newPage();
		page.on("console", (message) => console.log(message.text()));
		await page.addScriptTag({ content: bundle.outputFiles[0].text });
		const icons = await page.evaluate(() =>
			window.emoji
				.renderEmoji(window.emoji.heldObjects)
				.map(({ w, h, rgba }) => ({ w, h, rgba: Array.from(rgba) })),
		);
		return icons.map(({ w, h, rgba }) => ({ w, h, rgba: Uint8Array.from(rgba) }));
	} finally {
		await browser.close();
	}
}

/**
 * Made-up examples from icons it never learned from: the right answer is known for every pixel. The last of `networks` is the one to measure.
 * @returns {Promise<Record<string, string|null>>} pages with the marks and with the worst mistakes
 */
async function measureExamples(items, networks) {
	const glyphs = await emojiIcons();
	const { toTest, example } = createExamples(items, { glyphs });
	const kinds = Object.entries(COUNTS).flatMap(([kind, count]) => Array(count).fill(kind));
	if (glyphs.length) kinds.push(...Array(150).fill("emoji"));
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
	const answered = examples.map((one, n) => ({ ...one, mask: answers[n].at(-1).mask }));
	return {
		"0-marks": marksPage(table, ["the rules", ...Object.keys(networks)]),
		...madePages(answered),
	};
}

/** Real icons have no known answer: one has to look, at those where a mistake is likely. */
async function lookAtRealIcons(items, others, network) {
	const all = [...items, ...others].filter(({ w, h }) => w <= SIDE && h <= SIDE);
	const answers = await runNetworks([network], all);
	const answered = all.map((icon, n) => ({ ...icon, rules: icon.mask, ...answers[n][0] }));
	const isItem = new Set(items.map(({ name }) => name));
	return realPages({
		...chooseHardIcons(answered.filter(({ name }) => isItem.has(name))),
		...chooseSpellsAndSigns(answered.filter(({ name }) => !isItem.has(name))),
	});
}

await run(async (argv) => {
	const args = readArguments(argv, { size: undefined, folder: undefined, only: undefined });
	const network = networkToMeasure(args);
	const isInGame = network === IN_GAME;
	console.log(
		isInGame ? "The network in the game" : `${shown(network)}, beside the one in the game`,
	);
	const [game] = await readIcons();
	const items = withShadow(game.items);
	const made = await measureExamples(
		items,
		isInGame ? { "in the game": IN_GAME } : { "in the game": IN_GAME, new: network },
	);
	const others = withShadow([...game.signs, ...game.spells]);
	const real = await lookAtRealIcons(items, others, network);
	const folder = filesOf(args).measured;
	// their names until 2026-12-26
	for (const old of ["hard-icons.png", "spells-and-signs.png"])
		await rm(resolve(folder, old), { force: true });
	console.log("Look at these; each says what it shows:");
	for (const file of await writePages(folder, { ...made, ...real }))
		console.log(`  ${shown(file)}`);
});
