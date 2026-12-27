// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/ITMImporter/ITMImporter.cpp plugins/ITMImporter/ITMImporter.h
// Purpose: ITMImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (verified)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// Maps the decoded ITM record onto the faithful engine Item/ITMExtHeader classes,
// mirroring ITMImporter.cpp's GetItem/GetExtHeader field order. Table-backed
// proficiency and exclusion data arrive through the injected ItemMgr services.

import { Effect, FX_DURATION } from "../../core/Effect.js";
import { BinaryFormatError, UnsupportedFormatError } from "../../core/errors.js";
import { GFFlags } from "../../core/globals.js";
import { IE_ITEM_RECHARGE, ITEM_AT, ITEM_LOC, ITMExtHeader, Item, PROJ } from "../../core/Item.js";
import { LogLevel } from "../../core/Logging/Logger.js";
import { log as Log } from "../../core/Logging/Logging.js";
import { PluginMgr } from "../../core/PluginMgr.js";
import { GEM_STREAM_START } from "../../core/Streams/DataStream.js";
import { MemoryStream } from "../../core/Streams/MemoryStream.js";
import { EFFECT_V1_SIZE, importFeatures, readEffectV1 } from "../EFFImporter/EFFImporter.js";

/** GetExtHeader (ITMImporter.cpp:267–333) — map a raw ext header to ITMExtHeader,
 * applying the load-time hacks: finesse XOR, projectileAnimation decrement +
 * melee-projectile hack, and the derived ProjectileQualifier. */
function importExtHeader(h, itemType = 0, hasFeature = () => false) {
	const eh = new ITMExtHeader();
	eh.AttackType = h.attackType;
	eh.IDReq = h.idReq;
	eh.Location = h.location;
	eh.AltDiceSides = h.altDiceSides;
	eh.UseIcon = h.useIcon;
	eh.Target = h.target;
	eh.TargetNumber = h.targetNumber;
	eh.Range = h.range;
	eh.AltDiceThrown = h.altDiceThrown;
	eh.Speed = h.speed;
	eh.AltDamageBonus = h.altDamageBonus;
	eh.THAC0Bonus = h.thac0Bonus;
	eh.DiceSides = h.diceSides;
	eh.DiceThrown = h.diceThrown;
	eh.DamageBonus = h.damageBonus; // signed (Item.h)
	eh.DamageType = h.damageType;
	eh.FeatureOffset = h.featureOffset;
	eh.Charges = h.charges;
	eh.ChargeDepletion = h.chargeDepletion;
	eh.RechargeFlags = h.rechargeFlags;
	// ITMImporter.cpp:291–292 — hack for default weapon finesse
	if (itemType === 0x10 /* IT_DAGGER */ || itemType === 0x13 /* IT_SHORTSWORD */) {
		eh.RechargeFlags ^= IE_ITEM_RECHARGE.USEDEXTERITY;
	}
	// :298–301 — 0 and 1 are the same; bg2 ignores the projectile for melee
	// weapons (rarely set, but gives staf13 AoE effects)
	let pa = h.projectileAnimation;
	if (pa) pa--;
	if (!hasFeature(GFFlags.MELEEHEADER_USESPROJECTILE) && eh.AttackType === ITEM_AT.MELEE) {
		pa = 78; // HACK: use invtrav so the effects still apply on the attack target
	}
	eh.ProjectileAnimation = pa;
	// :314–316 — the three MeleeAnimation words (slash/backslash/jab percentages). They were
	// decoded but never copied, so every header kept ITMExtHeader's [0,0,0] and
	// Movable::SetAttackMoveChances (Movable.cpp:112–115) always picked the JAB (wave-16 W16-S4-01).
	eh.MeleeAnimation = [...(h.meleeAnimation ?? [0, 0, 0])];
	// :316–333 — ProjectileQualifier from the arrow/xbow/bullet words + hacks
	let pq = 0;
	if (h.arrow) pq |= PROJ.ARROW;
	if (h.xbow) pq |= PROJ.BOLT;
	if (h.bullet) pq |= PROJ.BULLET;
	if (!pq && eh.AttackType === ITEM_AT.BOW) pq |= PROJ.BOLT; // Nordom's crossbow (PST)
	// BG1 practicing arrows (ITMImporter.cpp:330–338). Upstream reads the byte into an
	// uninitialised `ieWord ProjectileType` (:270, :284 `str->Read(&ProjectileType, 1)`), so
	// its high byte is indeterminate — the port reads the one byte the file actually holds,
	// which is upstream's behaviour whenever that byte is all the format defines. Deviation
	// (deterministic, dead-code-free): recorded in docs/engine/decisions.md (r1742 S4-11).
	if (!pq && eh.AttackType === ITEM_AT.PROJECTILE) pq |= (1 << h.projectileType) >> 1;
	eh.ProjectileQualifier = pq;
	eh.features = importFeatures(h.effects); // the ability's feature block
	return eh;
}

