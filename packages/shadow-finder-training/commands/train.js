/** `npm run train`: teaches the network further. README.md says how it works and what the options are. */
// SPDX-License-Identifier: GPL-2.0-or-later

import { SIZES } from "@gemrb-js/shadow-finder/network";
import { collectIcons } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { growNetwork } from "../learning/grow-network.js";
import {
	backUp,
	chooseStart,
	packNetwork,
	readNetwork,
	writeWhole,
} from "../learning/network-file.js";
import { minutesOf, resumeRounds } from "../learning/pace.js";
import { duration, endLines, fact, scoreLine, startLines, title } from "../learning/progress.js";
import { runLesson } from "../learning/run-lesson.js";
import { stayAwake } from "../learning/stay-awake.js";
import { splitPlain } from "../learning/trials.js";
import { filesOf, readArguments, run, shown } from "../settings.js";

await run(async (argv) => {
	const args = readArguments(argv, {
		minutes: undefined,
		hours: undefined,
		size: undefined,
		folder: undefined,
		only: undefined,
		new: false,
	});

	const minutes = minutesOf(args);
	const { network } = filesOf(args);
	const widths = SIZES[args.size ?? "normal"];
	const { only } = args;
	// The shipped network cannot shrink. Single-source training also needs an independent start.
	const from = chooseStart(network, args.new, { size: args.size, only });
	console.log(title("Training the shadow finder"));
	console.log(fact("starts from", from ? shown(from) : "nothing"));
	console.log(fact("saves in", shown(network)));
	const start = from && growNetwork(await readNetwork(from), widths);
	if (only) console.log(fact("learns from", `${only} icons only`));
	const { icons, plain } =
		only === "generated"
			? { icons: [], plain: [] }
			: collectIcons(await readIcons(), (line) => console.log(fact("games", line)));
	const { train, held, distinct = 0 } = plain.length ? splitPlain(plain) : { train: [], held: [] };
	console.log(fact("loss", "80% edge-weighted binary cross-entropy + 20% soft Dice"));
	stayAwake();

	const restarts = start ? resumeRounds(minutes) : undefined;
	let [best, isSaved] = [0, false];
	await runLesson(
		{
			icons,
			plain: train,
			held,
			widths,
			start,
			minutes,
			only,
			restarts,
			emoji: only !== "real",
			edges: true,
			augmentReal: true,
		},
		{
			async save(learned) {
				await writeWhole(network, packNetwork(learned));
				isSaved = true;
			},
			async tell(news) {
				best = Math.max(best, news.best ?? news.score);
				if (news.what === "start") {
					// now its score is known, and nothing is saved before this is done
					const copy = await backUp(network, news.best);
					if (copy) console.log(fact("backup", shown(copy)));
					if (news.noto)
						console.log(
							fact(
								"emoji",
								`${news.glyphs} local + ${news.noto} Noto + ${news.twitter} Twitter + ${news.fluent} Fluent renders`,
							),
						);
					console.log(startLines({ ...news, distinct }, minutes, restarts));
				}
				if (news.what === "restart")
					console.log(
						fact(
							"restart",
							`cycle ${news.cycle}/${restarts} from best ${news.best.toFixed(5)}, fresh Adam`,
						),
					);
				if (news.what === "score") console.log(scoreLine(news));
			},
			log: (line) => console.log(line),
		},
	);
	const how = `Done after ${duration(minutes * 60_000)}.`;
	const options = ["size", "only", "folder"]
		.filter((name) => args[name])
		.map((name) => `--${name} ${args[name]}`);
	console.log(endLines({ how, best, isSaved, options: options.join(" ") }));
});
