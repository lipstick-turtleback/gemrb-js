#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// One picture of every zone an install ships: each zone's floor shrunk into a cell of a grid, so
// "does the whole game draw, and does it look right" is one glance instead of an audit table.
//
//   npm run zones:sheet -- --game "Icewind Dale Enhanced Edition" --out _tmp_/iwdee.png
//   npm run zones:sheet -- --game bg2 --cols 10 --cell 150
//
// The zones come from the install's own KEY, the floors from the engine's compositor. `--out`
// writes the PNG and, next to it, a `.txt` legend naming the zone in each cell. The exit status
// is 1 when any zone's floor did not compose.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { nodeCompression } from "@gemrb-js/platform-node/compression";
import { areaRefs } from "../src/areas.js";
import { collectorLogger, QUIET_LOGGER } from "../src/audit.js";
import { bootInstall, resolveInstall } from "../src/boot.js";
import { sheetLegend, sheetPng, zoneSheet } from "../src/sheet.js";

const OPTIONS = /** @type {const} */ ({
	game: { type: "string" },
	out: { type: "string" },
	cols: { type: "string" },
	cell: { type: "string" },
	limit: { type: "string" },
	refs: { type: "string" },
	verbose: { type: "boolean", default: false },
});

async function main(args) {
	const { values } = parseArgs({ args, options: OPTIONS });
	const root = resolveInstall(values.game);
	if (!root) {
		console.error(
			`zones:sheet: no install${values.game ? ` at '${values.game}'` : ""} — pass --game <name or folder>, or set GRB_DEV_GAME`,
		);
		return 2;
	}
	const out =
		values.out ?? join("_tmp_", `${root.split("/").pop().replace(/\s+/gu, "-")}-zones.png`);
	const lines = [];
	const logger = values.verbose ? collectorLogger(lines, { verbose: true }) : QUIET_LOGGER;
	console.log(`zones:sheet: ${root}`);
	const engine = await bootInstall(root, { logger });
	const all = areaRefs(engine.key);
	if (!all.length) {
		console.error("zones:sheet: the install indexes no ARE resource");
		return 1;
	}
	const asked = values.refs
		? values.refs
				.split(",")
				.map((ref) => ref.trim().toUpperCase())
				.filter(Boolean)
		: null;
	const wanted = asked ?? all;
	const limit = Number(values.limit);
	const refs = Number.isFinite(limit) && limit > 0 ? wanted.slice(0, limit) : wanted;

	const sheet = await zoneSheet({
		engine,
		refs,
		cols: Number(values.cols) || undefined,
		cell: Number(values.cell) || undefined,
		logger,
		onZone: (ref, index, total) => {
			if (values.verbose || index % 20 === 0) console.log(`  ${index + 1}/${total} ${ref}`);
		},
	});

	mkdirSync(dirname(out), { recursive: true });
	writeFileSync(out, await sheetPng(sheet, nodeCompression));
	const legend = `${out.replace(/\.png$/u, "")}.txt`;
	writeFileSync(legend, sheetLegend(sheet, refs));

	console.log("");
	console.log(
		`zones:sheet: ${sheet.drawn.length}/${refs.length} zones drawn into ` +
			`${sheet.grid.cols}×${sheet.grid.rows} cells of ${sheet.grid.cell}px ` +
			`(${sheet.image.width}×${sheet.image.height})`,
	);
	console.log(`zones:sheet: ${out}`);
	console.log(`zones:sheet: legend ${legend}`);
	for (const miss of sheet.missed) console.log(`  missed ${miss.ref}: ${miss.why}`);
	return sheet.missed.length ? 1 : 0;
}

try {
	process.exitCode = await main(process.argv.slice(2));
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
