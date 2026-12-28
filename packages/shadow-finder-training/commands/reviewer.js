// SPDX-License-Identifier: GPL-2.0-or-later
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { collectIcons } from "../examples/collect-icons.js";
import { readIcons } from "../examples/icon-file.js";
import { createExamples, SIDE } from "../examples/make-example.js";
import { pictures, splitPlain } from "../learning/trials.js";
import { runNetworks } from "../reports/run-networks.js";
import { compareBatch, summarize } from "../reviewer/compare.js";
import { predict, train } from "../reviewer/model.js";
import { IN_GAME, networkToMeasure, OUTPUT, readArguments, run, shown } from "../settings.js";

function count(value, max) {
	const n = Number(value);
	if (!Number.isInteger(n) || n < 1 || n > max)
		throw new Error(`Expected an integer from 1 to ${max}, got ${value}`);
	return n;
}
await run(async (argv) => {
	const args = readArguments(argv, {
		size: undefined,
		folder: undefined,
		model: undefined,
		"train-only": false,
		epochs: undefined,
		batches: undefined,
	});
	if (args["train-only"] && (args.model || args.size || args.folder))
		throw new Error("--train-only uses no finder or existing model");
	if (args.model && (args.epochs || args.batches))
		throw new Error("Cannot train and load a reviewer together");
	const batches = count(args.batches ?? 32, 128),
		epochs = count(args.epochs ?? 25, 200);
	await mkdir(OUTPUT, { recursive: true });
	const home = await mkdtemp(join(OUTPUT, "review-"));
	console.log(shown(home));
	const modelFile = join(home, "reviewer.json");
	if (args.model) await writeFile(modelFile, await readFile(args.model));
	else {
		const synthetic = createExamples([], { only: "generated", fineTune: true });
		const model = await train(
			pictures(synthetic, null, 26000000, batches, "generated"),
			epochs,
			(epoch, loss) => console.log(`Epoch ${epoch} loss ${loss.toFixed(5)}`),
		);
		await writeFile(modelFile, JSON.stringify(model));
	}
	const saved = JSON.parse(await readFile(modelFile, "utf8"));
	console.log(
		`Reviewer trained on ${saved.images} pictures, ${saved.rows} candidates, ${saved.parameters} parameters`,
	);
	if (args["train-only"]) return;
	const path = args.size || args.folder ? networkToMeasure(args) : IN_GAME;
	const bytes = await readFile(path);
	const hash = createHash("sha256").update(bytes).digest("hex");
	const frozen = join(home, "finder.bin");
	await writeFile(frozen, bytes, { flag: "wx", mode: 0o444 });
	console.log(shown(home), shown(path), hash);
	const { icons, plain } = collectIcons(await readIcons());
	const examples = createExamples(icons, { fineTune: true });
	const seed = 59000000;
	const records = [];
	const batch = [];
	const score = async () => {
		const answers = await runNetworks([frozen], batch, 4, true);
		records.push(...compareBatch(batch, answers, (features) => predict(saved, features)));
		batch.length = 0;
		console.log(`Scored ${records.length} pictures`);
	};
	for (const pic of pictures(examples, splitPlain(plain).held, seed, 3)) {
		batch.push({ ...pic, w: SIDE, h: SIDE });
		if (batch.length === 152) await score();
	}
	if (batch.length) await score();
	const totals = summarize(records);
	const groups = {};
	for (const kind of new Set(records.map((r) => r.kind)))
		groups[kind] = summarize(records.filter((r) => r.kind === kind));
	// These original icons have checked displacement labels. The finder may have seen them.
	const known = icons
		.filter((icon) => icon.known && icon.w <= SIDE && icon.h <= SIDE)
		.map((icon) => ({ ...icon, label: icon.known, kind: icon.name }));
	const originals = known.length
		? compareBatch(known, await runNetworks([frozen], known, 4, true), (features) =>
				predict(saved, features),
			)
		: [];
	const report = {
		originals: { images: originals.length, totals: summarize(originals), records: originals },
		finder: shown(path),
		hash,
		seed,
		images: records.length,
		totals,
		groups,
	};
	await writeFile(join(home, "comparison.json"), JSON.stringify(report, null, 2));
	await writeFile(join(home, "choices.json"), JSON.stringify(records));
	console.table(
		Object.fromEntries(
			Object.entries(totals).map(([name, { choices, ...metrics }]) => [name, metrics]),
		),
	);
	console.log(shown(home));
});
