// GemRB port metadata (generated)
// Upstream: includes/globals.h
// Purpose: globals declarations for shared engine declarations and types.
// Readiness: 100% (verified)
// Priority: wave 0
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of GemRB includes/globals.h (round 309, wave 0).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// The GFFlags feature registry is the backbone of the roadmap's "all game
// variants stay, gated by flags" law — transcribed mechanically from the
// upstream enum (order IS the value; Interface.cpp:1585 reads each by name
// from the game's gemrb.ini [resources]). The Distance/Feet2Pixels/WithinRange
// family declared here is implemented in Core.cpp (ported separately);
// GetMilliseconds is platform time (injected, platform-interface.md).
//
// Deviation: SetBits mutates a C++ reference; JS numbers are values, so
// setBits returns the new flag value (null on an invalid op, where upstream
// returns false and leaves the flag untouched).

/** GFFlags (globals.h:35–131) — per-game feature flags; BG2 defaults come
 * from unhardcoded/bg2/gemrb.ini (e.g. REVERSE_TOHIT=1, RULES_3ED=0). */
export const GFFlags = {
	HAS_KAPUTZ: 0, //pst
	ALL_STRINGS_TAGGED: 1, //bg1, pst, iwd1
	HAS_SONGLIST: 2, //bg2
	TEAM_MOVEMENT: 3, //pst
	UPPER_BUTTON_TEXT: 4, //bg2
	LOWER_LABEL_TEXT: 5, //bg2
	HAS_PARTY_INI: 6, //iwd2
	SOUNDFOLDERS: 7, //iwd2
	IGNORE_BUTTON_FRAMES: 8, // all?
	ONE_BYTE_ANIMID: 9, // pst
	HAS_DPLAYER: 10, // not pst
	HAS_EXPTABLE: 11, // iwd, iwd2
	HAS_BEASTS_INI: 12, //pst; also for quests.ini
	HAS_EE_EFFECTS: 13, //ees
	HAS_PICK_SOUND: 14, //pst
	IWD_MAP_DIMENSIONS: 15, //iwd, iwd2
	AUTOMAP_INI: 16, //pst
	SMALL_FOG: 17, //bg1, pst
	REVERSE_DOOR: 18, //pst
	PROTAGONIST_TALKS: 19, //pst
	HAS_SPELLLIST: 20, //iwd2
	IWD2_SCRIPTNAME: 21, //iwd2, iwd, how
	DIALOGUE_SCROLLS: 22, //pst
	KNOW_WORLD: 23, //iwd2
	REVERSE_TOHIT: 24, //all except iwd2
	SAVE_FOR_HALF: 25, //pst
	CHARNAMEISGABBER: 26, //iwd2
	MAGICBIT: 27, //iwd, iwd2
	CHECK_ABILITIES: 28, //bg2 (others?)
	CHALLENGERATING: 29, //iwd2
	SPELLBOOKICONHACK: 30, //bg2
	ENHANCED_EFFECTS: 31, //iwd2 (maybe iwd/how too)
	DEATH_ON_ZERO_STAT: 32, //not in iwd2
	SPAWN_INI: 33, //pst, iwd, iwd2
	IWD2_DEATHVARFORMAT: 34, //iwd branch (maybe pst)
	RESDATA_INI: 35, //pst
	BREAKABLE_WEAPONS: 36, //only bg1
	RULES_3ED: 37, //iwd2
	LEVELSLOT_PER_CLASS: 38, //iwd2
	SELECTIVE_MAGIC_RES: 39, //bg2, iwd2, (how)
	HAS_HIDE_IN_SHADOWS: 40, // bg2, iwd2
	AREA_VISITED_VAR: 41, //iwd, iwd2
	PROPER_BACKSTAB: 42, //bg2, iwd2, how?
	ONSCREEN_TEXT: 43, //pst
	SPECIFIC_DMG_BONUS: 44, //how, iwd2
	STRREF_SAVEGAME: 45, //iwd2
	SIMPLE_DISRUPTION: 46, // ToBEx: simplified disruption
	BIOGRAPHY_RES: 47, //iwd branch
	NO_BIOGRAPHY: 48, //pst
	STEAL_IS_ATTACK: 49, //bg2 for sure
	CUTSCENE_AREASCRIPTS: 50, //bg1, maybe more
	FLEXIBLE_WMAP: 51, //iwd
	AUTOSEARCH_HIDDEN: 52, //all except iwd2
	PST_STATE_FLAGS: 53, //pst complicates this
	NO_DROP_CAN_MOVE: 54, //bg1
	JOURNAL_HAS_SECTIONS: 55, //bg2
	CASTING_SOUNDS: 56, //all except pst and bg1
	CASTING_SOUNDS2: 57, //bg2
	FORCE_AREA_SCRIPT: 58, //how and iwd2 (maybe iwd1)
	AREA_OVERRIDE: 59, //pst maze and other hardcode
	NO_NEW_VARIABLES: 60, //pst
	SOUNDS_INI: 61, //iwd/how/iwd2
	USEPOINT_400: 62, //all except pst and iwd2
	USEPOINT_200: 63, //iwd2
	HAS_FLOAT_MENU: 64, //pst
	NO_UNDROPPABLE: 65, //iwd,how
	START_ACTIVE: 66, //bg1
	INFOPOINT_DIALOGS: 67, //pst, but only bg1 has garbage there
	IMPLICIT_AREAANIM_BACKGROUND: 68, //idw,how,iwd2
	HEAL_ON_100PLUS: 69, //bg1, bg2, pst
	IN_PARTY_ALLOWS_DEAD: 70, //all except bg2
	ZERO_TIMER_IS_VALID: 71, // how, not bg2, other unknown
	SHOP_RECHARGE: 72, // all?
	MELEEHEADER_USESPROJECTILE: 73, // minimally bg2
	FORCE_DIALOGPAUSE: 74, // all except if using v1.04 DLG files (bg2, special)
	RANDOM_BANTER_DIALOGS: 75, // bg1
	FIXED_MORALE_OPCODE: 76, // bg2
	HAPPINESS: 77, // all except pst and iwd2
	EFFICIENT_OR: 78, // does the OR trigger shortcircuit on success or not? Only in iwd2
	LAYERED_WATER_TILES: 79, // TileOverlay for water has an extra half transparent layer (all but BG1)
	CLEARING_ACTIONOVERRIDE: 80, // bg2, not iwd2
	DAMAGE_INNOCENT_REP: 81, // not bg1
	HAS_WEAPON_SETS: 82, // iwd2
	HIGHLIGHT_OUTLINE_ONLY: 83, // all
	IWD_REST_SPAWNS: 84, // iwd1, not bgs or iwdee
	HAS_CONTINUATION: 85, // all but iwds
	SELLABLE_CRITS_NO_CONV: 86, // bg1, iwd1
	BETTER_OF_HEARING: 87, // all but bg1 and psts
	GREY_DISABLED_CONTROLS: 88, // bg1
	NAME_EVERYONE_ON_TAB: 89, // ees
	ORDERED_KNOWN_SPELLS: 90, // bg2, ees
	COUNT: 91, // must be last
};

