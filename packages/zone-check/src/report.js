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
