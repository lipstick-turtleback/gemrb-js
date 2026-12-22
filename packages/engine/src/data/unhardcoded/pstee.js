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
 * Adapted: `gemrb.ini` and `effects.ids` (PSTEE-6, below), `slottype.2da` (PSTEE-17: PST:EE's
 * own 39-slot layout, LOAD-1 of audit-load-pipeline-2026-12-14.md), and in the override set
 * (game-sources.js `OVERRIDE_BY_TYPE.pstee`) `pst/clastext.2da` mounted ABOVE PST:EE's own
 * CLASTEXT.2da (PSTEE-1, `PSTEE_OVERRIDE` below).
 *
 * @module data/unhardcoded/pstee
 */
import { OVERRIDE_BG2EE } from "../override/bg2ee.js";
import { UNHARDCODED_BG2EE } from "./bg2ee.js";
import { UNHARDCODED_PST } from "./pst.js";

/**
 * GUI BAMs PST:EE ships at a multiple of their size on the classic CHU windows this profile opens
 * (the IWDEE_GUI_ART_SCALE law, r2303). FLAG1 holds the map note pins at 148×165; the same two
 * pins are RONOTE.BMP and USERNOTE.BMP at 18×20, exactly an eighth, which is what classic PST
 * draws (AREImporter.cpp:1283–1290).
 */
export const PSTEE_GUI_ART_SCALE = Object.freeze({ FLAG1: 8 });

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

/**
 * PSTEE-17 (LOAD-1, audit-load-pipeline-2026-12-14.md): PST:EE's item-slot table.
 *
 * GemRB sizes an actor's inventory from the CRE's version, never from slottype.2da
 * (`act->inventory.SetSlotCount(slotCount + 1)`, CREImporter.cpp:1090, slotCount 38 for
 * V1_0/V1_1), and maps the saved positional slot i to the runtime slot the table's row i+1
 * *names* (`core->QuerySlot(i + 1)`, CREImporter.cpp:1129; `slotTypes[row].slot =
 * strtounsigned(st->GetRowName(row))`, Interface.cpp:2737–2744). So a table whose row names
 * reach past 38 is unusable for a 38-slot CRE: classic pst's row 10 is named 43, and
 * `SetSlotItem(43)` is `[[noreturn]] InvalidSlot` (Inventory.cpp:586–590, :45–49).
 *
 * PST:EE's saved CREs are that shape — all 1 089 of its `CRE V1.0` records carry an 80-byte
 * slot region (38 indices + equipped slot + header), exactly like BG2:EE's — but their
 * *semantics* are classic PST's, not BG2's: PST:EE ships both `SLOTS.IDS` and `ITMSLOTS.2DA`
 * describing its own 39 slots, and its saved items agree. `SLOTS.IDS` names ids 0..38
 * (`0 SLOT_HAND`, `1 SLOT_EARRING_RIGHT`/`SLOT_EYEBALL`, `2 SLOT_TATTOO2`, `3 SLOT_WRIST`,
 * `4 SLOT_RING_LEFT`, `5 SLOT_TATTOO1`, `6 SLOT_RING_RIGHT`, `7 SLOT_EARRING_LEFT`/
 * `SLOT_MAGNIFYING_LENS`, `8 SLOT_CHEST`, `9 SLOT_TATTOO3`, `10 SLOT_FIST`, `11–14
 * SLOT_AMMO0–3`, `15–34 SLOT_MISC0–19`, `35–38 SLOT_WEAPON0–3`); `ITMSLOTS.2DA` gives each
 * block's `SLOT_START` (that same runtime id) and its `SAVE_INDEX` (the CRE position). Both
 * stop at 38, matching the 39 slots `SetSlotCount(38 + 1)` gives the actor.
 *
 * The rows below are therefore PST:EE's layout in `SAVE_INDEX` order — everything is PST's
 * (position 0 is the left earring, 1 the chest, … 9–12 the four weapons, 37 the magically
 * created weapon), only compacted from classic PST's 47 slots into PST:EE's 39. Each row's
 * metadata (SLOTTYPE/ID/RESREF/TOOLTIP/EFFECTS/FLAGS) is taken verbatim from the pst row with
 * the same meaning: PST:EE has no separate slot-type bit for the earring/tattoo/wrist/chest
 * slots (its `ITMSLOTS.2DA` SLOT_TYPE column is an EE-internal enum, not GemRB's
 * `SLOT_*` bitfield, Inventory.h:39–60), so classic PST's reuse of HELM/SHIELD/BELT/ARMOUR is
 * the only mapping that keeps the meaning and the pst GUI's control ids (GUIINV.py:60–68 draws
 * one control per row by its ID). The last column is rewritten to the CRE position, which is
 * what `PutInventory` looks rows up by (`FindTableValue("SAVEORDER", i)`, CREImporter.cpp:1950).
 *
 * Not carried: classic PST's eight alias rows (EFFECTS 100 — IVPILENS/IVPIEYER/IVPIBOW/
 * IVPITETH), because PST:EE's tables define no alias block and two of their names (43–46) no
 * longer exist; and PST's slot 16 (SLOTTYPE 0, MISSILE effect, no id), which PST:EE drops when
 * it compacts the five ammo rows to four.
 */
