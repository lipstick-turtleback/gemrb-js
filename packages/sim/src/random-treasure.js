// Random-treasure resolver: the law of Interface::ReadItemTable
// (Interface.cpp:3158), Interface::ReadRandomItems (Interface.cpp:3190)
// and Interface::ResolveRandomItem (Interface.cpp:3407). ARE ITEM blocks
// that name a randitem.2da row rather than an ITM file are resolved once
// at mount time — GemRB does it inside core->ReadItem, which
// AREImporter.cpp:790 calls for every container item.
// SPDX-License-Identifier: GPL-2.0-or-later

import { roll } from "./rng.js";

/**
 * Interface.h:132–138: WeightOdds is set only when the column count is
 * odd AND the first column's label parses as 2 ("instead of 1d19 we
 * calculate with 2d10", Interface.cpp:3415).
 * @param {string[]} refs
 * @param {number} label atoi(ColumnName(0)) — Interface.cpp:3172
 */
function itemList(refs, label) {
	return { refs, weightOdds: (refs.length & 1) === 1 && label === 2 };
}

/** strtounsigned(base 10): leading digits, rest ignored. */
function parseUnsigned(text) {
	const m = /^\s*(\d+)/.exec(text);
	return m ? Number.parseInt(m[1], 10) : 0;
}

export class RandomTreasure {
	/**
	 * @param {{
	 *   tableLoader: { load: (resRef: string) => Promise<object|null> },
	 *   rng: () => number,
	 *   difflev?: number,           // GemRB vars.Get("Nightmare Mode", 0)
	 *   hasItem?: (resRef: string) => Promise<boolean>,
	 *   log?: (level: string, tag: string, fmt: string, ...args: unknown[]) => void,
	 * }} opts
	 */
	constructor({ tableLoader, rng, difflev = 0, hasItem = async () => true, log = () => {} }) {
		this.tableLoader = tableLoader;
		this.rng = rng;
		this.difflev = difflev;
		this.hasItem = hasItem;
		this.log = log;
		/** @type {Map<string, {refs: string[], weightOdds: boolean}>|null} Interface.cpp:3133 RtRows */
		this.rtRows = null;
		/** randitem.2da [0][0] — Interface.cpp:3199 */
		this.goldResRef = "";
	}

	/** Interface.cpp:3190 ReadRandomItems — once per boot, before any resolve. */
	async load() {
		const tab = await this.tableLoader.load("randitem");
		if (!tab) {
			this.log("random-treasure: randitem.2da missing; random items stay unresolved");
			return false;
		}
		let diff = this.difflev;
		if (diff >= tab.columns.length) diff = tab.columns.length - 1; // Interface.cpp:3196
		const firstRow = tab.getRowByIndex(0);
		this.goldResRef = firstRow?.[0] ?? ""; // Interface.cpp:3199 QueryField(0,0)
		if (this.goldResRef === "*" || this.goldResRef === "") return false; // Interface.cpp:3200 IsStar
		this.rtRows = new Map();
		const refRow = tab.getRowByIndex(1) ?? [];
		const countCell = refRow[diff] ?? "";
		const n = Number.parseInt(countCell, 10);
		if (!(n >= 1)) {
			// Interface.cpp:3205: not a count — read the table itself, keyed by row name.
			return this.readItemTable(countCell, "");
		}
		// Interface.cpp:3208: at most five treasure families.
		const families = Math.min(n, 5);
		for (let i = families - 1; i >= 0; i--) {
			const row = tab.getRowByIndex(2 + i);
			const tableName = row?.[diff] ?? "";
			await this.readItemTable(tableName, tab.rowNames[2 + i] ?? "");
		}
		return true;
	}

	/** Interface.cpp:3158 ReadItemTable — register every row under a generated key. */
	async readItemTable(tableName, prefix) {
		if (!tableName || this.rtRows === null) return false;
		const tab = await this.tableLoader.load(tableName);
		if (!tab) return false;
		const label = Number.parseInt(tab.columns[0] ?? "", 10) || 0; // Interface.cpp:3172
		for (let j = 0; j < tab.rowCount; j++) {
			const row = tab.getRowByIndex(j) ?? [];
			if (row.length < 1) continue; // Interface.cpp:3169 l < 1
			// Interface.cpp:3164: with a prefix the key is Prefix + row index padded to 2,
			// wrapping mod 100 (row 100 → 00).
			const key = prefix ? `${prefix}${String((j + 1) % 100).padStart(2, "0")}` : tab.rowNames[j];
			this.rtRows.set(String(key).toUpperCase(), itemList(row.slice(), label));
		}
		return true;
	}

	/**
	 * Interface.cpp:3407 ResolveRandomItem. @param {{resref: string, expired: number, usages: number[], flags: number}} item
	 * @returns {Promise<object|null>} resolved item, or null when GemRB drops it (ReadItem returns nullptr → AddItem skips it).
	 */
	async resolve(item) {
		// Interface.cpp:3410: no tables loaded → everything is already concrete.
		if (!this.rtRows || this.rtRows.size === 0) return item;
		let resref = item.resref;
		const usages = [...(item.usages ?? [0, 0, 0])];
		for (let loop = 0; loop < 10; loop++) {
			const entry = this.rtRows.get(resref.toUpperCase());
			if (!entry) {
				// Interface.cpp:3416: validate as a real item; malformed/placeholder → drop.
				const exists = await this.hasItem(resref);
				if (!exists) {
					this.log(`random-treasure: nonexistent random item (bad table entry): ${resref}`);
					return null;
				}
				return { ...item, resref, usages };
			}
			const picked = this.pickFromRow(entry);
			// Interface.cpp:3435 "UP" chains are IWD2-only (UpgradeRandomItem).
			// Deviation: BG2 never has them; a pick of "UP" drops the item.
			if (picked === "UP" && resref.endsWith("_")) return null;
			const star = picked.indexOf("*");
			const stacked = star !== -1;
			const parts = stacked ? [picked.slice(0, star), picked.slice(star + 1)] : [picked];
			// Interface.cpp:3445: gold iff the whole (single) part is digits.
			if (!stacked && /^\d+$/.test(parts[0].trim())) {
				resref = this.goldResRef; // Interface.cpp:3451
				usages[0] = parseUnsigned(parts[0]);
				continue;
			}
			if (parts[0] === "no_drop") return null; // Interface.cpp:3453
			resref = parts[0];
			if (stacked) {
				// Interface.cpp:3457: Usages[0] = RAND(1, diceSides) for a stack.
				usages[0] = 1 + Math.floor(this.rng() * parseUnsigned(parts[1]));
			}
		}
		// Interface.cpp:3470 loop guard.
		this.log(`random-treasure: loop detected while generating random item: ${resref}`);
		return null;
	}

	/** Interface.cpp:3412 pickFromRow. */
	pickFromRow(entry) {
		const n = entry.refs.length;
		const idx = entry.weightOdds ? roll(this.rng, 2, (n + 1) >> 1, -2) : roll(this.rng, 1, n, -1);
		return entry.refs[idx] ?? entry.refs[0];
	}
}
