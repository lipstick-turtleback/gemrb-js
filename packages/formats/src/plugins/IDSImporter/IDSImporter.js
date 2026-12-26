// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/IDSImporter/IDSImporter.cpp plugins/IDSImporter/IDSImporter.h
// Purpose: IDSImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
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

import { strtosigned, strtounsigned } from "../../core/globals.js";
import { explode } from "../../core/Strings/String.js";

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
		// IDSImporter::GetValue (IDSImporter.cpp:39–46): a plain case-insensitive
		// forward scan over the stored symbols, first match wins, -1 on miss.
		// No bare-name or trailing-'*' wildcard fallbacks exist upstream.
		return this.symbolToValue.get(symbol.toUpperCase());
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
	 * GemRB `GetHighestValue()` (`IDSImporter.cpp:100–115`): seed from the **last** pair and
	 * scan backwards, so an all-negative table answers its largest value (the `-1` is only
	 * the empty-table fallback). 0 of 241 shipped+vendored IDS tables distinguish the two
	 * seeds (measured 2026-12-14), which is why the `-1` seed survived — but it is a wrong
	 * answer for a table of negatives, and `Actor.cpp:2290–2302`'s `numstates > 0` guard is
	 * the only consumer that would have noticed.
	 * @returns {number}
	 */
	get highestValue() {
		if (this.entries.length === 0) return -1;
		let max = this.entries[this.entries.length - 1].value;
		for (let i = this.entries.length - 2; i >= 0; i--) {
			const value = this.entries[i].value;
			if (value > max) max = value;
		}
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
	// DataStream::ReadLine on the text path (`core/Streams/DataStream.cpp:110–146`), the same
	// law `2DAImporter.js` `readLines` and `INIImporter.js`'s `open` apply: `\r\n` is one
	// terminator, a LONE `\r` ends a line too (`:124–133`), and every TAB becomes a SPACE as
	// the buffer fills (`:138–140`) — so `IDSImporter.cpp:26–29`'s `Explode(line, ' ', 1)`
	// never sees a tab, which is why the vendored `unhardcoded/{iwd2,pst}/effects.ids` bind
	// (370 of iwd2's 375 and 215 of pst's 215, measured 2026-12-14). PARS-1, 2026-12-14: the
	// port used to split on `/\r?\n/` (a CR-only file lost its whole table) and `trim()` the
	// line before the comment test.
	const lines = text.split(/\r\n|\r|\n/).map((l) => l.replace(/\t/g, " "));
	// Bound: one pass over the split lines, each consumed once; `explode` walks its line once.
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		// GemRB skips a physical first line starting with 'I' — the optional
		// `IDS V1.0` header (IDSImporter.cpp:75–80; IESDP ids.txt "file id
		// line"). The C++ checks the untrimmed character; we mirror that.
		if (i === 0 && line[0] === "I") continue;
		// IDSImporter.cpp:21–23 — both tests read the RAW `line[0]`: `ReadLine` does not trim,
		// so an indented `#` is data (value 0, symbol "comment"), not a comment.
		if (line.length === 0 || line[0] === "#") continue;
		// IDSImporter.cpp:26–28 — `Explode<std::string, std::string>(line, ' ', 1)`
		// (String.h:121–164): leading whitespace is skipped, the first token is the value and
		// the trimmed remainder is the symbol; fewer than two parts is a bad line, ignored.
		const parts = explode(line, " ", 1);
		if (parts.length < 2) continue;
		// IDSImporter.cpp:41 — strtosigned<int>(parts[0], nullptr, 0): base-0
		// strtol semantics (leading 0 = octal, 0x = hex, sign handled) and
		// garbage parses as 0 without failing.
		// Port deviation (IDS-HIGH-1, AGENTS.md rule 25): a flag with bit 31 keeps its bits, as the
		// same number has in a compiled script. The clamp of strtosigned (globals.h:166) turned
		// 0x80000000 and state.ids' 0x80101FEF (CD_STATE_NOTVALID) both into 0x7fffffff: any state.
		const wide = strtounsigned(parts[0], 32, 0).val;
		const value =
			wide > 0x7fffffff && !parts[0].startsWith("-") ? wide | 0 : strtosigned(parts[0], 32, 0).val;
		// StringToLower (IDSImporter.cpp:32): the *stored* symbol is lower-case, which is
		// what GetValue(int)/GetStringIndex return; every lookup below is case-insensitive.
		let tail = parts[1];
		// Port deviation (owner directive 2026-12-12, AGENTS.md rule 25; PSTEE-2): a `//` starts a
		// comment that runs to the end of the row. IDSImporter.cpp:26–33 keeps it in the symbol, but
		// PST:EE's projectl.ids (76 of 81 rows, e.g. `23  spwi101  // chromatic orb …`) needs it cut,
		// and NearInfinity (src/org/infinity/util/IdsMap.java:187–191) and WeiDU
		// (src/idslexer.mll:24) both cut it. No other known IDS file contains `//`
		// (audit-pstee-projectl-2026-12-14.md).
		const comment = tail.indexOf("//");
		if (comment !== -1) tail = tail.slice(0, comment);
		const symbol = tail.trim().toLowerCase();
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