const PSTEE_SLOTTYPE_ROWS = [
	// [the runtime slot id GemRB addresses, the pst row that supplies this row's metadata]
	[10, "10"], // fist: not a saved position (SAVEORDER -1), like pst's row 0
	[7, "7"], // 0 EARRING_LEFT                    (ITMSLOTS SAVE_INDEX 0)
	[8, "6"], // 1 CHEST                            1
	[2, "2"], // 2 TATTOO2                          2
	[0, "0"], // 3 HAND                             3
	[6, "8"], // 4 RING_RIGHT                       4
	[4, "4"], // 5 RING_LEFT                        5
	[1, "1"], // 6 EARRING_RIGHT / EYEBALL          6
	[9, "9"], // 7 TATTOO3                          7
	[3, "3"], // 8 WRIST                            8
	[35, "43"], // 9 WEAPON0                        9
	[36, "44"], // 10 WEAPON1                      10
	[37, "45"], // 11 WEAPON2                      11
	[38, "46"], // 12 WEAPON3                      12
	[11, "11"], // 13 AMMO0                        13
	[12, "12"], // 14 AMMO1                        14
	[13, "13"], // 15 AMMO2                        15
	[14, "14"], // 16 AMMO3                        16
	[5, "5"], // 17 TATTOO1                        17
	[15, "17"], // 18 QUICK 1                      18
	[16, "18"], // 19 QUICK 2                      19
	[17, "19"], // 20 QUICK 3                      20
	[18, "22"], // 21 INVENTORY 1                  21
	[19, "23"],
	[20, "24"],
	[21, "25"],
	[22, "26"],
	[23, "27"],
	[24, "28"],
	[25, "29"],
	[26, "30"],
	[27, "31"],
	[28, "32"],
	[29, "33"],
	[30, "34"],
	[31, "35"],
	[32, "36"],
	[33, "37"], // 36 INVENTORY 16                36
	[34, "42"], // 37 SPECIAL: the magically created weapon (EFFECTS 3, SLOT_EFFECT_MAGIC)  37
];

