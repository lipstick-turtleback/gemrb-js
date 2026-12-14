// SPDX-License-Identifier: GPL-2.0-or-later
// docs/engine/mechanics/scripting/variables.md §"Crossing a save boundary" — the SVAR-2 / SVAR-3 pins.
import assert from "node:assert/strict";
import test from "node:test";
import {
	parseGam,
	serializeGam,
} from "../../../packages/engine/src/plugins/GAMImporter/GAMImporter.js";

const RECORD = 84;
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const decode = (bytes) => new TextDecoder("windows-1252").decode(bytes);
const rowText = (out, at) => decode(out.subarray(at, at + 32)).replace(/\0+$/u, "");

test("SVAR-2: the globals writer runs MakeVariable, so `A B` and `AB` collide", () => {
	// GAMImporter.cpp:748–756: MakeVariable strips whitespace over 32 source bytes, then
	// WriteVariableUC uppercases. Two distinct keys therefore serialize as two AB rows.
	const out = serializeGam({
		version: "GAMEV2.1",
		globals: new Map([
			["A B", 3],
			["AB", 4],
		]),
	});
	const head = view(out);
	const at = head.getUint32(0x38, true);
	assert.equal(head.getUint32(0x3c, true), 2);
	assert.deepEqual([rowText(out, at), rowText(out, at + RECORD)], ["AB", "AB"]);
	assert.deepEqual(
		[head.getUint32(at + 0x28, true), head.getUint32(at + RECORD + 0x28, true)],
		[3, 4],
	);
	// the reader then assigns 4 to the single key AB — the collision, end to end
	const back = parseGam({ name: "BALDUR.GAM", bytes: out });
	assert.deepEqual([...back.globals], [["AB", 4]]);
});

test("SVAR-3: KAPUTZ names are uppercased but keep no injected space", () => {
	// PutKillVars (GAMImporter.cpp:728–739) calls WriteVariableUC directly: no MakeVariable and no
	// PST dictionary-key anomaly, which belongs to PutVariables (:748–756) alone.
	const out = serializeGam({
		version: "GAMEV1.1",
		kaputz: new Map([["dictionary_githzerai_hjacknir", 1]]),
	});
	const head = view(out);
	const at = head.getUint32(0x64, true);
	assert.ok(at > 0, "the PST header carries the kill-variable table at 0x64/0x68");
	assert.equal(head.getUint32(0x68, true), 1);
	assert.equal(rowText(out, at), "DICTIONARY_GITHZERAI_HJACKNIR");
	assert.equal(decode(out).includes("DICTIONARY_GITHZERAI_ HJACKNIR"), false);
});
