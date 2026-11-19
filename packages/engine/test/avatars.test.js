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
	stanceAnimRef,
} from "../src/core/Avatars.js";
import { UNHARDCODED_BG2EE } from "../src/data/unhardcoded/index.js";

const rows = avatarTablesFromUnhardcoded();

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
	// Demo census (docs/engine/specs/avatar-animation.md): every demo creature.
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
	// One row down-scan picks the *highest* row ≤ animId (CharAnimations.cpp:634).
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

test("ONE_BYTE_ANIMID quirk is gated and matches CharAnimations.cpp:628-633", () => {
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

test("VHR2 (type 4) stance law — golem files and cycle bases", () => {
	const lc = findAvatarRow(rows, 0x7f07);
	const cases = [
		[IE_ANI.READY, 0, "MGLCG1", 9],
		[IE_ANI.WALK, 0, "MGLCG11", 0],
		[IE_ANI.DAMAGE, 3, "MGLCG13", 30], // SixteenToNine[3]=3 + 27
		[IE_ANI.DIE, 15, "MGLCG14", 37], // SixteenToNine[15]=1 + 36
		[IE_ANI.ATTACK, 5, "MGLCG21", 14], // 5 + 9
		[IE_ANI.CAST, 0, "MGLCG25", 45],
		[IE_ANI.CONJURE, 0, "MGLCG26", 54],
	];
	for (const [stance, facing, resRef, cycle] of cases) {
		assert.deepEqual(
			stanceAnimRef(lc, stance, facing),
			{ resRef, cycle },
			`stance ${stance} o${facing}`,
		);
	}
});

test("LR (type 2) stance law — e-files hold orientations 10..15", () => {
	const kn = findAvatarRow(rows, 0x2300);
	assert.deepEqual(stanceAnimRef(kn, IE_ANI.READY, 0), { resRef: "MDKNG1", cycle: 16 });
	assert.deepEqual(stanceAnimRef(kn, IE_ANI.READY, 9), { resRef: "MDKNG1", cycle: 20 }); // 9>>1=4+16
	assert.deepEqual(stanceAnimRef(kn, IE_ANI.READY, 10), { resRef: "MDKNG1E", cycle: 21 });
	assert.deepEqual(stanceAnimRef(kn, IE_ANI.WALK, 11), { resRef: "MDKNG1E", cycle: 5 });
	assert.deepEqual(stanceAnimRef(kn, IE_ANI.DIE, 0), { resRef: "MDKNG1", cycle: 32 });
	assert.deepEqual(stanceAnimRef(kn, IE_ANI.ATTACK, 15), { resRef: "MDKNG2E", cycle: 7 });
});

test("type 6 (IE_ANI_TWENTYTWO, AddMHRSuffix :2015-2142) — G1 stances", () => {
	const mk = (animType) => ({
		animId: 1,
		prefixes: ["P"],
		animType,
		stanceOverride: Uint8Array.from({ length: 19 }, (_, j) => j),
	});
	const t6 = mk(6);
	const cases = [
		[IE_ANI.WALK, 11, "PG1E", 5], // Orient/2=5, +0; "e" when Orient>=5 (:2134)
		[IE_ANI.READY, 0, "PG1", 8], // :2043-2049
		[IE_ANI.AWAKE, 9, "PG1", 20], // :2110-2113, 16+4
		[IE_ANI.HEAD_TURN, 0, "PG1", 32], // :2098-2101
		[IE_ANI.DAMAGE, 7, "PG1", 43], // :2066-2069, 40+3
		[IE_ANI.DIE, 10, "PG1E", 53], // :2070-2076, 48+5
		[IE_ANI.TWITCH, 0, "PG1", 56], // :2120-2123
		[IE_ANI.SLEEP, 0, "PG1", 64], // :2115-2118
	];
	for (const [stance, facing, resRef, cycle] of cases) {
		assert.deepEqual(
			stanceAnimRef(t6, stance, facing),
			{ resRef, cycle },
			`stance ${stance} o${facing}`,
		);
	}
	// Weapon-prefix / ranged / transparency stances need CRE equipment data
	// (SlashPrefix[WeaponType] etc.) → null, host falls back to its scan.
	for (const stance of [
		IE_ANI.ATTACK,
		IE_ANI.ATTACK_SLASH,
		IE_ANI.CAST,
		IE_ANI.SHOOT,
		IE_ANI.HIDE,
	]) {
		assert.equal(stanceAnimRef(t6, stance, 0), null, `stance ${stance} should be null`);
	}
});

test("LR3 (type 5, AddLR3Suffix :2447-2503) — full law incl. g3 and e files", () => {
	const mk = () => ({
		animId: 1,
		prefixes: ["P"],
		animType: 5,
		stanceOverride: Uint8Array.from({ length: 19 }, (_, j) => j),
	});
	const t5 = mk();
	const cases = [
		[IE_ANI.AWAKE, 0, "PG1", 0], // :2470-2473
		[IE_ANI.READY, 0, "PG1", 8], // :2467-2469
		[IE_ANI.WALK, 11, "PG1E", 21], // :2464-2466, 16+5
		[IE_ANI.ATTACK, 15, "PG2E", 7], // :2451-2454
		[IE_ANI.ATTACK_SLASH, 0, "PG2", 8], // :2456-2458
		[IE_ANI.CAST, 0, "PG3", 0], // :2460-2463
		[IE_ANI.DAMAGE, 0, "PG3", 8], // :2475-2477
		[IE_ANI.DIE, 0, "PG3", 16], // :2478-2483
		[IE_ANI.SLEEP, 0, "PG3", 16], // :2478-2483 (same group as DIE)
		[IE_ANI.TWITCH, 0, "PG3", 24], // :2485-2487
	];
	for (const [stance, facing, resRef, cycle] of cases) {
		assert.deepEqual(
			stanceAnimRef(t5, stance, facing),
			{ resRef, cycle },
			`stance ${stance} o${facing}`,
		);
	}
});

test("unported types/stances return null so the host falls back", () => {
	const mk = (animType) => ({
		animId: 1,
		prefixes: ["P"],
		animType,
		stanceOverride: Uint8Array.from({ length: 19 }, (_, j) => j),
	});
	// FOUR_FILES_3 (IE_ANI_FOUR_FILES_3 = 18, civilians) not ported
	assert.equal(stanceAnimRef(mk(12), IE_ANI.WALK, 0), null);
	assert.equal(stanceAnimRef(mk(AV_TYPE.ONE_FILE), IE_ANI.WALK, 0), null);
	// weapon-dependent stances in ported types → null (deferred equipment parse)
	assert.equal(stanceAnimRef(mk(AV_TYPE.CODE_MIRROR), IE_ANI.ATTACK, 0), null);
	assert.equal(stanceAnimRef(mk(AV_TYPE.CODE_MIRROR), IE_ANI.SHOOT, 0), null);
	// unknown stance in a ported type
	assert.equal(stanceAnimRef(mk(AV_TYPE.LR3), 100, 0), null);
});

test("birds use a single BAM and fold east-facing flight cycles", () => {
	const row = { animType: AV_TYPE.BIRD, prefixes: ["ABIRG1"] };
	assert.deepEqual(stanceAnimRef(row, IE_ANI.READY, 0), { resRef: "ABIRG1", cycle: 9 });
	assert.deepEqual(stanceAnimRef(row, IE_ANI.WALK, 12), { resRef: "ABIRG1", cycle: 13 });
});

test("CODE_MIRROR (type 0, AddVHRSuffix :1779-1879) — SixteenToNine + g-blocks", () => {
	const rows = avatarTablesFromUnhardcoded();
	const r = findAvatarRow(rows, 0x6102); // duergar warrior → CDMB1
	assert.equal(r.animType, AV_TYPE.CODE_MIRROR);
	// READY rides the bare G1 file at block 9 (2H g13 branch deviation);
	// the half-circle folds via SixteenToNine, no "e" files (:1782).
	assert.deepEqual(stanceAnimRef(r, IE_ANI.READY, 0), { resRef: "CDMB1G1", cycle: 9 });
	assert.deepEqual(stanceAnimRef(r, IE_ANI.READY, 10), { resRef: "CDMB1G1", cycle: 15 });
	assert.deepEqual(stanceAnimRef(r, IE_ANI.WALK, 0), { resRef: "CDMB1G11", cycle: 0 });
	assert.deepEqual(stanceAnimRef(r, IE_ANI.DIE, 15), { resRef: "CDMB1G15", cycle: 46 });
	assert.deepEqual(stanceAnimRef(r, IE_ANI.CAST, 0), { resRef: "CDMB1CA", cycle: 0 });
	assert.deepEqual(stanceAnimRef(r, IE_ANI.AWAKE, 0), { resRef: "CDMB1G17", cycle: 63 });
	// Shadow Thieves/assassins (AR0603 dots the user reported) ride the same law.
	const chmb = findAvatarRow(rows, 0x6300);
	assert.deepEqual(stanceAnimRef(chmb, IE_ANI.READY, 10), { resRef: "CHMB1G1", cycle: 15 });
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

test("FOUR_FILES_3 civilians (NBOY/NSIM/NFAM) resolve to [NAME][H|L]G1[E], never a plain NAMEG1 (AddHLSuffix)", () => {
	const row = { animId: 0xb300, prefixes: ["NBOY", "NBOY", "NBOY", "NBOY"], animType: 18 };
	// even orientation → 'H' file, odd → 'L'; WALK is first in 'H' with 8 cycles
	assert.deepEqual(stanceAnimRef(row, IE_ANI.WALK, 0), { resRef: "NBOYHG1", cycle: 0 });
	assert.deepEqual(stanceAnimRef(row, IE_ANI.WALK, 4), { resRef: "NBOYHG1", cycle: 2 });
	assert.deepEqual(stanceAnimRef(row, IE_ANI.READY, 0), { resRef: "NBOYHG1", cycle: 16 });
	assert.deepEqual(stanceAnimRef(row, IE_ANI.READY, 1), { resRef: "NBOYLG1", cycle: 8 });
	assert.deepEqual(stanceAnimRef(row, IE_ANI.DIE, 3), { resRef: "NBOYLG1", cycle: 25 });
	// the mirrored half-circle lives in the 'E' files
	assert.equal(stanceAnimRef(row, IE_ANI.READY, 12).resRef, "NBOYHG1E");
});
