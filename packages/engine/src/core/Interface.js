// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Interface.cpp core/Interface.h
// Purpose: Interface implementation for core engine behavior.
// Readiness: 35% (partial) / 36% (partial)
// Priority: wave 5; target packages/engine/src/core/GameData.js
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { strtounsigned } from "./globals.js";
import { Inventory, SLOT, SLOT_EFFECT } from "./Inventory.js";
import { RESREF_SIZE } from "./ie_types.js";

/** SlotType and the slottype.2da half of InitSlotTypes (Interface.h:80–88, Interface.cpp:2730–2800). */
export class SlotTable {
	constructor(table, hasFeature) {
		this.slots = Array.from({ length: table.getRowCount() }, () => ({
			slot: 0,
			type: 0,
			id: 0,
			resref: "",
			tip: 0,
			effects: SLOT_EFFECT.ALIAS,
			flags: 0,
		}));
		Inventory.init(hasFeature);
		for (let row = 0; row < this.slots.length; row++) {
			const idx = strtounsigned(table.getRowName(row)).val;
			if (idx >= this.slots.length) continue;
			this.slots[row].slot = idx;
			const alias = this.slots[idx].effects !== SLOT_EFFECT.ALIAS;
			const slot = this.slots[alias ? row : idx];
			slot.type = table.queryFieldUnsigned(row, 0);
			slot.id = table.queryFieldUnsigned(row, 1);
			slot.resref = table.queryField(row, 2).slice(0, RESREF_SIZE);
			slot.tip = table.queryFieldUnsigned(row, 3);
			slot.flags = table.queryFieldUnsigned(row, 5);
			if (alias) continue;

			slot.effects = table.queryFieldUnsigned(row, 4);
			if (slot.type & SLOT.ITEM) {
				if (slot.type & SLOT.INVENTORY) Inventory.setInventorySlot(idx);
				else Inventory.setQuickSlot(idx);
			}
			switch (slot.effects) {
				case SLOT_EFFECT.FIST:
					Inventory.setFistSlot(idx);
					break;
				case SLOT_EFFECT.MAGIC:
					Inventory.setMagicSlot(idx);
					break;
				case SLOT_EFFECT.MELEE:
					Inventory.setWeaponSlot(idx);
					break;
				case SLOT_EFFECT.MISSILE:
					Inventory.setRangedSlot(idx);
					break;
				case SLOT_EFFECT.LEFT:
					Inventory.setShieldSlot(idx);
					break;
				case SLOT_EFFECT.HEAD:
					Inventory.setHeadSlot(idx);
					break;
				case SLOT_EFFECT.ITEM:
					Inventory.setArmorSlot(idx);
					break;
			}
		}
	}

	/** FindSlot (Interface.cpp:2803–2811) uses the first matching file row. */
	findSlot(index) {
		const slot = index >>> 0;
		const row = this.slots.findIndex((entry) => entry.slot === slot);
		return Math.max(0, row);
	}

	// QuerySlot accessors (Interface.cpp:2813–2868) address the indexed entry.
	querySlot(index) {
		return this.slots[index >>> 0]?.slot ?? 0;
	}
	querySlotType(index) {
		return this.slots[index >>> 0]?.type ?? 0;
	}
	querySlotID(index) {
		return this.slots[index >>> 0]?.id ?? 0;
	}
	querySlotTip(index) {
		return this.slots[index >>> 0]?.tip ?? 0;
	}
	querySlotEffects(index) {
		return this.slots[index >>> 0]?.effects ?? 0;
	}
	querySlotFlags(index) {
		return this.slots[index >>> 0]?.flags ?? 0;
	}
	querySlotResRef(index) {
		return this.slots[index >>> 0]?.resref ?? "";
	}
}