/** CHARGE_COUNTERS (globals.h:135) — item usage fields in CREItem/STOItem. */
/** Weather bits (Game.h:78–97) — the whole WB_ family, named where both Game and Map read it. */
export const WB = Object.freeze({
	NORMAL: 0, // Game.h:78
	RAIN: 1, // :79
	SNOW: 2, // :80
	FOG: 3, // :81
	TYPEMASK: 3, // :82
	LIGHTRAIN: 4, // :83
	MEDIUMRAIN: 8, // :84
	HEAVYRAIN: 12, // :85
	RAINMASK: 12, // :86
	LIGHTWIND: 0x10, // :87
	MEDWIND: 0x20, // :88
	STRONGWING: 0x30, // :89 (sic, upstream spelling)
	WINDMASK: 0x30, // :90
	RARELIGHTNING: 0x40, // :92
	MEDLIGHTNING: 0x80, // :93
	HEAVYLIGHTNING: 0xc0, // :94
	LIGHTNINGMASK: 0xc0, // :95
	INCREASESTORM: 0x100, // :96
	HASWEATHER: 0x200, // :97
});

/**
 * GameScript::TimeOfDay (Triggers.cpp:3965–3979) — the one day/dusk/night/morning law. Upstream
 * it is a trigger static that `Game::RestPartyInternal` also calls (Game.cpp:1858–1859), so it
 * lives next to the band enum instead of being re-spelled at each call site.
 * @param {number} hour 0–23 game hour
 * @param {number} which TIMEOFDAY band
 * @returns {0|1} 1 when the hour is inside the band
 */
export function timeOfDay(hour, which) {
	if (
		(which === TIMEOFDAY.DAY && hour >= 7 && hour < 21) ||
		(which === TIMEOFDAY.DUSK && hour === 21) ||
		(which === TIMEOFDAY.NIGHT && (hour >= 22 || hour < 6)) ||
		(which === TIMEOFDAY.MORNING && hour === 6)
	) {
		return 1;
	}
	return 0;
}

