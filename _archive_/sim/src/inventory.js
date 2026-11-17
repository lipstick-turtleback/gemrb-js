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

import { DS_CONSOLE, DS_NONAME, FT_ANY, TYPE } from "./constants.js";
import { IE_CONTAINER_PILE } from "./containers.js";
import { displayStringCore } from "./display.js";
import { dbg, info, warn } from "./log.js";
// HC comes from thieving.js, which already imports useInventoryKey from
// this module; the cycle is safe — both sides only touch each other's
// bindings inside function bodies, never during module evaluation.
import { HC } from "./thieving.js";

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
export function addItem(inv, entry, maxStack = 0) {
	if (!entry) return;
	// Inventory::AddItem merges stackable items into an existing stack up to
	// the ITM MaxStackAmount before creating a new one. The sim has no ITM
	// dictionary, so callers that know the cap pass it (maxStack>1); without
	// it the entry is appended whole (legacy behavior).
	let remaining = stackCount(entry);
	if (maxStack > 1 && remaining > 0) {
		for (const e of inv.items) {
			if (e.resref.toUpperCase() !== entry.resref.toUpperCase()) continue;
			const have = stackCount(e);
			if (have >= maxStack) continue;
			const room = maxStack - have;
			const add = Math.min(room, remaining);
			e.usages[0] = have + add;
			remaining -= add;
			if (remaining <= 0) break;
		}
		if (remaining <= 0) {
			dbg("Inventory", "addItem {} merged into existing stack", entry.resref);
			return;
		}
		entry.usages[0] = remaining;
	}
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

// Item flag bits used by the RemoveItem(resref, flags, &item, count) law
// (core/Inventory.h:70–95). UNSTEALABLE/EQUIPPED/MOVABLE already live in
// thieving.js for the pickpocket port; the two below belong to the
// script-action side (TakeItemListPartyNum's setflag, the mask law).
export const IE_INV_ITEM_UNDROPPABLE = 8; // Inventory.h:73 IE_INV_ITEM_UNDROPPABLE
export const IE_INV_ITEM_STACKED = 0x80; // Inventory.h:80 IE_INV_ITEM_STACKED

/**
 * Inventory::RemoveItem(const char*, ieDword flags, CREItem **item, ieDword count)
 * (Inventory.cpp:557–581): the resref-scanning removal the script actions
 * use (unlike `removeItem` above, the GUI's by-index/count path).
 * Reverse scan (HIGH slot → LOW, :562); `mask = flags ^ UNDROPPABLE` —
 * GemRB additionally XORs NO_DROP_CAN_MOVE when the game feature says
 * undroppable items may move (bg2/gemrb.ini:135 `NoDropCanMove=0`), so for
 * BG2 the XOR of bit 8 stands (documented: no feature-flag model yet).
 * Selection (:569–572): with flags set, a stack whose masked flags match
 * `flags` *exactly* is skipped; with flags clear, any masked-flagged stack
 * is skipped (flags=0 therefore refuses only UNDROPPABLE); empty resref
 * matches any stack. Removal goes through the split law of
 * RemoveItem(slot, count) (:530–553): a whole stack leaves unless the
 * stack is STACKED and `0 < count < usages[0]`, in which case the source
 * keeps `usages[0] - count` and the returned copy carries `count`.
 * @param {StackEntry[]} items the inventory's item array (mutated)
 * @param {string} resref "" matches any stack
 * @param {number} [flags] required-flag filter (TakeItemList* pass 0)
 * @param {number} [count] 0 = whole stack
 * @returns {StackEntry | null} the removed entry, or null when nothing matched
 */
export function removeItemByResref(items, resref = "", flags = 0, count = 0) {
	const key = (resref || "").toUpperCase();
	const mask = flags ^ IE_INV_ITEM_UNDROPPABLE;
	let i = items.length;
	while (i--) {
		const item = items[i];
		if (flags && (mask & item.flags) === flags) continue; // :569 exact-flag match → skip
		if (!flags && mask & item.flags) continue; // :571 flags=0: only masked (UNDROPPABLE) refused
		if (key && item.resref.toUpperCase() !== key) continue; // :572 empty resref matches any
		// RemoveItem(slot, count) law :530–553.
		if (!count || !(item.flags & IE_INV_ITEM_STACKED) || count >= stackCount(item)) {
			return items.splice(i, 1)[0];
		}
		const copy = { ...item, usages: [...item.usages] };
		item.usages[0] -= count; // :547–548 source shrinks
		copy.usages[0] = count; // :550 the returned split copy
		return copy;
	}
	return null;
}

/**
 * Inventory::DestroyItem (core/Inventory.cpp:479–527) ported to the flat
 * stack list. No slots exist here, so the SLOT_FIST skip (:486) is moot.
 * The flag filter is the **exact** `(flags & item.Flags) === flags` match
 * (:495 — with flags = 0 everything passes, unlike the removeItemByResref
 * refusal rules, which model DropItem); `resref` "" matches any stack
 * (:498). Stacked entries count their Usages[0] and honour the `count`
 * cap with a partial shrink — the RemoveItem(slot, removed) limb
 * (:506–510); plain entries count 1. Scan order is the reverse slot walk
 * (:485). `count` 0 means unlimited (the ~0 callers pass a huge cap).
 * @param {StackEntry[]} items the inventory's item array (mutated)
 * @param {string} [resref] "" matches any stack
 * @param {number} [flags] required-exact-flag filter, 0 = any
 * @param {number} [count] unit cap, 0 = unlimited
 * @returns {number} destroyed units
 */
export function destroyItem(items, resref = "", flags = 0, count = 0) {
	let destructed = 0;
	const key = (resref || "").toUpperCase();
	let i = items.length;
	while (i--) {
		const item = items[i];
		if ((flags & item.flags) !== flags) continue; // :495 exact-flag match → skip
		if (key && item.resref.toUpperCase() !== key) continue; // :498 "" matches any
		let removed;
		if (item.flags & IE_INV_ITEM_STACKED) {
			removed = stackCount(item); // :506
			if (count && destructed + removed > count) {
				removed = count - destructed; // :508–509 cap the last stack
				item.usages[0] -= removed; // :510 RemoveItem(slot, removed)
			} else {
				items.splice(i, 1); // KillSlot
			}
		} else {
			removed = 1;
			items.splice(i, 1); // KillSlot
		}
		destructed += removed;
		if (count && destructed >= count) break; // :520–521
	}
	return destructed;
}

/**
 * GameScript::MoveItemCore's return enum (core/GameScript/GSUtils.h:55–60):
 * Invalid=-2, Full=-1, NoItem=0, GotItem=1.
 */
export const MIC = Object.freeze({
	Invalid: -2,
	Full: -1,
	NoItem: 0,
	GotItem: 1,
});

/**
 * GameScript::MoveItemCore (GSUtils.cpp:646–730) — the script-side item
 * transfer behind the TakeItemList* family.
 *
 * Law, verbatim: sender ST_ACTOR → its inventory, lostitem = InParty;
 * ST_CONTAINER → its inventory; any other sender type → Invalid (:651–660).
 * The stack leaves via removeItemByResref with `flags` as the filter and
 * `count` (:664–668); when nothing matched, GemRB calls GetItemContainer
 * (GSUtils.cpp:411–432, the bag-as-store lookup) — **deviation**: unported,
 * no store subsystem and no ITM item-type dictionary on the sim path, so
 * `!item` returns NoItem directly. The stack then carries
 * `item.Flags |= setflag` (:670). The target (:671–684): ST_ACTOR → its
 * inventory, gotitem = InParty (EA_FAMILIAR→FindPC(1) reroute skipped —
 * no familiar model); ST_CONTAINER → its inventory; anything else → the
 * entry is destroyed and the call **still returns GotItem** — upstream's
 * own comment: "actually it was lost, not gained" (:676–684, :699–703);
 * the quirk is kept verbatim. LostItem (HC 21) prints when a party member
 * loses and nobody in party gains; GotItem (HC 20) when someone in party
 * gains without a party loss (DisplayMsgCentered FT_ANY/XPCHANGE,
 * :693–697/:726–729). AddSlotItem(SLOT_ONLYINVENTORY) never fails on us —
 * **deviation**: slot capacity unported (header note), so MIC::Full and its
 * ground-drop-at-feet + InventoryFull/InventoryFullItemDrop branch
 * (:705–724) are unreachable; entries are appended with the addItem law.
 * @param {object} world game/world object (party[] for the InParty tests,
 *   thieving.strings for the HC→strref resolver; messages through
 *   displayStringCore)
 * @param {object} source ST_ACTOR (has `inv`) or ST_CONTAINER (has `items`)
 * @param {object} target ST_ACTOR (has `inv`) or ST_CONTAINER (has `items`)
 * @param {string} resref item to move, "" matches any stack
 * @param {{ flags?: number, setflag?: number, count?: number }} [opts]
 *   flags = removal filter (0 = only UNDROPPABLE refused), setflag = bits
 *   ORed onto the moved stack (IE_INV_ITEM_UNSTEALABLE for the Take*List*),
 *   count = 0 whole stack / partial split for STACKED stacks
 * @returns {number} one of MIC
 */
export function moveItemCore(
	world,
	source,
	target,
	resref,
	{ flags = 0, setflag = 0, count = 0 } = {},
) {
	if (!target) return MIC.Invalid; // :648–651
	let lostItem = false;
	let items = null;
	if (source?.type === TYPE.ACTOR) {
		items = source.inv?.items;
		lostItem = inParty(source, world); // :655–657
	} else if (source?.type === TYPE.CONTAINER) {
		items = source.items; // :658–659
	} else {
		return MIC.Invalid; // :660
	}
	const entry = removeItemByResref(items ?? [], resref, flags, count); // :664
	if (!entry) return MIC.NoItem; // :665–668 (GetItemContainer deviation, header)
	entry.flags |= setflag; // :670
	let gotItem = false;
	let dest = null;
	if (target.type === TYPE.ACTOR) {
		// :676–679 — GemRB's Actor always owns an inventory; attach the
		// missing one so the moved entry is not written into a throwaway.
		if (!target.inv) target.inv = makeInventory();
		dest = target.inv.items;
		gotItem = inParty(target, world); // :678–679 (EA_FAMILIAR reroute skipped — no familiar model)
	} else if (target.type === TYPE.CONTAINER) {
		dest = target.items; // :680–681
	}
	if (lostItem && !gotItem) {
		// :685–690 DisplayMsgCentered(HCStrings::LostItem, FT_ANY, XPCHANGE)
		displayHC(world, null, HC.LostItem, DS_CONSOLE | DS_NONAME);
	}
	if (!dest) {
		// :699–703 the lost-not-gained quirk: item destroyed, GotItem returned.
		info("Inventory", "MoveItemCore: {} lost (invalid target {})", entry.resref, target.type);
		return MIC.GotItem;
	}
	addItem({ items: dest }, entry); // :705 AddSlotItem(SLOT_ONLYINVENTORY) — never fails (deviation)
	if (gotItem && !lostItem) {
		// :726–729 DisplayMsgCentered(HCStrings::GotItem, FT_ANY, XPCHANGE)
		displayHC(world, null, HC.GotItem, DS_CONSOLE | DS_NONAME);
	}
	return MIC.GotItem;
}

/** The InParty test MoveItemCore uses (:657/:679): a party member. */
function inParty(actor, world) {
	return world?.party?.some((p) => p === actor) ?? false;
}

/** HCStrings index → strref through the strings.2da resolver, then print
 * (the same seam as the ToggleDoor HC display, script-actions.js). The
 * DisplayMsgCentered callers of these two are feedback-gated on FT_ANY
 * (DisplayMessage.cpp:391 `HasFeedback(type)`); the gold message from
 * Game::AddGold is not (it goes via DisplayConstantStringValue). */
function displayHC(world, owner, hc, flags) {
	if (((world?.feedbackLevel ?? FT_ANY) & FT_ANY) === 0) return;
	const strings = world?.thieving?.strings ?? ((id) => id);
	displayStringCore(world, owner, { strref: strings(hc), text: null, flags });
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
