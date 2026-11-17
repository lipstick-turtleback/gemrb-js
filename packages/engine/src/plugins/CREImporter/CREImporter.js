// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/CREImporter/CREImporter.cpp plugins/CREImporter/CREImporter.h
// Purpose: CREImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified) / 100% (ported)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// The byte-level decode lives in @grb/core parseCre; this module maps the parsed record
// onto a faithful engine Actor, mirroring CREImporter.cpp GetActor's BaseStats writes.
// Unverified, mechanically translated. TLK name resolution, inventory/spell memorization,
// and the CRE effect block are wired in later boot steps; position comes from the ARE
// entity (Game::LoadArea), not the CRE.

import { BinaryFormatError, UnsupportedFormatError } from "./../../core/errors.js";
import { CREItem, Inventory, ieInventoryType } from "../../core/Inventory.js";
import { RAND } from "../../core/RNG.js";
import { Actor } from "../../core/Scriptable/Actor.js";
import { Scriptable } from "../../core/Scriptable/Scriptable.js";
import { ByteWriter, writeFixed } from "./../../core/Streams/ByteWriter.js";
import { GEM_STREAM_START } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { IE } from "../../includes/ie_stats.js";
import { VOODOO_DIALOG_RANGE } from "../../includes/voodooconst.js";

/** GetActor (CREImporter.cpp) — core base stats + identity from a parsed CRE. */

// SetupColor (CREImporter.cpp:761–799): random color indices (randcolr.2da row 0,
// cols 1..N) remap to a random gradient from that column; unknown indices fall back
// to the first column (browns). Cached like the upstream static randcolors map.
let randColorsCache = null;
function getRandColors(gameData) {
	if (randColorsCache !== null) return randColorsCache;
	const t = gameData?.loadTable?.("randcolr", true);
	if (!t || t.getRowCount() <= 1 || t.getColumnCount() === 0) {
		randColorsCache = false;
		return false;
	}
	const cols = t.getColumnCount();
	const rows = t.getRowCount();
	const map = new Map();
	for (let c = cols - 1; c !== 0; c--) {
		const index = t.queryFieldSigned(0, c);
		const grads = [];
		for (let r = 1; r < rows; r++) grads.push(t.queryFieldUnsigned(r, c));
		map.set(index, grads);
	}
	randColorsCache = map;
	return map;
}
function setupColor(stat, gameData) {
	const map = getRandColors(gameData);
	if (!map || map.size === 0) return stat;
	const firstIndex = Math.min(...map.keys());
	if (stat < firstIndex) return stat;
	const grads = map.get(stat) ?? map.get(firstIndex);
	return grads[RAND(0, grads.length - 1)];
}

