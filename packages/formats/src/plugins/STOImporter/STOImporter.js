// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/STOImporter/STOImporter.cpp plugins/STOImporter/STOImporter.h
// Purpose: STOImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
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

import { ByteWriter } from "../../core/Streams/ByteWriter.js";
import { GEM_STREAM_START, StreamError } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";

export const STO_V1 = "STORV1.0";
export const STO_V1_1 = "STORV1.1";
export const STO_V0 = "STORV0.0"; // GemRB internal layout (STOImporter.cpp:38 — version 0)
export const STO_V9 = "STORV9.0"; // IWD/IWD2 stores (STOImporter.cpp:36 — version 90)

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

/**
 * A fixed-size header field: upstream `str->Read(dst, n)` leaves the destination untouched
 * when the stream is exhausted (MemoryStream::Read → StreamError), so a truncated file keeps
 * zeros here and the parse continues instead of throwing.
 * @param {import("../../core/Streams/MemoryStream.js").MemoryStream} s
 * @param {number} length
 */
function readFixed(s, length) {
	const bytes = s.read(length);
	return bytes === StreamError ? new Uint8Array(length) : new Uint8Array(bytes);
}

/** STOImporter::Open (STOImporter.cpp:22–46) + GetStore (STOImporter.cpp:48–152) — the header + section decode.
 * @param {{ bytes: Uint8Array, name?: string }} source @returns {Store} */
