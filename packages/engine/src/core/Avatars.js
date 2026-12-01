// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/CharAnimations.cpp (LoadTable/GetAnimResRef avatar-table law)
// Purpose: Avatar table law — avatars.2da floor lookup, stance + animation selection.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): the avatar-table law moved from @grb/core avatars.js
// into the engine. This is the table-parsing/stance-selection portion of GemRB's
// CharAnimations.cpp (LoadTable("avatars") :58, GetAnimResRef :615-641); the
// animation-class portion lives in core/CharAnimations.js (AvatarStruct/palette).
// parse2da now comes from the engine 2DAImporter; the vendored unhardcoded tables
// from engine/data.

import { UNHARDCODED_BG2EE, UNHARDCODED_SHARED } from "../data/unhardcoded/index.js";
import { parse2da } from "../plugins/2DAImporter/2DAImporter.js";
// IE_ANI/MAX_ANIMS canonical home is CharAnimations (CharAnimations.h:29–50).
import { IE_ANI, MAX_ANIMS } from "./CharAnimations.js";
import { LogLevel } from "./Logging/Logger.js";
import { error, log as Log } from "./Logging/Logging.js";

export { IE_ANI, MAX_ANIMS };

/**
 * Avatar table + animation-file selection — the port of GemRB's
 * `CharAnimations::AvatarTableLoader` and the per-stance suffix laws
 * (`AddVHR2Suffix` / `AddLRSuffix` / `AddLR3Suffix`).
 *
 * An actor's `AnimID` (from CRE header) selects a row of `avatars.2da`;
 * the row's prefix + animation type then decide which BAM resource names
 * exist for each stance and which cycle inside them. The real engine ships
 * `avatars.2da` in its own `unhardcoded/` data (see
 * `resources/unhardcoded-source.js`); the demo game KEY has none.
 *
 * Parity citations (upstream CharAnimations.cpp):
 *   - table load + column layout  :55-126 (AV_* columns CharAnimations.h:20-27)
 *   - sort by AnimID ascending    :124-126
 *   - bloodclr range merge        :127-157
 *   - stances.2da override        :158-180
 *   - shadows + wingbuff merges   :181-216 (r1601)
 *   - floor lookup                :615-641 (`while (AvatarsRowNum--) { if
 *     (AvatarTable[AvatarsRowNum].AnimID <= AnimID) ... }`)
 *   - ONE_BYTE_ANIMID quirk       :628-633 — a *PST* feature
 *     (globals.h:48), never set for BG2; ported but gated off.
 *   - stance override getter      :275
 *   - VHR2 suffix law             :1490-1566
 *   - LR suffix law               :2369-2437
 *   - LR3 suffix law              :2447-2503
 *   - TWENTYTWO (type 6) law      :2015-2142 (`AddMHRSuffix`; weapon-prefix
 *     attack files need CRE equipment parsing → null there)
 *
 * Deviations (documented): equipment part suffixes (`GetLREquipmentRef`)
 * are not ported — equipment art comes later; `Prefixes[0]` (bare body)
 * only. walkscale/runscale/bestiary from GemRB's resdata INI are desktop
 * config we do not model.
 *
 * @module avatars
 */

/** Avatar animation types (`avatars.2da` TYPE column, `IE_ANI_*` at CharAnimations.h:53-76). */
export const AV_TYPE = Object.freeze({
	CODE_MIRROR: 0, // humanoid paperdoll, half-circle mirroring
	ONE_FILE: 1,
	LR: 2, // IE_ANI_FOUR_FILES, left/right, 9+9 orientations ("MDKN…E" files)
	TWO_FILES: 3,
	VHR2: 4, // IE_ANI_CODE_MIRROR_2, very-high-res 9-orientation files ("MGLCG11"…)
	LR3: 5, // IE_ANI_SIX_FILES_2, e.g. MOGR
	TWENTYTWO: 6, // IE_ANI_TWENTYTWO "5+3", e.g. MDGU1/MSKL1 (AddMHRSuffix :2015)
	BIRD: 7,
	FOUR_FILES_3: 18, // IE_ANI_FOUR_FILES_3 civilians (NBOY/NSIM/NFAM…): [NAME][H|L]G1[/E] (AddHLSuffix :735)
});

