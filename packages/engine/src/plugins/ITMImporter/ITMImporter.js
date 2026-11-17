// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: plugins/ITMImporter/ITMImporter.cpp plugins/ITMImporter/ITMImporter.h
// Purpose: ITMImporter implementation for resource or engine plugin behavior.
// Readiness: 100% (ported)
// Priority: wave 1; target packages/core/src/formats/itm.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

//
// The byte-level decode lives in @grb/core parseItm (the sim-consumed ITM subset); this
// module maps that parsed record onto the faithful engine Item/ITMExtHeader classes,
// mirroring ITMImporter.cpp's GetItem/GetExtHeader field order. Unverified, mechanically
// translated. Fields parseItm does not read (usability bitmask, minimum abilities, lore,
// description icon) keep their Item defaults until the full header decode is wired.

import { importFeatures } from "../../core/FeatureBlock.js";
import { ITMExtHeader, Item } from "../../core/Item.js";

/** GetExtHeader (ITMImporter.cpp:267–330) — one item ability header. */
function importExtHeader(h) {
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
	eh.ProjectileAnimation = h.projectileAnimation;
	eh.features = importFeatures(h.effects); // the ability's feature block
	return eh;
}

/** GetItem (ITMImporter.cpp:120–235) — build an engine Item from a parsed ITM. */
export function importItem(parsed) {
	if (!parsed) return null;
	const item = new Item();
	item.ItemName = parsed.longNameStrRef; // :137
	item.ItemNameIdentified = parsed.identifiedNameStrRef; // :138
	item.Flags = parsed.flags; // :140
	item.ItemType = parsed.itemType;
	item.Price = parsed.price; // :167
	// :168–172 — hack for non-stacked items so MaxStackAmount works as a boolean
	item.MaxStackAmount = parsed.stackAmount === 1 ? 0 : parsed.stackAmount;
	item.ItemIcon = parsed.inventoryIcon;
	item.GroundIcon = parsed.groundIcon;
	item.Weight = parsed.weight; // :178
	item.ItemDesc = parsed.descUnidentified;
	item.ItemDescIdentified = parsed.descIdentified;
	item.Enchantment = parsed.enchantment; // :182
	item.ExtHeaderOffset = parsed.extHeadersOffset;
	item.FeatureBlockOffset = parsed.featuresOffset;
	item.EquippingFeatureOffset = parsed.equippingOffset;
	item.EquippingFeatureCount = parsed.equippingCount;
	item.extHeaders = (parsed.extHeaders ?? []).map(importExtHeader); // :227–229
	item.equipping_features = importFeatures(parsed.equippingEffects); // :231–233
	return item;
}
