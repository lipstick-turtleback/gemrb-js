// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/IDSImporter/IDSImporter.cpp plugins/IDSImporter/IDSImporter.h
// Purpose: IDSImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): the IDS decode now lives HERE, inside the engine
// plugin, mirroring GemRB's IDSImporter.cpp location (owner directive: mirror
// GemRB names/locations; absorb core into engine). Replaces @grb/core
// formats/ids.js. IDS is a text format (GemRB reads it line by line via
// ReadLine, IDSImporter.cpp:17–21); the boot cache supplies the text through
// getText, so the parser keeps its text-in shape. The IdsTable class + parseIds
// are moved verbatim — first-wins forward scan, backward FindString/FindValue,
// prototype stash for the text compiler. BinaryFormatError is a shared core
// primitive (absorbed in P2.3).

import { BinaryFormatError } from "./../../core/errors.js";

export class IdsTable {
	/**
	 * @param {string} name
	 * @param {Map<string, number>} symbolToValue upper-case keys, **first**
	 *   occurrence wins on duplicate symbols — GemRB `GetValue(StringView)`
	 *   scans the pair vector forward (`IDSImporter.cpp:36–43`); stored
	 *   upper-case instead of GemRB's lower-case (display deviation, all
	 *   comparisons are case-insensitive). Symbols carry their parameter
	 *   prototype `"TOODAMAGE(R:TARGET,I:0)"` verbatim, as GemRB does.
	 * @param {Map<number, string>} valueToSymbol first occurrence wins
	 *   (GemRB `GetValue(int)` forward scan, `IDSImporter.cpp:45–52`)
	 * @param {Array<{value: number, symbol: string}>} entries ordered pair
	 *   list mirroring GemRB's `pairs` vector (`IDSImporter.cpp:31`) — the
	 *   base for GemRB's index accessors and backward scans.
	 * @param {Map<string, string>} [prototypes] bare upper-case symbol name →
	 *   lower-case parameter prototype without parentheses
	 *   (`"r:target,i:0"`), the source for GemRB's text script compiler
	 *   (ParseText.cpp) which walks `X:` pairs in order.
	 */
	constructor(name, symbolToValue, valueToSymbol, entries, prototypes) {
		this.name = name;
		this.symbolToValue = symbolToValue;
		this.valueToSymbol = valueToSymbol;
		/** @type {Array<{value: number, symbol: string}>} */
		this.entries = entries ?? [];
		/** @type {Map<string, string>} */
		this.prototypes = prototypes ?? new Map();
	}

	/**
	 * @param {string} symbol
	 * @returns {number|undefined}
	 */
	valueOf(symbol) {
		const key = symbol.toUpperCase();
		const direct = this.symbolToValue.get(key);
		if (direct !== undefined) return direct;
		// Bare name without the prototype suffix (the text compiler and most
		// callers use plain names like "See" / "Opened").
		const base = this.symbolToValue.get(key.split("(")[0]);
		if (base !== undefined) return base;
		// Stored keys may themselves carry the prototype suffix (TRIGGER.ids
		// "See(O:Object*)"); match on their bare part, like GemRB's
		// GetSymbolByName loop over the whole table.
		for (const [stored, value] of this.symbolToValue) {
			if (stored.split("(")[0] === key) return value;
		}
		// GemRB fallback: trailing wildcards, e.g. "SPELL_" prefixes ending in *
		for (const [name, value] of this.symbolToValue) {
			if (name.endsWith("*") && key.startsWith(name.slice(0, -1))) return value;
		}
		return undefined;
	}

	/**
	 * @param {number} value
	 * @returns {string|undefined}
	 */
	symbolOf(value) {
		return this.valueToSymbol.get(value);
	}

	/**
	 * @param {string} symbol
	 * @returns {string|undefined} parameter prototype, `"i:int*"`, lower-case
	 */
	prototypeOf(symbol) {
		return this.prototypes.get(symbol.toUpperCase().split("(")[0]);
	}

	get size() {
		return this.symbolToValue.size;
	}

	/**
	 * GemRB `TableMgr::GetSize()` = raw pair count (duplicates included);
	 * our `size` counts unique upper-case symbols instead — usually equal,
	 * different only when a table lists a symbol or value twice.
	 */
	get pairCount() {
		return this.entries.length;
	}

	/**
	 * GemRB `TableMgr::GetHighestValue()` (`TableMgr.cpp:63–69`): maximum
	 * value over all pairs.
	 * @returns {number}
	 */
	get highestValue() {
		let max = -1;
		for (const { value } of this.entries) if (value > max) max = value;
		return max;
	}

	/**
	 * GemRB `GetStringIndex(i)` (`IDSImporter.cpp:54–60`): ordered pair list
	 * index → symbol (out-of-range → `undefined` vs GemRB's empty string).
	 * @param {number} index
	 * @returns {string|undefined}
	 */
	symbolAt(index) {
		return this.entries[index]?.symbol;
	}

	/**
	 * GemRB `GetValueIndex(i)` (`IDSImporter.cpp:62–66`): ordered pair list
	 * index → value.
	 * @param {number} index
	 * @returns {number|undefined}
	 */
	valueAt(index) {
		return this.entries[index]?.value;
	}

