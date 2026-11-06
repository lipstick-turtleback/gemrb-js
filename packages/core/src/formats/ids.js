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
	 * @param {Map<string, number>} symbolToValue upper-case keys
	 * @param {Map<number, string>} valueToSymbol
	 */
	constructor(name, symbolToValue, valueToSymbol) {
		this.name = name;
		this.symbolToValue = symbolToValue;
		this.valueToSymbol = valueToSymbol;
	}

	/**
	 * @param {string} symbol
	 * @returns {number|undefined}
	 */
	valueOf(symbol) {
		const key = symbol.toUpperCase();
		const direct = this.symbolToValue.get(key);
		if (direct !== undefined) return direct;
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
	}
	return new IdsTable(name, symbolToValue, valueToSymbol);
}
