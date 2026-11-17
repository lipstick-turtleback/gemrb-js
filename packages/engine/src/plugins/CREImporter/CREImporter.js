// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/CREImporter/CREImporter.cpp plugins/CREImporter/CREImporter.h
// Purpose: CREImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1; target packages/core/src/formats/cre.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// The byte-level decode lives in @grb/core parseCre; this module maps the parsed record
// onto a faithful engine Actor, mirroring CREImporter.cpp GetActor's BaseStats writes.
// Unverified, mechanically translated. TLK name resolution, inventory/spell memorization,
// and the CRE effect block are wired in later boot steps; position comes from the ARE
// entity (Game::LoadArea), not the CRE.

import { CREItem, Inventory, ieInventoryType } from "../../core/Inventory.js";
import { Actor } from "../../core/Scriptable/Actor.js";
import { Scriptable } from "../../core/Scriptable/Scriptable.js";
import { IE } from "../../includes/ie_stats.js";
import { VOODOO_DIALOG_RANGE } from "../../includes/voodooconst.js";

/** GetActor (CREImporter.cpp) — core base stats + identity from a parsed CRE. */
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
	actor.creShortStrRef = parsed.shortStrRef;
	actor.SmallPortrait = parsed.smallPortrait;
	actor.LargePortrait = parsed.largePortrait;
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