/** `SixteenToNine` (core/Orientation.h:55). */
export const SIXTEEN_TO_NINE = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1]);

/**
 * GemRB `valid_signednumber`/`valid_unsignednumber` parsing (strtoul, base
 * 0): accepts both `0x20` hex and `42` decimal; invalid → fallback.
 */
function num(str, fallback = 0) {
	if (typeof str !== "string") return fallback;
	const t = str.trim();
	const v = /^0x[0-9a-f]+$/i.test(t) ? Number.parseInt(t.slice(2), 16) : Number.parseInt(t, 10);
	return Number.isNaN(v) ? fallback : v;
}

/**
 * @typedef {Object} AvatarRow
 * @property {number} animId
 * @property {string[]} prefixes AT_1..AT_4 (Prefixes[0]=body; others = equipment parts, not used yet)
 * @property {number} animType AV_TYPE value
 * @property {number} circleSize SPACE column
 * @property {string} paletteType PALETTE column
 * @property {string} size SIZE column ("*" normalized to "", first char, :74-77)
 * @property {Uint8Array} stanceOverride identity by default; stances.2da remaps (:80, :176)
 * @property {number} bloodColor bloodclr merge result (:145-152)
 * @property {number} bloodFlags bloodclr merge result
 * @property {string} walkSound walksnd merge result (:148-153)
 * @property {number} walkSoundCount walksnd merge result (ieByte range)
 * @property {string} shadowAnimation shadows.2da merge result (:181-197)
 * @property {number} flags wingbuff.2da merge result, OR-ed in (:199-216)
 * @property {number} walkScale resdata.ini 1000/walkscale (:84–96), 0 = unset
 * @property {number} runScale resdata.ini 1000/runscale (:84–96), 0 = unset
 * @property {number} bestiary resdata.ini bestiary key (:95), -1 = unset
 */

/**
 * Parse `avatars.2da` text (required) plus optional `stances.2da`,
 * `bloodclr.2da`, `walksnd.2da`, `shadows.2da` and `wingbuff.2da` (all
 * vendored; absence is tolerated like GemRB's `LoadTable()` null checks).
 *
 * @param {{ avatarsText: string, stancesText?: string|null, bloodclrText?: string|null, walksndText?: string|null, shadowsText?: string|null, wingbuffText?: string|null, resdata?: object|null }} input
 *   `resdata`: the parsed resdata.ini/sounds.ini (Interface::GetResDataINI) — per-row
 *   walkscale/runscale/bestiary keyed by the PRE-SORT file row index (CharAnimations.cpp:84–96).
 * @returns {AvatarRow[]} rows sorted by animId ascending (:124-126)
 */
