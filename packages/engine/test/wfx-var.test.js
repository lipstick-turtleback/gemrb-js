// VAR codec: synthetic records pinned to Interface.cpp:1855–1885 (LoadInitialValues
// reads 40-byte text + dword records from var.var, PST only).
// r1629 (w7 V6): the WFX half of this file was removed together with parseWfx —
// the oracle has no WFX reader (ResourceManager.cpp:59 only maps the extension).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import { parseVar, VAR_RECORD_SIZE } from "@gemrb-js/engine";

function buildVar() {
	const buf = new Uint8Array(2 * VAR_RECORD_SIZE);
	const text = (off, s) => {
		for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
	};
	const d = new DataView(buf.buffer);
	text(0, "Global");
	text(8, "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456");
	d.setUint32(40, 0xfedcba98, true);
	text(44, "Locals");
	text(52, "OtherVar");
	d.setUint32(84, 7, true);
	return buf;
}

test("VAR: 44-byte records preserve a full 32-byte name and following value", () => {
	const v = parseVar(buildVar(), "var");
	assert.equal(v.variables.length, 2);
	assert.equal(v.variables[0].scope, "Global");
	assert.equal(v.variables[0].name, "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456");
	assert.equal(v.variables[0].value, 0xfedcba98);
	assert.equal(v.variables[1].scope, "Locals");
	assert.equal(v.variables[1].name, "OtherVar");
	assert.equal(v.variables[1].value, 7);
});

test("VAR: rejects truncated records", () => {
	assert.throws(() => parseVar(new Uint8Array(43)));
	assert.throws(() => parseVar(new Uint8Array(45)));
});