/** pst's slottype.2da relaid out as PST:EE's (PSTEE-17); every row must be found exactly once. */
function psteeSlottype(text) {
	const lines = text.split("\n");
	// "2DA V1.0", the default cell and the column names keep their authored text.
	const head = lines.slice(0, 3);
	if (!/SAVEORDER\s*$/.test(head[2]))
		throw new Error("pstee slottype: pst's last column is not SAVEORDER");
	/** @type {Map<string, string[]>} first row per name; alias rows (EFFECTS 100) repeat a name */
	const rows = new Map();
	for (const line of lines.slice(3)) {
		if (!line.trim()) continue;
		const cells = line.split(/\s+/);
		const name = cells[0];
		const known = rows.get(name);
		if (known) {
			// pst's eight aliases are its only repeats: another row for a slot that already has one
			// (IVPIBOW for a weapon slot, IVPIEYER for an earring). PST:EE defines none.
			if (cells[5] !== "100") throw new Error(`pstee slottype: pst row ${name} occurs twice`);
			continue;
		}
		rows.set(name, cells);
	}
	const out = [...head];
	const used = new Set();
	for (const [index, [slot, source]] of PSTEE_SLOTTYPE_ROWS.entries()) {
		const cells = rows.get(source);
		if (!cells) throw new Error(`pstee slottype: pst has no row ${source}`);
		if (used.has(slot)) throw new Error(`pstee slottype: runtime slot ${slot} occurs twice`);
		used.add(slot);
		// SAVEORDER is the CRE position PutInventory writes this slot at (CREImporter.cpp:1950).
		cells[cells.length - 1] = index === 0 ? "-1" : String(index - 1);
		out.push(`${String(slot).padEnd(11)}${cells.slice(1).join("  ")}`);
	}
	// GemRB addresses runtime slots by row index and sizes the actor's Slots from the CRE: a row
	// name outside 0..38 is the InvalidSlot that broke every PST:EE creature (PSTEE-17).
	for (const slot of used) {
		if (slot < 0 || slot >= PSTEE_SLOTTYPE_ROWS.length)
			throw new Error(
				`pstee slottype: row name ${slot} is outside 0..${PSTEE_SLOTTYPE_ROWS.length - 1}`,
			);
	}
	return `${out.join("\n")}\n`;
}

/**
 * PSTEE-18 (r2280's EE finding, `core/Resources/game-sources.js`; decisions.md): PST:EE's
 * slot-compatibility matrix.
 *
 * `InitItemTypes` reads `itemtype` as a matrix, not as a lookup: every column is one `SLOT_*`
 * bit in column order (`value |= k`, Interface.cpp:2676–2701), the *row index* is the item type
 * (row names are never read), and `SLOT_INVENTORY` is always added. Every EE install ships the
 * EE-format table instead — `TAKESOUND`, `DROPSOUND`, `SLOT` — and game data precedes
 * `unhardcoded/` (Interface.cpp:356–396), which is why upstream mounts
 * `override/bg2ee/itemtype.2da` above the game files for its EE games. PST:EE was left with its
 * own 44-row table, so read as a matrix: `SLOT` is the only numeric column, so each type's row
 * is whatever `SLOT != 0` makes of bit 2 — `0x8004` (`SLOT_SHIELD|SLOT_INVENTORY`) for 43 of the
 * 44 rows, nothing for the gauntlets row (its `SLOT` is 0) — and the matrix stops at row 44, so
 * item types 73–77 can never be placed at all. Measured over PST:EE's own data: of the 1 470
 * item placements in its creatures' saved slots, `CanUseItemType` accepts 57 under that table,
 * 1 183 under pst's matrix, 1 181 under bg2ee's, and 1 272 under the matrix below.
 *
 * PST:EE's item types are PST's 0..35 (its own ITEMTYPE.2DA says so row by row), then the EE's
 * renumbered wearables: 36 bag, 39 tattoo, 40 lens, 73 gauntlets, 74 eye, 75 earring, 76 teeth,
 * 77 bracelet. bg2ee's 39-row matrix therefore cannot serve — it has no row for 39+ — so the
 * matrix is pst's own, with the four rows PST:EE moved renumbered onto the item PST:EE ships
 * there, plus the one row PST never had (the bag, taken from GemRB's bg2ee override). 73 follows
 * PST:EE's own `SLOT` column, which names slot 0 (`SLOT_HAND`, `SLOTS.IDS`), like its armor row
 * names 8 (`SLOT_CHEST`) and its teeth row 35 (`SLOT_WEAPON0`). Rows 42–72 are empty: PST:EE
 * defines no such type (the one shipped item that uses one, type 57 `GSKELSW`, is in the game's
 * own table neither) — they keep `SLOT_INVENTORY` and nothing else, as upstream does for an
 * unlisted type.
 */