/** Time-of-day bands (Triggers.cpp:3968–3973) — the TimeOfDay trigger's int0Parameter. */
export const TIMEOFDAY = Object.freeze({
	DAY: 0, // 7–21
	DUSK: 1, // 21
	NIGHT: 2, // 22–6
	MORNING: 3, // 6
});

export const CHARGE_COUNTERS = 3;

/** BitOp (globals.h:219–225) — "Keep these synchronized with GUIDefines.py". */
export const BitOp = Object.freeze({
	SET: 0, // gemrb extension
	AND: 1,
	OR: 2,
	XOR: 3,
	NAND: 4, // gemrb extension
});

/**
 * SetBits (globals.h:228–250) — returns the updated flag value, or null for
 * an unknown op (upstream: return false, flag unchanged).
 */
export function setBits(flag, value, mode) {
	switch (mode) {
		case BitOp.OR:
			return flag | value;
		case BitOp.NAND:
			return flag & ~value;
		case BitOp.SET:
			return value;
		case BitOp.AND:
			return flag & value;
		case BitOp.XOR:
			return flag ^ value;
		default:
			return null;
	}
}

// --- strtol/strtoul with type clamping (globals.h:158–215) ------------------

const WS = /^[ \t\n\r\f\v]*/;

/** Extract the signed digit prefix consumed by C strtol/strtoul. */
function readIntegerPrefix(str, base) {
	const s = String(str);
	const ws = WS.exec(s)[0].length;
	const rest = s.slice(ws);
	const sign = rest[0] === "-" ? -1 : 1;
	const body = rest[0] === "+" || rest[0] === "-" ? rest.slice(1) : rest;
	let digits;
	let radix;
	if (base === 0 && /^0[xX][0-9a-fA-F]/.test(body)) {
		digits = /^0[xX][0-9a-fA-F]+/.exec(body)[0];
		radix = 16;
	} else if (base === 0 && /^0/.test(body)) {
		// leading 0 = octal; "08" parses the 0 and stops at the 8 (strtol)
		digits = /^0[0-7]*/.exec(body)[0];
		radix = 8;
	} else if (/^[0-9]/.test(body)) {
		digits = /^[0-9]+/.exec(body)[0];
		radix = 10;
	} else {
		return null;
	}
	return { digits, radix, sign, end: ws + (rest.length - body.length) + digits.length };
}

/**
 * Parse one C strtol/strtoul token (base 0 detects hex and octal, base 10
 * parses decimal). End is the endptr analog (0 = nothing consumed).
 */
function strToNum(str, signed, bits, base = 0) {
	const prefix = readIntegerPrefix(str, base);
	if (!prefix) return { val: 0, end: 0 };
	const { digits, radix, sign, end } = prefix;
	let val = sign * parseInt(digits, radix);
	// clamp to the C++ type's limits (globals.h:166–172 / 196–199)
	if (signed) {
		const max = 2 ** (bits - 1) - 1;
		const min = -(2 ** (bits - 1));
		val = Math.max(min, Math.min(max, val));
	} else {
		// strtoul: positives saturate at ULONG_MAX then clamp to the type;
		// negatives wrap modulo 2^64 to a huge unsigned → always clamp to max.
		const max = 2 ** bits - 1;
		val = val < 0 ? max : Math.min(max, val);
	}
	return { val, end };
}

/** Unclamped-to-destination unsigned long conversion for GemMarkup.cpp:229.
 * Preserve the low bits through the 64-bit return value used by the port. */
export function strtoul(str) {
	const prefix = readIntegerPrefix(str, 0);
	if (!prefix) return 0n;
	const { digits, radix, sign } = prefix;
	const max = (1n << 64n) - 1n;
	const significant = digits.replace(/^(?:0[xX])?0*/, "");
	if (significant.length > max.toString(radix).length) return max;
	const radixPrefix = radix === 16 ? "0x" : radix === 8 ? "0o" : "";
	const magnitude = BigInt(radixPrefix + (significant || "0"));
	if (magnitude > max) return max;
	return BigInt.asUintN(64, BigInt(sign) * magnitude);
}

/** strtosigned<T> (globals.h:158–175) — default int32. */
export function strtosigned(str, bits = 32, base = 0) {
	return strToNum(str, true, bits, base);
}

/** strtounsigned<T> (globals.h:186–201) — default uint32. */
export function strtounsigned(str, bits = 32, base = 0) {
	return strToNum(str, false, bits, base);
}

/** valid_signednumber (globals.h:177–183) — true iff any input was consumed. */
export function validSignedNumber(str, bits = 32) {
	const { val, end } = strtosigned(str, bits);
	return { ok: end !== 0, val };
}