let proficiencyRows = [];
let proficiencyLoader = null;

// The lazy proftype.2da cache keeps the caller's `loadTable` closure, and in a boot that closure
// reaches the whole engine scope (Game, GameData, the script runtime). Upstream's statics are plain
// ints and `PLUGIN_CLEANUP(Cleanup)` releases them through `PluginMgr::RunCleanup()`
// (GemRB.cpp:59); the port's PluginMgr had the hook and no registrations, so one boot's closure
// pinned every later boot's graph (CACHE28-1, r2118).
PluginMgr.Get().registerCleanup(() => {
	proficiencyRows = [];
	proficiencyLoader = null;
});

/** GetProficiency (ITMImporter.cpp:63–73) — lazy proftype.2da fallback; verified, unit-tested (itm-decode.test.js). */
function getProficiency(itemType, loadTable) {
	if (proficiencyRows.length === 0 || proficiencyLoader !== loadTable) {
		proficiencyLoader = loadTable;
		const table = loadTable?.("proftype", true);
		if (!table) {
			Log(
				LogLevel.ERROR,
				"ITMImporter",
				"Cannot find proftype.2da, proficiency data is incomplete.",
			);
			return 0;
		}
		proficiencyRows = Array.from({ length: table.getRowCount() }, (_, row) =>
			table.queryFieldSigned(row, 0),
		);
	}
	if (itemType < 0 || itemType >= proficiencyRows.length) {
		Log(
			LogLevel.DEBUG,
			"ITMImporter",
			"GetProficiency {}: proftype.2da has no row ({} rows); using 0 (port addition).",
			itemType,
			proficiencyRows.length,
		);
		return 0;
	}
	return proficiencyRows[itemType] & 0xff; // GetProficiency returns int; WeaProf is ieByte
}

/**
 * Initializer's zz-weapon map (ITMImporter.cpp:38–64) — `zzweaps.2da` resolved into
 * row-initial → value: a numeric cell as-is, otherwise the `race` IDS symbol's value.
 * Cached per table (upstream builds it once, lazily, in a function-static).
 */
const zzMaps = new WeakMap();

function zzWeaponMap(loadTable, loadSymbol) {
	const table = loadTable?.("zzweaps", true);
	if (!table) {
		Log(LogLevel.WARNING, "ITMImporter", "Cannot find zzweaps.2da; ZZ weapon bonuses are off.");
		return null;
	}
	if (zzMaps.has(table)) return zzMaps.get(table);
	const race = loadSymbol?.("race") ?? null;
	const map = new Map();
	for (let i = 0; i < table.getRowCount(); i++) {
		const rowName = String(table.getRowName(i));
		const field = String(table.queryField(i, 0) ?? "");
		let val = Number.parseInt(field, 10);
		if (!val && field && race) val = race.getValue?.(field) ?? 0;
		if (!val) continue;
		map.set(rowName[0].toUpperCase(), val);
	}
	if (!race)
		Log(
			LogLevel.ERROR,
			"ITMImporter",
			"zzweaps.2da has non-numeric rows but no race IDS symbol; those bonuses are missing.",
		);
	zzMaps.set(table, map);
	return map;
}

/**
 * AddZZFeatures (ITMImporter.cpp:97–130) — IWD1's hard-coded `ZZ*` weapon bonuses: the
 * 3rd name character picks the target (a digit = alignment, a letter = race), the 4th the
 * bonus through upstream's `0:-5 … 4:-1, 5:+1 … 9:+5` curve, appended as
 * `ToHitVsCreature` + `DamageVsCreature` equipping effects (`Parameter1` = ids value,
 * `Parameter2` = the ids file: 8 for alignment, 4 for race).
 *
 * r1690 W10-PLG-13b: unported, so IWD1's ZZ weapons lost their bonuses (the vendored
 * `zzweaps.2da` had no reader at all).
 */