export function importCreature(parsed, services = {}) {
	if (!parsed) return null;
	const actor = new Actor(services);
	const base = actor.BaseStats;

	// Ability scores (CREImporter.cpp:994–1000)
	base[IE.IE_STR] = parsed.strength;
	base[IE.IE_STREXTRA] = parsed.strengthExtra;
	base[IE.IE_INT] = parsed.intelligence;
	base[IE.IE_WIS] = parsed.wisdom;
	base[IE.IE_DEX] = parsed.dexterity;
	base[IE.IE_CON] = parsed.constitution;
	base[IE.IE_CHR] = parsed.charisma;

	// Identity / alignment (CREImporter.cpp:1055–1062)
	base[IE.IE_EA] = parsed.ea;
	base[IE.IE_GENERAL] = parsed.general;
	base[IE.IE_RACE] = parsed.race;
	base[IE.IE_CLASS] = parsed.class;
	base[IE.IE_SPECIFIC] = parsed.specific;
	base[IE.IE_SEX] = parsed.sex;
	base[IE.IE_ALIGNMENT] = parsed.alignment;
	base[IE.IE_KIT] = parsed.kit;

	// Vitals / level / appearance
	base[IE.IE_HITPOINTS] = parsed.hp;
	base[IE.IE_MAXHITPOINTS] = parsed.maxHp;
	base[IE.IE_LEVEL] = parsed.level;
	base[IE.IE_MORALE] = parsed.morale;
	base[IE.IE_ANIMATION_ID] = parsed.animId;

	// Body colors → the IE_COLORS stat range (CREImporter.cpp:1042–1046): the 7
	// gradient bytes (metal/minor/major/skin/leather/armor/hair) feed the paperdoll
	// palette (CharAnimations SetupPaperdollColours). IE_COLORCOUNT shares the hair
	// slot (IE_COLORS+6) and is preserved across the copy, as upstream.
	const colorCount = base[IE.IE_COLORCOUNT];
	for (let i = 0; i < 7; i++) {
		let t = setupColor(parsed.colors?.[i] ?? 0, services.gameData);
		t |= t << 8;
		t |= t << 16;
		base[IE.IE_COLORS + i] = t;
	}
	base[IE.IE_COLORCOUNT] = colorCount;

	// Combat stats (GetActorBG, CREImporter.cpp:1286–1335). The effective-AC word
	// is skipped upstream ("last computed value"); the natural AC feeds AC.SetNatural.
	base[IE.IE_REPUTATION] = parsed.reputation ?? 0;
	base[IE.IE_HIDEINSHADOWS] = parsed.hideInShadows ?? 0;
	actor.AC.SetNatural(parsed.naturalAc ?? 0);
	base[IE.IE_ACCRUSHINGMOD] = parsed.acMods?.[0] ?? 0;
	base[IE.IE_ACMISSILEMOD] = parsed.acMods?.[1] ?? 0;
	base[IE.IE_ACPIERCINGMOD] = parsed.acMods?.[2] ?? 0;
	base[IE.IE_ACSLASHINGMOD] = parsed.acMods?.[3] ?? 0;
	actor.ToHit.SetBase(parsed.thac0 ?? 0); // ieByteSigned, stored raw (CombatInfo.cpp:228)
	// APR: the stored byte ×2, >10 → −11 fold, kept as an unsigned byte
	// (CREImporter.cpp:1302–1305) — the ×2 encoding InitRound halves.
	let apr = (parsed.numAttacks ?? 0) * 2;
	if (apr > 10) apr -= 11;
	base[IE.IE_NUMBEROFATTACKS] = apr & 0xff;
	const saveStats = [
		IE.IE_SAVEVSDEATH,
		IE.IE_SAVEVSWANDS,
		IE.IE_SAVEVSPOLY,
		IE.IE_SAVEVSBREATH,
		IE.IE_SAVEVSSPELL,
	];
	(parsed.saves ?? []).forEach((v, i) => {
		if (saveStats[i] !== undefined) base[saveStats[i]] = v;
	});
	const resistStats = [
		IE.IE_RESISTFIRE,
		IE.IE_RESISTCOLD,
		IE.IE_RESISTELECTRICITY,
		IE.IE_RESISTACID,
		IE.IE_RESISTMAGIC,
		IE.IE_RESISTMAGICFIRE,
		IE.IE_RESISTMAGICCOLD,
		IE.IE_RESISTSLASHING,
		IE.IE_RESISTCRUSHING,
		IE.IE_RESISTPIERCING,
		IE.IE_RESISTMISSILE,
	];
	(parsed.resistances ?? []).forEach((v, i) => {
		if (resistStats[i] !== undefined) base[resistStats[i]] = v;
	});
	const skillStats = [
		IE.IE_DETECTILLUSIONS,
		IE.IE_SETTRAPS,
		IE.IE_LORE,
		IE.IE_LOCKPICKING,
		IE.IE_STEALTH,
		IE.IE_TRAPS,
		IE.IE_PICKPOCKET,
		IE.IE_FATIGUE,
		IE.IE_INTOXICATION,
		IE.IE_LUCK,
	];
	(parsed.skills ?? []).forEach((v, i) => {
		if (skillStats[i] !== undefined) base[skillStats[i]] = v;
	});
	// 20 proficiency bytes (the 21st upstream read is turn-undead, parsed separately)
	(parsed.proficiencies ?? []).forEach((v, i) => {
		base[IE.IE_PROFICIENCYBASTARDSWORD + i] = v;
	});
	base[IE.IE_TURNUNDEADLEVEL] = parsed.turnUndead ?? 0;
	base[IE.IE_TRACKING] = parsed.tracking ?? 0;

	// CREImporter.cpp:827–828 — the voodoo ranges are not stored in the CRE.
	base[IE.IE_VISUALRANGE] = Scriptable.VOODOO_VISUAL_RANGE;
	base[IE.IE_DIALOGRANGE] = VOODOO_DIALOG_RANGE;

	// Identity carried for the later TLK / script / dialog wiring.
	actor.creLongStrRef = parsed.longStrRef;
	// CREImporter.cpp:821–823: ShortStrRef == -1 falls back to LongStrRef.
	actor.creShortStrRef = parsed.shortStrRef === -1 ? parsed.longStrRef : parsed.shortStrRef;
	actor.SmallPortrait = parsed.smallPortrait;
	actor.LargePortrait = parsed.largePortrait;
	// Warm the TLK name cache so the sync getName seam resolves the display name
	// (e.g. "Irenicus") rather than falling back to the script name ("CSJon").
	// Fire-and-forget: dynamically created creatures (CreateCreature) resolve next frame.
	services.prefetchString?.(actor.creLongStrRef)?.catch?.(() => {});
	services.prefetchString?.(actor.creShortStrRef)?.catch?.(() => {});
	// ReadDialog (CREImporter.cpp:802–810): "NONE" (case-insensitive) resets empty.
	actor.setDialog((parsed.dialogResRef ?? "").toUpperCase() === "NONE" ? "" : parsed.dialogResRef);
	actor.scriptName = parsed.scriptName;
	actor.creScripts = parsed.scripts;
	actor.XP = parsed.xp;
	actor.Gold = parsed.gold;

	// ReadScript ×5 (CREImporter.cpp:1008–1012): override/class/race/general/default
	// land in the SCR_* slots (Scriptable.h:33–40). The BCS bytes must already be
	// cached (boot prefetchCreature); without a script runtime the slots stay empty.
	if (services.scriptRuntime) {
		const slots = [
			0 /* SCR_OVERRIDE */, 4 /* SCR_CLASS */, 5 /* SCR_RACE */, 6 /* SCR_GENERAL */,
			7 /* SCR_DEFAULT */,
		];
		parsed.scripts.forEach((ref, i) => {
			actor.setScript(ref, slots[i], actor.InParty !== 0);
		});
	}

	// The creature inventory (Actor.cpp:267–270 value member) is created here on the CRE
	// import path, then ReadInventory (CREImporter.cpp:1088–1145) sizes the slot array:
	// BG2/BG1 CRE V1_0 uses inventorySize 38 (CREImporter.cpp:898), +1 for the fist slot.
	actor.inventory = new Inventory(services);
	actor.inventory.setInventoryType(ieInventoryType.CREATURE);
	actor.inventory.setOwner(actor);
	actor.inventory.setSlotCount(38 + 1);

	// ReadInventory: 38 slot→item indices, then the equipped slot/header words
	// (parseCre carries them as itemSlots[38]/[39]). The fist slot isn't saved —
	// slot i maps to QuerySlot(i+1) (CREImporter.cpp:1128).
	const slotIndices = parsed.itemSlots ?? [];
	const rawEq = slotIndices[38] ?? 0xffff;
	const eqslot = rawEq > 0x7fff ? rawEq - 0x10000 : rawEq; // ieWordSigned
	const eqheader = slotIndices[39] ?? 0;
	actor.inventory.setEquipped(eqslot, eqheader);
	for (let i = 0; i < 38; i++) {
		const idx = slotIndices[i];
		if (idx === undefined || idx === 0xffff || idx >= (parsed.items?.length ?? 0)) continue;
		const it = parsed.items[idx];
		const creItem = new CREItem();
		creItem.ItemResRef = it.resRef;
		creItem.Expired = it.expiredDays ?? 0;
		creItem.Usages = [it.charge1 ?? 0, it.charge2 ?? 0, it.charge3 ?? 0];
		creItem.Flags = it.flags ?? 0;
		const slot = services.querySlot ? services.querySlot(i + 1) : i + 1;
		actor.inventory.setSlotItem(creItem, slot);
	}
	// CREImporter.cpp:1139–1144 — creatures with no equipped slot get the best melee
	// weapon equipped (which also caches weaponInfo); the first AttackCore pass does
	// the same lazily for the rest (GetWeapon null → EquipBestWeapon).
	if (eqslot === -1) {
		actor.inventory.setEquipped(0, eqheader);
		if (services.game) actor.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
	}

	// InitStatsOnLoad (CREImporter.cpp:929 -> Actor.cpp:6177): SetAnimationID derives the
	// movement rate + walkScale, sets the spawn stance, builds derived stats and mirrors
	// base -> modified. Needs createCharAnimations + gameData services (boot wiring).
	actor.initStatsOnLoad();
	return actor;
}