	/**
	 * GemRB `FindString(str)` (`IDSImporter.cpp:71–83`): pair-list index of
	 * the **last** entry whose symbol matches, scanned backward with a
	 * case-insensitive **prefix** comparison (`strnicmp(..., str.length())`).
	 * @param {string} str
	 * @returns {number} -1 when not found (GemRB `npos`)
	 */
	findString(str) {
		// strnicmp against the stored symbol (lower-case since r1507), so the compare
		// stays case-insensitive: IDSImporter.cpp:71–83.
		const needle = str.toUpperCase();
		for (let i = this.entries.length - 1; i >= 0; i--) {
			if (this.entries[i].symbol.toUpperCase().startsWith(needle)) return i;
		}
		return -1;
	}

	/**
	 * GemRB `FindValue(val)` (`IDSImporter.cpp:85–91`): pair-list index of
	 * the **last** entry carrying this value, scanned backward.
	 * @param {number} value
	 * @returns {number} -1 when not found (GemRB `npos`)
	 */
	findValue(value) {
		for (let i = this.entries.length - 1; i >= 0; i--) {
			if (this.entries[i].value === value) return i;
		}
		return -1;
	}
	/** AddSymbol (IDSImporter.cpp:95–98) appends without replacing earlier pairs. */
	addSymbol(symbol, value) {
		// AddSymbol (IDSImporter.cpp:95–98) appends the spelling it was given — it does
		// NOT lower-case, unlike Open(). The indexes stay case-insensitive.
		const name = symbol;
		this.entries.push({ value, symbol: name });
		if (!this.symbolToValue.has(name.toUpperCase()))
			this.symbolToValue.set(name.toUpperCase(), value);
		if (!this.valueToSymbol.has(value)) this.valueToSymbol.set(value, name);
		const paren = name.indexOf("(");
		if (paren > 0) {
			this.prototypes.set(
				// the index key stays upper-case regardless of the stored spelling
				name.slice(0, paren).trim().toUpperCase(),
				name
					.slice(paren + 1)
					.replace(/\)$/, "")
					.toLowerCase(),
			);
		}
	}
}

/**
 * @param {string} text
 * @param {string} [name]
 * @returns {IdsTable}
 */
export function parseIds(text, name = "<memory>") {
	/** @type {Map<string, number>} */
	const symbolToValue = new Map();
	/** @type {Map<number, string>} */
	const valueToSymbol = new Map();
	/** @type {Map<string, string>} */
	const prototypes = new Map();
	/** Ordered pair list mirroring GemRB's `pairs` (IDSImporter.cpp:31). */
	const entries = [];
	const lines = text.split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
		// GemRB skips a physical first line starting with 'I' — the optional
		// `IDS V1.0` header (IDSImporter.cpp:75–80; IESDP ids.txt "file id
		// line"). The C++ checks the untrimmed character; we mirror that.
		if (i === 0 && lines[0][0] === "I") continue;
		const line = lines[i].trim();
		if (line === "" || line.startsWith("#")) continue;
		const sep = line.search(/\s/);
		if (sep === -1) {
			// GemRB tolerates value-only lines by ignoring them.
			continue;
		}
		const token = line.slice(0, sep);
		// Original-game IDS are decimal; GemRB's bundled ones (demo ships a
		// TRIGGER.ids in that style) use 0x-prefixed hex.
		const value = token.toLowerCase().startsWith("0x")
			? Number.parseInt(token, 16)
			: Number.parseInt(token, 10);
		if (Number.isNaN(value)) {
			throw new BinaryFormatError(`Malformed IDS line ${i + 1}: ${line}`, { file: name });
		}
		// StringToLower (IDSImporter.cpp:32): the *stored* symbol is lower-case, which is
		// what GetValue(int)/GetStringIndex return; every lookup below is case-insensitive.
		const symbol = line
			.slice(sep + 1)
			.trim()
			.toLowerCase();
		if (symbol === "") continue;
		entries.push({ value, symbol });
		// GemRB's GetValue scans forward, so the **first** pair wins for both
		// directions (IDSImporter.cpp:36–52); GemRB's FindString/FindValue
		// additionally expose the *last* match (see IdsTable.findString).
		// Census over the BG2 demo KEY's 44 .ids files (2888 pairs): 17
		// duplicate-symbol pairs, 11 resolving differently first-vs-last
		// (e.g. RACE.SHADOW 132 vs 149, PROJECTL.ARROW 1 vs 5) — first-wins
		// is a real behavioral fix, not a corner case.
		const indexKey = symbol.toUpperCase();
		if (!symbolToValue.has(indexKey)) symbolToValue.set(indexKey, value);
		if (!valueToSymbol.has(value)) valueToSymbol.set(value, symbol);
		// ACTION.ids / TRIGGER.ids carry "Name(i:int*,o:object*)" — stash the
		// lower-case prototype for the text script compiler.
		const paren = symbol.indexOf("(");
		if (paren !== -1) {
			const bare = symbol.slice(0, paren).trim().toUpperCase();
			let proto = symbol.slice(paren + 1);
			if (proto.endsWith(")")) proto = proto.slice(0, -1);
			if (bare !== "") prototypes.set(bare, proto.toLowerCase());
		}
	}
	return new IdsTable(name, symbolToValue, valueToSymbol, entries, prototypes);
}