function addZzFeatures(item, { loadTable, loadSymbol, resolveEffect }) {
	const target = String(item.Name[2] ?? "").toUpperCase();
	const map = zzWeaponMap(loadTable, loadSymbol);
	if (!map) return;
	const idsVal = map.get(target);
	if (!idsVal) {
		Log(
			LogLevel.WARNING,
			"ITMImporter",
			"ZZ weapon {}: '{}' is not a zzweaps.2da row; no bonus added.",
			item.Name,
			target,
		);
		return;
	}
	const idsFile = target <= "9" ? 8 : 4;
	const raw = Number.parseInt(String(item.Name).slice(3), 10) || 0;
	const bonus = raw < 5 ? raw - 5 : raw - 4;
	if (typeof resolveEffect !== "function") {
		Log(
			LogLevel.ERROR,
			"ITMImporter",
			"ZZ weapon {}: no effect registry seam; its bonuses cannot be built.",
			item.Name,
		);
		return;
	}
	for (const ref of ["ToHitVsCreature", "DamageVsCreature"]) {
		const opcode = resolveEffect(ref);
		if (opcode < 0) {
			Log(LogLevel.ERROR, "ITMImporter", "ZZ weapon {}: {} is unregistered.", item.Name, ref);
			continue;
		}
		const fx = new Effect();
		fx.Opcode = opcode;
		fx.Target = 2; // FX_TARGET_PRESET for an equipping block
		fx.TimingMode = FX_DURATION.INSTANT_WHILE_EQUIPPED;
		fx.Parameter1 = idsVal;
		fx.Parameter2 = idsFile;
		fx.Parameter3 = bonus >>> 0;
		fx.SourceRef = item.Name;
		fx.SourceType = 1;
		item.equipping_features.push(fx);
	}
}

/** GetFeature (ITMImporter.cpp:349–357) — every effect parsed out of the item's own EFF
 * records is stamped with the item's resref as SourceRef and SourceType 1 (ITM), so
 * EffectQueue's source-keyed removal/dispel can attribute it. The port stamped only the
 * synthesized ZZ* features (r1702 I3). */
function stampSources(features, name) {
	for (const fx of features ?? []) {
		fx.SourceRef = name;
		fx.SourceType = 1;
	}
}