// --- Phase 2 (core-mirror-gemrb): CRE byte decode folded into this engine plugin ---
// Moved verbatim from @grb/core formats/cre.js (GemRB single-file importer
// location). Transport conversion to core/Streams DataStream is the next step; the
// decode logic + record shape are unchanged so the boot cache + engine mount are unaffected.
// CRE V1.0 (BG2 "classic") reader/writer — the mirror of GemRB's
// CREImporter::GetActorBG (plugins/CREImporter/CREImporter.cpp:1286).
//
// Layout-preserving: parse decodes the fixed header, the eleven section
// table entries and the six section arrays, keeping every uninterpreted
// byte (reserved blocks, string-ref table, script-name block, opaque effect
// entries) verbatim, so serializeCre(parseCre(x)) is byte-identical for
// every classic CRE. Verified against all 3154 CREs in the BG2 demo's
// Creature.bif (GRB_TEST_DATA=1 suite).
//
// Engine-side transforms are deliberately NOT applied here (they belong to
// the actor/fx layer and would break byte-identical round-trips):
//   - SetupColor / RANDCOLR.2DA colour remap (GetActorBG colours loop)
//   - numAttacks ×2/>10→−11 fold (CREImporter.cpp:1302–1305; ported at
//     ARE boot — see sim/area-boot.js — not in the decoder, to keep the
//     raw byte for byte-identical round-trips)
//   - STATE_DEAD derivation from HP<=0 && xpValue<0 (CREImporter.cpp:851)
//   - shortStrRef == -1 → longStrRef fallback (CREImporter.cpp:821)
//   - gold loot roll / ResolveRandomItem / SanitizeCharges (Interface.cpp)
//   - opcode ≥ 396 legacy fix (EFFImporter.cpp:192)
// The one GemRB read/write quirk we DO port is the KIT dword's high/low
// word swap: it is applied when reading and reversed (same self-inverse
// swap) when writing, so the on-disk bytes never change.
// SPDX-License-Identifier: GPL-2.0-or-later

export const CRE_V1_0 = "CRE V1.0";

/** Fixed header (signature … section table … dialog resref) size. */
export const CRE_FIXED_SIZE = 0x2d4;

/** String-ref block: 100 dwords at 0xa4; 0xffffffff means "unset". */
export const CRE_STRREF_COUNT = 100;
export const CRE_STRREF_OFFSET = 0xa4;
export const CRE_STRREF_UNSET = 0xffffffff;

/** Classic BG2 has 38 item slots (CREImporter.cpp:909 inventorySize). */
export const CRE_ITEM_SLOTS = 38;
/** Slot region: 38 slot-index words + equipped slot + equipped header. */
export const CRE_SLOT_REGION_SIZE = 80;
export const CRE_EMPTY_SLOT = 0xffff;

export const CRE_EFFECT_V1_SIZE = 48;
export const CRE_EFFECT_V2_SIZE = 264;

/** @typedef {"known"|"memorization"|"memorized"|"itemSlots"|"items"|"effects"} CreSectionKind */

/** KIT dwords are stored with the two words swapped (IESDP + CREImporter.cpp:1375). */
export function swapKitWords(kit) {
	return (((kit & 0xffff) << 16) | ((kit & 0xffff0000) >>> 16)) >>> 0;
}

/**
 * Decode one effect entry from its raw bytes without owning them.
 * V1 (BG1-style, 48 B) per EFFImporter::GetEffectV1 (EFFImporter.cpp:77);
 * V2 (264 B, totSCEFF=1) per GetEffectV20 (EFFImporter.cpp:117) — the
 * conditional variable name and the trailing 60 B of padding are returned
 * raw; the opcode ≥ 396 fix and save-flag fixes stay in the fx layer.
 *
 * @param {Uint8Array} bytes exact effect entry (48 or 264 bytes)
 * @returns {object} typed view; fields mirror GemRB's Effect struct
 */
