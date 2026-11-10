// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { BinaryFormatError, parseGamNpcRoster } from "@grb/core";

test("BG2 GAM roster reads external and embedded creatures and checks bounds", () => {
	const table = 0xb4;
	const stride = 0x160;
	const embedded = table + 2 * stride;
	const bytes = new Uint8Array(embedded + 8);
	const view = new DataView(bytes.buffer);
	const put = (offset, text) => bytes.set(new TextEncoder().encode(text), offset);
	put(0, "GAMEV2.0");
	view.setUint32(0x30, table, true);
	view.setUint32(0x34, 2, true);
	put(table + 12, "NPC1");
	view.setUint32(table + 0x14, 8, true);
	put(table + 0x18, "AR0602");
	view.setInt16(table + 0x20, -1, true);
	view.setInt16(table + 0x22, 310, true);
	view.setUint32(table + 0xe0, 4, true);
	view.setUint32(table + stride + 4, embedded, true);
	view.setUint32(table + stride + 8, 8, true);
	put(embedded, "CRE V1.0");

	const [external, second] = parseGamNpcRoster({ name: "synthetic.gam", bytes });
	assert.deepEqual(external, {
		creResRef: "NPC1",
		area: "AR0602",
		orientation: 8,
		pos: { x: -1, y: 310 },
		talkCount: 4,
		embeddedCre: null,
	});
	assert.deepEqual(second.embeddedCre, bytes.subarray(embedded));
	assert.throws(
		() => parseGamNpcRoster({ name: "truncated.gam", bytes: bytes.subarray(0, embedded + 7) }),
		BinaryFormatError,
	);
});
