#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// List what an install's spells, items, creatures, scripts and dialogues ask of the engine, and what it lacks.
//
//   npm run zones:coverage -- --game "Icewind Dale Enhanced Edition"
//   npm run zones:coverage -- --game … --all            every number, not only the missing and the empty ones
//   npm run zones:coverage -- --game … --json _tmp_/coverage.json
//
// The exit status is 1 when something the files use is missing.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { bootInstall, resolveInstall } from "../src/boot.js";
import { compare, KINDS, takeCensus } from "../src/coverage.js";

const { values } = parseArgs({
	options: {
		game: { type: "string" },
		all: { type: "boolean", default: false },
		json: { type: "string" },
	},
});
const root = resolveInstall(values.game);
if (!root) {
	console.error(
		`zones:coverage: no install at '${values.game ?? ""}' — pass --game <name or folder>`,
	);
	process.exit(2);
}
const engine = await bootInstall(root);
const census = await takeCensus(engine);
const rows = compare(census, engine);
console.log(`zones:coverage: ${root}`);
for (const kind of KINDS) {
	const mine = rows.filter((row) => row.kind === kind);
	const count = (answer) => mine.filter((row) => row.answer === answer).length;
	console.log(
		`\n${kind}s: ${mine.length} used, ${count("yes")} handled, ${count("empty")} do nothing, ${count("no")} missing`,
	);
	for (const row of mine)
		if (values.all || row.answer !== "yes")
			console.log(
				`  ${row.answer.padEnd(5)} ${String(row.id).padStart(4)} ${row.name} · ${row.count}x in ${row.files.length} files: ${row.files.slice(0, 5).join(" ")}`,
			);
}
if (census.problems.length) {
	console.log(`\nnot read: ${census.problems.length}`);
	for (const problem of census.problems.slice(0, 40)) console.log(`  ${problem}`);
}
if (values.json) {
	mkdirSync(dirname(values.json), { recursive: true });
	writeFileSync(values.json, JSON.stringify({ root, rows, problems: census.problems }, null, "\t"));
}
process.exitCode = rows.some((row) => row.answer === "no") ? 1 : 0;