/** GetItem (ITMImporter.cpp:130–235) — build an engine Item from a parsed ITM; verified, unit-tested (itm-decode.test.js). */
export function importItem(
	parsed,
	{
		name = "",
		itemMgr = null,
		loadTable = null,
		loadSymbol = null,
		resolveEffect = null,
		isPST = false,
		hasFeature = () => false,
	} = {},
) {
	if (!parsed) return null;
	const item = new Item();
	item.Name = name; // GameData.cpp:166–168 sets the resref before GetItem
	item.ItemName = parsed.longNameStrRef; // :137
	item.ItemNameIdentified = parsed.identifiedNameStrRef; // :138
	item.ReplacementItem = parsed.replacementItem ?? ""; // :139
	item.Flags = parsed.flags; // :140
	item.ItemType = parsed.itemType;
	item.UsabilityBitmask = parsed.usabilityBitmask ?? 0; // :142
	item.AnimationType = parsed.animationType ?? ""; // :143
	item.KitUsability = parsed.kitUsability ?? 0; // :156
	item.MinLevel = parsed.minLevel ?? 0;
	item.MinStrength = parsed.minStrength ?? 0;
	item.MinStrengthBonus = parsed.minStrengthBonus ?? 0;
	item.MinIntelligence = parsed.minIntelligence ?? 0;
	item.MinDexterity = parsed.minDexterity ?? 0;
	item.MinWisdom = parsed.minWisdom ?? 0;
	item.MinConstitution = parsed.minConstitution ?? 0;
	item.MinCharisma = parsed.minCharisma ?? 0; // :165 (r1684 W10-PLG-13a)
	item.WeaProf = parsed.weaProf ?? 0; // :158
	if (!item.WeaProf) item.WeaProf = getProficiency(item.ItemType, loadTable); // :160–163
	item.Price = parsed.price; // :167
	// :168–172 — hack for non-stacked items so MaxStackAmount works as a boolean
	item.MaxStackAmount = parsed.stackAmount === 1 ? 0 : parsed.stackAmount;
	item.ItemIcon = parsed.inventoryIcon;
	item.LoreToID = parsed.loreToID ?? 0; // :176
	item.GroundIcon = parsed.groundIcon;
	item.DescriptionIcon = parsed.descriptionIcon;
	item.Weight = parsed.weight; // :178
	item.ItemDesc = parsed.descUnidentified;
	item.ItemDescIdentified = parsed.descIdentified;
	item.Enchantment = parsed.enchantment; // :182
	item.WieldColor = 0xffff; // ITMImporter.cpp:190 — unconditional; PST overwrites later
	item.ExtHeaderOffset = parsed.extHeadersOffset;
	item.FeatureBlockOffset = parsed.featuresOffset;
	item.EquippingFeatureOffset = parsed.equippingOffset;
	item.EquippingFeatureCount = parsed.equippingCount;
	if (parsed.pstDialogName !== undefined) {
		// :197–206 — PST: the dialog pair and the wield colour come from the header. The
		// colour applies only when the item has an animation type (`str->WieldColor` stays
		// 0xffff otherwise, which is also the Item default).
		item.Dialog = parsed.pstDialog ?? "";
		item.DialogName = parsed.pstDialogName >>> 0;
		if (parsed.animationType?.[0]) item.WieldColor = parsed.pstWieldColor ?? 0xffff;
	} else if (itemMgr?.dialogTable) {
		// :208–213 — itemdial.2da, row by item resref: DialogName (strref, col 0), Dialog (col 1)
		const row = itemMgr.dialogTable.getRowIndex(item.Name);
		item.DialogName = itemMgr.dialogTable.queryFieldAsStrRef(row, 0);
		item.Dialog = itemMgr.dialogTable.queryField(row, 1) ?? "";
		// Port deviation (rule 25; ITEMDIAL-1): an item without a row has the default of the table, `*` in BG2:EE and IWD:EE but
		// `-1` in BG1:EE. That is not a dialogue: upstream's item window then offers a button without a word.
		if (item.Dialog === "-1") item.Dialog = "";
	}
	if (itemMgr?.exclusionTable) {
		// :217–222 — ItemMgr owns itemexcl.2da; GameData has already set Item.Name
		const row = itemMgr.exclusionTable.getRowIndex(item.Name);
		item.ItemExcl = itemMgr.exclusionTable.queryFieldUnsigned(row, 0);
	} else if (itemMgr) {
		Log(
			LogLevel.WARNING,
			"ITMImporter",
			"{}: itemexcl.2da unavailable; ItemExcl stays 0 (port addition).",
			name,
		);
	}
	item.extHeaders = (parsed.extHeaders ?? []).map((h, i) => {
		const eh = importExtHeader(h, item.ItemType, hasFeature); // :227–229 + :291–333 hacks
		stampSources(eh.features, item.Name); // GetFeature (ITMImporter.cpp:349–357)
		// :230–234 — tooltip.2da: row by resref, column = the header index → eh.Tooltip
		if (itemMgr?.tooltipTable) {
			const row = itemMgr.tooltipTable.getRowIndex(item.Name);
			eh.Tooltip = itemMgr.tooltipTable.queryFieldAsStrRef(row, i);
		}
		return eh;
	});
	// :231–233 — GetEquippingFeatures goes through the same GetFeature, so the equipping
	// block carries the item's own SourceRef/SourceType too (r1702 I3). Without it every
	// equipped item effect was anonymous, so removal-by-source could not find it.
	item.equipping_features = importFeatures(parsed.equippingEffects);
	stampSources(item.equipping_features, item.Name);
	// ITMImporter.cpp:236–259 — a `ZZ*` weapon on every non-PST version gets the hardcoded
	// IWD1 bonuses appended after its own equipping features (r1690 W10-PLG-13b)
	if (item.Name.startsWith("ZZ") && !isPST)
		addZzFeatures(item, { loadTable, loadSymbol, resolveEffect });
	return item;
}