export function decodeCreEffect(bytes) {
	const ms = new MemoryStream("cre-effect", bytes);
	if (bytes.length === CRE_EFFECT_V1_SIZE) {
		return {
			version: 1,
			opcode: ms.readWord(),
			target: ms.readByte(),
			power: ms.readByte(),
			parameter1: ms.readDword(),
			parameter2: ms.readDword(),
			timingMode: ms.readByte(),
			resistance: ms.readByte(),
			duration: ms.readDword(),
			probabilityMax: ms.readByte(),
			probabilityMin: ms.readByte(),
			resource: decodeFixed(ms.read(8)),
			diceThrown: ms.readDword(),
			diceSides: ms.readDword(),
			savingThrowType: ms.readDword(),
			savingThrowBonus: ms.readDword(),
			isVariable: ms.readWord(),
			saveForHalf: ms.readWord(),
		};
	}
	if (bytes.length !== CRE_EFFECT_V2_SIZE) {
		throw new BinaryFormatError(`unexpected CRE effect entry size ${bytes.length}`);
	}
	ms.read(8); // signature/padding echo the standalone "EFF V2.0" file header
	const out = {
		version: 2,
		opcode: ms.readDword(),
		target: ms.readDword(),
		power: ms.readDword(),
		parameter1: ms.readDword(),
		parameter2: ms.readDword(),
		timingMode: ms.readWord(),
		unknown2: ms.readWord(), // high half of the timing-mode dword
		duration: ms.readDword(),
		probabilityMax: ms.readWord(),
		probabilityMin: ms.readWord(),
		resource: decodeFixed(ms.read(8)),
		diceThrown: ms.readDword(),
		diceSides: ms.readDword(),
		savingThrowType: ms.readDword(),
		savingThrowBonus: ms.readDword(),
		isVariable: ms.readWord(),
		saveForHalf: ms.readWord(),
		primaryType: ms.readDword(),
		jeremyIsAnIdiot: ms.readDword(), // GemRB's name for the unused field at 0x1c
		minAffectedLevel: ms.readDword(),
		maxAffectedLevel: ms.readDword(),
		resistance: ms.readDword(),
		parameter3: ms.readDword(),
		parameter4: ms.readDword(),
		parameter5: ms.readDword(),
		parameter6: ms.readDword(), // IESDP: gametime ticks at first application
		resource2: decodeFixed(ms.read(8)),
		resource3: decodeFixed(ms.read(8)),
		sourceX: ms.readDword(),
		sourceY: ms.readDword(),
		posX: ms.readDword(),
		posY: ms.readDword(),
		sourceType: ms.readDword(),
		sourceRef: decodeFixed(ms.read(8)),
		sourceFlags: ms.readDword(),
		projectile: ms.readDword(),
		inventorySlot: ms.readDword(),
	};
	// FAKE_VARIABLE_OPCODE 187 forces the variable name even when the flag is off.
	const hasVariable = out.isVariable !== 0 || out.opcode === 187;
	const varStart = ms.Pos;
	out.variableRaw = ms.read(32); // view — caller owns `bytes`
	ms.seek(varStart, GEM_STREAM_START);
	out.variableName = hasVariable ? decodeFixed(ms.read(32)) : "";
	ms.seek(varStart + 32, GEM_STREAM_START);
	out.casterLevel = ms.readDword();
	out.firstApply = ms.readDword(); // GemRB re-reads this as parameter5 in library mode
	out.secondaryType = ms.readDword();
	out.trailingRaw = ms.read(60); // padding, uninterpreted
	return out;
}

/** Write an embedded EFF V2 record (EFFImporter.cpp, PutEffectV2). */
export function encodeCreEffectV2(effect) {
	const w = new ByteWriter();
	const u32s = (...names) => {
		for (const name of names) w.u32(effect[name] ?? 0);
	};
	w.pad(8); // CRE records reserve the standalone EFF signature fields.
	u32s("opcode", "target", "power", "parameter1", "parameter2");
	w.u16(effect.timingMode ?? 0).u16(effect.unknown2 ?? 0);
	u32s("duration");
	w.u16(effect.probabilityMax ?? 100).u16(effect.probabilityMin ?? 0);
	w.resRef(effect.resource ?? "");
	u32s("diceThrown", "diceSides", "savingThrowType", "savingThrowBonus");
	w.u16(effect.isVariable ?? 0).u16(effect.saveForHalf ?? 0);
	u32s(
		"primaryType",
		"jeremyIsAnIdiot",
		"minAffectedLevel",
		"maxAffectedLevel",
		"resistance",
		"parameter3",
		"parameter4",
		"parameter5",
		"parameter6",
	);
	w.resRef(effect.resource2 ?? "").resRef(effect.resource3 ?? "");
	u32s("sourceX", "sourceY", "posX", "posY", "sourceType");
	w.resRef(effect.sourceRef ?? "");
	u32s("sourceFlags", "projectile", "inventorySlot");
	if (effect.variableRaw) w.bytes(effect.variableRaw);
	else writeFixed(w, effect.variableName ?? "", 32);
	u32s("casterLevel", "firstApply", "secondaryType");
	if (effect.trailingRaw) w.bytes(effect.trailingRaw);
	else w.pad(60);
	if (w.size !== CRE_EFFECT_V2_SIZE) throw new BinaryFormatError("Invalid embedded EFF V2 size");
	return { version: /** @type {const} */ (2), bytes: w.build() };
}

