// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/2DAImporter/2DAImporter.cpp plugins/2DAImporter/2DAImporter.h
// Purpose: 2DAImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): 2DA decode moved from @grb/core formats/table-2da.js
// into the engine plugin (GemRB single-file importer location). Table2da/parse2da/
// queryRow unchanged.

import { validSignedNumber } from "../../core/globals.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";

/**
 * 2DA table parser — behavior port of GemRB `plugins/2DAImporter/2DAImporter.cpp`.
 *
 * Format:
 *   line 1:    "2DA V2.0" (original engine / demo tables use "2DA V1.0";
 *              GemRB warns on anything else but still parses the table)
 *   line 2:    the table's default value token (e.g. "****", "0", "BADVAL")
 *   next:      column names (space separated) — data columns only; the
 *              row name is the leading token of each data row
 *   rest:      row name + values, space separated; `#` and `/` lines
 *              are comments (tested on the RAW first char)
 *
 * The token law is `Explode(line, ' ')` (String.h:122–156) fed by
 * `DataStream::ReadLine` (DataStream.cpp:107–145): lines split at `\n` or a
 * lone `\r`, tabs become spaces, there is NO quote handling, and a row's
 * values are capped at `max(1, colNames.size()-1)` tokens with the last token
 * absorbing the line remainder verbatim. Missing trailing fields read as ""
 * (GemRB returns empty fields rather than failing). Fields are always
 * returned as strings; conversions happen in callers, matching the C++
 * QueryField* helpers.
 */

const WS_CHAR = (ch) => ch === " " || ch === "\t" || ch === "\n" || ch === "\r";

/**
 * Explode(str, ' ') — String.h:122–156 with delim ' '. `lim` caps the token
 * count; the token at the cap then absorbs the rest of the line (inner spaces
 * included, trailing whitespace trimmed). Consecutive delimiters yield empty
 * tokens; a trailing delimiter yields one final empty token.
 * @param {string} str
 * @param {number} [lim]
 * @returns {string[]}
 */
function explodeSpace(str, lim = 0) {
	const n = str.length;
	let beg = 0;
	while (beg < n && WS_CHAR(str[beg])) beg++;
	const elements = [];
	if (beg >= n) return elements;
	let cur = beg;
	while (cur < n) {
		if (str[cur] === " ") {
			elements.push(str.slice(beg, cur));
			beg = cur + 1;
			while (beg < n && WS_CHAR(str[beg])) beg++;
			if (lim && elements.length === lim) break;
			if (beg >= n) {
				elements.push("");
				beg = -1;
				break;
			}
			cur = beg;
		} else {
			cur++;
		}
	}
	if (beg !== -1 && beg < n && beg !== cur) {
		let last = n - 1;
		while (last >= beg && WS_CHAR(str[last])) last--;
		if (last >= beg) elements.push(str.slice(beg, last + 1));
	}
	return elements;
}

/**
 * DataStream::ReadLine law (DataStream.cpp:107–145) applied to the whole text:
 * split at `\n` or a lone `\r`; tabs become spaces.
 * @param {string} text
 * @returns {string[]}
 */
function readLines(text) {
	return text.split(/\r\n|\r|\n/).map((l) => l.replace(/\t/g, " "));
}

export class Table2da {
	/**
	 * @param {string} name table name without extension
	 * @param {string} version signature line, e.g. "2DA V2.0"
	 * @param {string} defaultValue the table's default/empty marker
	 * @param {string[]} columns data column names (row-name column excluded)
	 * @param {Map<string, string[]>} rows row name → values
	 * @param {[string, string[]][]} [orderedRows] file rows, including duplicate names
	 */
	constructor(name, version, defaultValue, columns, rows, orderedRows = [...rows]) {
		this.name = name;
		this.version = version;
		this.defaultValue = defaultValue;
		this.columns = columns;
		this.rows = rows;
		// 2DAImporter.cpp:54–84 appends every row, including repeated names.
		this.rowNames = orderedRows.map(([name]) => name);
		this.rowValues = orderedRows.map(([, values]) => values);
	}

	get rowCount() {
		return this.rowNames.length;
	}

	/**
	 * @param {string} rowName
	 * @returns {string[]|undefined}
	 */
	getRow(rowName) {
		return this.rows.get(rowName.toUpperCase());
	}

