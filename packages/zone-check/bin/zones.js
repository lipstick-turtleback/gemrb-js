#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Ask whether every zone of an install loads and draws, and say which ones did not.
//
//   npm run zones:audit -- --game "Icewind Dale Enhanced Edition"
//   npm run zones:audit -- --game "Baldur's Gate II Enhanced Edition" --night
//   npm run zones:audit -- --game bg2 --json _tmp_/zones.json --verbose
//
// With no `--game`, the folder the environment names is used (`GRB_DEV_GAME`, `GRB_GAME_PATH`).
// `--night` asks the day-versus-night question as well, which costs two floors per zone.
// `--verbose` keeps every engine line with the zone that produced it.
// The exit status is 1 when any zone did not load and draw, so a script can gate on it.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { areaRefs } from "../src/areas.js";
import { auditNight, auditZones, collectorLogger, QUIET_LOGGER } from "../src/audit.js";
import { bootInstall, resolveInstall } from "../src/boot.js";
import { json, summary, table } from "../src/report.js";

const OPTIONS = /** @type {const} */ ({
	game: { type: "string" },
	night: { type: "boolean", default: false },
	verbose: { type: "boolean", default: false },
	json: { type: "string" },
	limit: { type: "string" }, // only the first so many zones, for a quick look
	refs: { type: "string" }, // a comma-separated list instead of the install's own
});

async function main(args) {
	const { values } = parseArgs({ args, options: OPTIONS });
	const root = resolveInstall(values.game);
	if (!root) {
		console.error(
			`zones:audit: no install${values.game ? ` at '${values.game}'` : ""} — pass --game <name or folder>, or set GRB_DEV_GAME`,
		);
		return 2;
	}
	const lines = [];
	const logger = values.verbose ? collectorLogger(lines, { verbose: true }) : QUIET_LOGGER;
	console.log(`zones:audit: ${root}`);
	const engine = await bootInstall(root, { logger });
	const all = areaRefs(engine.key);
	if (!all.length) {
		console.error("zones:audit: the install indexes no ARE resource");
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
	console.log(
		`zones:audit: ${refs.length} zones${asked ? " asked for" : ` of ${all.length} indexed`}`,
	);

	const sweep = await auditZones({ engine, refs, logger });
	console.log("");
	console.log(table(sweep.zones));
	console.log("");
	console.log(summary(sweep, root));

	let night = null;
	if (values.night) {
		night = await auditNight({ engine, refs, logger });
		console.log("");
		console.log(
			`night: ${night.ok}/${night.zones.length} zones keep the right floor at night ` +
				`(${night.extended.length} with art of their own, ${night.plain.length} without)`,
		);
		for (const zone of night.failed) {
			for (const problem of zone.problems) {
				console.log(`  ${zone.ref}: ${problem.step}: ${problem.why}`);
			}
		}
	}

	if (values.json) {
		mkdirSync(dirname(values.json), { recursive: true });
		writeFileSync(
			values.json,
			json({
				install: root,
				zones: sweep.zones,
				night: night ? { extended: night.extended, plain: night.plain, zones: night.zones } : null,
				log: values.verbose ? lines : undefined,
			}),
		);
		console.log(`zones:audit: ${values.json}`);
	}

	const failed = sweep.failed.length + (night?.failed.length ?? 0);
	return failed ? 1 : 0;
}

try {
	process.exitCode = await main(process.argv.slice(2));
} catch (err) {
	console.error(`zones:audit: ${err?.message ?? err}`);
	process.exitCode = 1;
}
