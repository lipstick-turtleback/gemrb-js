/** `npm run measure`: how good is the network? README.md says what the numbers and the pictures mean. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { copyFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { findShadow } from "@gemrb-js/shadow-finder";
import { collectIcons, withShadow } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { splitPlain } from "../learning/trials.js";
import { emojiIcons } from "../reports/emoji-icons.js";
import { chooseHardIcons, chooseSpellsAndSigns } from "../reports/hard-icons.js";
import { writePages } from "../reports/labeled-pictures.js";
import { createMarks, kindOf } from "../reports/marks.js";
import { madePages, marksPage, realPages, reviewPage } from "../reports/measured-pages.js";
import { runNetworks } from "../reports/run-networks.js";
import { filesOf, IN_GAME, networkToMeasure, readArguments, run, shown } from "../settings.js";

/** Preserve the original 600-item benchmark separately. Mixed samples
 * use the training split, with the held-out game and emoji pools only. */
async function measureExamples(games, items, networks) {
	const { icons, plain } = collectIcons(games);
	const { held } = splitPlain(plain);
	const { local: glyphs, noto, twitter, fluent } = await emojiIcons(true);
	const mixed = createExamples(icons, {
		glyphs,
		noto,
		twitter,
		fluent,
		plain: held,
		augmentReal: true,
		fineTune: true,
	});
	const examples = Array.from({ length: 10 }, (_, i) =>
		mixed.hundred(mixed.toTest, 9300000 + 100 * i),
	).flat();
	const { toTest, example } = createExamples(items);
	for (let i = 0; i < 600; i++)
		examples.push({ ...example(toTest, i, "recolored"), w: SIDE, h: SIDE });
	const answers = await runNetworks(Object.values(networks), examples);
	const table = new Map();
	const add = (name, one, mask) => {
		if (!table.has(name)) table.set(name, createMarks());
		table.get(name).add(one, mask);
	};
	for (const [n, one] of examples.entries()) {
		const found = Object.keys(networks).map((name, i) => [name, answers[n][i].mask]);
		found.push(["the rules", findShadow(one.rgba, SIDE, SIDE)]);
		const groups = one.source ? ["mix", one.source] : ["all", kindOf(one)];
		for (const [name, mask] of found)
			for (const group of groups) add(`${group}, ${name}`, one, mask);
	}
	const rows = [...table].sort(([a], [b]) => (a < b ? -1 : 1));
	console.table(Object.fromEntries(rows.map(([name, marks]) => [name, marks.row()])));
	const answered = examples
		.map((one, n) => ({ ...one, mask: answers[n].at(-1).mask }))
		.filter((one) => one.source);
	const summary = marksPage(table, ["the rules", ...Object.keys(networks)]);
	return {
		pages: { "0-marks": summary, ...madePages(answered) },
		html: reviewPage(summary, answered),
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
	const games = await readIcons();
	const [game] = games;
	const items = withShadow(game.items);
	const { pages, html } = await measureExamples(
		games,
		items,
		isInGame ? { "in the game": IN_GAME } : { "in the game": IN_GAME, new: network },
	);
	const others = withShadow([...game.signs, ...game.spells]);
	const real = await lookAtRealIcons(items, others, network);
	const folder = filesOf(args).measured;
	console.log("Quality reports");
	for (const file of await writePages(folder, { ...pages, ...real })) console.log(shown(file));
	const index = resolve(folder, "index.html");
	await writeFile(index, html);
	await copyFile(
		new URL("../docs/emoji-credits.txt", import.meta.url),
		resolve(folder, "emoji-credits.txt"),
	);
	console.log(shown(index));
	// Retire only old generated files once the new report has been written.
	for (const old of [
		"hard-icons",
		"spells-and-signs",
		"1-made-drawn-1",
		"1-made-drawn-2",
		"1-made-drawn-3",
		"1-made-drawn-4",
		"1-made-emoji",
		"1-made-items",
		"1-made-left",
	])
		await rm(resolve(folder, `${old}.png`), { force: true });
});
