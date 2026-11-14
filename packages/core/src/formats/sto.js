// GemRB port metadata (generated)
// Upstream: plugins/STOImporter/STOImporter.cpp plugins/STOImporter/STOImporter.h
// Purpose: STOImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// STO (store) reader — the shop/inn/tavern/temple description. Offsets and
// section record sizes verified against iesdp sto_v1.txt and GemRB's
// STOImporter::GetStore sequential read order (STOImporter.cpp:52–140).
//
// Header (0x00–0x9c):
//   0x00 signature+version (8, "STORV1.0"/"STORV1.1")
//   0x08 type (0=Store 1=Tavern 2=Inn 3=Temple 5=Container)
//   0x0c name strref, 0x10 flags, 0x14 sell markup, 0x18 buy markup,
//   0x1c depreciation, 0x20 steal-fail % (word), 0x22 capacity (word),
//   0x2c purchased offset/count, 0x34 sale offset/count, 0x3c lore,
//   0x40 ID price, 0x44 tavern rumours (resref), 0x4c drinks offset/count,
//   0x54 temple rumours (resref), 0x5c room flags, 0x60–0x6c room prices,
//   0x70 cures offset/count.
// Sections: items for sale (28 B), drinks (20 B), cures (12 B), purchased
// (dword item-category array).
// SPDX-License-Identifier: GPL-2.0-or-later

import { UnsupportedFormatError } from "../binary/errors.js";
import { BinaryReader } from "../binary/reader.js";

export const STO_V1 = "STORV1.0";
export const STO_V1_1 = "STORV1.1";

/** Store type (iesdp sto_v1 0x08; GemRB Store::STO_*). */
export const STORE_TYPE = Object.freeze({
	STORE: 0,
	TAVERN: 1,
	INN: 2,
	TEMPLE: 3,
	CONTAINER: 5,
});

/** Header flag bits (iesdp sto_v1 0x10). */
export const STORE_FLAGS = Object.freeze({
	BUY: 1 << 0,
	SELL: 1 << 1,
	IDENTIFY: 1 << 2,
	STEAL: 1 << 3,
	DONATE: 1 << 4,
	CURES: 1 << 5,
	DRINKS: 1 << 6,
	FENCED: 1 << 12,
});

/**
 * @typedef {{ resref: string, expiration: number, charges: [number, number, number], flags: number, stock: number, infinite: boolean }} StoSaleItem
 * @typedef {{ rumour: string, nameStrRef: number, price: number, strength: number }} StoDrink
 * @typedef {{ resref: string, price: number }} StoCure
 * @typedef {{ version: string, type: number, nameStrRef: number, flags: number, sellMarkup: number, buyMarkup: number, depreciation: number, stealFail: number, capacity: number, lore: number, idPrice: number, roomFlags: number, roomPrices: number[], saleItems: StoSaleItem[], drinks: StoDrink[], cures: StoCure[], purchasedCategories: number[] }} Store
 */

/** @param {{ bytes: Uint8Array, name?: string }} source @returns {Store} */
export function parseSto({ bytes, name = "sto" }) {
	const reader = new BinaryReader(bytes, name);
	const version = reader.readText(8);
	if (version !== STO_V1 && version !== STO_V1_1) {
		throw new UnsupportedFormatError(`Unsupported STO version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
	/** @type {Store} */
	const store = {
		version,
		type: reader.readU32(), // 0x08
		nameStrRef: reader.readU32(), // 0x0c
		flags: reader.readU32(), // 0x10
		sellMarkup: reader.readU32(), // 0x14
		buyMarkup: reader.readU32(), // 0x18
		depreciation: reader.readU32(), // 0x1c
		stealFail: reader.readU16(), // 0x20
		capacity: reader.readU16(), // 0x22
	};
	reader.skip(0x2c - 0x24); // 8 unknown bytes
	const purchasedOffset = reader.readU32(); // 0x2c
	const purchasedCount = reader.readU32(); // 0x30
	const saleOffset = reader.readU32(); // 0x34
	const saleCount = reader.readU32(); // 0x38
	store.lore = reader.readU32(); // 0x3c
	store.idPrice = reader.readU32(); // 0x40
	reader.readResRef(); // 0x44 tavern rumours (not consumed)
	const drinksOffset = reader.readU32(); // 0x4c
	const drinksCount = reader.readU32(); // 0x50
	reader.readResRef(); // 0x54 temple rumours (not consumed)
	store.roomFlags = reader.readU32(); // 0x5c
	store.roomPrices = [
		reader.readU32(), // 0x60 peasant
		reader.readU32(), // 0x64 merchant
		reader.readU32(), // 0x68 noble
		reader.readU32(), // 0x6c royal
	];
	const curesOffset = reader.readU32(); // 0x70
	const curesCount = reader.readU32(); // 0x74

	store.saleItems = [];
	reader.seek(saleOffset);
	for (let i = 0; i < saleCount; i++) {
		store.saleItems.push({
			resref: reader.readResRef(),
			expiration: reader.readU16(),
			charges: [reader.readU16(), reader.readU16(), reader.readU16()],
			flags: reader.readU32(),
			stock: reader.readU32(),
			infinite: reader.readU32() !== 0,
		});
	}
	store.drinks = [];
	reader.seek(drinksOffset);
	for (let i = 0; i < drinksCount; i++) {
		store.drinks.push({
			rumour: reader.readResRef(),
			nameStrRef: reader.readU32(),
			price: reader.readU32(),
			strength: reader.readU32(),
		});
	}
	store.cures = [];
	reader.seek(curesOffset);
	for (let i = 0; i < curesCount; i++) {
		store.cures.push({ resref: reader.readResRef(), price: reader.readU32() });
	}
	store.purchasedCategories = [];
	reader.seek(purchasedOffset);
	for (let i = 0; i < purchasedCount; i++) {
		store.purchasedCategories.push(reader.readU32());
	}
	return store;
}