export function parseAvatarTables({
	avatarsText,
	stancesText = null,
	bloodclrText = null,
	walksndText = null,
	shadowsText = null,
	wingbuffText = null,
	resdata = null,
}) {
	// CharAnimations.cpp:58–60 — upstream error() on a missing avatars table is
	// FATAL+abort; the JS error() logs FATAL and throws (r1455).
	if (!avatarsText) error("CharAnimations", "A critical animation file is missing!");
	const avatars = parse2da(avatarsText);
	/** @type {AvatarRow[]} */
	const rows = [];
	for (let i = 0; i < avatars.rowNames.length; i++) {
		const name = avatars.rowNames[i];
		const fields = avatars.getRowByIndex(i) ?? [];
		// CharAnimations.cpp:63 — AnimID = strtounsigned(GetRowName(i)): junk → 0,
		// the row is NOT skipped.
		const animId = num(name, 0) >>> 0;
		// QueryField returns the table default for a missing cell (:64–72)
		const def = avatars.defaultValue ?? "*";
		const cell = (i) => fields[i] ?? def;
		const sizeRaw = cell(7);
		/** @type {AvatarRow} */
		const row = {
			animId,
			prefixes: [cell(0), cell(1), cell(2), cell(3)],
			animType: num(cell(4), 0) & 0xff, // QueryFieldUnsigned<ieByte> (:70)
			circleSize: num(cell(5), 0) & 0xff, // QueryFieldUnsigned<ieByte> (:71)
			paletteType: cell(6),
			size: sizeRaw === "*" || sizeRaw === "" ? "" : sizeRaw[0],
			// StanceOverride[j] = j (:80-82)
			stanceOverride: Uint8Array.from({ length: MAX_ANIMS }, (_, j) => j),
			bloodColor: 0,
			bloodFlags: 0,
			walkSound: "",
			walkSoundCount: 0,
			shadowAnimation: "",
			flags: 0,
			walkScale: 0, // resdata.ini (CharAnimations.cpp:84–96) — 1000/walkscale, 0 = unset
			runScale: 0,
			bestiary: -1,
		};
		// CharAnimations.cpp:84–96 — resdata.ini section = PRE-SORT row index i
		// (the oracle reads it inside the avatars loop, before the sort at :99).
		if (resdata) {
			const section = String(i);
			const walkscale = resdata.getKeyAsFloat?.(section, "walkscale", 0) ?? 0;
			if (walkscale !== 0) row.walkScale = Math.trunc(1000 / walkscale); // (int)(1000.0f/walkscale)
			const runscale = resdata.getKeyAsFloat?.(section, "runscale", 0) ?? 0;
			if (runscale !== 0) row.runScale = Math.trunc(1000 / runscale);
			row.bestiary = resdata.getKeyAsInt?.(section, "bestiary", -1) ?? -1;
		}
		rows.push(row);
	}
	rows.sort((a, b) => a.animId - b.animId);

	if (bloodclrText) mergeBloodColors(rows, parse2da(bloodclrText));
	if (walksndText) mergeWalkSounds(rows, parse2da(walksndText));
	if (stancesText) mergeStanceOverrides(rows, parse2da(stancesText));
	if (shadowsText) mergeShadowAnimations(rows, parse2da(shadowsText));
	if (wingbuffText) mergeWingBuff(rows, parse2da(wingbuffText));
	return rows;
}

/** `stances.2da`: row name = animId, col0 = from stance, col1 = to stance (:158-180). */
function mergeStanceOverrides(rows, stances) {
	for (const name of stances.rowNames) {
		const id = num(name, -1);
		const f = stances.getRow(name);
		if (!f) continue;
		const s1 = num(f[0], -1);
		const s2 = num(f[1], -1);
		if (s1 >= MAX_ANIMS || s2 >= MAX_ANIMS) {
			// CharAnimations.cpp:168–169 ({:#x} pre-rendered)
			Log(
				LogLevel.ERROR,
				"CharAnimations",
				"Invalid stances entry: 0x{} {} {}",
				id.toString(16),
				s1,
				s2,
			);
			continue;
		}
		if (Number.isNaN(id)) continue;
		for (const row of rows) {
			if (id < row.animId) break; // rows sorted
			if (id === row.animId) {
				row.stanceOverride[s1] = s2;
				break;
			}
		}
	}
}

/** `shadows.2da`: row name = animId, col0 = shadow BAM resref (:181–197). */
function mergeShadowAnimations(rows, shadows) {
	for (const name of shadows.rowNames) {
		const f = shadows.getRow(name);
		if (!f) continue;
		// valid_unsignednumber leaves id = 0 on a junk row name (:186)
		const id = num(name, 0);
		for (const row of rows) {
			if (id < row.animId) break; // rows sorted (:124-126)
			if (id === row.animId) {
				row.shadowAnimation = f[0] ?? "";
				break;
			}
		}
	}
}

