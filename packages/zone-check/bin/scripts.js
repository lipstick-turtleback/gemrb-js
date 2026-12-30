#!/usr/bin/env node
// SPDX-License-Identifier: GPL-2.0-or-later
// Ask whether the scripts every zone names compile, and say which ones did not.
//
//   npm run zones:scripts -- --game "Icewind Dale Enhanced Edition"
//   npm run zones:scripts -- --game bg2 --refs AR0700,AR1000 --json _tmp_/scripts.json
//
// With no `--game`, the folder the environment names is used (`GRB_DEV_GAME`, `GRB_GAME_PATH`).
// `--verbose` keeps every engine line with the zone that produced it.
// The exit status is 1 when a zone names a script that does not compile, so a script can gate on it.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { areaRefs } from "../src/areas.js";
import { collectorLogger, QUIET_LOGGER } from "../src/audit.js";
import { bootInstall, resolveInstall } from "../src/boot.js";
import { json, scriptSummary, scriptTable } from "../src/report.js";
import { auditScripts } from "../src/scripts.js";

const OPTIONS = /** @type {const} */ ({
	game: { type: "string" },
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
			`zones:scripts: no install${values.game ? ` at '${values.game}'` : ""} — pass --game <name or folder>, or set GRB_DEV_GAME`,
		);
		return 2;
	}
	const lines = [];
	const logger = values.verbose ? collectorLogger(lines, { verbose: true }) : QUIET_LOGGER;
	console.log(`zones:scripts: ${root}`);
	const engine = await bootInstall(root, { logger });
	const all = areaRefs(engine.key);
	if (!all.length) {
		console.error("zones:scripts: the install indexes no ARE resource");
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
		`zones:scripts: ${refs.length} zones${asked ? " asked for" : ` of ${all.length} indexed`}`,
	);

	const sweep = await auditScripts({ engine, refs, logger });
	console.log("");
	console.log(scriptTable(sweep.areas));
	console.log("");
	console.log(scriptSummary(sweep, root));

	if (values.json) {
		mkdirSync(dirname(values.json), { recursive: true });
		writeFileSync(
			values.json,
			json({
				install: root,
				areas: sweep.areas,
				distinct: sweep.distinct,
				blocks: sweep.blocks,
				missing: sweep.missing,
				empty: sweep.empty,
				log: values.verbose ? lines : undefined,
			}),
		);
		console.log(`zones:scripts: ${values.json}`);
	}

	return sweep.failed.length ? 1 : 0;
}

try {
	process.exitCode = await main(process.argv.slice(2));
} catch (err) {
	console.error(`zones:scripts: ${err?.message ?? err}`);
	process.exitCode = 1;
}
