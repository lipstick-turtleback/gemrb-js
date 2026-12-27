/** `npm run compare`: what would the new network change on the real icons? */
// SPDX-License-Identifier: GPL-2.0-or-later
import { readIcons } from "../examples/icon-file.js";
import { SIDE } from "../examples/make-example.js";
import { difference, sizeOf, sortChanges } from "../reports/changes.js";
import { iconPage, VIEWS, writePages } from "../reports/labeled-pictures.js";
import { runNetworks } from "../reports/run-networks.js";
import { filesOf, IN_GAME, networkToMeasure, readArguments, run, shown } from "../settings.js";

const TEXTS = {
	"most-changed": ["Changed most", "Both networks find a shadow, but not the same one."],
	"takes-more": [
		"The new network takes more away",
		"Good where shadow was left, bad where the thing is lost.",
	],
	"takes-less": [
		"The new network takes less away",
		"Good where parts of the thing were lost, bad where shadow stays.",
	],
	"only-new-finds": ["Only the new network finds a shadow", "Look whether there is one."],
	"only-game-finds": [
		"Only the network in the game finds a shadow",
		"Look whether the new one misses it.",
	],
	asked: ["The icons you asked for", ""],
};
const COLUMNS = ["as it is", "network in the game", "new network", "difference"];

function comparedPage(name, list) {
	const [title, text] = TEXTS[name];
	const legend = `In the last picture of each, <b class="bad">red</b> is what only the new network takes away and <b class="lost">blue</b> what only the one in the game does.`;
	const rows = list.map(({ icon, before, after, more, less }) => {
		const only = (own, other) => own?.map((v, i) => (v && !other?.[i] ? 1 : 0));
		return {
			icon,
			note: `${more} pixels more, ${less} less`,
			views: [
				VIEWS.asItIs(),
				VIEWS.without(before),
				VIEWS.without(after),
				VIEWS.marked(only(after, before), only(before, after)),
			],
		};
	});
	return iconPage({ title, text: `${text} ${legend}`, columns: COLUMNS, rows });
}

await run(async (argv) => {
	const args = readArguments(argv, {
		size: undefined,
		folder: undefined,
		only: undefined,
		icons: undefined,
	});
	const network = networkToMeasure(args);
	if (network === IN_GAME) throw new Error("there is no new network yet: run the training first");
	const [{ items: icons }] = await readIcons();
	const answers = await runNetworks([IN_GAME, network], icons);
	const rows = icons.map((icon, n) => {
		const [before, after] = answers[n].map(({ mask }) => mask);
		return { icon, before, after, ...difference(before, after) };
	});
	const count = (test) => rows.filter(test).length;
	console.table({
		icons: rows.length,
		"with a shadow, by the game's": count(({ before }) => sizeOf(before)),
		"with a shadow, by the new one": count(({ after }) => sizeOf(after)),
		"any pixel changed": count(({ more, less }) => more + less),
		"more than 20 pixels changed": count(({ more, less }) => more + less > 20),
		"pixels only the new one takes": rows.reduce((sum, { more }) => sum + more, 0),
		"pixels only the game's takes": rows.reduce((sum, { less }) => sum + less, 0),
	});
	const asked = args.icons?.split(",");
	const pictures = {
		...sortChanges(rows.filter(({ icon }) => icon.w <= SIDE && icon.h <= SIDE)),
		...(asked && { asked: rows.filter(({ icon }) => asked.includes(icon.name.split("#")[0])) }),
	};
	const pages = Object.entries(pictures).map(([name, list]) => [
		name,
		list.length ? comparedPage(name, list) : null,
	]);
	console.log("Look at these; each says what it shows:");
	for (const file of await writePages(filesOf(args).compared, Object.fromEntries(pages)))
		console.log(`  ${shown(file)}`);
});