/** `wingbuff.2da`: row name = animId, col0 = flags OR-ed into the row (:199–216). */
function mergeWingBuff(rows, wingbuff) {
	for (const name of wingbuff.rowNames) {
		const f = wingbuff.getRow(name);
		if (!f) continue;
		const flags = num(f[0], 0);
		const id = num(name, 0); // valid_unsignednumber leaves id = 0 on junk (:204)
		for (const row of rows) {
			if (id < row.animId) break; // rows sorted
			if (id === row.animId) {
				row.flags |= flags;
				break;
			}
		}
	}
}

/** `bloodclr.2da`: [value, rmin, rmax, flags] applied over [rmin..rmax] (:127-157). */
function mergeBloodColors(rows, bloodclr) {
	for (const f of bloodclr.rowNames.map((n) => bloodclr.getRow(n))) {
		if (!f) continue;
		const def = bloodclr.defaultValue ?? "0";
		const value = num(f[0] ?? def, 0);
		const rmin = num(f[1] ?? def, 0);
		const rmax = num(f[2] ?? def, 0xffff); // :109 default 0xffff, was 0
		const flags = num(f[3] ?? def, 0);
		if (rmin > rmax || rmax > 0xffff) {
			// CharAnimations.cpp:114–115 ({:#x} pre-rendered)
			Log(
				LogLevel.ERROR,
				"CharAnimations",
				"Invalid bloodclr entry: 0x{} 0x{}-0x{} ",
				value.toString(16),
				rmin.toString(16),
				rmax.toString(16),
			);
			continue;
		}
		for (const row of rows) {
			if (rmax < row.animId) break;
			if (rmin > row.animId) continue;
			row.bloodColor = value;
			row.bloodFlags = flags;
		}
	}
}

/** `walksnd.2da`: [sound, rmin, rmax, range] applied over [rmin..rmax] (:128–154).
 * A "*" sound cell clears the sound and zeroes the range (IsStar, :140–143). */
function mergeWalkSounds(rows, walksnd) {
	for (const f of walksnd.rowNames.map((n) => walksnd.getRow(n))) {
		if (!f) continue;
		let value = f[0] ?? "";
		const rmin = num(f[1], 0);
		const rmax = num(f[2], 0xffff);
		let range = num(f[3], 0) & 0xff; // ieByte
		if (value === "*") {
			value = "";
			range = 0;
		}
		if (rmin > rmax || rmax > 0xffff) {
			// CharAnimations.cpp:144–145 ({:#x} pre-rendered)
			Log(
				LogLevel.ERROR,
				"CharAnimations",
				"Invalid walksnd entry: 0x{} 0x{}-0x{} ",
				range.toString(16),
				rmin.toString(16),
				rmax.toString(16),
			);
			continue;
		}
		for (const row of rows) {
			if (rmax < row.animId) break;
			if (rmin > row.animId) continue;
			row.walkSound = value;
			row.walkSoundCount = range;
		}
	}
}

/**
 * Row lookup: scan from the largest row down and take the first
 * `AnimID <= animId` (:634-640) — i.e. a floor lookup over the sorted
 * table. `null` on miss (GemRB logs "Invalid or nonexistent avatar
 * entry" :641; callers decide how to report).
 *
 * @param {AvatarRow[]} rows sorted ascending (parseAvatarTables output)
 * @param {number} animId
 * @param {{ oneByteAnimId?: boolean }} [opts] PST-only quirk (:628-633), false for BG2
 */
export function findAvatarRow(rows, animId, { oneByteAnimId = false } = {}) {
	let id = animId;
	if (oneByteAnimId) {
		const hi = id & 0xf000;
		if (hi === 0x6000 || hi === 0xe000) id &= 0xff;
	}
	for (let i = rows.length - 1; i >= 0; i--) {
		if (rows[i].animId <= id) return rows[i];
	}
	return null;
}

/** Resolve a stance through the row's stances.2da override first (:275). */
export function avatarStance(row, stance) {
	return stance >= 0 && stance < MAX_ANIMS ? row.stanceOverride[stance] : stance;
}