/** valid_unsignednumber (globals.h:203–209). */
export function validUnsignedNumber(str, bits = 32) {
	const { val, end } = strtounsigned(str, bits);
	return { ok: end !== 0, val };
}

/**
 * CountBits (globals.h:253–260) — the number of set bits in `i`, over the upstream
 * `std::bitset<sizeof(T) * CHAR_BIT>` (i.e. the full width of the argument type; the
 * port's callers pass 32-bit class masks, so the default is 32). Upstream is a static
 * template; four call sites need it (Actor::GetClassMask users, GameScript, CharGen).
 * r1683 W10-SVC-26: ported into globals so no module keeps a private copy.
 */
export function countBits(i, width = 32) {
	let c = 0;
	if (width > 32) {
		// the template instantiation for 64-bit masks (globals.h:257 sizeof(T) * CHAR_BIT)
		let v = BigInt.asUintN(width, BigInt(i));
		while (v) {
			v &= v - 1n;
			c++;
		}
		return c;
	}
	for (let v = Number(i) >>> 0; v; v &= v - 1) c++;
	return c;
}

// Four that upstream declares elsewhere. They live here because the readers of game files need them, and their own modules
// (Core, GameData, Spellbook) are part of the running engine, which the readers must not load. Those modules offer them as before.

/** ScriptableType (Scriptable.h:106–114). */
export const ScriptableType = Object.freeze({
	ST_ACTOR: 0,
	ST_PROXIMITY: 1,
	ST_TRIGGER: 2,
	ST_TRAVEL: 3,
	ST_DOOR: 4,
	ST_CONTAINER: 5,
	ST_AREA: 6,
	ST_GLOBAL: 7,
	ST_ANY: 8,
});

/** SpecialSpell flags (GameData.h:50–59). */
export const SpecialSpell = Object.freeze({
	Identify: 1,
	Silence: 2,
	Surge: 4,
	Rest: 8,
	HealAll: 16,
	AreaTarget: 32,
	DeadTarget: 64,
	NoClone: 128,
});

// ieSpellType — "Keep these synchronized with GUIDefines.py" (Spellbook.h:48–54).
export const IE_SPELL_TYPE_PRIEST = 0;
export const IE_SPELL_TYPE_WIZARD = 1;
export const IE_SPELL_TYPE_INNATE = 2;
export const IE_SPELL_TYPE_SONG = 3; // not in spellbook
export const NUM_SPELLTYPES = 3; // Spellbook.h:56

/**
 * Feet2Pixels (Core.cpp:175–181) — the BG2 iso ellipse: 16 px/foot horizontal,
 * 12 vertical; radius at angle = sqrt(1/(cos²/16² + sin²/12²)) × feet.
 * Float32 at each C++ float step (std::sin/cos/pow/sqrt on float_t).
 * The Kjeron range notes (Core.cpp:148–173) are the law behind the constants:
 * visual/script range 448h/336v = 28 feet; casting range 1 foot per unit.
 */
export function feet2Pixels(feet, angle) {
	const sin2 = Math.fround(Math.fround(Math.fround(Math.sin(angle)) / 12) ** 2);
	const cos2 = Math.fround(Math.fround(Math.fround(Math.cos(angle)) / 16) ** 2);
	const r = Math.fround(Math.sqrt(Math.fround(1 / Math.fround(cos2 + sin2))));
	return Math.fround(r * feet);
}

// Interface::GameFeatures (Interface.h:306) and its accessors (Interface.cpp:1387–1400).
// Structural deviation (UE-UA-5, decisions.md Round 81): the bits live here beside GFFlags,
// not in Interface.js, so the low-level modules Interface.js's own import graph loads
// (Scriptable, Spellbook, TileOverlay, …) can read the one store without an import cycle;
// Interface.js re-exports these four functions, so its API is unchanged. Upstream's
// HasFeature can never be unset, and neither can this.
let gameFeatures = new Set();

/** Bulk install of the flags parsed from [resources] (LoadGemRBINI :1584–1591). */
export function setGameFeatures(flags) {
	gameFeatures = flags instanceof Set ? flags : new Set(flags ?? []);
}

/** Interface::SetFeature (Interface.cpp:1387–1390). */
export function setFeature(flag) {
	gameFeatures.add(flag);
}

/** Interface::ClearFeature (Interface.cpp:1392–1395). */
export function clearFeature(flag) {
	gameFeatures.delete(flag);
}

/** Interface::HasFeature (Interface.cpp:1397–1400). */
export function hasFeature(flag) {
	return gameFeatures.has(flag);
}
