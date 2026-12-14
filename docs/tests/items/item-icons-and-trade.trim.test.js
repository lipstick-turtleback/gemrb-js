// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/items/item-icons-and-trade.md §"ITM V1 header layout" — the fixed-width
// string law, re-derived (wave 24) because the page used to cite `CString.h:211–214` (`length()`)
// for it. The real chain is:
//   DataStream.h:36       `#define ReadResRef(str) ReadRTrimString(str, str.Size)`
//   DataStream.h:142–146  ReadRTrimString → RTrim(dest)
//   String.h:89–98        RTrim: last non-whitespace kept, an all-delimiter string clears
//   String.h:21–22        WHITESPACE_STRING "\n\t\r " — exactly four characters, no \f, no \v
// The port mirrors it in `ITMImporter.js` (`readRTrimString`: NUL stop, then `[\n\t\r ]+$`), so the
// assertions below are the port's behaviour under the oracle's set. The \f case is the sharp one:
// a `\s`-based trim (the obvious JS shortcut) would eat it and this test goes red.
import assert from "node:assert/strict";
import test from "node:test";
import { ITM_V1, parseItm } from "../../../packages/engine/src/plugins/ITMImporter/ITMImporter.js";

/** A minimal ITM V1 header (0x72 bytes, no extended headers) with the two resref fields set. */
function itm({ replacementItem = "REPL001\u0000", inventoryIcon = "ICONS01\u0000" } = {}) {
	const buf = new Uint8Array(0x72);
	const d = new DataView(buf.buffer);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	text(0, ITM_V1);
	text(0x10, replacementItem);
	d.setUint16(0x1c, 1, true); // itemType
	text(0x22, "1\u0000"); // animationType
	d.setUint32(0x34, 1, true); // price
	d.setUint16(0x38, 1, true); // stackAmount
	text(0x3a, inventoryIcon);
	text(0x44, "GROUN01\u0000");
	d.setUint32(0x64, 0x72, true); // ExtHeaderOffset
	d.setUint16(0x68, 0, true); // ext header count
	d.setUint32(0x6a, 0x72, true); // FeatureBlockOffset
	return buf;
}

test("a resref stops at the first NUL and right-trims space/tab/CR/LF (DataStream.h:36,142–146)", () => {
	const tab = parseItm({ bytes: itm({ inventoryIcon: "SW1H20 \t" }) });
	assert.equal(tab.inventoryIcon, "SW1H20");

	const crlf = parseItm({ bytes: itm({ replacementItem: "AB\r\n\u0000\u0000\u0000" }) });
	assert.equal(crlf.replacementItem, "AB");

	const nul = parseItm({ bytes: itm({ inventoryIcon: "ISW1H20\u0000" }) });
	assert.equal(nul.inventoryIcon, "ISW1H20", "case is preserved");
});

test("a full 8-byte field keeps every byte the trim set does not own (String.h:21–22)", () => {
	const eight = parseItm({ bytes: itm({ inventoryIcon: "ABCDEFGH" }) });
	assert.equal(eight.inventoryIcon, "ABCDEFGH", "no NUL, nothing to trim");

	// \f and \v are NOT in WHITESPACE_STRING (String.h:21–22), so a TRAILING one stays.
	// This is the case a `\s+$` regex (the obvious JS shortcut) gets wrong.
	const form = parseItm({ bytes: itm({ inventoryIcon: "ABCD\f\u0000\u0000\u0000" }) });
	assert.equal(form.inventoryIcon, "ABCD\f");

	const vertical = parseItm({ bytes: itm({ inventoryIcon: "ABCD\v\u0000\u0000\u0000" }) });
	assert.equal(vertical.inventoryIcon, "ABCD\v");
});

test("an all-delimiter field clears to the empty string (RTrim's npos branch, String.h:92–94)", () => {
	const blank = parseItm({ bytes: itm({ inventoryIcon: "  \t\r\n\u0000\u0000\u0000" }) });
	assert.equal(blank.inventoryIcon, "");
});