// { suffix, cycleBase } per stance, uppercase BAM suffix.
const VHR2_SUFFIXES = [
	/* ATTACK          */ { s: "G21", c: 9 }, // :1528-1530
	/* AWAKE           */ { s: "G12", c: 18 }, // :1505
	/* CAST            */ { s: "G25", c: 45 }, // :1549-1551
	/* CONJURE         */ { s: "G26", c: 54 }, // :1553-1555
	/* DAMAGE          */ { s: "G13", c: 27 }, // :1519
	/* DIE             */ { s: "G14", c: 36 }, // :1521-1523
	/* HEAD_TURN       */ { s: "G12", c: 18 }, // :1505 (same as AWAKE)
	/* READY           */ { s: "G1", c: 9 }, // :1499-1501
	/* SHOOT           */ { s: "G24", c: 27 }, // :1545-1547
	/* TWITCH          */ { s: "G15", c: 45 }, // :1533 (same as SLEEP)
	/* WALK            */ { s: "G11", c: 0 }, // :1497
	/* ATTACK_SLASH    */ { s: "G2", c: 0 }, // :1557-1559
	/* ATTACK_BACKSLASH*/ { s: "G21", c: 9 }, // :1537-1539
	/* ATTACK_JAB      */ { s: "G22", c: 18 }, // :1561-1563
	/* EMERGE          */ { s: "G14", c: 36 }, // :1521-1523
	/* HIDE            */ { s: "G22", c: 0 }, // :1541-1543
	/* SLEEP           */ { s: "G15", c: 45 }, // :1531
	/* GET_UP          */ { s: "G14", c: 36 }, // :1521-1523
	/* PST_START       */ { s: "G14", c: 36 }, // :1521-1523
];

const LR_SUFFIXES = [
	/* ATTACK          */ { s: "G2", c: 0 }, // :2391-2393
	/* AWAKE           */ { s: "G1", c: 8 }, // :2383
	/* CAST            */ { s: "G2", c: 8 }, // :2405-2407
	/* CONJURE         */ { s: "G2", c: 8 }, // :2405-2407
	/* DAMAGE          */ { s: "G1", c: 24 }, // :2397
	/* DIE             */ { s: "G1", c: 32 }, // :2399-2401
	/* HEAD_TURN       */ { s: "G1", c: 16 }, // :2385
	/* READY           */ { s: "G1", c: 16 }, // :2385 (same as HEAD_TURN)
	/* SHOOT           */ { s: "G2", c: 16 }, // :2409-2411
	/* TWITCH          */ { s: "G1", c: 40 }, // :2413 (same as SLEEP)
	/* WALK            */ { s: "G1", c: 0 }, // :2379-2381
	/* ATTACK_SLASH    */ { s: "G2", c: 8 }, // :2405-2407
	/* ATTACK_BACKSLASH*/ { s: "G2", c: 0 }, // :2391-2393
	/* ATTACK_JAB      */ { s: "G2", c: 16 }, // :2409-2411
	/* EMERGE          */ { s: "G1", c: 32 }, // :2399-2401
	/* HIDE            */ { s: "G1", c: 0 }, // :2379-2381
	/* SLEEP           */ { s: "G1", c: 40 }, // :2413
	/* GET_UP          */ { s: "G1", c: 32 }, // :2399-2401
	/* PST_START       */ { s: "G1", c: 32 }, // :2399-2401
];

