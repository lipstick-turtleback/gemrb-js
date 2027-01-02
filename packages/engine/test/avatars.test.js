// Avatar table loading + per-stance animation-file law (CharAnimations.cpp
// :55-216, :615-641, :1490-1566, :2369-2437, :2447-2503, :2015-2142). Uses the real vendored
// BG2EE tables for the data side and synthetic tables for the edge laws.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

import {
	AV_TYPE,
	avatarStance,
	avatarTablesFromUnhardcoded,
	findAvatarRow,
	IE_ANI,
	parseAvatarTables,
} from "../src/core/Avatars.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";

const rows = avatarTablesFromUnhardcoded({}, UNHARDCODED_BG2EE);

test("vendored avatars.2da parses, sorts ascending, and keeps known rows", () => {
	assert.ok(rows.length > 300, `expected the full table, got ${rows.length} rows`);
	for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].animId <= rows[i].animId);
	const check = (animId, prefix, animType) => {
		const r = findAvatarRow(rows, animId);
		assert.ok(r, `missing row for 0x${animId.toString(16)}`);
		assert.equal(r.animId, animId);
		assert.equal(r.prefixes[0], prefix);
		assert.equal(r.animType, animType);
	};
	// Demo census (packages/engine-docs/mechanics/presentation/avatar-selection.md): every demo creature.
	check(0x2300, "MDKN", AV_TYPE.LR); // Cambion (IDEMON01/02)
	check(0x7f03, "MIMP", AV_TYPE.VHR2); // all seven demo mephits
	check(0x7f05, "MDJI", AV_TYPE.VHR2); // Aasimar (AATAQAH)
	check(0x7f07, "MGLC", AV_TYPE.VHR2); // clay golems (IGOLFLE1/2)
	check(0x7f08, "MOTY", AV_TYPE.VHR2); // YogOTH (IOTYUGH)
});

test("findAvatarRow is a floor lookup with null below the smallest row", () => {
	const small = [
		{
			animId: 0x10,
			prefixes: ["A"],
			animType: 0,
			stanceOverride: Uint8Array.from({ length: 19 }, (_, j) => j),
		},
	];
	assert.equal(findAvatarRow(small, 0x10), small[0]);
	assert.equal(findAvatarRow(small, 0x11), small[0]); // floor, not exact
	assert.equal(findAvatarRow(small, 0x0f), null);
	// One row down-scan picks the *highest* row ≤ animId (CharAnimations.cpp:732).
	// The EE table is dense, so find any real gap and probe inside it.
	let probed = 0;
	for (let i = 0; i < rows.length - 1; i++) {
		if (rows[i + 1].animId - rows[i].animId >= 2) {
			assert.equal(findAvatarRow(rows, rows[i].animId + 1).animId, rows[i].animId);
			probed++;
			break;
		}
	}
	assert.ok(probed === 1, "table had no gap to probe");
});

test("ONE_BYTE_ANIMID quirk is gated and matches CharAnimations.cpp:726-731", () => {
	const mk = (animId) => ({
		animId,
		prefixes: ["X"],
		animType: 0,
		stanceOverride: Uint8Array.from({ length: 19 }, (_, j) => j),
	});
	const table = [mk(0x0), mk(0x6300)];
	assert.equal(findAvatarRow(table, 0x6300).animId, 0x6300); // BG2: no quirk
	assert.equal(findAvatarRow(table, 0x6300, { oneByteAnimId: true }).animId, 0); // PST: &0xff
	assert.equal(findAvatarRow(table, 0xe300, { oneByteAnimId: true }).animId, 0);
});

test("stances.2da remaps a stance on an exact row id (:158-180)", () => {
	const avatars = `2DA V1.0\n*\n\tAT_1\tAT_2\tAT_3\tAT_4\tTYPE\tSPACE\tPALETTE\tSIZE\n0x10\tFOO\tFOO\tFOO\tFOO\t4\t0\t0\t*\n0x20\tBAR\tBAR\tBAR\tBAR\t4\t0\t0\t*\n`;
	// Unknown id + out-of-range stance must be ignored, not crash. (Distinct
	// row names: table rows are keyed by name, a duplicate would overwrite.)
	const stances = `2DA V1.0\n*\n\tFROM\tTO\n0x10\t${IE_ANI.WALK}\t${IE_ANI.READY}\n0x99\t${IE_ANI.WALK}\t${IE_ANI.READY}\n0x11\t100\t5\n`;
	const t = parseAvatarTables({ avatarsText: avatars, stancesText: stances });
	const r = findAvatarRow(t, 0x10);
	assert.equal(avatarStance(r, IE_ANI.WALK), IE_ANI.READY); // remapped
	assert.equal(avatarStance(r, IE_ANI.ATTACK), IE_ANI.ATTACK); // identity default
	assert.equal(avatarStance(findAvatarRow(t, 0x20), IE_ANI.WALK), IE_ANI.WALK); // other row untouched
});

test("bloodclr.2da ranges apply over sorted rows (:127-157)", () => {
	const avatars = `2DA V1.0\n*\n\tAT_1\tAT_2\tAT_3\tAT_4\tTYPE\tSPACE\tPALETTE\tSIZE\n0x10\tA\tA\tA\tA\t0\t0\t0\t*\n0x30\tB\tB\tB\tB\t0\t0\t0\t*\n0x40\tC\tC\tC\tC\t0\t0\t0\t*\n`;
	const bloodclr = `2DA V1.0\n*\n\tVALUE\tRMIN\tRMAX\tFLAGS\n1\t5\t0x20\t0x3f\t0x9\n2\t9\t0x100\t0x80\t1\n`;
	const t = parseAvatarTables({ avatarsText: avatars, bloodclrText: bloodclr });
	assert.equal(findAvatarRow(t, 0x10).bloodColor, 0);
	assert.equal(findAvatarRow(t, 0x30).bloodColor, 5);
	assert.equal(findAvatarRow(t, 0x30).bloodFlags, 0x9);
	assert.equal(findAvatarRow(t, 0x40).bloodColor, 0);
});

test("vendored bg2ee text is byte-identical to upstream shape", () => {
	assert.ok(UNHARDCODED_BG2EE["avatars.2da"].startsWith("2DA V1.0\n*\n"));
	assert.match(UNHARDCODED_BG2EE["avatars.2da"], /^0X7F07\s+MGLC/im);
	// Binary entries are { b64 }, text entries are strings — enforced here.
	for (const [name, v] of Object.entries(UNHARDCODED_BG2EE)) {
		const isText = /\.(2da|ids|ini)$/i.test(name);
		assert.equal(typeof v, isText ? "string" : "object", name);
		if (!isText) assert.ok(typeof v.b64 === "string" && v.b64.length > 0, name);
	}
});
