// PC inventory model — the container-side laws of core/Inventory.cpp.
//
// An inventory is a flat list of stacks; a stack is a CREItem-shaped entry
// { resref, expired, usages: [count, charge1, charge2], flags } — the exact
// shape RandomTreasure.resolve (Interface.cpp:3407 port) produces for
// ARE-container contents, so a transfer between ground/container and the
// party is just moving the entry object between arrays.
//
// Ported laws:
//  * Inventory::AddItem is a bare push_back — adding never merges stacks
//    (Inventory.cpp:130–135). Stack merging in GemRB only happens through
//    the GUI "drag onto partial stack" path (Inventory.cpp:2155–2167),
//    which our DOM GUI does not offer yet; see deviations below.
//  * A whole-stack move (the GUI's slot drag) removes the entry from one
//    array and appends it to the other; counts ride inside usages[0]
//    (Inventory.cpp:550 SetStackAmount / RemoveItem paths only touch
//    usages[0]).
//  * Gold is a scalar on the actor (cre.gold), separate from item stacks;
//    pickpocketing gold and selling gold both adjust it directly
//    (Game.cpp AdjustGold).
//
// Known deviations (documented in docs/engine/specs/inventory.md):
//  * Slot capacity (40 backpack slots, GetStackableSlot at
//    Inventory.cpp:1615–1633) is not modeled — BG2 never refuses an item
//    add at the engine level on the demo disc content we exercise, and
//    "Inventory Full" (HC 110) already fires from the pickpocket port's
//    separate check.
//  * Encumbrance (CalculateWeight, Inventory.cpp:137–170) needs ITM
//    weights, which live in the host's resource cache, not in the sim.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { IE_CONTAINER_PILE } from "./containers.js";
import { dbg, info, warn } from "./log.js";

/** @typedef {{ resref: string, expired: number, usages: number[], flags: number }} StackEntry */
/** @typedef {{ items: StackEntry[], gold: number }} Inventory */

/**
 * @param {{ gold?: number }} [opts]
 * @returns {Inventory}
 */
export function makeInventory({ gold = 0 } = {}) {
	return { items: [], gold };
}

/**
 * Normalize a loose item request into a CREItem-shaped stack.
 * `count` counts into usages[0] exactly like CreateItemCore callers set
 * Usages[0] (GSUtils.cpp:249 `item.Usages[0] = count`).
 * @param {{ resref: string, count?: number, expired?: number, usages?: number[], flags?: number }} spec
 * @returns {StackEntry}
 */
export function makeStack({ resref, count = 1, expired = 0, usages, flags = 0 }) {
	return {
		resref,
		expired,
		usages: usages ? [...usages] : [count, 0, 0],
		flags,
	};
}

/** Current count of a stack entry (usages[0], the GemRB stack size). */
export function stackCount(entry) {
	return entry.usages?.[0] ?? 1;
}

/** Inventory.cpp:298–313 — compare case-insensitive resrefs and require every CREItem flag bit. */
export function hasInventoryItem(items, resref = "", flags = 0) {
	const key = resref.toUpperCase();
	return (
		items?.some(
			(item) => (!key || item.resref.toUpperCase() === key) && (item.flags & flags) === (flags | 0),
		) ?? false
	);
}

/** Highlightable.cpp:81–132: party members can use a key carried by a companion. */
export function useInventoryKey(actor, party, resref, consume = false) {
	if (!actor || !resref) return false;
	const key = resref.toUpperCase();
	const holders = actor.party ?? (party.includes(actor) ? party : [actor]);
	for (const holder of holders) {
		const items = holder?.inv?.items ?? holder?.items;
		const index = items?.findIndex((item) => (item?.resref ?? item?.resRef)?.toUpperCase() === key);
		if (index === undefined || index < 0) continue;
		if (consume) items.splice(index, 1);
		return true;
	}
	return false;
}

/**
 * Inventory::AddItem (Inventory.cpp:130–135): the entry is appended as a
 * new stack; no merge-by-resref happens here (see header deviations).
 * @param {Inventory} inv
 * @param {StackEntry} entry
 */
export function addItem(inv, entry) {
	if (!entry) return;
	inv.items.push(entry);
	dbg(
		"Inventory",
		"addItem {} x{} (stack count {})",
		entry.resref,
		stackCount(entry),
		inv.items.length,
	);
}

/**
 * Remove `count` items of `resref`, whole stack when count is omitted
 * (the GUI drag moves entire entries). Mutates the inventory; returns the
 * number of items actually removed, 0 when the resref is absent.
 * Search order: first stack of that resref, like RemoveItem's linear scan.
 * @param {Inventory} inv
 * @param {string} resref
 * @param {number} [count]
 */
export function removeItem(inv, resref, count) {
	const i = inv.items.findIndex((e) => e.resref.toUpperCase() === resref.toUpperCase());
	if (i === -1) return 0;
	const entry = inv.items[i];
	const have = stackCount(entry);
	const take = count === undefined ? have : Math.min(count, have);
	if (take <= 0) return 0;
	if (take >= have) {
		inv.items.splice(i, 1);
	} else {
		entry.usages[0] = have - take; // Inventory.cpp:550 count update
	}
	dbg("Inventory", "removeItem {} x{} ({} left)", resref, take, stackCount(entry) || 0);
	return take;
}

/**
 * Whole-stack move container → inventory (the trade dialog's left-click).
 * @param {import("./containers.js").GroundContainer} container
 * @param {Inventory} inv
 * @param {number} index index into container.items
 * @returns {StackEntry | null} the moved stack, or null for a bad index
 */
export function takeFromContainer(container, inv, index) {
	if (index < 0 || index >= container.items.length) return null;
	const [entry] = container.items.splice(index, 1);
	addItem(inv, entry); // the addItem line traces the move
	return entry;
}

/**
 * Whole-stack move inventory → container (the trade dialog's right side).
 * Ground piles get the pile flag untouched; containers keep their order.
 * @param {Inventory} inv
 * @param {import("./containers.js").GroundContainer} container
 * @param {number} index index into inv.items
 * @returns {StackEntry | null} the moved stack, or null for a bad index
 */
export function putIntoContainer(inv, container, index) {
	if (index < 0 || index >= inv.items.length) return null;
	const [entry] = inv.items.splice(index, 1);
	container.items.push(entry);
	dbg(
		"Inventory",
		"putIntoContainer {} x{} (container {})",
		entry.resref,
		stackCount(entry),
		container.id ?? "ground",
	);
	return entry;
}

/**
 * @param {Inventory} inv
 * @param {number} amount
 */
export function addGold(inv, amount) {
	inv.gold += amount;
	info("Inventory", "gold +{} → {}", amount, inv.gold);
}

/**
 * Take gold, refusing to go negative (GemRB AdjustGold clamps party gold
 * at 0; Game.cpp).
 * @param {Inventory} inv
 * @param {number} amount
 * @returns {boolean} whether the full amount was taken
 */
export function takeGold(inv, amount) {
	if (amount > inv.gold) {
		warn("Inventory", "gold take refused: {} > {} available", amount, inv.gold);
		return false;
	}
	inv.gold -= amount;
	info("Inventory", "gold -{} → {}", amount, inv.gold);
	return true;
}

/** @param {import("./containers.js").GroundContainer} container */
export function isGroundPile(container) {
	return container.containerType === IE_CONTAINER_PILE;
}