// LR3 (AddLR3Suffix :2447-2503) — full law.
const LR3_SUFFIXES = new Map([
	[IE_ANI.ATTACK, { s: "G2", c: 0 }], // :2451-2454
	[IE_ANI.ATTACK_BACKSLASH, { s: "G2", c: 0 }], // :2451-2454
	[IE_ANI.ATTACK_SLASH, { s: "G2", c: 8 }], // :2456-2458
	[IE_ANI.ATTACK_JAB, { s: "G2", c: 8 }], // :2456-2458 "no third attack animation"
	[IE_ANI.CAST, { s: "G3", c: 0 }], // :2460-2463
	[IE_ANI.CONJURE, { s: "G3", c: 0 }], // :2460-2463
	[IE_ANI.SHOOT, { s: "G3", c: 0 }], // :2460-2463
	[IE_ANI.WALK, { s: "G1", c: 16 }], // :2464-2466
	[IE_ANI.READY, { s: "G1", c: 8 }], // :2467-2469
	[IE_ANI.HEAD_TURN, { s: "G1", c: 0 }], // :2470-2473 "could be wrong" (upstream comment)
	[IE_ANI.AWAKE, { s: "G1", c: 0 }], // :2470-2473
	[IE_ANI.HIDE, { s: "G1", c: 0 }], // :2470-2473
	[IE_ANI.DAMAGE, { s: "G3", c: 8 }], // :2475-2477
	[IE_ANI.DIE, { s: "G3", c: 16 }], // :2478-2483 (same group as SLEEP)
	[IE_ANI.GET_UP, { s: "G3", c: 16 }], // :2478-2483
	[IE_ANI.EMERGE, { s: "G3", c: 16 }], // :2478-2483
	[IE_ANI.PST_START, { s: "G3", c: 16 }], // :2478-2483
	[IE_ANI.SLEEP, { s: "G3", c: 16 }], // :2478-2483
	[IE_ANI.TWITCH, { s: "G3", c: 24 }], // :2485-2487
]);

// TWENTYTWO / LR2-style "5+3" (AddMHRSuffix :2015-2142) — the G1-file stances.
// Attack stances pick weapon-prefix files (SlashPrefix[WeaponType], "ca",
// RangedPrefixOld[RangedType]) from CRE equipment we do not parse yet →
// null there (documented deviation); cycleForStance fallback covers the host.
const MHR_SUFFIXES = new Map([
	[IE_ANI.WALK, { s: "G1", c: 0 }], // :2128-2131
	[IE_ANI.READY, { s: "G1", c: 8 }], // :2043-2049 (2W style would use 24; not parsed)
	[IE_ANI.AWAKE, { s: "G1", c: 16 }], // :2110-2113
	[IE_ANI.HEAD_TURN, { s: "G1", c: 32 }], // :2098-2101
	[IE_ANI.DAMAGE, { s: "G1", c: 40 }], // :2066-2069
	[IE_ANI.DIE, { s: "G1", c: 48 }], // :2070-2076
	[IE_ANI.GET_UP, { s: "G1", c: 48 }], // :2070-2076
	[IE_ANI.PST_START, { s: "G1", c: 48 }], // :2070-2076
	[IE_ANI.EMERGE, { s: "G1", c: 48 }], // :2070-2076 "Die reversed" (upstream comment)
	[IE_ANI.TWITCH, { s: "G1", c: 56 }], // :2120-2123
	[IE_ANI.SLEEP, { s: "G1", c: 64 }], // :2115-2118
	// IE_ANI_HIDE: no sprite, transparency only (:2106-2107) — keep last frame.
]);