export function parseSto({ bytes, name = "sto" }) {
	const s = new MemoryStream(name, bytes);
	const version = s.readRTrimString(8);
	// STOImporter.cpp:31–45 accepts STORV1.0 (10), STORV1.1 (11), STORV9.0 (90, IWD/IWD2)
	// and STORV0.0 (0, GemRB internal — what PutStore writes when SaveAsOriginal is off).
	if (version !== STO_V1 && version !== STO_V1_1 && version !== STO_V9 && version !== STO_V0) {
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
	store.unknown = new Uint8Array(s.read(0x2c - 0x24)); // 8 unknown bytes, written back
	const purchasedOffset = s.readDword(); // 0x2c
	const purchasedCount = s.readDword(); // 0x30
	const saleOffset = s.readDword(); // 0x34
	const saleCount = s.readDword(); // 0x38
	store.lore = s.readDword(); // 0x3c
	store.idPrice = s.readDword(); // 0x40
	store.rumoursTavern = s.readResRef(); // 0x44
	const drinksOffset = s.readDword(); // 0x4c
	const drinksCount = s.readDword(); // 0x50
	store.rumoursTemple = s.readResRef(); // 0x54
	store.roomFlags = s.readDword(); // 0x5c
	store.roomPrices = [
		s.readDword(), // 0x60 peasant
		s.readDword(), // 0x64 merchant
		s.readDword(), // 0x68 noble
		s.readDword(), // 0x6c royal
	];
	const curesOffset = s.readDword(); // 0x70
	const curesCount = s.readDword(); // 0x74
	// STOImporter.cpp:92 — s->unknown2, 36 bytes of padding (0x78..0x9b); PutHeader writes
	// them back from unknown3 ("use these as padding", :316), upstream's own split.
	store.unknown2 = readFixed(s, 36);
	// STOImporter.cpp:94–99 — IWD/IWD2 stores carry the real capacity as a dword after the
	// padding (the header word at 0x22 is "overwritten for V9.0", :70) plus 80 filler bytes
	// that are written back verbatim when saving as original.
	if (version === STO_V9) {
		store.capacity = s.readDword() & 0xffff;
		store.unknown3 = readFixed(s, 80);
	}

	store.saleItems = [];
	s.seek(saleOffset, GEM_STREAM_START);
	for (let i = 0; i < saleCount; i++) {
		const it = {
			resref: s.readResRef(),
			expiration: s.readWord(),
			charges: [s.readWord(), s.readWord(), s.readWord()],
			flags: s.readDword(),
			// STOImporter.cpp:164–166 — "if there was no item on stock, how could this
			// be 0": 0 is hack-fixed to 1
			stock: s.readDword() || 1,
			// ieDwordSigned InfiniteSupply (STOImporter.cpp:168–176)
			infiniteSupply: s.readDword() | 0,
		};
		// STOImporter.cpp:177–194 — the version switch on InfiniteSupply, per item:
		// version 0 (GemRB internal) keeps the raw value; the default branch (V1.0,
		// V9.0, …) maps any nonzero to -1; case 11 (PST) does the same and then reads
		// the trigger strref (tmp), which overrides when > 0, plus 56 B unknown2.
		if (version !== STO_V0 && it.infiniteSupply !== 0) it.infiniteSupply = -1;
		if (version === STO_V1_1) {
			const tmp = s.readDword() | 0;
			if (tmp > 0) it.infiniteSupply = tmp;
			it.unknown2 = new Uint8Array(s.read(56));
		}
		store.saleItems.push(it);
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

/**
 * CalculateStoredFileSize + PutStore (STOImporter.cpp:219–370): the live store as STO
 * bytes. The original (10/11) and GemRB (0) layouts are written.
 * @param {import("@gemrb-js/engine/core/Store.js").Store} store
 */
export function putStore(store) {
	const version = store.version;
	if (version !== 10 && version !== 11 && version !== 90 && version !== 0)
		throw new Error(`Cannot write STO version ${version}`);
	// CalculateStoredFileSize (STOImporter.cpp:222–252): header, drinks, cures, purchased
	// categories, then items. IWD/IWD2 stores (90) add "capacity on a dword and 80 bytes of
	// crap" to the header (:228–230).
	const headerSize = version === 90 ? 156 + 84 : 156;
	store.DrinksOffset = headerSize;
	store.DrinksCount = store.drinks.length;
	store.CuresOffset = store.DrinksOffset + store.DrinksCount * 20;
	store.CuresCount = store.cures.length;
	store.PurchasedCategoriesOffset = store.CuresOffset + store.CuresCount * 12;
	store.PurchasedCategoriesCount = store.purchased_categories.length;
	store.ItemsOffset = store.PurchasedCategoriesOffset + store.PurchasedCategoriesCount * 4;

	const w = new ByteWriter();
	// PutHeader (:264–314): "STORV" + major.minor of the version
	for (const c of `STORV${Math.trunc(version / 10)}.${version % 10}`) w.u8(c.charCodeAt(0));
	w.u32(store.Type)
		.u32(store.StoreName >>> 0)
		.u32(store.Flags >>> 0);
	w.u32(store.SellMarkup).u32(store.BuyMarkup).u32(store.DepreciationRate);
	// PutHeader (:281–288) — the capacity word is version-gated: only 10 (bg2) and
	// 0 (gemrb) carry it; every other version writes a literal 0. r1684 W10-PLG-14:
	// the port wrote `store.Capacity` for all versions, so a PST V1.1 save gained a
	// capacity its format never stored.
	w.u16(store.StealFailureChance);
	w.u16(version === 10 || version === 0 ? store.Capacity : 0);
	w.bytes(store.unknown ?? new Uint8Array(8));
	w.u32(store.PurchasedCategoriesOffset).u32(store.PurchasedCategoriesCount);
	w.u32(store.ItemsOffset).u32(store.items.length);
	w.u32(store.Lore).u32(store.IDPrice);
	w.resRef(store.RumoursTavern ?? "");
	w.u32(store.DrinksOffset).u32(store.DrinksCount);
	w.resRef(store.RumoursTemple ?? "");
	w.u32(store.AvailableRooms);
	for (let i = 0; i < 4; i++) w.u32(store.RoomPrices[i] ?? 0);
	w.u32(store.CuresOffset).u32(store.CuresCount);
	// PutHeader (STOImporter.cpp:264–314, tail :308–313): unknown3 is the 36-byte padding ("use these as
	// padding") and, for version 90 only, the capacity dword plus the 80 original fillers.
	w.bytes((store.unknown3 ?? new Uint8Array(80)).subarray(0, 36));
	if (version === 90) {
		w.u32(store.Capacity >>> 0);
		w.bytes(store.unknown3 ?? new Uint8Array(80));
	}
	// PutDrinks, PutCures, PutPurchasedCategories, PutItems (:344–352, :336–342, :257–262, :316–334)
	for (const d of store.drinks) {
		w.resRef(d.RumourResRef ?? d.rumour ?? "");
		w.u32((d.DrinkName ?? d.nameStrRef) >>> 0)
			.u32(d.Price ?? d.price)
			.u32(d.Strength ?? d.strength);
	}
	for (const c of store.cures) w.resRef(c.CureResRef).u32(c.Price);
	for (const category of store.purchased_categories) w.u32(category);
	for (const it of store.items) {
		w.resRef(it.ItemResRef).u16(it.PurchasedAmount);
		for (let i = 0; i < 3; i++) w.u16(it.Usages[i] ?? 0);
		w.u32(it.Flags >>> 0).u32(it.AmountInStock);
		// PutItems (STOImporter.cpp:316–334, :326–332): version 11 writes InfiniteSupply twice
		// (upstream's own double-write) plus the 56 B unknown2 tail; others write it once
		if (version === 11) {
			w.u32(it.InfiniteSupply >>> 0).u32(it.InfiniteSupply >>> 0);
			w.bytes((it.unknown2 ?? new Uint8Array(56)).subarray(0, 56));
		} else {
			w.u32(it.InfiniteSupply >>> 0);
		}
	}
	return w.build();
}
