// GemRB port metadata (generated)
// Upstream: core/TableMgr.h
// Purpose: TableMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/TableMgr.h + plugins/2DAImporter (round 318,
// wave 1). The decode path lives in the engine's own 2DAImporter
// (plugins/2DAImporter/2DAImporter.js: parse2da, mirrored from 2DAImporter.cpp);
// this class is the faithful TableMgr QUERY interface over it — the typed accessors
// (QueryFieldUnsigned/Signed/AsStrRef via the engine's strtounsigned/strtosigned) and
// the named overloads. Reuse, don't duplicate (roadmap §2).
// (r1683 W10-SVC-15: the header still pointed at the deleted @grb/core package.)
// SPDX-License-Identifier: GPL-2.0-or-later

import { strtosigned, strtounsigned } from "@gemrb-js/formats/core/globals.js";
import { parse2da, Table2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";

/** TableMgr::npos (TableMgr.h:36). */
export const TABLE_NPOS = -1;

/** Table — the faithful TableMgr interface over a core Table2da. */
export class Table {
	/** Accepts a core Table2da, raw 2DA text, or (name, text). */
	constructor(tableOrText, name = "<memory>", aliases = null) {
		// Port deviation (owner directive, rule 25, ORCRACE-1): a profile may name
		// a fallback on one axis of one table. Keep the parsed names and indices intact.
		this.aliases = aliases;
		if (tableOrText instanceof Table2da) {
			this.t = tableOrText;
		} else {
			this.t = parse2da(tableOrText, name);
		}
	}

	/** GetRowCount (2DAImporter.cpp:82–85). */
	getRowCount() {
		return this.t.rowCount;
	}

	/** GetColNamesCount (2DAImporter.cpp:87–90). */
	getColNamesCount() {
		return this.t.columnCountHeader;
	}

	/** GetColumnCount(row=0) (2DAImporter.cpp:98–105). */
	getColumnCount(row = 0) {
		return this.t.columnCount(row);
	}

	/**
	 * QueryField (2DAImporter.cpp:102–114) — numeric (row, column) or named
	 * (rowName, colName) overload; "*" / out-of-range → default.
	 */
	queryField(row, column) {
		if (typeof row === "string") {
			return this.queryField(this.getRowIndex(row), this.getColumnIndex(column));
		}
		// Mixed numeric row + named column: resolve the header name first
		// (upstream's overload pair takes both indexes; callers here mix them).
		if (typeof column === "string") {
			return this.t.queryField(row, this.getColumnIndex(column));
		}
		return this.t.queryField(row, column);
	}

	/** QueryDefault (2DAImporter.cpp:116–119). */
	queryDefault() {
		return this.t.defaultValue;
	}

	/** GetColumnIndex (2DAImporter.cpp:131–140) — npos when absent. */
	getColumnIndex(colname) {
		const index = this.t.columnIndex(colname);
		if (index !== TABLE_NPOS || !this.aliases?.columns) return index;
		const alias = this.aliases.columns[String(colname).toUpperCase()];
		return alias === undefined ? TABLE_NPOS : this.t.columnIndex(alias);
	}

	/** GetRowIndex (2DAImporter.cpp:121–130) — npos when absent. */
	getRowIndex(rowname) {
		const index = this.t.rowIndex(rowname);
		if (index !== TABLE_NPOS || !this.aliases?.rows) return index;
		const alias = this.aliases.rows[String(rowname).toUpperCase()];
		return alias === undefined ? TABLE_NPOS : this.t.rowIndex(alias);
	}

	/** GetColumnName (2DAImporter.cpp:143–149) — "" out of range. */
	getColumnName(index) {
		return this.t.columnNameAt(index);
	}

	/** GetRowName (2DAImporter.cpp:151–157) — "" out of range. */
	getRowName(index) {
		return this.t.rowNameAt(index);
	}

	/** FindTableValue (2DAImporter.cpp:159–183) — numeric or string, by index or name. */
	findTableValue(column, value, start = 0) {
		const index = typeof column === "string" ? this.getColumnIndex(column) : column;
		return this.t.findTableValue(index, value, start);
	}

	/** QueryFieldUnsigned<RET_T> (TableMgr.h:60–64) — strtounsigned, default uint32. */
	queryFieldUnsigned(row, column, bits = 32) {
		return strtounsigned(this.queryField(row, column), bits).val;
	}

	/** QueryFieldSigned<RET_T> (TableMgr.h:66–70) — strtosigned, default int32. */
	queryFieldSigned(row, column, bits = 32) {
		return strtosigned(this.queryField(row, column), bits).val;
	}

	/** QueryFieldAsStrRef (TableMgr.h:72–77) — unsigned dword as strref. */
	queryFieldAsStrRef(row, column) {
		return this.queryFieldUnsigned(row, column);
	}
}