	/** @param {number} index @returns {string[]|undefined} */
	getRowByIndex(index) {
		return this.rowValues[index];
	}

	/**
	 * @param {string} rowName
	 * @param {string} column
	 * @returns {string} default value when row/column/value is missing, the
	 *                  cell is empty, or the cell is the wildcard `"*"` —
	 *                  GemRB `QueryField` maps a lone `*` to the default
	 *                  (`2DAImporter.cpp:110–112`)
	 */
	getField(rowName, column) {
		const row = this.getRow(rowName);
		if (!row) return this.defaultValue;
		const idx = this.columns.indexOf(column.toUpperCase());
		if (idx === -1) return this.defaultValue;
		const cell = row[idx];
		return cell === undefined || cell === "" || cell === "*" ? this.defaultValue : cell;
	}

	/**
	 * GemRB QueryFieldSigned: parse base-10, default marker/unparseable → fallback.
	 * @param {string} rowName
	 * @param {string} column
	 * @param {number} [fallback=0]
	 */
	getFieldInt(rowName, column, fallback = 0) {
		const raw = this.getField(rowName, column).trim();
		if (raw === "" || raw === this.defaultValue) return fallback;
		const v = Number.parseInt(raw, 10);
		return Number.isNaN(v) ? fallback : v;
	}

	/** @returns {number} -1 when not found */
	findRowByColumn(column, value) {
		const idx = this.columns.indexOf(column.toUpperCase());
		if (idx === -1) return -1;
		const needle = String(value).toUpperCase();
		return this.rowValues.findIndex((row) => row[idx]?.toUpperCase() === needle);
	}

	/* ------------------------------------------------------------------ *
	 * GemRB-mirrored numeric accessors (TableMgr interface, ported 1:1
	 * from plugins/2DAImporter/2DAImporter.cpp so the upstream
	 * unit-test oracle suite can drive the same queries).
	 * ------------------------------------------------------------------ */

	/**
	 * GemRB `GetColumnCount(row = 0)` (`2DAImporter.cpp:93–100`): number of
	 * fields in the row at index `row`; out-of-range row → 0.
	 * @param {number} [row=0]
	 */
	columnCount(row = 0) {
		return this.getRowByIndex(row)?.length ?? 0;
	}

	/**
	 * GemRB `GetColNamesCount()`: width of the header (data columns).
	 */
	get columnCountHeader() {
		return this.columns.length;
	}

	/**
	 * GemRB `QueryField(row, column)` (`2DAImporter.cpp:102–115`): numeric
	 * field access; out-of-range row/column and the wildcard `"*"` all read
	 * as the table default value.
	 * @param {number} row
	 * @param {number} column
	 */
	queryField(row, column) {
		const fields = this.getRowByIndex(row);
		const cell = fields?.[column];
		return cell === undefined || cell === "*" ? this.defaultValue : cell;
	}

	/**
	 * GemRB `GetRowIndex(name)` (`2DAImporter.cpp:120–129`): case-insensitive
	 * row-name → index; -1 (GemRB `npos`) when absent.
	 * @param {string} name
	 */
	rowIndex(name) {
		// 2DAImporter.cpp:123–124 — StringCompKey: compare upper-cased, but the
		// stored names keep the authored case.
		const needle = String(name).toUpperCase();
		return this.rowNames.findIndex((rowName) => rowName.toUpperCase() === needle);
	}

	/**
	 * GemRB `GetColumnIndex(name)` (`2DAImporter.cpp:131–140`): case-insensitive
	 * column-name → index; -1 when absent.
	 * @param {string} name
	 */
	columnIndex(name) {
		return this.columns.indexOf(name.toUpperCase());
	}

	/**
	 * GemRB `GetRowName(index)` (`2DAImporter.cpp:151–157`): out-of-range → `""`.
	 * @param {number} index
	 */
	rowNameAt(index) {
		return this.rowNames[index] ?? "";
	}

	/**
	 * GemRB `GetColumnName(index)` (`2DAImporter.cpp:143–149`): out-of-range → `""`.
	 * @param {number} index
	 */
	columnNameAt(index) {
		return this.columns[index] ?? "";
	}

