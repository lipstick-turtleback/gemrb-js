// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Map.h core/Map.cpp
// Purpose: Area spawn records and authored creature groups.
// Readiness: 99% (partial)
// Priority: wave 5
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Point } from "@gemrb-js/formats/core/Region.js";

/** Map.h:50–53. */
export const SPF = Object.freeze({ NOSPAWN: 1, ONCE: 2, WAIT: 4, BGT: 8 });

/** Map.h:164–179, Map.cpp:2548–2557, AREImporter.cpp:996–1036. */
export class Spawn {
	constructor(record) {
		Object.assign(this, record);
		this.name = record.name.slice(0, 32).replace(/\s/gu, ""); // MakeVariable (ie_types.h:198–211).
		this.pos = new Point(record.pos.x, record.pos.y);
		this.creatures = [...(record.creatures ?? [])];
		this.frequency = record.frequency || 1;
		this.method = record.method ?? 0;
		this.difficulty = record.difficulty ?? 0;
		if (this.method & SPF.BGT) this.difficulty = Math.trunc(this.difficulty / 100);
		this.nextSpawn = 0;
	}
}

/** Spawns (Map.cpp:49–84). Preserve the table order and default entries inside a group. */
export function readSpawnGroups(table) {
	const groups = new Map();
	if (!table) return groups;
	for (let col = table.getColNamesCount() - 1; col >= 0; col--) {
		let last = table.getRowCount() - 1;
		// Map.cpp:56–84 — upstream's `while (j--)` walks an *unsigned* j past 0 when the whole
		// column is the default value, reading row 0xffffffff. The guard is the port's (a
		// deviation: upstream is undefined there), and it skips such a column instead of
		// indexing out of bounds.
		while (last > 0 && table.queryField(last, col) === table.queryDefault()) last--;
		if (last <= 0) continue;
		// The upstream vector has one slot per row, including the level row.
		const creatures = new Array(table.getRowCount()).fill("");
		for (let row = 1; row <= last; row++) creatures[row - 1] = table.queryField(row, col);
		groups.set(table.getColumnName(col).toLowerCase(), {
			level: table.queryFieldSigned(0, col),
			creatures,
		});
	}
	return groups;
}
