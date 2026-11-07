/**
 * IDS symbol tables — port of GemRB `plugins/IDSImporter/IDSImporter.cpp`.
 *
 * Text format, one symbol per line: `<value> <SYMBOL>` (value may be
 * negative). Symbols are matched case-insensitively; `SYMBOL_ANYWORD`-style
 * suffix wildcards (used by some IDS files) are supported via `*` suffixes.
 */

import { BinaryFormatError } from "../binary/errors.js";

export class IdsTable {
	/**
	 * @param {string} name
	 * @param {Map<string, number>} symbolToValue upper-case keys; TRIGGER.ids
	 *   / ACTION.ids symbols carry their parameter prototype
	 *   `"TOODAMAGE(R:TARGET,I:0)"`, kept verbatim as GemRB does.
	 * @param {Map<number, string>} valueToSymbol
	 * @param {Map<string, string>} [prototypes] bare upper-case symbol name →
	 *   lower-case parameter prototype without parentheses
	 *   (`"r:target,i:0"`), the source for GemRB's text script compiler
	 *   (ParseText.cpp) which walks `X:` pairs in order.
	 */
	constructor(name, symbolToValue, valueToSymbol, prototypes) {
		this.name = name;
		this.symbolToValue = symbolToValue;
		this.valueToSymbol = valueToSymbol;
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
	const lines = text.split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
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
		const symbol = line
			.slice(sep + 1)
			.trim()
			.toUpperCase();
		if (symbol === "") continue;
		symbolToValue.set(symbol, value);
		valueToSymbol.set(value, symbol);
		// ACTION.ids / TRIGGER.ids carry "Name(i:int*,o:object*)" — stash the
		// lower-case prototype for the text script compiler.
		const paren = symbol.indexOf("(");
		if (paren !== -1) {
			const bare = symbol.slice(0, paren).trim();
			let proto = symbol.slice(paren + 1);
			if (proto.endsWith(")")) proto = proto.slice(0, -1);
			if (bare !== "") prototypes.set(bare, proto.toLowerCase());
		}
	}
	return new IdsTable(name, symbolToValue, valueToSymbol, prototypes);
}