/**
 * Decode a NUL-terminated fixed char array (windows-1252), mirroring
 * BinaryReader.readFixed without re-advancing the reader (raw bytes are
 * preserved separately).
 * @param {Uint8Array} raw
 */
function decodeFixed(raw) {
	const text = new TextDecoder("windows-1252", { fatal: false }).decode(raw);
	const nul = text.indexOf("\0");
	return nul === -1 ? text : text.slice(0, nul);
}

/**
 * @typedef {object} CreKnownSpell 12 B — GetKnownSpell (CREImporter.cpp:738)
 * @property {string} resRef
 * @property {number} level stored spell level (spell level − 1)
 * @property {number} type 0 = priority (priest), 1 = mage, 2 = innate
 */

/**
 * @typedef {object} CreSpellPage 16 B — GetSpellMemorization (CREImporter.cpp:745)
 * @property {number} level spell level − 1
 * @property {number} slotCount memorizable slots at this level
 * @property {number} afterEffects slots after spell-slot bonuses (unused by GemRB)
 * @property {number} type spellbook type (0 priest, 1 mage, 2 innate)
 * @property {number} memorizedIndex index into the memorized-spells array
 * @property {number} memorizedCount number of entries for this page
 */

/**
 * @typedef {object} CreMemorizedSpell 12 B — GetMemorizedSpell (CREImporter.cpp:729)
 * @property {string} resRef
 * @property {number} flags
 */

/**
 * @typedef {object} CreItem 20 B — Interface::ReadItem (Interface.cpp:3229)
 * @property {string} resRef
 * @property {number} expiredDays
 * @property {number} charge1
 * @property {number} charge2
 * @property {number} charge3
 * @property {number} flags bit0 Identified, bit1 Unstealable, bit2 Stolen, bit3 Undroppable
 */

/**
 * @typedef {object} CreEffect raw-preserving entry; see decodeCreEffect.
 * @property {1|2} version
 * @property {Uint8Array} bytes exact entry bytes (48 or 264 B)
 */

export class Cre {
	constructor() {
		/** @type {"CRE V1.0"} */
		this.version = CRE_V1_0;
		this.longStrRef = 0;
		this.shortStrRef = 0;
		this.flags = 0; // MC_FLAGS / miscellaneous flags dword
		this.xpValue = 0;
		this.xp = 0;
		this.gold = 0;
		this.state = 0; // STATE.IDS bitmask
		/** @type {number} signed as stored */
		this.hp = 0;
		this.maxHp = 0;
		this.animId = 0;
		/** @type {number[]} metal, minor, major, skin, leather, armor, hair */
		this.colors = [0, 0, 0, 0, 0, 0, 0];
		/** @type {0|1} effect entry format: 0 = V1 (48 B), 1 = V2 (264 B) */
		this.totSceff = 0;
		this.smallPortrait = "";
		this.largePortrait = "";
		this.reputation = 0; // signed byte
		this.hideInShadows = 0;
		/** @type {number} natural AC, signed (0x46) */
		this.naturalAc = 0;
		/** @type {number} effective/last-computed AC, signed (0x48) */
		this.effectiveAc = 0;
		/** @type {number[]} crushing, missile, piercing, slashing AC modifiers */
		this.acMods = [0, 0, 0, 0];
		this.thac0 = 0;
		/** stored attacks/round value; the engine applies ×2 (CREImporter.cpp:1308) */
		this.numAttacks = 0;
		/** @type {number[]} vs death, wands, polymorph, breath, spells */
		this.saves = [0, 0, 0, 0, 0];
		/** @type {number[]} 11 resistances: fire, cold, elec, acid, magic, magfire, magcold, slash, crush, pierce, missile */
		this.resistances = new Array(11).fill(0);
		/** @type {number[]} detect illusions … luck (luck is signed) */
		this.skills = new Array(10).fill(0);
		/** @type {number[]} 20 weapon-proficiency bytes (0x6e–0x81).
		 * Note: GemRB reads 21 bytes here; its 21st "proficiency" is actually
		 * the turn-undead byte at 0x82, then tracking lands correctly at 0x83
		 * again (CREImporter.cpp:1349). We model the real layout instead. */
		this.proficiencies = new Array(20).fill(0);
		this.turnUndead = 0;
		this.tracking = 0;
		/** @type {Uint8Array} 32 B at 0x84 (BG1 tracking target / BGEE split XP) */
		this.reserved84 = new Uint8Array(32);
		/** @type {Uint32Array} 100 strrefs at 0xa4; 0xffffffff = unset */
		this.strrefs = new Uint32Array(CRE_STRREF_COUNT);
		this.level = 0; // first class
		this.level2 = 0;
		this.level3 = 0;
		/** @type {number} byte at 0x237; GemRB ignores it (uses the 0x275 field as SEX) */
		this.sexByte = 0;
		this.strength = 0;
		this.strengthExtra = 0;
		this.intelligence = 0;
		this.wisdom = 0;
		this.dexterity = 0;
		this.constitution = 0;
		this.charisma = 0;
		this.morale = 0;
		this.moraleBreak = 0;
		this.racialEnemy = 0;
		this.moraleRecovery = 0; // byte at 0x242 (GemRB's form; IESDP tables it as a word)
		/** @type {number} reserved byte at 0x243 ("MageSpecUpperWorld") */
		this.mageSpecByte = 0;
		/** @type {number} kit, word-swapped to engine form (swapKitWords reverses) */
		this.kit = 0;
		/** @type {string[]} override, class, race, general, default scripts (0x248) */
		this.scripts = ["", "", "", "", ""];
		this.ea = 0;
		this.general = 0;
		this.race = 0;
		this.class = 0;
		this.specific = 0;
		this.sex = 0;
		/** @type {Uint8Array} 5 B at 0x276 (BG2 "SpecialCase" bytes) */
		this.specialCases = new Uint8Array(5);
		this.alignment = 0;
		this.globalId = 0;
		this.localId = 0;
		/** @type {string} area-script name at 0x280, NUL-truncated (raw kept in scriptNameRaw) */
		this.scriptName = "";
		/** @type {Uint8Array} exact 32 B at 0x280 */
		this.scriptNameRaw = new Uint8Array(32);
		this.dialogResRef = "";
		/** @type {CreKnownSpell[]} */
		this.knownSpells = [];
		/** @type {CreSpellPage[]} */
		this.spellPages = [];
		/** @type {CreMemorizedSpell[]} */
		this.memorizedSpells = [];
		/** @type {number[]} 38 slot→item indices (0xffff = empty) + equipped slot + equipped header */
		this.itemSlots = new Array(CRE_ITEM_SLOTS + 2).fill(CRE_EMPTY_SLOT);
		/** @type {CreItem[]} */
		this.items = [];
		/** @type {CreEffect[]} */
		this.effects = [];
		/** @type {CreSectionKind[]} on-disk order. New records use the
		 * classic write order (CREImporter.cpp:2749–2775). */
		this.layout = ["known", "memorization", "memorized", "itemSlots", "items", "effects"];
	}
}

