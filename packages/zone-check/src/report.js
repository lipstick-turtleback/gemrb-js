// SPDX-License-Identifier: GPL-2.0-or-later
// Saying what a zone sweep found (port addition — test tooling).

/**
 * One line per zone, in the order the zones were read.
 *
 * The columns answer, in the order a reader asks them: did it load, how big is the floor, is any of
 * it painted, what is in the area, and what went wrong.
 *
 * @param {import("./audit.js").ZoneResult[]} zones
 * @returns {string}
 */
export function table(zones) {
	const rows = [["zone", "floor", "painted", "doors", "chest", "trig", "actors", "verdict"]];
	for (const zone of zones) {
		rows.push([
			zone.ref,
			zone.width ? `${zone.width}×${zone.height}` : "—",
			zone.sampled ? `${Math.round((100 * zone.painted) / zone.sampled)}%` : "—",
			String(zone.entities?.doors ?? "—"),
			String(zone.entities?.containers ?? "—"),
			String(zone.entities?.infoPoints ?? "—"),
			String(zone.entities?.actors ?? "—"),
			zone.ok ? "ok" : zone.problems.map((problem) => `${problem.step}: ${problem.why}`).join("; "),
		]);
	}
	const widths = rows[0].map((_, column) =>
		Math.max(...rows.map((row) => [...row[column]].length)),
	);
	return rows
		.map((row) =>
			row
				.map((cell, column) =>
					// The verdict is the last column: never padded, it is the longest and the point.
					column === row.length - 1 ? cell : cell.padEnd(widths[column]),
				)
				.join("  ")
				.trimEnd(),
		)
		.join("\n");
}

/**
 * What a sweep found, in one paragraph.
 *
 * @param {{zones: import("./audit.js").ZoneResult[], ok: number, failed: import("./audit.js").ZoneResult[]}} sweep
 * @param {string} [of] the install's name, for the first line
 * @returns {string}
 */
export function summary(sweep, of = "this install") {
	const painted = sweep.zones.filter((zone) => zone.sampled && zone.painted > 0).length;
	const lines = [
		`${sweep.zones.length} zones in ${of}: ${sweep.ok} load and draw, ${sweep.failed.length} did not`,
	];
	if (painted !== sweep.zones.length) {
		lines.push(`${sweep.zones.length - painted} zones have a floor nothing is painted on`);
	}
	for (const zone of sweep.failed) {
		for (const problem of zone.problems)
			lines.push(`  ${zone.ref}: ${problem.step}: ${problem.why}`);
	}
	return lines.join("\n");
}

/**
 * The sweep as a file a tool can read back.
 *
 * @param {object} payload whatever the caller wants kept; a `zones` list is expected
 * @returns {string}
 */
export function json(payload) {
	return `${JSON.stringify(payload, null, "\t")}\n`;
}

/**
 * One line per zone for a script sweep.
 *
 * The columns are the zone, how many scripts it names (how many of them are different files), the
 * response blocks those files add up to, and what went wrong.
 *
 * @param {import("./scripts.js").ScriptArea[]} areas
 * @returns {string}
 */
export function scriptTable(areas) {
	const rows = [["zone", "scripts", "distinct", "stubs", "blocks", "verdict"]];
	for (const area of areas) {
		rows.push([
			area.ref,
			String(area.mentions),
			String(area.distinct),
			String(area.stubs?.length ?? 0),
			String(area.blocks),
			area.ok ? "ok" : area.problems.map((problem) => `${problem.step}: ${problem.why}`).join("; "),
		]);
	}
	const widths = rows[0].map((_, column) =>
		Math.max(...rows.map((row) => [...row[column]].length)),
	);
	return rows
		.map((row) =>
			row
				.map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widths[column])))
				.join("  ")
				.trimEnd(),
		)
		.join("\n");
}

/**
 * What a script sweep found, in one paragraph.
 *
 * A missing script and an empty one are said apart: the first is a file the install or the port lost,
 * the second is a placeholder a designer shipped on purpose.
 *
 * @param {{areas: import("./scripts.js").ScriptArea[], ok: number, failed: import("./scripts.js").ScriptArea[], distinct: number, blocks: number, missing: string[], empty: string[]}} sweep
 * @param {string} [of] the install's name
 * @returns {string}
 */
export function scriptSummary(sweep, of = "this install") {
	const lines = [
		`${sweep.areas.length} zones in ${of}: ${sweep.ok} name only scripts that compile, ${sweep.failed.length} did not`,
		`${sweep.distinct} different scripts, ${sweep.blocks} response blocks`,
	];
	if (sweep.missing.length) lines.push(`${sweep.missing.length} scripts no file answers:`);
	for (const what of sweep.missing) lines.push(`  ${what}`);
	if (sweep.empty.length)
		lines.push(`${sweep.empty.length} scripts compile to no block (placeholders):`);
	for (const what of sweep.empty) lines.push(`  ${what}`);
	return lines.join("\n");
}
