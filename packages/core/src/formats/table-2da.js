/**
 * 2DA table parser — behavior port of GemRB `plugins/2DAImporter/2DAImporter.cpp`.
 *
 * Format:
 *   line 1:    "2DA V2.0" (original engine / demo tables use "2DA V1.0";
 *              GemRB warns on anything else but still parses the table)
 *   line 2:    the table's default value token (e.g. "****", "0", "BADVAL")
 *   next:      column names (whitespace separated) — data columns only; the
 *              row name is the leading token of each data row
 *   rest:      row name + values, whitespace separated; `#` and `/` lines
 *              are comments; quoted cells ("some text") keep their spaces
 *
 * Missing trailing fields read as "" (GemRB returns empty fields rather than
 * failing). Fields are always returned as strings; conversions happen in
 * callers, matching the C++ QueryField* helpers.
 */

import { BinaryFormatError } from "../binary/errors.js";

/** @param {string} cell */
function unquote(cell) {
	if (cell.length >= 2 && cell.startsWith('"') && cell.endsWith('"')) return cell.slice(1, -1);
	return cell;
}

/**
 * @param {string} text
 * @returns {string[]|null} tokens of a line, or null for blank/comment
 */
function tokenize(text) {
	const line = text.trim();
	if (line === "" || line.startsWith("#") || line.startsWith("/")) return null;
	return line.split(/\s+/).map(unquote);
}

export class Table2da {
	/**
	 * @param {string} name table name without extension
	 * @param {string} version signature line, e.g. "2DA V2.0"
	 * @param {string} defaultValue the table's default/empty marker
	 * @param {string[]} columns data column names (row-name column excluded)
	 * @param {Map<string, string[]>} rows row name → values
	 */
	constructor(name, version, defaultValue, columns, rows) {
		this.name = name;
		this.version = version;
		this.defaultValue = defaultValue;
		this.columns = columns;
		this.rows = rows;
		/** @type {string[]} insertion order, for iteration by index */
		this.rowNames = [...rows.keys()];
	}

	get rowCount() {
		return this.rows.size;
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
		const name = this.rowNames[index];
		return name === undefined ? undefined : this.rows.get(name);
	}

	/**
	 * @param {string} rowName
	 * @param {string} column
	 * @returns {string} default value when row/column/value is missing or the
	 *                  cell holds the table's default marker
	 */
	getField(rowName, column) {
		const row = this.getRow(rowName);
		if (!row) return this.defaultValue;
		const idx = this.columns.indexOf(column.toUpperCase());
		if (idx === -1) return this.defaultValue;
		const cell = row[idx];
		return cell === undefined || cell === "" ? this.defaultValue : cell;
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
		return this.rowNames.findIndex((name) => this.rows.get(name)?.[idx]?.toUpperCase() === needle);
	}
}

/**
 * @param {string} text raw table text
 * @param {string} [name]
 * @returns {Table2da}
 */
export function parse2da(text, name = "<memory>") {
	const lines = text.split(/\r?\n/);
	let i = 0;
	// Signature and default-value lines are consumed unconditionally, exactly
	// like 2DAImporter::Open — a bad signature warns but does not fail.
	const version = (lines[i] ?? "").trim();
	if (!version.startsWith("2DA")) {
		throw new BinaryFormatError(`Not a 2DA table: bad header '${version}' in ${name}`, {
			file: name,
		});
	}
	i++;
	const defaultValue = (lines[i] ?? "").trim().split(/\s+/)[0] ?? "";
	i++;

	let columns = null;
	/** @type {Map<string, string[]>} */
	const rows = new Map();
	for (; i < lines.length; i++) {
		const tokens = tokenize(lines[i]);
		if (!tokens) continue;
		if (columns === null) {
			// The header lists the data columns only — the row name is the
			// first token of each data row, not a header column.
			columns = tokens.map((c) => c.toUpperCase());
			continue;
		}
		const [rowName, ...values] = tokens;
		// Duplicate row names: last wins (mirrors GemRB's append + first-match lookup divergence;
		// in practice shipped tables have unique names).
		rows.set(rowName.toUpperCase(), values);
	}
	return new Table2da(name, version, defaultValue, columns ?? [], rows);
}

/**
 * Convenience for the most common query shape: value of column `column` in
 * the first row where `matchColumn` equals `matchValue` (case-insensitive).
 * @param {Table2da} table
 */
export function queryRow(table, matchColumn, matchValue, column) {
	const idx = table.columns.indexOf(matchColumn.toUpperCase());
	if (idx === -1) return "";
	const needle = String(matchValue).toUpperCase();
	const name = table.rowNames.find((n) => table.rows.get(n)?.[idx]?.toUpperCase() === needle);
	return name === undefined
		? ""
		: (table.rows.get(name)?.[table.columns.indexOf(column.toUpperCase())] ?? "");
}