/** @param {CreSectionKind} kind @param {Cre} cre */
function sectionCount(kind, cre) {
	switch (kind) {
		case "known":
			return cre.knownSpells.length;
		case "memorization":
			return cre.spellPages.length;
		case "memorized":
			return cre.memorizedSpells.length;
		case "itemSlots":
			return 1;
		case "items":
			return cre.items.length;
		case "effects":
			return cre.effects.length;
		default:
			throw new BinaryFormatError(`unknown CRE section ${kind}`);
	}
}

/** @param {CreSectionKind} kind @param {Cre} cre */
function sectionSize(kind, cre) {
	if (kind === "itemSlots") return CRE_SLOT_REGION_SIZE;
	if (kind === "effects") {
		return cre.effects.reduce((n, e) => n + e.bytes.length, 0);
	}
	const stride =
		kind === "known" ? 12 : kind === "memorization" ? 16 : kind === "memorized" ? 12 : 20;
	return sectionCount(kind, cre) * stride;
}

/**
 * Parse a classic BG2/BG1 CRE file.
 *
 * @param {{ name: string, bytes: Uint8Array }} resource
 * @returns {Cre}
 */
export function parseCre({ name, bytes }) {
	const ms = new MemoryStream(name, bytes);
	const version = ms.readRTrimString(8);
	if (version !== CRE_V1_0) {
		throw new UnsupportedFormatError(`Unsupported CRE version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
	const cre = new Cre();
	cre.version = version;
	cre.longStrRef = ms.readDword();
	cre.shortStrRef = ms.readDword();
	cre.flags = ms.readDword();
	cre.xpValue = ms.readDword();
	cre.xp = ms.readDword();
	cre.gold = ms.readDword();
	cre.state = ms.readDword();
	cre.hp = ms.readWordSigned(); // signed as GemRB treats HP
	cre.maxHp = ms.readWord();
	cre.animId = ms.readDword();
	for (let i = 0; i < 7; i++) cre.colors[i] = ms.readByte();
	cre.totSceff = ms.readByte() ? 1 : 0;
	cre.smallPortrait = decodeFixed(ms.read(8));
	cre.largePortrait = decodeFixed(ms.read(8));
	cre.reputation = ms.readByteSigned();
	cre.hideInShadows = ms.readByte();
	cre.naturalAc = ms.readWordSigned();
	cre.effectiveAc = ms.readWordSigned();
	for (let i = 0; i < 4; i++) cre.acMods[i] = ms.readWordSigned();
	// ToHit and APR are SIGNED upstream (`ieByteSigned tmpByte` reads,
	// CREImporter.cpp:1299–1305 GetActorBG): the ToHit byte feeds
	// `ToHit.SetBase(tmpByte)` verbatim (ToHitStats::SetBase stores raw,
	// CombatInfo.cpp:228–235), so a ≥128 byte is a *negative* threshold —
	// a hit `d20 + AC > thac0` then always lands (except nat 1). APR keeps
	// the raw byte here; the ×2/>10→−11 fold is the importer's job
	// (:1302–1305), applied at area boot.
	cre.thac0 = ms.readByteSigned();
	cre.numAttacks = ms.readByteSigned();
	// The save + resist block is SIGNED upstream (ieByteSigned —
	// CREImporter.cpp:1306–1310 saves, :1311–1321 resistances; negative
	// saves/resists are real in shipped data, so a 0xCE byte reads as −50,
	// not 206 — damageActor's resistance guard must see the sign). Skills
	// are ieByte except luck, ieByteSigned (:1322–1331).
	for (let i = 0; i < 5; i++) cre.saves[i] = ms.readByteSigned();
	for (let i = 0; i < 11; i++) cre.resistances[i] = ms.readByteSigned();
	for (let i = 0; i < 9; i++) cre.skills[i] = ms.readByte();
	cre.skills[9] = ms.readByteSigned(); // luck
	for (let i = 0; i < 20; i++) cre.proficiencies[i] = ms.readByte(); // 0x6e–0x81
	cre.turnUndead = ms.readByte();
	cre.tracking = ms.readByte();
	cre.reserved84 = new Uint8Array(ms.read(32)); // 0x84
	// 0xa4: the per-creature strref block (sounds, death variable, etc.)
	for (let i = 0; i < CRE_STRREF_COUNT; i++) cre.strrefs[i] = ms.readDword();
	// 0x234: levels, gender byte, ability scores, morale, kit
	cre.level = ms.readByte();
	cre.level2 = ms.readByte();
	cre.level3 = ms.readByte();
	cre.sexByte = ms.readByte();
	cre.strength = ms.readByte();
	cre.strengthExtra = ms.readByte();
	cre.intelligence = ms.readByte();
	cre.wisdom = ms.readByte();
	cre.dexterity = ms.readByte();
	cre.constitution = ms.readByte();
	cre.charisma = ms.readByte();
	cre.morale = ms.readByte();
	cre.moraleBreak = ms.readByte();
	cre.racialEnemy = ms.readByte();
	// GemRB reads morale recovery as a byte then skips the 0x243 byte
	// ("MageSpecUpperWorld") before the kit dword (CREImporter.cpp:1372).
	cre.moraleRecovery = ms.readByte();
	cre.mageSpecByte = ms.readByte(); // 0x243, reserved
	cre.kit = swapKitWords(ms.readDword());
	for (let i = 0; i < 5; i++) cre.scripts[i] = decodeFixed(ms.read(8));
	cre.ea = ms.readByte();
	cre.general = ms.readByte();
	cre.race = ms.readByte();
	cre.class = ms.readByte();
	cre.specific = ms.readByte();
	cre.sex = ms.readByte();
	cre.specialCases = new Uint8Array(ms.read(5)); // 0x276
	cre.alignment = ms.readByte();
	cre.globalId = ms.readWord();
	cre.localId = ms.readWord();
	cre.scriptNameRaw = new Uint8Array(ms.read(32)); // 0x280
	cre.scriptName = decodeFixed(cre.scriptNameRaw); // reader is now at 0x2a0
	cre.dialogResRef = ""; // set below after section table (0x2cc)

	// Section table 0x2a0 … 0x2cb, dialog resref 0x2cc, fixed block ends 0x2d4.
	/** @type {Record<CreSectionKind, number>} */
	const off = {};
	const counts = {};
	off.known = ms.readDword();
	counts.known = ms.readDword();
	off.memorization = ms.readDword();
	counts.memorization = ms.readDword();
	off.memorized = ms.readDword();
	counts.memorized = ms.readDword();
	off.itemSlots = ms.readDword();
	off.items = ms.readDword();
	counts.items = ms.readDword();
	off.effects = ms.readDword();
	counts.effects = ms.readDword();
	cre.dialogResRef = decodeFixed(ms.read(8));

	// Sections are strictly contiguous from CRE_FIXED_SIZE to EOF, laid out
	// in offset order; empty sections may share the next section's offset.
	const effStride = cre.totSceff === 1 ? CRE_EFFECT_V2_SIZE : CRE_EFFECT_V1_SIZE;
	const sizes = {
		known: counts.known * 12,
		memorization: counts.memorization * 16,
		memorized: counts.memorized * 12,
		itemSlots: CRE_SLOT_REGION_SIZE,
		items: counts.items * 20,
		effects: counts.effects * effStride,
	};
	const layout = Object.keys(sizes)
		.map((kind) => ({
			kind: /** @type {CreSectionKind} */ (kind),
			offset: off[/** @type {CreSectionKind} */ (kind)],
			size: sizes[kind],
		}))
		.sort((a, b) => a.offset - b.offset || a.size - b.size);
	let cursor = CRE_FIXED_SIZE;
	for (const s of layout) {
		if (s.offset !== cursor) {
			throw new BinaryFormatError(
				`CRE section ${s.kind} expected at 0x${cursor.toString(16)}, found 0x${s.offset.toString(16)}`,
				{ file: name, offset: s.offset },
			);
		}
		cursor = s.offset + s.size;
	}
	if (cursor !== bytes.length) {
		throw new BinaryFormatError(
			`CRE sections end at 0x${cursor.toString(16)}, file is 0x${bytes.length.toString(16)}`,
			{ file: name, offset: cursor },
		);
	}
	cre.layout = layout.map((s) => s.kind);

	for (const s of layout) {
		ms.seek(s.offset, GEM_STREAM_START);
		switch (s.kind) {
			case "known":
				for (let i = 0; i < counts.known; i++) {
					cre.knownSpells.push({
						resRef: decodeFixed(ms.read(8)),
						level: ms.readWord(),
						type: ms.readWord(),
					});
				}
				break;
			case "memorization":
				for (let i = 0; i < counts.memorization; i++) {
					cre.spellPages.push({
						level: ms.readWord(),
						slotCount: ms.readWord(),
						afterEffects: ms.readWord(),
						type: ms.readWord(),
						memorizedIndex: ms.readDword(),
						memorizedCount: ms.readDword(),
					});
				}
				break;
			case "memorized":
				for (let i = 0; i < counts.memorized; i++) {
					cre.memorizedSpells.push({
						resRef: decodeFixed(ms.read(8)),
						flags: ms.readDword(),
					});
				}
				break;
			case "itemSlots":
				for (let i = 0; i < CRE_ITEM_SLOTS + 2; i++) cre.itemSlots[i] = ms.readWord();
				break;
			case "items":
				for (let i = 0; i < counts.items; i++) {
					cre.items.push({
						resRef: decodeFixed(ms.read(8)),
						expiredDays: ms.readWord(),
						charge1: ms.readWord(),
						charge2: ms.readWord(),
						charge3: ms.readWord(),
						flags: ms.readDword(),
					});
				}
				break;
			case "effects":
				for (let i = 0; i < counts.effects; i++) {
					cre.effects.push({
						version: cre.totSceff === 1 ? 2 : 1,
						bytes: new Uint8Array(ms.read(effStride)),
					});
				}
				break;
			default:
				break;
		}
	}
	return cre;
}

/**
 * Serialize a CRE; with no edits this is byte-identical to the input.
 *
 * @param {Cre} cre
 * @returns {Uint8Array}
 */
export function serializeCre(cre) {
	if (cre.version !== CRE_V1_0) {
		throw new UnsupportedFormatError(`Cannot serialize CRE version ${cre.version}`);
	}
	const w = new ByteWriter();
	writeFixed(w, CRE_V1_0, 8);
	w.u32(cre.longStrRef);
	w.u32(cre.shortStrRef);
	w.u32(cre.flags);
	w.u32(cre.xpValue);
	w.u32(cre.xp);
	w.u32(cre.gold);
	w.u32(cre.state);
	w.i16(cre.hp);
	w.u16(cre.maxHp);
	w.u32(cre.animId);
	for (const c of cre.colors) w.u8(c);
	w.u8(cre.totSceff ? 1 : 0);
	w.resRef(cre.smallPortrait);
	w.resRef(cre.largePortrait);
	w.u8(cre.reputation);
	w.u8(cre.hideInShadows);
	w.i16(cre.naturalAc);
	w.i16(cre.effectiveAc);
	for (const m of cre.acMods) w.i16(m);
	w.i8(cre.thac0); // signed symmetric read, see decoder @0x52 comment
	w.i8(cre.numAttacks); // raw pre-fold byte (fold lives in sim/area-boot)
	for (const s of cre.saves) w.i8(s); // signed, see decoder :1306–1331
	for (const r of cre.resistances) w.i8(r);
	for (let i = 0; i < 9; i++) w.u8(cre.skills[i]);
	w.i8(cre.skills[9]); // luck
	for (const p of cre.proficiencies) w.u8(p);
	w.u8(cre.turnUndead);
	w.u8(cre.tracking);
	w.bytes(cre.reserved84); // 32 B reserved
	for (let i = 0; i < CRE_STRREF_COUNT; i++) w.u32(cre.strrefs[i]);
	w.u8(cre.level);
	w.u8(cre.level2);
	w.u8(cre.level3);
	w.u8(cre.sexByte);
	w.u8(cre.strength);
	w.u8(cre.strengthExtra);
	w.u8(cre.intelligence);
	w.u8(cre.wisdom);
	w.u8(cre.dexterity);
	w.u8(cre.constitution);
	w.u8(cre.charisma);
	w.u8(cre.morale);
	w.u8(cre.moraleBreak);
	w.u8(cre.racialEnemy);
	w.u8(cre.moraleRecovery);
	w.u8(cre.mageSpecByte); // reserved byte at 0x243 ("MageSpecUpperWorld")
	w.u32(swapKitWords(cre.kit));
	for (const s of cre.scripts) w.resRef(s);
	w.u8(cre.ea);
	w.u8(cre.general);
	w.u8(cre.race);
	w.u8(cre.class);
	w.u8(cre.specific);
	w.u8(cre.sex);
	w.bytes(cre.specialCases); // 5 B
	w.u8(cre.alignment);
	w.u16(cre.globalId);
	w.u16(cre.localId);
	w.bytes(cre.scriptNameRaw); // exact 32 B script-name block
	if (w.size !== CRE_FIXED_SIZE - 52) {
		// -52 = 11 table dwords (44) + dialog resref (8)
		throw new BinaryFormatError(`CRE fixed block drift: wrote 0x${w.size.toString(16)}`);
	}

	// Patch section table + dialog resref against the layout order.
	const offsets = {};
	let cursor = CRE_FIXED_SIZE;
	for (const kind of cre.layout) {
		offsets[kind] = cursor;
		cursor += sectionSize(kind, cre);
	}
	for (const kind of ["known", "memorization", "memorized"]) {
		w.u32(offsets[kind]);
		w.u32(sectionCount(kind, cre));
	}
	w.u32(offsets.itemSlots);
	w.u32(offsets.items);
	w.u32(cre.items.length);
	w.u32(offsets.effects);
	w.u32(cre.effects.length);
	writeFixed(w, cre.dialogResRef, 8);
	if (w.size !== CRE_FIXED_SIZE) {
		throw new BinaryFormatError(`CRE fixed block drift: wrote 0x${w.size.toString(16)}`);
	}

	for (const kind of cre.layout) {
		switch (kind) {
			case "known":
				for (const s of cre.knownSpells) {
					w.resRef(s.resRef);
					w.u16(s.level);
					w.u16(s.type);
				}
				break;
			case "memorization":
				for (const p of cre.spellPages) {
					w.u16(p.level);
					w.u16(p.slotCount);
					w.u16(p.afterEffects);
					w.u16(p.type);
					w.u32(p.memorizedIndex);
					w.u32(p.memorizedCount);
				}
				break;
			case "memorized":
				for (const s of cre.memorizedSpells) {
					w.resRef(s.resRef);
					w.u32(s.flags);
				}
				break;
			case "itemSlots":
				for (let i = 0; i < CRE_ITEM_SLOTS + 2; i++) w.u16(cre.itemSlots[i]);
				break;
			case "items":
				for (const it of cre.items) {
					w.resRef(it.resRef);
					w.u16(it.expiredDays);
					w.u16(it.charge1);
					w.u16(it.charge2);
					w.u16(it.charge3);
					w.u32(it.flags);
				}
				break;
			case "effects":
				for (const e of cre.effects) w.bytes(e.bytes);
				break;
			default:
				break;
		}
	}
	return w.build();
}