// --- Phase 2 (core-mirror-gemrb): ITM byte decode folded into this engine plugin ---
// Moved verbatim from @grb/core formats/itm.js (GemRB single-file importer
// location). Transport conversion to core/Streams DataStream is the next step; the
// decode logic + record shape are unchanged so the boot cache + engine mount are unaffected.
// ITM (item) reader — the combat-relevant subset. GemRB's ITMImporter reads
// the full header; this parses the header fields we can name from iesdp
// itm_v1.txt plus every **extended header** — the per-damage/usage block that
// carries the weapon stats GemRB actually swings with:
//   Item::GetWeaponHeader → the first extended header with Location =
//   ITEM_LOC_WEAPON and AttackType = ITEM_AT_MELEE (Item.cpp:119–138), then
//   Actor::GetCombatDetails takes THAC0Bonus/DamageBonus/dice straight from
//   that header (Actor.cpp:6994–7004, 7557).
//
// Offsets verified against iesdp itm_v1.txt, GemRB's ITMImporter::GetItem
// sequential read order (ITMImporter.cpp:137–188 — the field order below is
// that read order) AND the real BG2 demo disc:
//   0x0000  signature+version (8 bytes, "ITM V1  " / "ITM V2.0")
//   0x0008  long name strref
//   0x000c  identified name strref
//   0x0010  replacement item resref (8)
//   0x0018  flags (dword)
//   0x001c  item category (word) — "ITEMCAT is offset 0x1C" (iesdp)
//   0x0034  price (dword)
//   0x0038  stack amount (word) — max per stack; GemRB's importer quirk:
//           a value of 1 means "not stackable" (ITMImporter.cpp:171–173)
//   0x003a  inventory icon resref (8) — the 80×80-ish BAM drawn in
//           inventory/trade slots (Item.h ItemIcon; GUIInventory uses it)
//   0x0042  lore to identify (word)
//   0x0044  ground icon resref (8)
//   0x004c  weight (dword)
//   0x0064  offset to the extended headers (dword — :183)
//   0x0068  number of extended headers (word — :185)
//   0x006a  offset to the feature (effect) block (dword — unaligned, read
//           mid-stream like GemRB's importer does; ITMImporter.cpp:185–186)
//   0x006e  equipping feature offset (word, in 48-byte records; :187)
//   0x0070  equipping feature count (word; :188) — effects applied while the
//           item is equipped (Inventory.cpp:173–200, Item.cpp:45–108)
// Extended header, 56 bytes each (`ExtHeaderOffset + i * 56` —
// ITMImporter.cpp:227; the loop is unconditional, no version branch), fields
// in GemRB's read order (GetExtHeader, ITMImporter.cpp:267–330):
//   0x00 attackType, 0x01 idReq, 0x02 location, 0x03 altDiceSides,
//   0x04 useIcon resref(8), 0x0c target, 0x0d targetNumber (0 ⇒ 1, :276–279),
//   0x0e range, 0x10 projectileType, 0x11 altDiceThrown, 0x12 speed,
//   0x13 altDamageBonus, 0x14 thac0Bonus, 0x16 diceSides, 0x18 diceThrown,
//   0x1a damageBonus (signed — "this must be signed!!!", Item.h:138),
//   0x1c damageType, 0x1e featureCount, 0x20 featureOffset, 0x22 charges,
//   0x24 chargeDepletion, 0x26 rechargeFlags, 0x2a projectileAnimation.
// Fields past 0x2c (melee/missile animation slots) are not sim-consumed.
// thac0Bonus stays UNSIGNED like upstream's `ieWord THAC0Bonus` (Item.h:135,
// ITMImporter.cpp:288 ReadWord): the sign comes from the ReverseToHit stat in
// GetCombatDetails (Actor.cpp:6995, Actor.js getCombatDetails), which BG2 sets.
// The former signed read negated cursed weapons a second time (wave-13 S4-10).
//
// SPDX-License-Identifier: GPL-2.0-or-later

