// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/LUCommon.py — shared level-up helpers.

import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { getCommonTables } from "./CommonTables.js";

/** GetNextLevelExp (LUCommon.py:15–25): the XP required to gain the next level.
 * `NextLevel.GetValue(Row, Level)` — column `Level` holds the threshold that
 * level+1 needs; past the last column the original returns 0. */
export function getNextLevelExp(level, className, tables = null) {
	const resolved = tables ?? getCommonTables();
	const row = resolved?.NextLevel?.getRowIndex?.(className) ?? -1;
	if (row < 0) {
		Log(LogLevel.WARNING, "LUCommon", "no XP table row for class {}", className);
		return 0;
	}
	if (level < resolved.NextLevel.getColumnCount(row)) {
		return resolved.NextLevel.queryFieldSigned(row, level);
	}
	// "we could display the current level's max, but likely nobody cares" (:23–25)
	return 0;
}
