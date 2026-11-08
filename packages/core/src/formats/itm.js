// ITM (item) reader — the weapon-relevant subset. GemRB's ITMImporter reads
// the full header; the sim only consumes ability dice for combat, so this
// parses the header fields we can name from iesdp itm_v1.txt plus every
// ability block (a weapon's first ability is always the weapon ability —
// documented quirk: "the first ability header of an item equipped in a
// weapon/off-hand slot is treated as the weapon ability").
//
// Offsets verified against iesdp itm_v1.txt AND the real BG2 demo disc:
//   0x0000  signature+version (8 bytes, "ITM V1  " / "ITM V2.0")
//   0x0008  long name strref
//   0x000c  identified name strref
//   0x0010  flags (word)
//   0x0012  weight (word)
//   0x0014  price (dword)
//   0x001c  item category (word) — "ITEMCAT is offset 0x1C" (iesdp)
//   0x0064  offset to ability headers (dword)
//   0x0068  number of ability headers (word)
// Ability block, dice fields (identical in V1 and V2 — V2 appends at 0x1c+):
//   0x00    type, 0x01 location, 0x14 THAC0 bonus (word), 0x16 dice sides,
//   0x17    damage type, 0x18 dice thrown, 0x1a damage bonus (word)
// Ability stride: V1 = 28, V2.0 = 48 bytes.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { UnsupportedFormatError } from "../binary/errors.js";
import { BinaryReader } from "../binary/reader.js";

export const ITM_V1 = "ITM V1  ";
export const ITM_V2 = "ITM V2.0";

const STRIDES = new Map([
	[ITM_V1, 28],
	[ITM_V2, 48],
]);

/** @typedef {{ type: number, location: number, thac0Bonus: number, diceSides: number, damageType: number, diceThrown: number, damageBonus: number }} ItmAbility */

/** @typedef {{ version: string, longNameStrRef: number, identifiedNameStrRef: number, flags: number, weight: number, price: number, itemType: number, groundIcon: string, abilitiesOffset: number, abilities: ItmAbility[] }} Itm */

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
		flags: reader.readU16(),
		weight: reader.readU16(),
		price: reader.readU32(),
	};
	// 0x18 item level + 0x1a unknown are not consumed by the sim; 0x1c is
	// the item category (ITEMCAT.IDS), the only header stat combat cares about.
	reader.skip(4);
	itm.itemType = reader.readU16();
	// Header bytes 0x1e–0x43 are not consumed by the sim; 0x44 is the
	// Ground Icon resref (itm_v1.txt "Ground icon (BAM)", same in v2.0;
	// ITMImporter.cpp:177 ReadResRef) — the sprite drawn for items lying on
	// a pile (Container.cpp:128 GetBAMSprite(itm->GroundIcon, 0, 0)).
	reader.skip(0x44 - 0x1e);
	itm.groundIcon = reader.readResRef();
	reader.skip(0x64 - 0x4c); // Weight/descriptions/enchantment
	itm.abilitiesOffset = reader.readU32();
	const abilityCount = reader.readU16();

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
	return itm;
}
