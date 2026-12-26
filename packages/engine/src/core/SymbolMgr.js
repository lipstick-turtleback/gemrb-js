// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/SymbolMgr.h
// Purpose: SymbolMgr declarations for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB core/SymbolMgr.h (round 378, wave 8).
//
// Abstract loader for symbol tables (.IDS files). A Plugin subclass. GemRB
// overloads GetValue (StringView→int at :31, int→string at :32); JS collapses
// the pair into one getValue(key) that dispatches on the argument type — the
// concrete IDS loader implements both directions.

import { Plugin } from "@gemrb-js/formats/core/Plugin.js";

/** SymbolMgr (SymbolMgr.h:27–40). */
export class SymbolMgr extends Plugin {
	/** Open (SymbolMgr.h:29) — read a symbol table from a stream. */
	open(_stream) {
		throw new Error("SymbolMgr.open is abstract — a concrete importer must override it");
	}

	/** GetValue (SymbolMgr.h:31–32) — string→value, or value→string by type. */
	getValue(_key) {
		throw new Error("SymbolMgr.getValue is abstract — a concrete importer must override it");
	}

	/** GetStringIndex (SymbolMgr.h:33) — the string at a table index. */
	getStringIndex(_index) {
		throw new Error("SymbolMgr.getStringIndex is abstract — a concrete importer must override it");
	}

	/** GetValueIndex (SymbolMgr.h:34) — the value at a table index. */
	getValueIndex(_index) {
		throw new Error("SymbolMgr.getValueIndex is abstract — a concrete importer must override it");
	}

	/** FindValue (SymbolMgr.h:35) — index of a value, -1 when absent. */
	findValue(_val) {
		throw new Error("SymbolMgr.findValue is abstract — a concrete importer must override it");
	}

	/** FindString (SymbolMgr.h:36) — index of a string, -1 when absent. */
	findString(_str) {
		throw new Error("SymbolMgr.findString is abstract — a concrete importer must override it");
	}

	/** AddSymbol (SymbolMgr.h:37) — insert a string/value pair. */
	addSymbol(_str, _val) {
		throw new Error("SymbolMgr.addSymbol is abstract — a concrete importer must override it");
	}

	/** GetSize (SymbolMgr.h:38) — number of symbols. */
	getSize() {
		throw new Error("SymbolMgr.getSize is abstract — a concrete importer must override it");
	}

	/** GetHighestValue (SymbolMgr.h:39) — the largest symbol value. */
	getHighestValue() {
		throw new Error("SymbolMgr.getHighestValue is abstract — a concrete importer must override it");
	}
}
