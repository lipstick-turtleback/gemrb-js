// SPDX-License-Identifier: GPL-2.0-or-later
// Equipment slot effects — the ITM equipping feature block, applied to the
// wearer's fx queue *while and only while* the item is equipped. This is how
// armor AC, ring bonuses and the like reach gameplay stats in GemRB.
//
// Law (documented in docs/engine/specs/equipment-effects.md):
// - Inventory::EquipItem ends with `if (effect) AddSlotEffects(slot)`
//   (Inventory.cpp:1064); AddSlotEffects (:173–200) ends with
//   `Owner->AddEffects(itm->GetEffectBlock(Owner, Owner->Pos, -1, index, 0))`
//   (:188–191) — usage −1 selects the *equipping* block.
// - Item::GetEffectBlock (Item.cpp:45–108) iterates the ITM's
//   `equipping_features` for usage −1 and stamps every record:
//   InventorySlot = the inventory slot (:60), CasterLevel = the
//   ITEM_CASTERLEVEL misc rule (:62; miscrule.2da:11 = 10), SourceFlags = 0
//   for negative usage; the records themselves were stamped at import with
//   SourceType = 1 and SourceRef = the item resref (ITMImporter.cpp:349–357).
// - Unequipping: Inventory::RemoveSlotEffects(index) (Inventory.cpp:205–214)
//   → EffectQueue::RemoveEquippingEffects(slotCode)
//   (EffectQueue.cpp:1396–1408), which JUST_EXPIREs every IsEquipped-timing
//   record of that slot (see effects.js for the timing law).
//
// Deviations:
// - AddSlotEffects' ItemExcl/ItemTypes bitmaps and the armor
//   gradient→IE_COLORS / armor-type→IE_ARMOR_TYPE paperdoll work
//   (:174–186) is render-layer state; the web host reads the ITM's
//   AnimationType directly, so nothing here feeds it.
// - FX_TARGET_SELF records go through the same enqueue path instead of being
//   applied to a private selfqueue immediately (Item.cpp:85–96): our map tick
//   re-applies every live effect onto a clean base (stat-mods spec), and the
//   first-apply here runs the handler once before enqueueing — so "self,
//   immediately" lands identically from the next tick.
// - Magic resistance: equipped effects never pass it upstream
//   (EffectQueue.cpp:958–960); MR itself is unported, so there is nothing to
//   skip. Probability/resistance gates (probabilityRange fields) are the same
//   gates spells.js runs before applying; disc equipping records are all
//   100%-probability, and the gates are not consulted here (same deviation
//   as the fx-queue header already states).
// - RemoveBonusMemorizations on removal (EffectQueue.cpp:1405) — spell
//   memorization bonuses, not ported.

import { LOG_LEVEL, mainLogger } from "@grb/core";
import { dbg } from "./log.js";
import { ensureFxqueue } from "./spells.js";

/**
 * The ITEM_CASTERLEVEL misc rule GemRB stamps on item effects
 * (Item.cpp:62; value 10 from the vendored engine table,
 * gemrb/unhardcoded/shared/miscrule.2da:11). Only variable effects and MR
 * consult it; ported handlers ignore it, the stamp is kept for fidelity.
 */
export const ITEM_CASTERLEVEL = 10;

/**
 * RemoveEquippingEffects sentinel meaning "every equipped slot at once"
 * (the 0xffffffff full-clear, e.g. IniSpawn.cpp:607).
 */
export const SLOT_ALL = 0xffffffff;

/**
 * Equip-time: feed the item's equipping feature block into the owner's fx
 * queue (Inventory.cpp:188–191 via Item.cpp:45–108). Each record runs one
 * first-apply pass (Actor::AddEffects → the handler sees it once now;
 * timing-mode bookkeeping, e.g. an INSTANT_PERMANENT record dying after one
 * run, happens there — EffectQueue.cpp:1240–1283 via effects.js) and then
 * lives on the queue, re-applied by the map tick until removed.
 *
 * @param {object} opts
 * @param {object} opts.owner actor putting the item on (Actor::fxqueue host)
 * @param {Array<object>} opts.effects `itm.equippingEffects` (core itm.js)
 * @param {string} opts.resref item resref → fx.sourceRef (ITMImporter.cpp:352)
 * @param {number} opts.slot slot code the item sits in → fx.inventorySlot
 * @param {object} opts.game world clock (`game.gameTime`, needed by the
 *   first-apply duration preparation)
 */
export function applyEquipEffects({ owner, effects, resref, slot, game }) {
	if (!effects || effects.length === 0) return;
	const fxqueue = ensureFxqueue(owner);
	for (const record of effects) {
		const fx = {
			...record,
			// Item::GetEffectBlock stamps (:59–62). CasterLevel is only read
			// by variable/MR handlers; the source stamps identify the item
			// (ITMImporter.cpp:349–357, SourceType 1 = item).
			inventorySlot: slot,
			casterLevel: ITEM_CASTERLEVEL,
			sourceType: 1,
			sourceRef: resref,
			// Wearer-caster, as upstream equipping effects are "cast" by the
			// item on the owner (Actor.cpp:9529 SetCaster(GetGlobalID(), …)).
			caster: owner,
		};
		// Unregistered opcodes keep their timing and never fire upstream
		// (an absent handler ⇒ FX_ABORT → the record persists); surface it
		// once per opcode like the spell path does (spells.js logOnce gate).
		if (fxqueue.handlers[fx.opcode] === undefined) {
			mainLogger.once(
				`sim:equip-opcode-${fx.opcode}`,
				LOG_LEVEL.WARNING,
				"Actor",
				`equipping opcode ${fx.opcode} has no handler; the record stays queued and inert (upstream: same, EffectQueue.cpp:1228)`,
			);
		}
		fxqueue.applyEffectOnTarget(fx, owner, game);
	}
	dbg("Equip", "equipped {} opcode record(s) from {} into slot {}", effects.length, resref, slot);
}

/**
 * Unequip-time: drop one slot's (or all slots') equipping effects
 * (Inventory.cpp:205–214 → EffectQueue.cpp:1396–1408). Returns whether
 * anything was removed, mirroring RemoveSlotEffects' bool — upstream then
 * calls RefreshEffects only on true; here the map tick's recompute loop
 * *is* the refresh, so callers do not need to touch stats themselves.
 *
 * @param {object} opts
 * @param {object} opts.owner actor taking the item off
 * @param {number} [opts.slot] slot code, or SLOT_ALL for a full clear
 */
export function removeEquipEffects({ owner, slot = SLOT_ALL }) {
	if (!owner.fxqueue) return false;
	const removed = owner.fxqueue.removeEquippingEffects(slot);
	if (removed) dbg("Equip", "equip effects removed (slot {})", slot === SLOT_ALL ? "all" : slot);
	return removed;
}