/** ReadRTrimString (DataStream.h:142–146) over a fixed-width byte field; verified, unit-tested (itm-decode.test.js). */
function readRTrimString(ms, length) {
	const bytes = ms.read(length);
	let end = bytes.indexOf(0);
	if (end === -1) end = bytes.length;
	let out = "";
	for (let i = 0; i < end; i++) out += String.fromCharCode(bytes[i]);
	return out.replace(/[\n\t\r ]+$/, "");
}

/** ITM header ResRef: right-trimmed, case-preserved (DataStream.h:36,142–146). */
function readResRef(ms) {
	return readRTrimString(ms, 8);
}

export const ITM_V1 = "ITM V1  ";
export const ITM_V1_1 = "ITM V1.1"; // PST (ITMImporter.cpp:81–83)
export const ITM_V2 = "ITM V2.0";

/** Extended header record size (ITMImporter.cpp:227: `i * 56`). */
export const EXT_HEADER_SIZE = 56;

/** @typedef {{ attackType: number, idReq: number, location: number, altDiceSides: number, useIcon: string, target: number, targetNumber: number, range: number, projectileType: number, altDiceThrown: number, speed: number, altDamageBonus: number, thac0Bonus: number, diceSides: number, diceThrown: number, damageBonus: number, damageType: number, featureCount: number, featureOffset: number, charges: number, chargeDepletion: number, rechargeFlags: number, projectileAnimation: number }} ItmExtHeader */

/** @typedef {{ version: string, longNameStrRef: number, identifiedNameStrRef: number, replacementItem: string, flags: number, price: number, stackAmount: number, inventoryIcon: string, loreToID: number, groundIcon: string, descriptionIcon: string, weight: number, itemType: number, animationType: string, weaProf: number, enchantment: number, extHeadersOffset: number, extHeaders: ItmExtHeader[], featuresOffset: number, equippingOffset: number, equippingCount: number, equippingEffects: import("@gemrb-js/engine/plugins/ITMImporter/effect.js").EffectV1[] }} Itm */