	/**
	 * GemRB `FindTableValue(column, value, start)`
	 * (`2DAImporter.cpp:159–183`): first row at or after `startRow` whose
	 * *resolved* field (`queryField`, so `"*"`/missing read as the default)
	 * matches. Number values match a parsed base-zero integer prefix
	 * (`valid_signednumber`, non-numeric fields never match); string values
	 * compare case-insensitively. -1 (GemRB `npos`) when nothing matches or
	 * the column name is unknown.
	 * @param {number|string} column index or name
	 * @param {number|string} value
	 * @param {number} [startRow=0]
	 */
	findTableValue(column, value, startRow = 0) {
		const col = typeof column === "number" ? column : this.columnIndex(column);
		if (col < 0) return -1;
		for (let row = startRow; row < this.rowCount; row++) {
			const field = this.queryField(row, col);
			if (typeof value === "number") {
				const { ok, val } = validSignedNumber(field, 64);
				if (ok && val === value) return row;
			} else if (field.toUpperCase() === String(value).toUpperCase()) {
				return row;
			}
		}
		return -1;
	}
}

/**
 * @param {string} text raw table text
 * @param {string} [name]
 * @returns {Table2da}
 */
export function parse2da(text, name = "<memory>") {
	const lines = readLines(text);
	let i = 0;
	const readLine = () => (i < lines.length ? lines[i++] : null); // null = DataStream::Error
	// 2DAImporter.cpp:24–30 — the signature line is LTrim'd (WHITESPACE only)
	// before the compare; anything but "2DA V1.0" only warns, the parse
	// continues (upstream's `return false` is commented out), so eg. iwd2's
	// exptable.2da or signature-less 2DAs still load.
	const sigLine = readLine() ?? "";
	let sigBeg = 0;
	while (sigBeg < sigLine.length && WS_CHAR(sigLine[sigBeg])) sigBeg++;
	const version = sigLine.slice(sigBeg);
	if (version.slice(0, 8) !== "2DA V1.0") {
		Log(
			LogLevel.WARNING,
			"2DAImporter",
			"Bad signature ({})! Complaining, but not ignoring...",
			name,
		);
	}
	// :32–37 — the default-value line is taken RAW up to the first space
	// (no ltrim: a leading space yields an empty defVal).
	const defLine = readLine() ?? "";
	const defPos = defLine.indexOf(" ");
	const defaultValue = defPos === -1 ? defLine : defLine.slice(0, defPos);

	// :38–43 — NextLine tests the RAW first char for '#' / '/' comments.
	const nextLine = () => {
		for (;;) {
			const l = readLine();
			if (l === null) return null;
			if (l[0] !== "#" && l[0] !== "/") return l;
		}
	};

	const line = nextLine() ?? "";
	// :44–46 — column names: leading whitespace skipped, Explode on ' '.
	let end = 0;
	while (end < line.length && WS_CHAR(line[end])) end++;
	const columns =
		end >= line.length ? [] : explodeSpace(line.slice(end)).map((c) => c.toUpperCase());

	/** @type {Map<string, string[]>} */
	const rows = new Map();
	/** @type {[string, string[]][]} */
	const orderedRows = [];
	for (;;) {
		const l = nextLine();
		if (l === null) break;
		// :55–73 — row name is the raw line up to the first space; values are
		// Explode(rest, ' ', max(1, colNames-1)) with one trailing empty popped.
		const pos = l.indexOf(" ");
		let rowName;
		let values;
		if (pos === -1) {
			if (l === "") continue;
			rowName = l;
			values = [];
		} else {
			rowName = l.slice(0, pos);
			values = explodeSpace(l.slice(pos + 1), Math.max(1, columns.length - 1));
			if (values.length > 0 && values[values.length - 1] === "") values.pop();
		}
		// 2DAImporter.cpp:61,66 keeps the authored row name verbatim (only the
		// lookup is case-insensitive, :123–124 StringCompKey), so GetRowName
		// reports the file's own case; the named map stays keyed uppercased.
		orderedRows.push([rowName, values]);
		rows.set(rowName.toUpperCase(), values); // last-wins for named lookups
	}
	return new Table2da(name, version, defaultValue, columns, rows, orderedRows);
}

/**
 * Convenience for the most common query shape: value of column `column` in
 * the first row where `matchColumn` equals `matchValue` (case-insensitive).
 * @param {Table2da} table
 */
export function queryRow(table, matchColumn, matchValue, column) {
	const row = table.findRowByColumn(matchColumn, matchValue);
	return table.getRowByIndex(row)?.[table.columnIndex(column)] ?? "";
}
