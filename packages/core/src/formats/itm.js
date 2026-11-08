// ITM (item) reader — the weapon-relevant subset. GemRB's ITMImporter reads
// the full header; the sim only consumes ability dice for combat, so this
// parses the header fields we can name from iesdp itm_v1.txt plus every
// ability block (a weapon's first ability is always the weapon ability —
// documented quirk: "the first ability header of an item equipped in a
// weapon/off-hand slot is treated as the weapon ability").
//
// Offsets verified against iesdp itm_v1.txt, GemRB's ITMImporter::GetItem
// read order (ITMImporter.cpp:137–178) AND the real BG2 demo disc:
//   0x0000  signature+version (8 bytes, "ITM V1  " / "ITM V2.0")
//   0x0008  long name strref
//   0x000c  identified name strref
//   0x0010  replacement item resref (8) — never parsed here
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
//   0x0064  offset to ability headers (dword)
//   0x0068  number of ability headers (word)
//   0x006a  offset to the feature (effect) block (dword — unaligned, read
//           mid-stream like GemRB's importer does; ITMImporter.cpp:185–186)
//   0x006e  equipping feature offset (word, in 48-byte records; :187)
//   0x0070  equipping feature count (word; :188) — effects applied while the
//           item is equipped (Inventory.cpp:173–200, Item.cpp:45–108)
// Ability block, dice fields (identical in V1 and V2 — V2 appends at 0x1c+):
//   0x00    type, 0x01 location, 0x14 THAC0 bonus (word), 0x16 dice sides,
//   0x17    damage type, 0x18 dice thrown, 0x1a damage bonus (word)
// Ability stride: V1 = 28, V2.0 = 48 bytes.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { BinaryFormatError, UnsupportedFormatError } from "../binary/errors.js";
import { BinaryReader } from "../binary/reader.js";
import { EFFECT_V1_SIZE, readEffectV1 } from "./effect.js";

export const ITM_V1 = "ITM V1  ";
export const ITM_V2 = "ITM V2.0";

const STRIDES = new Map([
	[ITM_V1, 28],
	[ITM_V2, 48],
]);

/** @typedef {{ type: number, location: number, thac0Bonus: number, diceSides: number, damageType: number, diceThrown: number, damageBonus: number }} ItmAbility */

/** @typedef {{ version: string, longNameStrRef: number, identifiedNameStrRef: number, flags: number, price: number, stackAmount: number, inventoryIcon: string, groundIcon: string, weight: number, itemType: number, abilitiesOffset: number, abilities: ItmAbility[], featuresOffset: number, equippingOffset: number, equippingCount: number, equippingEffects: import("./effect.js").EffectV1[] }} Itm */

/** @param {{ bytes: Uint8Array, name?: string }} source */
export function parseItm({ bytes, name = "itm" }) {
	const reader = new BinaryReader(bytes, name);
	const version = reader.readText(8);
	const stride = STRIDES.get(version);
	if (!stride) {
		throw new UnsupportedFormatError(`Unsupported ITM version ${JSON.stringify(version)}`, {
			file: name,
		});
	}
	/** @type {Itm} */
	const itm = {
		version,
		longNameStrRef: reader.readU32(),
		identifiedNameStrRef: reader.readU32(),
	};
	// 0x10 ReplacementItem resref (ITMImporter.cpp:139) is not consumed.
	reader.skip(0x18 - 0x10);
	itm.flags = reader.readU32(); // 0x18
	// 0x1e usability bitmask + 0x20–0x33 minimum-ability bytes are not
	// consumed by the sim; the item category (ITEMCAT.IDS) sits at 0x1c.
	itm.itemType = reader.readU16(); // 0x1c
	reader.skip(0x34 - 0x1e);
	itm.price = reader.readU32(); // 0x34
	itm.stackAmount = reader.readU16(); // 0x38 — GemRB maps 1 → 0 (see header)
	itm.inventoryIcon = reader.readResRef(); // 0x3a
	reader.skip(0x44 - 0x42); // Lore to ID (word)
	itm.groundIcon = reader.readResRef(); // 0x44 (Container.cpp:128 pile sprite)
	itm.weight = reader.readU32(); // 0x4c
	reader.skip(0x64 - 0x50); // descriptions, description icon, enchantment
	itm.abilitiesOffset = reader.readU32(); // 0x64
	const abilityCount = reader.readU16(); // 0x68
	// Feature (effect) block offset — an unaligned dword read mid-stream,
	// exactly as GemRB's importer reads it sequentially
	// (ITMImporter.cpp:185–188), then the equipping feature offset/count.
	itm.featuresOffset = reader.readU32(); // 0x6a
	itm.equippingOffset = reader.readU16(); // 0x6e
	itm.equippingCount = reader.readU16(); // 0x70

	itm.abilities = [];
	for (let i = 0; i < abilityCount; i++) {
		reader.seek(itm.abilitiesOffset + i * stride);
		itm.abilities.push({
			type: reader.readU8(),
			location: reader.readU8(),
		});
		const ability = itm.abilities[itm.abilities.length - 1];
		reader.skip(0x14 - 2); // target/speed/range/proficiency/weapon-type fields
		ability.thac0Bonus = reader.readI16();
		ability.diceSides = reader.readU8(); // 0x16
		ability.damageType = reader.readU8(); // 0x17
		ability.diceThrown = reader.readU8(); // 0x18
		reader.skip(1); // 0x19 secondary type
		ability.damageBonus = reader.readI16(); // 0x1a
	}

	// Equipping feature block — the item-level effects that run while the
	// item is equipped (Inventory::AddSlotEffects → Item::GetEffectBlock with
	// usage=-1, Inventory.cpp:173–200 + Item.cpp:45–108). GemRB seeks to
	// `FeatureBlockOffset + 48 * EquippingFeatureOffset` and reads
	// `EquippingFeatureCount` consecutive 48-byte feature records
	// (ITMImporter.cpp:245–252, "48 is the size of the feature block" :245).
	// Deviation: V2 items would carry 64-byte EFF V2 records here; nothing
	// on the supported discs has equipping features in a V2 item, and the
	// V2 record reader is not ported, so a V2 with equippingCount>0 throws.
	itm.equippingEffects = [];
	if (itm.equippingCount > 0) {
		if (stride !== 28) {
			throw new UnsupportedFormatError(
				"equipping feature blocks are only parsed for ITM V1 (V2 stores 64-byte EFF V2 records; no supported disc uses them)",
				{ file: name },
			);
		}
		const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const base = itm.featuresOffset + EFFECT_V1_SIZE * itm.equippingOffset;
		if (base + EFFECT_V1_SIZE * itm.equippingCount > bytes.length) {
			throw new BinaryFormatError("equipping feature block runs past the end of the file", {
				file: name,
			});
		}
		for (let j = 0; j < itm.equippingCount; j++) {
			itm.equippingEffects.push(readEffectV1(dv, base + j * EFFECT_V1_SIZE));
		}
	}
	return itm;
}
