// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/CharAnimations.cpp (LoadTable/GetAnimResRef avatar-table law)
// Purpose: Avatar table law — avatars.2da floor lookup, stance + animation selection.
// Readiness: 100% (ported)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Phase 2 (core-mirror-gemrb): the avatar-table law moved from @grb/core avatars.js
// into the engine. This is the table-parsing/stance-selection portion of GemRB's
// CharAnimations.cpp (LoadTable("avatars") :70, GetAnimResRef :713-739); the
// animation-class portion lives in core/CharAnimations.js (AvatarStruct/palette).
// parse2da now comes from the engine 2DAImporter; the vendored unhardcoded tables
// from engine/data.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { parse2da } from "@gemrb-js/formats/plugins/2DAImporter/2DAImporter.js";
import { UNHARDCODED_SHARED } from "../data/unhardcoded/index.js";
// IE_ANI/MAX_ANIMS constants are CharAnimations.h:29–50; the owning class is
// CharAnimations (CharAnimations.h:152).
import { IE_ANI, MAX_ANIMS } from "./CharAnimations.js";
import { DEFAULT_AVATAR_TABLES } from "./Resources/game-sources.js";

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
 *   - table load + column layout  :67-138 (AV_* columns CharAnimations.h:20-27)
 *   - sort by AnimID ascending    :126-128
 *   - bloodclr range merge        :129-159
 *   - stances.2da override        :160-185
 *   - shadows + wingbuff merges   :186-222 (r1601)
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
 * The stance → BAM-resfile law itself (AddVHRSuffix/AddVHR2Suffix/AddLRSuffix/
 * AddLR3Suffix/AddMHRSuffix/AddHLSuffix) lives ONLY in `core/CharAnimations.js`
 * (`getAnimResRef`). This module used to carry a second, home-grown copy
 * (`stanceAnimRef`) that nothing called while CharAnimations had the real one — a
 * fork the wave-9 audit caught (w9-SCRIPTABLE-9, rules 4/13). Deleted.
 *
 * Deviations (documented): walkscale/runscale/bestiary from GemRB's resdata INI are
 * desktop config we do not model. Equipment part suffixes (`GetLREquipmentRef`,
 * `GetLREquipmentRef3`, `GetMHREquipmentRef`) are NOT a deviation — they are ported and
 * used by `getAnimResRef` for every equipment part (`core/CharAnimations.js`); a "bare
 * body only" comment used to sit here and invited a second, forked copy (r2091, AS-2).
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
	FOUR_FILES_3: 18, // IE_ANI_FOUR_FILES_3 civilians (NBOY/NSIM/NFAM…): [NAME][H|L]G1[/E] (CharAnimations.cpp:793–796)
});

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
 * @property {string|number} size SIZE column: the first char, with "*" (and an empty cell)
 *   normalized to **0** as `CharAnimations.cpp:86–89` does — `GetSize()` returning 0 is what
 *   makes `SetupEquipment` skip the equipment parts for such a row (`:1037`).
 * @property {Uint8Array} stanceOverride identity by default; stances.2da remaps (:92, :188)
 * @property {number} bloodColor bloodclr merge result (:157-164)
 * @property {number} bloodFlags bloodclr merge result
 * @property {string} walkSound walksnd merge result (:160-165)
 * @property {number} walkSoundCount walksnd merge result (ieByte range)
 * @property {string} shadowAnimation shadows.2da merge result (:193-209)
 * @property {number} flags wingbuff.2da merge result, OR-ed in (:211-228)
 * @property {number} walkScale resdata.ini 1000/walkscale (:96–108), 0 = unset
 * @property {number} runScale resdata.ini 1000/runscale (:96–108), 0 = unset
 * @property {number} bestiary resdata.ini bestiary key (:107), -1 = unset
 */

