// SPDX-License-Identifier: GPL-2.0-or-later
// Upstream: unhardcoded/pst/ + unhardcoded/bg2ee/effects.ids (vendored GemRB engine tables, not game data)
/**
 * The PST:EE `unhardcoded` profile (port extension, decisions.md 2026-12-14). GemRB has no
 * PST:EE game type: `GameCheck.IsPSTEE` (GameCheck.py:48–49) names `pstee`, but no
 * `unhardcoded/pstee`, `override/pstee` or `GUIScripts/pstee` exists, and GUIScript.cpp:13227–13233
 * would look for the last one. PST:EE ships the classic PST CHU packs (640×480 windows, the
 * 91×73 portrait bars, GUIWORLD 1234/5678), so the profile is classic `pst`'s, adapted only
 * where PST:EE's own data proves a classic table wrong, the way r2275 composed `iwdee`.
 *
 * Adapted: `gemrb.ini` and `effects.ids` (PSTEE-6, below), and in the override set
 * (game-sources.js `OVERRIDE_BY_TYPE.pstee`) `pst/clastext.2da` mounted ABOVE PST:EE's own
 * CLASTEXT.2da (PSTEE-1, `PSTEE_OVERRIDE` below).
 *
 * @module data/unhardcoded/pstee
 */
import { UNHARDCODED_BG2EE } from "./bg2ee.js";
import { UNHARDCODED_PST } from "./pst.js";

/**
 * PSTEE-6: the gemrb.ini keys PST:EE's data decides against classic PST's
 * (audit-pstee-flags-2026-12-14.md). PST:EE is the EE engine: PVRZ-backed TIS (upstream reads
 * them only under HasEEEffects, TISImporter.cpp:45), a GAM V2.0 with the EE fields
 * (GAMImporter.cpp:146) and EE effect parameters, so HasEEEffects is 1. MaxFXOpcode follows
 * upstream's own note (bg2ee/gemrb.ini:64, "383 in pstee"); HasSongList is PSTEE-11's. Every other
 * key keeps pst's value:
 * the PST fonts, KAPUTZ variables, RESDATA.INI and 0xF0xx animation INIs are all in the data.
 */
const PSTEE_INI_KEYS = [
	["MaxFXOpcode = 212", "MaxFXOpcode = 383"],
	["WindowTitle = Planescape: Torment", "WindowTitle = Planescape: Torment: Enhanced Edition"],
	["HasEEEffects = 0", "HasEEEffects = 1"],
	// PSTEE-11 (audit-pstee-stateflags-songlist-2026-12-14.md): PST:EE ships SONGLIST.2DA, whose 36
	// rows name the same .mus files as GemRB's stand-in pst/music.2da; read the game's own table
	// (Interface.cpp:1115–1121). PSTStateFlags stays 1: no shipped script tests a state bit whose
	// PST and BG meanings differ.
	["HasSongList = 0", "HasSongList = 1"],
	// PSTEE-7 (audit-pstee-beasts-quests-2026-12-14.md): PST:EE has no beast.ini/quests.ini (its
	// bestiary and journal live in the EE Lua UI), and its GAM V2.0 saves cannot hold GemRB's
	// bestiary block, which a loaded beast.ini would switch on (GAMImporter.cpp:282–287, :646–648).
	// The feature's only other use marks seen creatures no file could show (Map.cpp:1685–1698).
	["HasBeastsINI = 1", "HasBeastsINI = 0"],
];

/** pst/gemrb.ini with PSTEE_INI_KEYS applied; each old line must occur exactly once. */
function psteeGemrbIni(text) {
	let out = text;
	for (const [from, to] of PSTEE_INI_KEYS) {
		if (out.split(from).length !== 2)
			throw new Error(`pstee gemrb.ini: "${from}" is not unique in pst's`);
		out = out.replace(from, to);
	}
	return out;
}

