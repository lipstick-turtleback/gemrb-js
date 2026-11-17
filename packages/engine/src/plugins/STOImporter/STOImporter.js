// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/STOImporter/STOImporter.cpp plugins/STOImporter/STOImporter.h
// Purpose: STOImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): the STO byte decode now lives HERE, inside the
// engine plugin, reading through the faithful core/Streams DataStream — exactly
// GemRB's STOImporter.cpp shape (decode + import in one file). It replaces the
// invented @grb/core formats/sto.js + BinaryReader (owner directive: mirror
// GemRB names/locations; absorb core into engine). Field order/offsets are the
// verified iesdp sto_v1.txt + STOImporter::Open read order; the record shape is
// unchanged so the engine Store mount and the boot prefetch cache are unaffected.
//
// Deviation (parser layer, carried over): a bad signature throws rather than
// returning null like GemRB's Open — the boot cache catches it and caches null.

import { GEM_STREAM_START } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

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

/** STOImporter::Open (STOImporter.cpp:38–155) — the header + section decode.
 * @param {{ bytes: Uint8Array, name?: string }} source @returns {Store} */
export function parseSto({ bytes, name = "sto" }) {
	const s = new MemoryStream(name, bytes);
	const version = s.readRTrimString(8);
	if (version !== STO_V1 && version !== STO_V1_1) {
		throw new Error(`Unsupported STO version ${JSON.stringify(version)} (${name})`);
	}
	/** @type {Store} */
	const store = {
		version,
		type: s.readDword(), // 0x08
		nameStrRef: s.readDword(), // 0x0c
		flags: s.readDword(), // 0x10
		sellMarkup: s.readDword(), // 0x14
		buyMarkup: s.readDword(), // 0x18
		depreciation: s.readDword(), // 0x1c
		stealFail: s.readWord(), // 0x20
		capacity: s.readWord(), // 0x22
	};
	s.read(0x2c - 0x24); // 8 unknown bytes
	const purchasedOffset = s.readDword(); // 0x2c
	const purchasedCount = s.readDword(); // 0x30
	const saleOffset = s.readDword(); // 0x34
	const saleCount = s.readDword(); // 0x38
	store.lore = s.readDword(); // 0x3c
	store.idPrice = s.readDword(); // 0x40
	s.readResRef(); // 0x44 tavern rumours (not consumed)
	const drinksOffset = s.readDword(); // 0x4c
	const drinksCount = s.readDword(); // 0x50
	s.readResRef(); // 0x54 temple rumours (not consumed)
	store.roomFlags = s.readDword(); // 0x5c
	store.roomPrices = [
		s.readDword(), // 0x60 peasant
		s.readDword(), // 0x64 merchant
		s.readDword(), // 0x68 noble
		s.readDword(), // 0x6c royal
	];
	const curesOffset = s.readDword(); // 0x70
	const curesCount = s.readDword(); // 0x74

	store.saleItems = [];
	s.seek(saleOffset, GEM_STREAM_START);
	for (let i = 0; i < saleCount; i++) {
		store.saleItems.push({
			resref: s.readResRef(),
			expiration: s.readWord(),
			charges: [s.readWord(), s.readWord(), s.readWord()],
			flags: s.readDword(),
			stock: s.readDword(),
			infinite: s.readDword() !== 0,
		});
	}
	store.drinks = [];
	s.seek(drinksOffset, GEM_STREAM_START);
	for (let i = 0; i < drinksCount; i++) {
		store.drinks.push({
			rumour: s.readResRef(),
			nameStrRef: s.readDword(),
			price: s.readDword(),
			strength: s.readDword(),
		});
	}
	store.cures = [];
	s.seek(curesOffset, GEM_STREAM_START);
	for (let i = 0; i < curesCount; i++) {
		store.cures.push({ resref: s.readResRef(), price: s.readDword() });
	}
	store.purchasedCategories = [];
	s.seek(purchasedOffset, GEM_STREAM_START);
	for (let i = 0; i < purchasedCount; i++) {
		store.purchasedCategories.push(s.readDword());
	}
	return store;
}