const PSTEE_ITEM_TYPES = 78;
/** pst's slot matrix relaid out on PST:EE's item types; every source row must exist. */
function psteeItemtype(pstText, bg2eeText) {
	const read = (text, name) => {
		const lines = text.split("\n");
		const header = lines[2].trim().split(/\s+/);
		const rows = [];
		for (const line of lines.slice(3)) {
			if (!line.trim()) continue;
			rows.push(line.trim().split(/\s+/).slice(1)); // drop the row name: upstream reads columns only
		}
		if (!rows.length) throw new Error(`pstee itemtype: ${name} has no rows`);
		for (const [i, cells] of rows.entries()) {
			if (cells.length !== header.length)
				throw new Error(
					`pstee itemtype: ${name} row ${i} has ${cells.length} cells, header ${header.length}`,
				);
		}
		return { header, rows };
	};
	const pst = read(pstText, "pst");
	const bg2ee = read(bg2eeText, "bg2ee");
	if (pst.header.length > 32)
		throw new Error(`pstee itemtype: ${pst.header.length} columns exceed the 32-bit mask`);
	const column = (header, name) => {
		const at = header.indexOf(name);
		if (at < 0) throw new Error(`pstee itemtype: no ${name} column`);
		return at;
	};
	// GemRB's bag row (override/bg2ee/itemtype.2da): PST:EE's 36 is its bag, PST has no such type.
	const bagRow = bg2ee.rows[36];
	const bagColumn = column(bg2ee.header, "BAG");
	if (bagRow?.[bagColumn] !== "1")
		throw new Error("pstee itemtype: bg2ee's row 36 is not its BAG row");
	if (pst.rows.length < 42) throw new Error(`pstee itemtype: pst has only ${pst.rows.length} rows`);
	// PST:EE's own ITEMTYPE.2DA: 73 = gauntlets, SLOT column 0 = SLOT_HAND (its row comment says
	// "gauntlets", and 0, 8, 35 land on the hand, chest and weapon blocks).
	const handColumn = column(pst.header, "HAND");
	const zeroRow = () => new Array(pst.header.length).fill("0");
	const rows = [];
	for (let type = 0; type < PSTEE_ITEM_TYPES; type++) rows.push(zeroRow());
	pst.rows.forEach((cells, type) => {
		if (type < 42) rows[type] = [...cells];
	});
	const moved = [
		[74, 36], // eye     -> pst's EYE row
		[75, 38], // earring -> pst's EARRING row
		[76, 41], // teeth   -> pst's TEETH row (PST:EE's SLOT column agrees: 35 = WEAPON0)
		[77, 37], // bracelet -> pst's BRACER row: the wrist slot's own type, plus QUICK
	];
	for (const [type, source] of moved) rows[type] = [...pst.rows[source]];
	rows[36] = [...bagRow];
	rows[73] = zeroRow();
	rows[73][handColumn] = "1";
	const pad = (cells) => cells.map((cell) => cell.padEnd(11)).join("");
	const out = [`2DA V1.0`, "0", `${"".padEnd(11)}${pad(pst.header)}`];
	for (const [type, cells] of rows.entries()) out.push(`${String(type).padEnd(11)}${pad(cells)}`);
	return `${out.join("\n")}\n`;
}

/**
 * PSTEE-8: PST:EE has no keymap.ini, and without one every button of the option wheel is dead,
 * not only the keys: `Button.SetHotKey (Index, True)` is what gives them their action
 * (MenuWindow.py:64–80, GUIScript.cpp:2986–2996). Upstream ships a file for its own EE games
 * (`unhardcoded/bg2ee/keymap.ini`); this is PST:EE's, with the names and default keys of the
 * `keybindings` table in its BGEE.LUA. Rows with no default key, and rows for screens only its own
 * `.menu` UI has (equipment, quick loot, combat log), are left out.
 */
const PSTEE_KEYMAP = `[Keymap]
Inventory = I
Journal = J
Map = M
Mage Spells = W
Priest Spells = P
Options = O
Character Stats = S
Return To Game = G
Attack = A
Quick Load = L
Quick Save = Q
Location = X
Center Character = C
Toggle Always Run = R
`;