/**
 * PSTEE-6: PST:EE numbers its effects like BG:EE, not like classic PST. IESDP marks 355 of its
 * 384 opcodes with the BG:EE page itself (`_opcodes/opNNN.html`, `pstee: 1` and `bgee: 1`), so
 * the base is bg2ee/effects.ids. The other 29 are PST:EE's own pages; 16 of them say they mirror
 * a classic PST opcode (or carry its exact parameters), so they bind GemRB's pst handler for it.
 * 0x15B `Protection:Spell2` is a GemRB extension that PST:EE uses for Move View, so it goes.
 * PSTEE-10 (audit-pstee-opcodes-2026-12-14.md) adds three more from the shipped data: 354 carries
 * classic 194's RGB in parameter 1 in all 80 uses, 357 has classic 186's set/clear + state-bits
 * parameters, and 375 "mirrors … PST opcode 201" with the same 0–16 spell list and its visual in
 * the resource field. Still unbound: 358 Incite Berserk Attack (GemRB has no handler even for
 * classic PST, PSTOpcodes.cpp:24; one use, PSTEE-12) and 348–351, 368, which nothing ships uses.
 */
const PSTEE_OPCODES = [
	[347, "MoveView"], // op347-pstee = op205-pst
	[352, "ChangeBackground"], // op352-pstee; GemRB binds it at pst 199
	[353, "TintScreen"], // op353-pstee = op195-pst
	[354, "FlashScreen"], // PSTEE-10: every shipped use passes op194-pst's RGB in parameter 1
	[355, "HostileImage"], // Soul Exodus, op355-pstee = op209-pst
	[356, "StopAllAction"], // op356-pstee = op207-pst
	[357, "SetStatus"], // PSTEE-10: op186-pst's parameters (PSTOpcodes.cpp:118–135)
	[369, "PlayBAM1"], // "mirrors functionality of PST opcode 187"
	[370, "PlayBAM2"], // op370–373: op188–191's Method bits (0x1000, 0x30000, 0x100000)
	[371, "PlayBAM3"],
	[372, "PlayBAM4"],
	[373, "PlayBAM5"],
	[374, "SpecialEffect"], // "mirrors … PST opcode 196"
	[375, "Overlay"], // PSTEE-10: "mirrors … PST opcode 201" (fx_overlay, PSTOpcodes.cpp:745)
	[376, "DetectEvil"], // "mirrors … PST opcode 210"
	[377, "SpeakWithDead"], // GemRB's pst 212
	[378, "Prayer"], // op378-pstee = op204-pst
	[379, "Curse"], // op379-pstee = op203-pst
	[380, "Embalm"], // "mirrors … PST opcode 206"
	[381, "JumbleCurse"], // Induce Hiccups, "mirrors … PST opcode 211"
	[382, "IronFist"], // "mirrors … PST opcode 208"
	[383, "TransferHP"], // op383-pstee = op192-pst
];

function psteeEffectsIds(bg2ee) {
	const gemrbExtension = "\n#gemrb-extension\n0x15B Protection:Spell2\n";
	if (bg2ee.split(gemrbExtension).length !== 2)
		throw new Error("pstee effects.ids: bg2ee's 0x15B line moved");
	const lines = PSTEE_OPCODES.map(
		([opcode, name]) => `0x${opcode.toString(16).toUpperCase()} ${name}`,
	);
	return `${bg2ee.replace(gemrbExtension, "\n").trimEnd()}\n\n#pstee (PSTEE-6)\n${lines.join("\n")}\n`;
}

/**
 * PSTEE-14 (audit-pstee-projectiles-2026-12-14.md): the projectl rows for which PST:EE ships its
 * own .PRO. GemRB's pst gemprjtl.ids rebuilds classic PST's hardcoded projectiles and always
 * overrides projectl (core/ProjectileServer.cpp:50–55); on these rows its files fire implicit
 * spells written for classic PST (chromorb → ORB, iknife → SPWI207, …) that PST:EE's own SPL files
 * already carry, so their effects applied twice. Dropping them lets PST:EE's projectl row and .PRO
 * stand; the other 241 gemprjtl rows stay. Measured on the PST:EE install on hand.
 */
