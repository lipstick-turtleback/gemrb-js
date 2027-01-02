// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: a part of boot.js, which stands in for the constructor of `Interface` and its globals.
// A new member of the party by the rules of character generation (CharGen.py, CharGenEnd.py).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { statArray } from "@gemrb-js/formats/core/ie_types.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { finishChargen } from "../core/CharGen.js";
import { Inventory, IW_NO_EQUIPPED, SLOT } from "../core/Inventory.js";
import { Actor, MAX_STATS } from "../core/Scriptable/Actor.js";
import { SCR } from "../core/Scriptable/Scriptable.js";
import * as CharGenEndGui from "../GUIScripts/CharGenEnd.js";
import { setStockBiography } from "../GUIScripts/GUIRECCommon.js";
import { importCreature } from "../plugins/CREImporter/CREImporter.js";

/** @param {object} boot what `bootEngine` has by then */
export function createPartyMembers(boot) {
	const {
		actorServices,
		addDefaultPartyKit,
		cache,
		classTables,
		gameData,
		guiFamilyFlagsProbe,
		guiGameFamilyFlags,
		guiScriptSvc,
		logger,
	} = boot;

	/**
	 * Create a player-character actor via the ported chargen numeric laws: the
	 * charbase.cre template (CharGen.py:20 CreatePlayer) + class/level/abilities,
	 * then CharGenEnd.py's stat setup (THAC0/saves/HP/lore/gold/APR from the real
	 * tables) + class abilities + a starting kit. InitStatsOnLoad afterwards adds
	 * the CON HP adjustment (GetHpAdjustment) and derives the movement rate.
	 * `hp` is an optional override for harnesses; the host lets the rules derive it.
	 */
	function createPartyMember({
		classId = 2,
		level = 7,
		sex = 1,
		race = 1,
		animId = 0x6000,
		hp = null,
		abilities = {},
		name = "",
		campaign = {},
		alignment = null,
		items = null,
		spells = null,
		script = "",
	} = {}) {
		// the charbase template carries THAC0 20 / saves 20 / the voodoo ranges
		const actor =
			importCreature(cache.peekCreature("CHARBASE"), actorServices) ?? new Actor(actorServices);
		const b = actor.BaseStats;
		b[IE.IE_STR] = abilities.str ?? 16;
		b[IE.IE_STREXTRA] = abilities.strextra ?? 0;
		b[IE.IE_DEX] = abilities.dex ?? 14;
		b[IE.IE_CON] = abilities.con ?? 15;
		b[IE.IE_INT] = abilities.int ?? 10;
		b[IE.IE_WIS] = abilities.wis ?? 10;
		b[IE.IE_CHR] = abilities.chr ?? 10;
		b[IE.IE_RACE] = race;
		// GUICG3 stores the picked ALIGNMNT value; null keeps the charbase template's.
		if (alignment != null) b[IE.IE_ALIGNMENT] = alignment;
		b[IE.IE_CLASS] = classId;
		b[IE.IE_SEX] = sex;
		b[IE.IE_LEVEL] = level;
		// A multiclass member carries one level stat per class (LUCommon.py:_SetupLevels reads
		// IE_LEVEL/IE_LEVEL2/IE_LEVEL3 by class-name order, CharGen.js:534–557). The CHARBASE
		// template ships IE_LEVEL2/IE_LEVEL3 at 1, so a "level 5" fighter/thief used to answer
		// 5/1 and every per-class law (SetupHP/saves/thaco/lore, CanLevelUp) read a character
		// nobody could have — found r2216 while comparing the two Setup* families.
		for (const stat of classTables.levelStats?.[classId - 1] ?? []) {
			if (stat) b[stat] = level;
		}
		b[IE.IE_ANIMATION_ID] = animId;
		actor.Modified = statArray(MAX_STATS, b);
		actor.scriptName = name;
		// CharGenEnd.py:95–97 and GUIScript.cpp:5515–5527 set both display names
		// when naming the PC. WriteChrHeader exports the short name (CREImporter.cpp:545–547).
		if (name) actor.setName(name, 0);
		actor.setMCFlag(IE.MC_EXPORTABLE, BitOp.OR);
		// the protagonist dialog (GAM/char-gen supply the real one later)
		actor.setDialog("PLAYER1");
		// CustomizeChar (bg2/CharGenEnd.py:103–110): use the standard biography
		// for a newly created character without a custom BIO token.
		// GameCheck.IsBG2OrEE (GameCheck.py:39–40) — the one home for the family test.
		setStockBiography(actor, guiFamilyFlagsProbe());
		// the spellbook comes from the Actor ctor (Actor.h:478 by-value member);
		// chargen sets the caster slots below.
		// CharGenEnd.py:34–77 — the rule-derived stats (APR/saves/THAC0/lore/HP/gold/CLAB)
		// This harness supplies its level explicitly; canonical chargen derives it from starting XP.
		finishChargen(actor, gameData, classTables, {
			...campaign,
			deriveLevels: false,
			// GameCheck.IsAnyEE for SetupHP's kit hpclass row, GameCheck.IsBG1 for its
			// chargen roll gate — asked of the ported module, not re-derived here.
			isAnyEE: guiGameFamilyFlags().isAnyEE,
			isBG1: guiGameFamilyFlags().isBG1,
		});
		// starting spells — demo-verified resrefs (the CLAB GA_ cells / priest
		// auto-learn list are the upstream source; documented deviation, like sim)
		const startSpells =
			spells ??
			(classId === 1 ? ["SPWI112", "SPWI114"] : classId === 3 ? ["SPPR101", "SPPR103"] : []);
		for (const ref of startSpells) {
			const spl = gameData.getSpell(ref, true);
			if (spl) actor.spellbook.learnSpell(spl, 1 /* memorize usable */);
			else logger.warning("Boot", "createPartyMember: spell {} not found for {}", ref, name);
		}
		if (hp != null) {
			b[IE.IE_HITPOINTS] = hp;
			b[IE.IE_MAXHITPOINTS] = hp;
		}
		// starting kit — demo-verified resrefs (the CLAB starting-items column is
		// not on the demo disc; documented deviation, same kit as sim/chargen.js).
		// GameData.cpp:100–104 and Game.cpp:438–440 create PCStats before the
		// GUI adds starting items. EquipItem needs it to record the weapon mapping.
		actor.createStats();
		// SetPersistent (Actor.cpp:5793–5814) opens the four weapon slots, and CreateDerivedStats
		// closes those the class lacks. This actor joins only after it has its gear.
		for (let i = 0; i < 4; i++)
			actor.setupQuickSlot(16 /* ACT_WEAPON1 */ + i, Inventory.getWeaponSlotFromQuick(i), 0);
		actor.weapSlotCount = actorServices.numWeaponSlots?.[actor.getActiveClass()] ?? 0;
		actor.reinitQuickSlots();
		// charbase's eqslot points at an empty weapon slot; reset to unequipped so
		// AddSlotItem→EquipItem actually equips (and applies equipping effects).
		actor.inventory.setEquipped(IW_NO_EQUIPPED, 0);
		if (items) {
			// Starting gear by the chargen law (CharGenEnd.py:170–227 GiveEquipment's rows):
			// the free slots of each item's kind, the item's usability per slot, CreateItem.
			// `slot` names a SLOT_* kind (Inventory.js SLOT); omitted means the inventory.
			const svc = guiScriptSvc();
			const state = { exclusion: 0 };
			for (const { ref, slot, count = 0 } of items) {
				const type = slot ? SLOT[slot] : -1;
				if (type === undefined) {
					logger.warning("Boot", "createPartyMember: unknown slot kind {} for {}", slot, ref);
					continue;
				}
				if (
					!CharGenEndGui.giveStartingItem(actor, type, count ? `${ref},${count}` : ref, svc, state)
				)
					logger.warning("Boot", "createPartyMember: {} not given to {}", ref, name);
			}
			actor.inventory.equipBestWeapon(1 /* EQUIP_MELEE */);
		} else {
			addDefaultPartyKit(actor, classId);
		}
		// GemRB.SetPlayerScript (GUIScript.cpp:6253–6263): the record screen's party-AI
		// script choice, SetScript(ref, SCR_CLASS, true) — a .BS at AI_SCRIPT_LEVEL.
		if (script) actor.setScript(script, SCR.CLASS, true);
		actor.initStatsOnLoad();
		actor.refreshEffectsNow();
		return actor;
	}
	return createPartyMember;
}
