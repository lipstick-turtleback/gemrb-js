/** `npm run train`: teaches the network further. README.md says how it works and what the options are. */
// SPDX-License-Identifier: GPL-2.0-or-later
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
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
import { minutesOf } from "../learning/pace.js";
import { duration, endLines, fact, scoreLine, startLines, title } from "../learning/progress.js";
import { runLesson } from "../learning/run-lesson.js";
import { filesOf, readArguments, run, shown } from "../settings.js";

/** A Mac that falls asleep would stop the training. It may again as soon as this process ends. */
function stayAwake() {
	if (process.platform !== "darwin") return;
	spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" }).on("error", (error) =>
		console.log(fact("awake", `the computer may fall asleep: ${error.message}`)),
	);
}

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
	// the network in the game has learned from both kinds, so going on from it would tell nothing
	const from = chooseStart(network, args.new || (only !== undefined && !existsSync(network)));
	console.log(title("Training the shadow finder"));
	console.log(fact("starts from", from ? shown(from) : "nothing"));
	console.log(fact("saves in", shown(network)));
	const start = from && growNetwork(await readNetwork(from), widths);
	if (only) console.log(fact("learns from", `${only} icons only`));
	const { icons, plain } =
		only === "generated"
			? { icons: [], plain: [] }
			: collectIcons(await readIcons(), (line) => console.log(fact("games", line)));
	stayAwake();

	let [best, isSaved] = [0, false];
	await runLesson(
		{ icons, plain, widths, start, minutes, only },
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
					console.log(startLines(news, minutes));
				}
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