const PSTEE_OWN_PROJECTILES = [
	23, 60, 61, 189, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 220, 221, 222, 226, 227, 230,
	234, 236, 238, 239, 255, 256, 266, 268, 271, 272, 273, 274, 275, 276, 277, 278, 280, 281, 282,
	283, 284, 285, 286, 288, 289, 290, 291, 292, 293, 294,
];

/** pst's gemprjtl.ids without the PSTEE_OWN_PROJECTILES rows; each must occur exactly once. */
function psteeGemprjtl(text) {
	const own = new Set(PSTEE_OWN_PROJECTILES);
	const seen = new Set();
	const kept = text.split("\n").filter((line) => {
		const value = Number.parseInt(line, 10);
		if (!own.has(value) || !/^\d+\s/.test(line)) return true;
		if (seen.has(value)) throw new Error(`pstee gemprjtl: row ${value} occurs twice`);
		seen.add(value);
		return false;
	});
	for (const value of own) {
		if (!seen.has(value)) throw new Error(`pstee gemprjtl: row ${value} not found`);
	}
	return kept.join("\n");
}

export const UNHARDCODED_PSTEE = Object.freeze({
	...UNHARDCODED_PST,
	"gemrb.ini": psteeGemrbIni(UNHARDCODED_PST["gemrb.ini"]),
	"effects.ids": psteeEffectsIds(UNHARDCODED_BG2EE["effects.ids"]),
	"gemprjtl.ids": psteeGemprjtl(UNHARDCODED_PST["gemprjtl.ids"]),
	// PSTEE-4 (audit-pstee-script-objects-2026-12-14.md): PST:EE's compiled scripts use the BG2/EE
	// layout. All 133 236 object lines hold 7 IDS fields in BG2's order (ea general race class
	// specific gender alignmen) plus 5 filters and no rectangle, and no trigger line carries
	// classic PST's [x,y] point. pst's table (9 fields, ADDITIONAL_RECT, TRIGGER_POINT) shifted every
	// field and dropped every trigger string (GameScript.cpp:1666–1696, ParseBCS.cpp:48–124).
	"script.2da": UNHARDCODED_BG2EE["script.2da"],
});

/**
 * PST:EE's override set. Upstream mounts `unhardcoded/<type>` AFTER the game data
 * (Interface.cpp:418–422), so PST:EE's own CLASTEXT.2da would replace pst/clastext.2da. That
 * file breaks the classic profile twice:
 * - its default is `-1`, so each pst/classes.2da row it lacks (BARD, PALADIN, FIGHTER_CLERIC,
 *   FIGHTER_MAGE_THIEF) reads CLASSID `0xFFFFFFFF` (`strtounsigned`, globals.h:194–205), and
 *   `InitActorTables` then indexes `levelStats[0xFFFFFFFE]` (Actor.cpp:1986–1995): out of bounds
 *   upstream, a boot crash here. `levelStats` is sized by classes.2da's row count and indexed by
 *   CLASSID-1 (Actor.cpp:1977), so dropping those rows is not an option;
 * - its LOWER and MIXED cells are swapped against GemRB's table (LOWER 19747 "FIGHTER" where
 *   pst/clastext.2da has 19748 "Fighter"), and the pst scripts print LOWER as the class title
 *   (GUIINV.py:191–195, GUIREC.py:205).
 * GemRB's own pst/clastext.2da, mounted above the game file, fixes both. The strrefs are the
 * same numbers in PST:EE's dialog.tlk.
 */
export const PSTEE_OVERRIDE = Object.freeze({ "clastext.2da": UNHARDCODED_PST["clastext.2da"] });