// CODE_MIRROR / VHR (AddVHRSuffix :1779-1879) — the BG2 humanoid paperdoll
// law. Cycle = SixteenToNine[Orient] + block offset inside the suffixed file.
// Deviations (same reason as MHR): the weapon-dependent stances (ATTACK*/
// SHOOT pick SlashPrefix/BackPrefix/JabPrefix/RangedPrefix files from CRE
// equipment we do not parse) return null; READY's 2H branch (g13 c27,
// :1853-1862) always takes the one-handed branch (g1 c9); HEAD_TURN's
// RandomFlip g12/g18 coin (:1838-1847) deterministically picks g12 c18;
// HIDE leaves the previous suffix upstream (:1850-1851) — a stateless
// lookup picks the READY file with no block offset.
const VHR_SUFFIXES = [
	/* ATTACK           */ null, // :1784-1788 (SlashPrefix[WeaponType])
	/* AWAKE            */ { s: "G17", c: 63 }, // :1800-1804
	/* CAST             */ { s: "CA", c: 0 }, // :1806-1809 (looping)
	/* CONJURE          */ { s: "CA", c: 9 }, // :1811-1815 (ending)
	/* DAMAGE           */ { s: "G14", c: 36 }, // :1817-1821
	/* DIE              */ { s: "G15", c: 45 }, // :1823-1827
	/* HEAD_TURN        */ { s: "G12", c: 18 }, // :1838-1847
	/* READY            */ { s: "G1", c: 9 }, // :1853-1862
	/* SHOOT            */ null, // :1864-1867 (RangedPrefix[RangedType])
	/* TWITCH           */ { s: "G16", c: 54 }, // :1869-1874 (same as SLEEP)
	/* WALK             */ { s: "G11", c: 0 }, // :1876-1879
	/* ATTACK_SLASH     */ null, // :1784-1788
	/* ATTACK_BACKSLASH */ null, // :1790-1793 (BackPrefix[WeaponType])
	/* ATTACK_JAB       */ null, // :1795-1798 (JabPrefix[WeaponType])
	/* EMERGE           */ { s: "G19", c: 81 }, // :1830-1836 "Die reversed"
	/* HIDE             */ { s: "G1", c: 0 }, // :1850-1851 (deviation above)
	/* SLEEP            */ { s: "G16", c: 54 }, // :1869-1874
	/* GET_UP           */ { s: "G19", c: 81 }, // :1830-1836
	/* PST_START        */ { s: "G19", c: 81 }, // :1830-1836
];

/**
 * Map (avatar row, stance, facing 0..15) → concrete BAM resRef + cycle
 * index for the body (prefixes[0]). `null` = no law ported for this
 * animation type/stance — host should fall back to its cycle scan.
 *
 * @param {AvatarRow} row
 * @param {number} stance raw stance (IE_ANI_*; caller resolves the
 *   stances.2da override via avatarStance() first, or passes it in)
 * @param {number} facing 0..15 (folded to 9 orientations as the law dictates)
 * @returns {{ resRef: string, cycle: number }|null}
 */