/** @param {{ bytes: Uint8Array, name?: string }} source */
export function parseItm({ bytes, name = "itm" }) {
	const ms = new MemoryStream(name, bytes);
	const version = String.fromCharCode(...ms.read(8));
	// ITMImporter.cpp:76–92 — three accepted signatures: "ITM V1  " (BG/IWD/BG2/IWD2),
	// "ITM V1.1" (PST) and "ITM V2.0" (IWD2). V1.1 was rejected outright, which made
	// every PST item unreadable (r1702 I4).
	if (version !== ITM_V1 && version !== ITM_V1_1 && version !== ITM_V2) {
		throw new UnsupportedFormatError(`Unsupported ITM version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
	/** @type {Itm} */
	const itm = {
		version,
		longNameStrRef: ms.readDword(),
		identifiedNameStrRef: ms.readDword(),
	};
	itm.replacementItem = readResRef(ms); // 0x10 (ITMImporter.cpp:139)
	itm.flags = ms.readDword(); // 0x18
	// 0x1e usability bitmask + 0x20–0x33 minimum-ability bytes are not
	// consumed by the sim; the item category (ITEMCAT.IDS) sits at 0x1c.
	itm.itemType = ms.readWord(); // 0x1c
	// ITMImporter.cpp:142–156 — usability bitmask + minimum abilities + kit bytes.
	itm.usabilityBitmask = ms.readDword(); // 0x1e
	itm.animationType = readRTrimString(ms, 2); // 0x22 (ITMImporter.cpp:143)
	itm.minLevel = ms.readByte(); // 0x24
	ms.readByte(); // unknown1 0x25
	itm.minStrength = ms.readByte(); // 0x26
	ms.readByte(); // unknown2 0x27
	itm.minStrengthBonus = ms.readByte(); // 0x28
	const k1 = ms.readByte(); // 0x29
	itm.minIntelligence = ms.readByte(); // 0x2a
	const k2 = ms.readByte(); // 0x2b
	itm.minDexterity = ms.readByte(); // 0x2c
	const k3 = ms.readByte(); // 0x2d
	itm.minWisdom = ms.readByte(); // 0x2e
	const k4 = ms.readByte(); // 0x2f
	itm.kitUsability = ((k1 << 24) | (k2 << 16) | (k3 << 8) | k4) >>> 0;
	itm.minConstitution = ms.readByte(); // 0x30
	itm.weaProf = ms.readByte(); // 0x31
	// r1684 W10-PLG-13(a): upstream reads byte 0x32 into MinCharisma and 0x33 into
	// unknown3 (ITMImporter.cpp:164–166); the port skipped both, so the
	// `MinCharisma > IE_CHR → CantUseItem` usability check could never fire.
	itm.minCharisma = ms.readByte(); // 0x32 (ITMImporter.cpp:165)
	ms.readByte(); // 0x33 unknown3 (ITMImporter.cpp:166)
	itm.price = ms.readDword(); // 0x34
	itm.stackAmount = ms.readWord(); // 0x38 — GemRB maps 1 → 0 (see header)
	itm.inventoryIcon = readResRef(ms); // 0x3a
	itm.loreToID = ms.readWord(); // 0x42 (ITMImporter.cpp:176)
	itm.groundIcon = readResRef(ms); // 0x44 (Container.cpp:128 pile sprite)
	itm.weight = ms.readDword(); // 0x4c
	// IESDP itm_v1: 0x50 unidentified / 0x54 identified description strrefs.
	itm.descUnidentified = ms.readDword(); // 0x50
	itm.descIdentified = ms.readDword(); // 0x54
	itm.descriptionIcon = readResRef(ms); // 0x58 (ITMImporter.cpp:181)
	itm.enchantment = ms.readDword(); // 0x60 (ITMImporter.cpp:182) — weapon enchantment level
	itm.extHeadersOffset = ms.readDword(); // 0x64
	const extHeaderCount = ms.readWord(); // 0x68
	// Feature (effect) block offset — an unaligned dword read mid-stream,
	// exactly as GemRB's importer reads it sequentially
	// (ITMImporter.cpp:185–188), then the equipping feature offset/count.
	itm.featuresOffset = ms.readDword(); // 0x6a
	itm.equippingOffset = ms.readWord(); // 0x6e
	itm.equippingCount = ms.readWord(); // 0x70

	// ITMImporter.cpp:194–206 — V1.1 (PST) carries the dialog resref/strref, the wield
	// colour and a 26-byte unknown block *in the header*, where every other version
	// resolves the dialog name from itemdial.2da. Read them here so the parser's stream
	// position matches upstream exactly.
	if (version === ITM_V1_1) {
		itm.pstDialog = readResRef(ms);
		itm.pstDialogName = ms.readDword();
		itm.pstWieldColor = ms.readWord();
		ms.read(26); // s->unknown[26] (ITMImporter.cpp:205)
	}

	// Extended headers, 56 bytes each (ITMImporter.cpp:227 — the loop runs
	// for every version, there is no "abilities" branch). Fields in GemRB's
	// read order (GetExtHeader, ITMImporter.cpp:267–330); everything past
	// projectileAnimation (melee animation slots, :316+) is not sim-consumed.
	itm.extHeaders = [];
	for (let i = 0; i < extHeaderCount; i++) {
		ms.seek(itm.extHeadersOffset + i * EXT_HEADER_SIZE, GEM_STREAM_START);
		itm.extHeaders.push({
			attackType: ms.readByte(), // 0x00
			idReq: ms.readByte(), // 0x01
			location: ms.readByte(), // 0x02
			altDiceSides: ms.readByte(), // 0x03
			useIcon: readResRef(ms), // 0x04
			target: ms.readByte(), // 0x0c
			targetNumber: ms.readByte() || 1, // 0x0d — "0 is one target" (:276)
			range: ms.readWord(), // 0x0e
			// 0x10 — upstream's ieWord local keeps an indeterminate high byte
			// (ITMImporter.cpp:270,284); the format stores one byte, so read one.
			projectileType: ms.readByte(), // 0x10
			altDiceThrown: ms.readByte(), // 0x11
			speed: ms.readByte(), // 0x12
			altDamageBonus: ms.readByte(), // 0x13
			// Weapon combat stats (GetWeaponHeaderNumber/GetCombatDetails):
			thac0Bonus: ms.readWord(), // 0x14 — ieWord (Item.h:135); the sign is ReverseToHit's
			diceSides: ms.readWord(), // 0x16
			diceThrown: ms.readWord(), // 0x18
			damageBonus: ms.readWordSigned(), // 0x1a — signed (Item.h:138)
			damageType: ms.readWord(), // 0x1c
			featureCount: ms.readWord(), // 0x1e
			featureOffset: ms.readWord(), // 0x20
			charges: ms.readWord(), // 0x22
			chargeDepletion: ms.readWord(), // 0x24
			rechargeFlags: ms.readDword(), // 0x26
			projectileAnimation: ms.readWord(), // 0x2a
			// ITMImporter.cpp:314–315 — MeleeAnimation[3] words at 0x2c–0x30
			meleeAnimation: [ms.readWord(), ms.readWord(), ms.readWord()], // 0x2c, 0x2e, 0x30
			// :317–325 — arrow/xbow/bullet at 0x32/0x34/0x36 feed ProjectileQualifier
			arrow: ms.readWord(), // 0x32
			xbow: ms.readWord(), // 0x34
			bullet: ms.readWord(), // 0x36
		});
	}
	for (const h of itm.extHeaders) {
		h.effects = [];
		if (!h.featureCount) continue;
		const base = itm.featuresOffset + EFFECT_V1_SIZE * h.featureOffset;
		if (base + EFFECT_V1_SIZE * h.featureCount > bytes.length) {
			// r1684 W10-PLG-13(c) (rule 12): a truncated table must be reported, not
			// dropped silently. Upstream reads and fails on the stream instead
			// (ITMImporter.cpp:243–252 GetFeature), so the effect list stays empty
			// either way — only the diagnosis differs.
			Log(
				LogLevel.ERROR,
				"ITMImporter",
				"{}: ext header feature block runs past EOF ({} blocks × {} B at {}, file {} B) — effects dropped",
				name,
				h.featureCount,
				EFFECT_V1_SIZE,
				base,
				bytes.length,
			);
			continue;
		}
		for (let j = 0; j < h.featureCount; j++) {
			h.effects.push(readEffectV1(ms, base + j * EFFECT_V1_SIZE));
		}
	}

	// Equipping feature block — the item-level effects that run while the
	// item is equipped (Inventory::AddSlotEffects → Item::GetEffectBlock with
	// usage=-1, Inventory.cpp:173–200 + Item.cpp:45–108). GemRB seeks to
	// `FeatureBlockOffset + 48 * EquippingFeatureOffset` and reads
	// `EquippingFeatureCount` consecutive 48-byte feature records
	// (ITMImporter.cpp:245–252, "48 is the size of the feature block" :245).
	// Deviation: V2.0 (IWD2) items store differently-sized records here;
	// nothing on the supported discs has equipping features in such an item
	// and the reader is not ported, so a V2 with equippingCount>0 throws.
	itm.equippingEffects = [];
	if (itm.equippingCount > 0) {
		if (version !== ITM_V1 && version !== ITM_V1_1) {
			throw new UnsupportedFormatError(
				"equipping feature blocks are only parsed for ITM V1 (V2.0 stores differently-sized records; no supported disc uses them)",
				{ file: name },
			);
		}
		const base = itm.featuresOffset + EFFECT_V1_SIZE * itm.equippingOffset;
		if (base + EFFECT_V1_SIZE * itm.equippingCount > bytes.length) {
			throw new BinaryFormatError("equipping feature block runs past the end of the file", {
				file: name,
			});
		}
		for (let j = 0; j < itm.equippingCount; j++) {
			itm.equippingEffects.push(readEffectV1(ms, base + j * EFFECT_V1_SIZE));
		}
	}
	return itm;
}

/**
 * The weapon extended header — GemRB `Item::GetWeaponHeaderNumber`
 * (Item.cpp:119–138): the first header with Location = ITEM_LOC_WEAPON and
 * AttackType = ITEM_AT_MELEE; `GetWeaponHeader` then hands combat that record
 * (Actor.cpp:6994–7004 swings with its THAC0Bonus/DamageBonus/dice). Returns
 * null when the item is no weapon — exactly when GemRB reports 0xffff and
 * Actor::GetCombatDetails falls through to the fist item.
 * @param {Itm} itm
 * @returns {ItmExtHeader | null}
 */
export function findWeaponExtHeader(itm) {
	return (
		itm.extHeaders.find((h) => h.location === ITEM_LOC.WEAPON && h.attackType === ITEM_AT.MELEE) ??
		null
	);
}
