// STO v1 parser — synthetic fixture mirroring iesdp sto_v1.txt section
// layout (header 0x9c, sale 28 B, drink 20 B, cure 12 B, purchased dwords),
// plus signature gating. SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	parseSto,
	STO_V1,
	STORE_FLAGS,
	STORE_TYPE,
} from "../src/plugins/STOImporter/STOImporter.js";

function writeAscii(dv, offset, text, len) {
	for (let i = 0; i < len; i++) dv.setUint8(offset + i, i < text.length ? text.charCodeAt(i) : 0);
}

/** Build a minimal STO v1.0 with the given sections. */
function buildSto({ sale = [], drinks = [], cures = [], purchased = [] } = {}) {
	const headerSize = 0x9c;
	const saleOffset = headerSize;
	const drinksOffset = saleOffset + sale.length * 28;
	const curesOffset = drinksOffset + drinks.length * 20;
	const purchasedOffset = curesOffset + cures.length * 12;
	const size = purchasedOffset + purchased.length * 4;
	const buf = new ArrayBuffer(size);
	const dv = new DataView(buf);
	writeAscii(dv, 0, STO_V1, 8);
	dv.setUint32(0x08, STORE_TYPE.STORE, true);
	dv.setUint32(0x0c, 1234, true); // name strref
	dv.setUint32(0x10, STORE_FLAGS.BUY | STORE_FLAGS.SELL | STORE_FLAGS.IDENTIFY, true);
	dv.setUint32(0x14, 150, true); // sell markup
	dv.setUint32(0x18, 50, true); // buy markup
	dv.setUint32(0x1c, 10, true); // depreciation
	dv.setUint16(0x20, 25, true); // steal fail
	dv.setUint16(0x22, 0, true); // capacity unlimited
	dv.setUint32(0x2c, purchasedOffset, true);
	dv.setUint32(0x30, purchased.length, true);
	dv.setUint32(0x34, saleOffset, true);
	dv.setUint32(0x38, sale.length, true);
	dv.setUint32(0x3c, 40, true); // lore
	dv.setUint32(0x40, 100, true); // id price
	dv.setUint32(0x4c, drinksOffset, true);
	dv.setUint32(0x50, drinks.length, true);
	dv.setUint32(0x5c, 0, true); // room flags
	dv.setUint32(0x70, curesOffset, true);
	dv.setUint32(0x74, cures.length, true);
	sale.forEach((it, i) => {
		const o = saleOffset + i * 28;
		writeAscii(dv, o, it.resref, 8);
		dv.setUint16(o + 0x08, it.expiration ?? 0, true);
		dv.setUint16(o + 0x0a, it.charges?.[0] ?? 0, true);
		dv.setUint16(o + 0x0c, it.charges?.[1] ?? 0, true);
		dv.setUint16(o + 0x0e, it.charges?.[2] ?? 0, true);
		dv.setUint32(o + 0x10, it.flags ?? 1, true);
		dv.setUint32(o + 0x14, it.stock ?? 1, true);
		dv.setUint32(o + 0x18, (it.infiniteSupply ?? 0) >>> 0, true); // ieDwordSigned: -1 = infinite
	});
	drinks.forEach((d, i) => {
		const o = drinksOffset + i * 20;
		writeAscii(dv, o, d.rumour, 8);
		dv.setUint32(o + 0x08, d.nameStrRef, true);
		dv.setUint32(o + 0x0c, d.price, true);
		dv.setUint32(o + 0x10, d.strength, true);
	});
	cures.forEach((c, i) => {
		const o = curesOffset + i * 12;
		writeAscii(dv, o, c.resref, 8);
		dv.setUint32(o + 0x08, c.price, true);
	});
	purchased.forEach((p, i) => {
		dv.setUint32(purchasedOffset + i * 4, p, true);
	});
	return new Uint8Array(buf);
}

test("parseSto reads header, sale, drinks, cures and purchased categories", () => {
	const bytes = buildSto({
		sale: [
			{ resref: "SW1H01", stock: 3, infiniteSupply: 0, charges: [1, 0, 0] },
			{ resref: "POTN08", stock: 0, infiniteSupply: -1 },
		],
		drinks: [{ rumour: "RUMOUR1", nameStrRef: 55, price: 5, strength: 2 }],
		cures: [{ resref: "SPIN938", price: 50 }],
		purchased: [0x02, 0x05],
	});
	const s = parseSto({ bytes, name: "TESTSTO" });
	assert.equal(s.version, STO_V1);
	assert.equal(s.type, STORE_TYPE.STORE);
	assert.equal(s.nameStrRef, 1234);
	assert.equal(s.sellMarkup, 150);
	assert.equal(s.buyMarkup, 50);
	assert.equal(s.stealFail, 25);
	assert.equal(s.lore, 40);
	assert.equal(s.idPrice, 100);
	assert.ok(s.flags & STORE_FLAGS.BUY);
	assert.ok(s.flags & STORE_FLAGS.SELL);
	assert.equal(s.saleItems.length, 2);
	assert.equal(s.saleItems[0].resref, "SW1H01");
	assert.equal(s.saleItems[0].stock, 3);
	assert.equal(s.saleItems[0].infiniteSupply, 0);
	assert.deepEqual(s.saleItems[0].charges, [1, 0, 0]);
	assert.equal(s.saleItems[1].infiniteSupply, -1); // 0xffffffff read as ieDwordSigned
	assert.equal(s.drinks.length, 1);
	assert.equal(s.drinks[0].price, 5);
	assert.equal(s.drinks[0].nameStrRef, 55);
	assert.equal(s.cures.length, 1);
	assert.equal(s.cures[0].resref, "SPIN938");
	assert.equal(s.cures[0].price, 50);
	assert.deepEqual(s.purchasedCategories, [0x02, 0x05]);
});

test("parseSto handles empty sections", () => {
	const s = parseSto({ bytes: buildSto({}) });
	assert.deepEqual(s.saleItems, []);
	assert.deepEqual(s.drinks, []);
	assert.deepEqual(s.cures, []);
	assert.deepEqual(s.purchasedCategories, []);
});

test("parseSto rejects a bad signature", () => {
	const bytes = buildSto({});
	bytes[0] = 0x58; // corrupt 'S'
	assert.throws(() => parseSto({ bytes }), /Unsupported STO version/);
});