/**
 * Parse `avatars.2da` text (required) plus optional `stances.2da`,
 * `bloodclr.2da`, `walksnd.2da`, `shadows.2da` and `wingbuff.2da` (all
 * vendored; absence is tolerated like GemRB's `LoadTable()` null checks).
 *
 * @param {{ avatarsText: string, stancesText?: string|null, bloodclrText?: string|null, walksndText?: string|null, shadowsText?: string|null, wingbuffText?: string|null, resdata?: object|null }} input
 *   `resdata`: the parsed resdata.ini/sounds.ini (Interface::GetResDataINI) — per-row
 *   walkscale/runscale/bestiary keyed by the PRE-SORT file row index (CharAnimations.cpp:96–108).
 * @returns {AvatarRow[]} rows sorted by animId ascending (:136-138)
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
	// CharAnimations.cpp:70–72 — upstream error() on a missing avatars table is
	// FATAL+abort; the JS error() logs FATAL and throws (r1455).
	if (!avatarsText) error("CharAnimations", "A critical animation file is missing!");
	const avatars = parse2da(avatarsText);
	/** @type {AvatarRow[]} */
	const rows = [];
	for (let i = 0; i < avatars.rowNames.length; i++) {
		const name = avatars.rowNames[i];
		const fields = avatars.getRowByIndex(i) ?? [];
		// CharAnimations.cpp:75 — AnimID = strtounsigned(GetRowName(i)): junk → 0,
		// the row is NOT skipped.
		const animId = num(name, 0) >>> 0;
		// QueryField returns the table default for a missing cell (:76–84)
		const def = avatars.defaultValue ?? "*";
		const cell = (i) => fields[i] ?? def;
		const sizeRaw = cell(7);
		/** @type {AvatarRow} */
		const row = {
			animId,
			prefixes: [cell(0), cell(1), cell(2), cell(3)],
			animType: num(cell(4), 0) & 0xff, // QueryFieldUnsigned<ieByte> (:82)
			circleSize: num(cell(5), 0) & 0xff, // QueryFieldUnsigned<ieByte> (:83)
			paletteType: cell(6),
			// CharAnimations.cpp:86–89 — `char size = QueryField(i, AV_SIZE)[0]; if (size ==
			// '*') size = 0;`: the star (and a missing cell) must read as 0, because
			// GetSize() == 0 is what skips the equipment parts at :1037 (found-issues AS-3).
			size: sizeRaw === "*" || sizeRaw === "" ? 0 : sizeRaw[0],
			// StanceOverride[j] = j (:92-94)
			stanceOverride: Uint8Array.from({ length: MAX_ANIMS }, (_, j) => j),
			bloodColor: 0,
			bloodFlags: 0,
			walkSound: "",
			walkSoundCount: 0,
			shadowAnimation: "",
			flags: 0,
			walkScale: 0, // resdata.ini (CharAnimations.cpp:96–108) — 1000/walkscale, 0 = unset
			runScale: 0,
			bestiary: -1,
		};
		// CharAnimations.cpp:96–108 — resdata.ini section = PRE-SORT row index i
		// (the oracle reads it inside the avatars loop, before the sort at :111).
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

/** `stances.2da`: row name = animId, col0 = from stance, col1 = to stance (:170-192). */
function mergeStanceOverrides(rows, stances) {
	for (const [i, name] of stances.rowNames.entries()) {
		// CharAnimations.cpp:172–174 — `unsigned int id = 0; valid_unsignednumber(rowName, id)`:
		// a malformed row name leaves id at 0, so that row still receives the StanceOverride
		// write (row 0's AnimID is 0). The port defaulted to -1, which broke out of the sorted
		// scan immediately and silently dropped the override.
		const id = num(name, 0);
		const f = stances.getRowByIndex(i); // rows repeat an id (0x2e in pst): never by name
		if (!f) continue;
		const s1 = num(f[0], -1);
		const s2 = num(f[1], -1);
		if (s1 >= MAX_ANIMS || s2 >= MAX_ANIMS) {
			// CharAnimations.cpp:180–181 ({:#x} pre-rendered)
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
		// (no NaN guard: `num` answers its fallback, never NaN — upstream has no such check)
		for (const row of rows) {
			if (id < row.animId) break; // rows sorted
			if (id === row.animId) {
				row.stanceOverride[s1] = s2;
				break;
			}
		}
	}
}

/** `shadows.2da`: row name = animId, col0 = shadow BAM resref (:193–209). */
function mergeShadowAnimations(rows, shadows) {
	for (const [i, name] of shadows.rowNames.entries()) {
		const f = shadows.getRowByIndex(i);
		if (!f) continue;
		// valid_unsignednumber leaves id = 0 on a junk row name (:198)
		const id = num(name, 0);
		for (const row of rows) {
			if (id < row.animId) break; // rows sorted (:136-138)
			if (id === row.animId) {
				row.shadowAnimation = f[0] ?? "";
				break;
			}
		}
	}
}

/** `wingbuff.2da`: row name = animId, col0 = flags OR-ed into the row (:211–228). */
function mergeWingBuff(rows, wingbuff) {
	for (const [i, name] of wingbuff.rowNames.entries()) {
		const f = wingbuff.getRowByIndex(i);
		if (!f) continue;
		const flags = num(f[0], 0);
		const id = num(name, 0); // valid_unsignednumber leaves id = 0 on junk (:216)
		for (const row of rows) {
			if (id < row.animId) break; // rows sorted
			if (id === row.animId) {
				row.flags |= flags;
				break;
			}
		}
	}
}

/** `bloodclr.2da`: [value, rmin, rmax, flags] applied over [rmin..rmax] (:139-169). Row names
 * repeat (MSKEL, PURPLE, …), so every merge here reads `QueryField(i, …)` by index as upstream does. */
function mergeBloodColors(rows, bloodclr) {
	for (const f of bloodclr.rowNames.map((_, i) => bloodclr.getRowByIndex(i))) {
		if (!f) continue;
		const def = bloodclr.defaultValue ?? "0";
		const value = num(f[0] ?? def, 0);
		const rmin = num(f[1] ?? def, 0);
		const rmax = num(f[2] ?? def, 0xffff); // :121 default 0xffff, was 0
		const flags = num(f[3] ?? def, 0);
		if (rmin > rmax || rmax > 0xffff) {
			// CharAnimations.cpp:126–127 ({:#x} pre-rendered)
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

/** `walksnd.2da`: [sound, rmin, rmax, range] applied over [rmin..rmax] (:140–166).
 * A "*" sound cell clears the sound and zeroes the range (IsStar, :152–155). */
function mergeWalkSounds(rows, walksnd) {
	for (const f of walksnd.rowNames.map((_, i) => walksnd.getRowByIndex(i))) {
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
			// CharAnimations.cpp:156–157 ({:#x} pre-rendered)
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
 * `AnimID <= animId` (:732-738) — i.e. a floor lookup over the sorted
 * table. `null` on miss (GemRB logs "Invalid or nonexistent avatar
 * entry" :739; callers decide how to report).
 *
 * @param {AvatarRow[]} rows sorted ascending (parseAvatarTables output)
 * @param {number} animId
 * @param {{ oneByteAnimId?: boolean }} [opts] PST-only quirk (:726-731), false for BG2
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

/** Resolve a stance through the row's stances.2da override first
 * (CharAnimations.cpp:284–288), bounded to the table's stance width. */
export function avatarStance(row, stance) {
	return stance >= 0 && stance < MAX_ANIMS ? row.stanceOverride[stance] : stance;
}

/**
 * The full avatar table for this build straight from the vendored engine
 * data — `avatars.2da` + `stances.2da` + `bloodclr.2da` + `walksnd.2da` +
 * `shadows.2da` + `wingbuff.2da`, each resolved for the mounted game then `shared`
 * (the same order GemRB's LoadTable walks its sources in). Hosts holding a
 * `ResourceScheduler` should prefer fetching "AVATARS"/"STANCES"/"BLOODCLR"
 * /"WALKSND"/"SHADOWS"/"WINGBUFF" through it (a game override legitimately
 * wins over the engine default) and pass the decoded text as `avatarsText`.
 *
 * @param {{ avatarsText?: string|null, stancesText?: string|null, bloodclrText?: string|null, walksndText?: string|null, shadowsText?: string|null, wingbuffText?: string|null, resdata?: object|null }} [overrides]
 * @param {Record<string,unknown>} [tables] mounted unhardcoded set (Interface.cpp:388–402)
 * @returns {AvatarRow[]}
 */
export function avatarTablesFromUnhardcoded(overrides = {}, tables = DEFAULT_AVATAR_TABLES) {
	const vendored = (name) => {
		const v = tables[name] ?? UNHARDCODED_SHARED[name];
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