/**
 * PSTEE-21: classic PST numbers its animations 0x00–0x62 and three static ones 0x2000–0xf000;
 * PST:EE keeps the numbers but moves them to 0xF000–0xF062, the Pillar of Skulls to 0xF100 and the
 * Iron Golem to 0xF101 (its ANIMATE.IDS; NearInfinity's avatars-pstee.2da). `CharAnimations`' floor
 * lookup (CharAnimations.cpp:627–640) folds only 0x6000 and 0xe000 to one byte, so on pst's table
 * 1 077 of PST:EE's 1 093 creatures ended on its last row, 0xf000, and drew as the Pillar.
 *
 * The numbered rows are appended, not moved: every other reader masks the id to one byte and
 * indexes the table with it (Actor.cpp:5360–5367, Map.cpp:1690–1695), and `RESDATA.INI` sections are
 * row numbers (CharAnimations.cpp:84–96). PST:EE's own `F0xx.INI` files name the same BAMs as the
 * classic row of their low byte.
 */
function psteeAnimationRows(text) {
	const moved = new Map([
		[0x3000, 0xf101],
		[0xf000, 0xf100],
	]);
	const kept = [];
	const added = [];
	for (const [index, line] of text.trimEnd().split("\n").entries()) {
		const id = index < 3 ? Number.NaN : Number(line.match(/^0x[0-9a-f]+/i)?.[0] ?? Number.NaN);
		const target = id <= 0xff ? id + 0xf000 : moved.get(id);
		// 0xf000 is the Abishai here, so the Pillar's row may not stay; 0x3000 stays as the floor.
		if (id !== 0xf000) kept.push(line);
		if (target !== undefined)
			added.push(line.replace(/^\S+/, `0x${target.toString(16).toUpperCase()}`));
	}
	return `${[...kept, ...added].join("\n")}\n`;
}

/**
 * PSTEE-30: PST:EE's RNDTREAS.2DA names RNDSCR01 and RNDSCR02, and it ships the RNDSCROL.2DA those
 * rows come from, but classic PST has no scroll table, so pst/randitem.2da does not list it and every
 * such roll dropped the item. The added row is bg2ee/randitem.2da's, and the RND row, which counts
 * the tables (Interface.cpp:3205–3217), goes from 1 to 2.
 */
function psteeRandomItems(pstText) {
	const lines = pstText.trimEnd().split("\n");
	const count = lines.findIndex((line) => /^RND\s+1\s+1\s*$/.test(line));
	if (count < 0) throw new Error("pstee randitem: pst's RND row is not `RND 1 1`");
	lines[count] = "RND        2          2";
	lines.splice(count + 1, 0, "RNDSCR     RNDSCROL   RNDSCROL");
	return `${lines.join("\n")}\n`;
}

export const UNHARDCODED_PSTEE = Object.freeze({
	...UNHARDCODED_PST,
	"gemrb.ini": psteeGemrbIni(UNHARDCODED_PST["gemrb.ini"]),
	"effects.ids": psteeEffectsIds(UNHARDCODED_BG2EE["effects.ids"]),
	"gemprjtl.ids": psteeGemprjtl(UNHARDCODED_PST["gemprjtl.ids"]),
	"slottype.2da": psteeSlottype(UNHARDCODED_PST["slottype.2da"]),
	"keymap.ini": PSTEE_KEYMAP,
	"randitem.2da": psteeRandomItems(UNHARDCODED_PST["randitem.2da"]),
	"avatars.2da": psteeAnimationRows(UNHARDCODED_PST["avatars.2da"]),
	"stances.2da": psteeAnimationRows(UNHARDCODED_PST["stances.2da"]),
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
 *
 * `itemtype.2da` rides here too (PSTEE-18, above): like every EE game, PST:EE ships the
 * EE-format ITEMTYPE.2DA, which shadows the matrix `InitItemTypes` needs, and upstream's answer
 * for its own EE games is exactly this — `override/bg2ee/itemtype.2da` mounted above the game
 * files (`core/Resources/game-sources.js` r2280). The composed file is pst's matrix on PST:EE's
 * item types rather than bg2ee's, because PST:EE keeps PST's tattoos (39), lens (40) and the
 * wearables it renumbered to 73–77, which bg2ee's 39-row table cannot address.
 */
export const PSTEE_OVERRIDE = Object.freeze({
	"clastext.2da": UNHARDCODED_PST["clastext.2da"],
	"itemtype.2da": psteeItemtype(UNHARDCODED_PST["itemtype.2da"], OVERRIDE_BG2EE["itemtype.2da"]),
});