export function stanceAnimRef(row, stance, facing) {
	const orient = facing & 15;
	const base = row.prefixes[0];
	if (!base) return null;
	switch (row.animType) {
		case AV_TYPE.BIRD:
			// CharAnimations.cpp:1265–1268 keeps the full resref from avatars.2da.
			return { resRef: base.toUpperCase(), cycle: 9 + SIXTEEN_TO_NINE[orient] };
		case AV_TYPE.CODE_MIRROR: {
			// AddVHRSuffix :1779-1879 — the half-circle is folded via
			// SixteenToNine (:1782) inside one suffixed file; no "e" files.
			const m = VHR_SUFFIXES[stance];
			if (!m) return null;
			return { resRef: `${base}${m.s}`.toUpperCase(), cycle: SIXTEEN_TO_NINE[orient] + m.c };
		}
		case AV_TYPE.VHR2: {
			// AddVHR2Suffix :1490-1566
			const m = VHR2_SUFFIXES[stance];
			if (!m) return null;
			return { resRef: `${base}${m.s}`.toUpperCase(), cycle: SIXTEEN_TO_NINE[orient] + m.c };
		}
		case AV_TYPE.LR: {
			// AddLRSuffix :2369-2437
			const m = LR_SUFFIXES[stance];
			if (!m) return null;
			// 'e' files hold the mirrored half-circle (:2433-2436)
			const resRef = `${base}${m.s}${orient > 9 ? "E" : ""}`.toUpperCase();
			return { resRef, cycle: (orient >> 1) + m.c };
		}
		case AV_TYPE.LR3: {
			// AddLR3Suffix :2447-2503
			const m = LR3_SUFFIXES.get(stance);
			if (!m) return null;
			// 'e' files hold the mirrored half-circle (:2500-2502)
			const resRef = `${base}${m.s}${orient > 9 ? "E" : ""}`.toUpperCase();
			return { resRef, cycle: (orient >> 1) + m.c };
		}
		case AV_TYPE.TWENTYTWO: {
			// AddMHRSuffix :2015-2142. Orient is halved (:2019); "e" files
			// take orientations whose halved value is >= 5 (:2134-2137),
			// i.e. raw orient > 9 — the same threshold as LR/LR3.
			const m = MHR_SUFFIXES.get(stance);
			if (!m) return null; // weapon/ranged-dependent suffixes: deferred
			const resRef = `${base}${m.s}${orient > 9 ? "E" : ""}`.toUpperCase();
			return { resRef, cycle: (orient >> 1) + m.c };
		}
		case AV_TYPE.FOUR_FILES_3: {
			// AddHLSuffix (CharAnimations.cpp:~1960): even orientations live in the 'h' file, odd in 'l';
			// WALK (8 orientations) is first in 'h' so every other stance is offset by those cycles.
			let offset = ((orient % 2) ^ 1) * 8;
			const h = orient >> 1;
			let c = 0;
			switch (stance) {
				case 10 /* WALK */:
					c = h;
					offset = 1;
					break;
				case 6 /* HEAD_TURN */:
					c = offset + h;
					break;
				case 1 /* AWAKE */:
				case 7 /* READY */:
				case 2 /* CAST */:
				case 3 /* CONJURE */:
				case 15 /* HIDE */:
				case 8 /* SHOOT */:
				case 0 /* ATTACK */:
				case 11 /* ATTACK_SLASH */:
				case 12 /* ATTACK_BACKSLASH */:
				case 13 /* ATTACK_JAB */:
					c = 8 + offset + h;
					break;
				case 4 /* DAMAGE */:
					c = 16 + offset + h;
					break;
				case 5 /* DIE */:
				case 17 /* GET_UP */:
				case 14 /* EMERGE */:
					c = 24 + offset + h;
					break;
				case 16 /* SLEEP */:
				case 9 /* TWITCH */:
					c = 32 + offset + h;
					break;
				default:
					break;
			}
			const resRef = `${base}${offset ? "HG1" : "LG1"}${orient > 9 ? "E" : ""}`.toUpperCase();
			return { resRef, cycle: c };
		}
		default:
			return null;
	}
}

/**
 * The full avatar table for this build straight from the vendored engine
 * data — `avatars.2da` + `stances.2da` + `bloodclr.2da` + `walksnd.2da` +
 * `shadows.2da` + `wingbuff.2da`, each resolved `bg2ee` first then `shared`
 * (the same order GemRB's LoadTable walks its sources in). Hosts holding a
 * `ResourceScheduler` should prefer fetching "AVATARS"/"STANCES"/"BLOODCLR"
 * /"WALKSND"/"SHADOWS"/"WINGBUFF" through it (a game override legitimately
 * wins over the engine default) and pass the decoded text as `avatarsText`.
 *
 * @param {{ avatarsText?: string|null, stancesText?: string|null, bloodclrText?: string|null, walksndText?: string|null, shadowsText?: string|null, wingbuffText?: string|null, resdata?: object|null }} [overrides]
 * @returns {AvatarRow[]}
 */
export function avatarTablesFromUnhardcoded(overrides = {}) {
	const vendored = (name) => {
		const v = UNHARDCODED_BG2EE[name] ?? UNHARDCODED_SHARED[name];
		return typeof v === "string" ? v : null;
	};
	return parseAvatarTables({
		avatarsText: overrides.avatarsText ?? vendored("avatars.2da"),
		stancesText: overrides.stancesText ?? vendored("stances.2da"),
		bloodclrText: overrides.bloodclrText ?? vendored("bloodclr.2da"),
		walksndText: overrides.walksndText ?? vendored("walksnd.2da"),
		shadowsText: overrides.shadowsText ?? vendored("shadows.2da"),
		wingbuffText: overrides.wingbuffText ?? vendored("wingbuff.2da"),
		resdata: overrides.resdata ?? null,
	});
}
