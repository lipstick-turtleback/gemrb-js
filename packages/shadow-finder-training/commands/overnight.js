// SPDX-License-Identifier: GPL-2.0-or-later
import { createHash } from "node:crypto";
import { appendFile, chmod, mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readFinder, SIZES } from "@gemrb-js/shadow-finder/network";
import { collectIcons } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples } from "../examples/make-example.js";
import { createRandom } from "../examples/random.js";
import { evaluate } from "../learning/evaluate.js";
import { growNetwork } from "../learning/grow-network.js";
import { packNetwork, readNetwork, writeWhole } from "../learning/network-file.js";
import { runLesson } from "../learning/run-lesson.js";
import { stayAwake } from "../learning/stay-awake.js";
import { splitPlain, winner } from "../learning/trials.js";
import { filesOf, IN_GAME, OUTPUT, readArguments, run, shown } from "../settings.js";

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function bins(folder) {
	await mkdir(folder, { recursive: true });
	return (await readdir(folder))
		.filter((name) => name.endsWith(".bin"))
		.sort()
		.map((name) => join(folder, name));
}

await run(async (argv) => {
	const { smoke, prepare } = readArguments(argv, { smoke: false, prepare: false });
	if (smoke && prepare) throw new Error("Choose --smoke or --prepare");
	stayAwake();
	const home = await mkdtemp(join(OUTPUT, smoke ? "smoke-" : prepare ? "prepared-" : "overnight-"));
	console.log(shown(home));
	const log = async (entry) => {
		console.log(JSON.stringify(entry));
		await appendFile(join(home, "history.jsonl"), `${JSON.stringify(entry)}\n`);
	};
	const pathOf = (name) => join(home, name, "shadow-finder.bin");
	const current = filesOf({ size: "normal" }).network;
	const inputs = [
		current,
		...(await bins(join(OUTPUT, "protected"))),
		...(await bins(join(OUTPUT, "normal", "backup"))),
		IN_GAME,
	];
	const copies = new Map();
	for (const file of inputs) {
		const bytes = await readFile(file);
		const hash = digest(bytes);
		if (copies.has(hash)) continue;
		const network = readFinder(new Uint8Array(bytes).buffer);
		if (
			network.widths !== SIZES.normal ||
			!network.layers.every(
				(l) => l.weights.every(Number.isFinite) && l.bias.every(Number.isFinite),
			)
		)
			throw new Error(`Invalid normal checkpoint ${file}`);
		const path = join(home, `${hash}.bin`);
		await writeFile(path, bytes, { flag: "wx", mode: 0o444 });
		if (digest(await readFile(path)) !== hash) throw new Error(`Backup failed for ${file}`);
		copies.set(hash, { path, source: shown(file), hash });
	}
	const { icons, plain } = collectIcons(await readIcons());
	const { train, held } = splitPlain(plain);
	const legacy = createExamples(icons);
	const fresh = createExamples(icons, { fineTune: true });
	const starts = [];
	for (const copy of copies.values()) {
		const { score } = await evaluate(copy.path, legacy, null);
		starts.push({ ...copy, score });
		await log({ source: copy.source, hash: copy.hash, legacy: score });
	}
	const start = winner(starts);
	await writeWhole(pathOf("baseline"), await readFile(start.path));
	await chmod(pathOf("baseline"), 0o444);
	await log({ baseline: start.source, hash: start.hash, smoke });
	const results = [];
	async function assess(name, size, dice) {
		const path = pathOf(name);
		const result = {
			name,
			size,
			dice,
			hash: digest(await readFile(path)),
			legacy: (await evaluate(path, legacy, null, smoke)).score,
			...(await evaluate(path, fresh, held, smoke)),
		};
		await log(result);
		results.push(result);
		return result;
	}
	const baseline = await assess("baseline", "normal", false);
	if (prepare) {
		await writeWhole(
			join(home, "summary.json"),
			JSON.stringify({ baseline: start.source, results }, null, 2),
		);
		return;
	}
	async function trial(name, from, size, dice, minutes, seed) {
		const widths = SIZES[size];
		const random = createRandom();
		random.start(seed);
		const source = await readNetwork(pathOf(from.name));
		const initial = growNetwork(source, widths, random.next);
		const path = pathOf(name);
		await writeWhole(path, packNetwork(initial));
		const duration = smoke ? 0.12 : minutes;
		await log({ name, from: from.name, size, dice, minutes: duration, seed });
		await runLesson(
			{
				icons,
				plain: train,
				widths,
				start: await readNetwork(path),
				minutes: duration,
				trial: { held, dice, seed },
			},
			{
				save: (learned) => writeWhole(path, packNetwork(learned)),
				tell: (news) => log({ name, ...news }),
				log: console.log,
			},
		);
		return assess(name, size, dice);
	}
	const bce = await trial("bce", baseline, "normal", false, 60, 100000000);
	const dice = await trial("dice", baseline, "normal", true, 60, 100000000);
	const recipe = winner([bce, dice]);
	await trial("large", baseline, "large", recipe.dice, 120, 100000000);
	const best = winner(results);
	await trial(
		"continue",
		best,
		best.size,
		best === baseline ? recipe.dice : best.dice,
		240,
		200000000,
	);
	const final = winner(results);
	await writeWhole(pathOf("winner"), await readFile(pathOf(final.name)));
	await writeWhole(
		join(home, "summary.json"),
		JSON.stringify({ smoke, baseline: start.source, winner: final.name, results }, null, 2),
	);
	await log({ winner: final.name, score: final.score, folder: shown(pathOf("winner")) });
});
