// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUISTORE.py — BG2 shopping, stealing and inventory-opened containers.

import { ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction, INVALID_VALUE } from "../core/GUI/Control.js";
import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
} from "../core/GUI/TextSystem/Font.js";
import { ModalShadow } from "../core/GUI/Window.js";
import { BitOp } from "../core/globals.js";
import { IE_INV_ITEM } from "../core/Inventory.js";
import { LogLevel } from "../core/Logging/Logger.js";
import { log as Log } from "../core/Logging/Logging.js";
import { StoreActionFlags as F, StoreType } from "../core/Store.js";
import { DS } from "../includes/defsounds.js";
import { IE } from "../includes/ie_stats.js";
import { setItemIcon, setSprites, setViewTooltip } from "../plugins/GUIScript/GUIScript.js";
import { addScrollbarProxy } from "./CommonWindow.js";
import { createButtonLabel, setEncumbranceLabels } from "./InventoryCommon.js";

/** SetupScrollBar's SetVarAssoc (GUISTORE.py:104–105): the bar value is the
 * top-index GUI variable, seeded to 0 while the GUI dictionary is unbound. */
function setupScrollBar(bar, count) {
	bar.setValueRange(0, Math.max(0, count));
	if (bar.value === INVALID_VALUE) bar.setValue(0);
}

function press(win, id, text, action) {
	const button = win.getControl(id);
	button.setText(text);
	button.setAction(ControlAction.Click, action);
	return button;
}

/** InfoWindow (GUISTORE.py:1521–1582), the BG2/BG2:EE controls. */
function infoWindow(svc, entry, item) {
	const win = svc.loadWindow(12);
	const identified = Boolean(entry.Flags & IE_INV_ITEM.IDENTIFIED);
	win.getControl(0x10000000).setText(svc.getString(item.getItemName(identified)));
	win.getControl(0x10000007).setText("");
	win.getControl(5).setText(svc.getString(item.getItemDesc(identified)));
	for (const [id, icon] of [
		[2, 0],
		[7, 2],
	]) {
		const button = win.getControl(id);
		button.setFlags(
			ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE | ButtonFlags.CENTER_PICTURES,
			BitOp.OR,
		);
		button.setState(ButtonState.LOCKED);
		setItemIcon(svc.gs, button, entry.ItemResRef, icon);
	}
	win.getControl(9)?.setVisible(false);
	const done = press(win, 4, svc.getString(11973), () => win.close());
	win.displayModal(ModalShadow.Gray);
	win.setFocused(done);
}

/** OpenItemAmountWindow (GUISTORE.py:1300–1385). */
function openItemAmountWindow(svc, entry, amount, select) {
	const win = svc.loadWindow(16);
	const icon = win.getControl(0);
	icon.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
	setItemIcon(svc.gs, icon, entry.ItemResRef);
	const edit = win.getControl(6);
	edit.numeric = true;
	edit.setText(String(amount));
	const max = entry.InfiniteSupply === -1 ? 999 : entry.AmountInStock;
	const constrain = (value) => Math.max(0, Math.min(max, value));
	const read = () => Number.parseInt(edit.queryText(), 10) || 0;
	for (const [id, step] of [
		[3, 1],
		[4, -1],
	]) {
		win.getControl(id).setAction(ControlAction.Click, () => {
			edit.setText(String(constrain(read() + step)));
		});
	}
	const confirm = () => {
		select(constrain(read()));
		win.close();
	};
	edit.setAction(ControlAction.CustomAction, confirm);
	press(win, 2, svc.getString(11973), confirm);
	press(win, 1, svc.getString(13727), () => win.close());
	win.displayModal(ModalShadow.Gray);
	win.setFocused(edit);
}

/** OpenStoreWindow (GUISTORE.py:215–264) and GetStore (GUIScript.cpp:7044–7055,7144–7163).
 * The host hands the existing services to its interim panel until their CHU scripts are ported.
 */
function bindStoreFooter(footer, svc, close, active = "buy") {
	const { store } = svc.session;
	press(footer, 0, svc.getString(11973), close);
	const icon = footer.getControl(5);
	const storeIcon = [
		"STORSTOR",
		"STORTVRN",
		"STORINN",
		"STORTMPL",
		"STORBAG",
		"STORBAG",
		"STORSTOR",
	][store.Type];
	setSprites(svc.gs, icon, storeIcon, 0, 0, 0, 0, 0);
	icon.setState(ButtonState.LOCKED);

	const services = [[0, 14288, "buy"]];
	if (!store.isBag()) {
		for (const [flag, cycle, tip, tab] of [
			[F.ID, 1, 14292, "identify"],
			[F.Steal, 2, 14291, "steal"],
			[F.Donate, 4, 15013, null],
			[F.Cure, 3, 12138, "cures"],
			[F.Drink, 5, 14289, "drinks"],
			[F.Rent, 6, 14287, "rooms"],
		]) {
			if (store.Flags & flag) services.push([cycle, tip, tab]);
		}
	}
	for (let i = 0; i < 4; i++) {
		const button = footer.getControl(i + 1);
		const service = services[i];
		if (!service) {
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			button.setState(ButtonState.DISABLED);
			continue;
		}
		const [cycle, tip, tab] = service;
		setSprites(svc.gs, button, "GUISTBBC", cycle, 0, 1, 2, 0);
		// GUISTORE.py:71 storetips are StrRefs; the binding resolves them via GetString.
		setViewTooltip(svc.gs, button, tip);
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		button.setState(
			tab === active ? ButtonState.SELECTED : tab ? ButtonState.UNPRESSED : ButtonState.DISABLED,
		);
		if (tab) {
			button.setAction(ControlAction.Click, () => {
				if (tab === active) button.setState(ButtonState.SELECTED);
				else svc.openService(tab);
			});
		}
	}
}

/** ErrorWindow (GUISTORE.py:1996–2010). */
function showStoreError(svc, message) {
	const dialog = svc.loadWindow(10);
	dialog.getControl(3).setText(message);
	const done = press(dialog, 0, svc.getString(11973), () => dialog.close());
	dialog.displayModal(ModalShadow.Gray);
	dialog.setFocused(done);
}

/** Init/Update/RedrawStoreStealWindow (GUISTORE.py:537–630,1603–1641). */
export function bindStoreStealWindow(win, footer, svc) {
	const { session, getString } = svc;
	const { store } = session;
	const rows = svc.isEE ? 6 : 4;
	const offset = Number(svc.isEE);
	const bars = [win.getControl(9 + offset), win.getControl(10 + offset)];
	const backpack = win.getControl(37);
	const number = svc.getFont("NUMBER");
	let selected = null;
	let slots;
	let hasRoom;
	bindStoreFooter(footer, svc, () => win.close(), "steal");
	createButtonLabel(backpack, 0x10000043, number, "", IE_FONT_ALIGN_TOP);
	createButtonLabel(backpack, 0x10000044, number, "", IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_BOTTOM);

	const steal = press(win, 1, getString(14179), () => {
		const result = session.steal(svc.getPC(), store.items.indexOf(selected));
		if (result.closed) {
			win.close();
			return;
		}
		if (result.ok) svc.playDefaultSound?.(DS.DS_STOLEN);
		else
			showStoreError(
				svc,
				result.reason === "space" ? getString(61794) : "The item could not be stolen.",
			);
		refresh();
	});

	function redraw() {
		const pc = svc.getPC();
		win.getControl(0x10000002).setText(getString(store.StoreName));
		win.getControl(0x10000027).setText(pc.getName());
		win.getControl(0x10000023).setText(String(session.game.partyGold));
		steal.setState(selected && hasRoom ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		for (const side of [0, 1]) {
			for (let i = 0; i < rows; i++) {
				const button = win.getControl((side ? 11 + offset : 4) + i);
				const label = win.getControl((side ? 0x10000019 : 0x1000000f) + i);
				const entry = (side ? slots : store.items)[bars[side].value + i];
				const item = setItemIcon(svc.gs, button, entry?.ItemResRef);
				const name = item
					? getString(item.getItemName(Boolean(entry.Flags & IE_INV_ITEM.IDENTIFIED)))
					: "";
				const eligible =
					!side && item && session.canSteal(entry) && pc.getBase(IE.IE_PICKPOCKET) > 0;
				button.setState(
					!item
						? ButtonState.DISABLED
						: entry === selected && !side
							? ButtonState.SELECTED
							: eligible
								? ButtonState.UNPRESSED
								: ButtonState.LOCKED,
				);
				button.setText(item?.MaxStackAmount > 1 ? String(entry.Usages[0]) : "");
				button.setTooltip(name);
				label.setVisible(Boolean(item));
				if (item) svc.gs.setToken("ITEMNAME", name);
				label.setText(item ? getString(28337) : "");
				button.setAction(ControlAction.RightClick, item && (() => infoWindow(svc, entry, item)));
				button.setAction(
					ControlAction.Click,
					eligible
						? () => {
								selected = selected === entry ? null : entry;
								redraw();
							}
						: null,
				);
			}
		}
	}

	function refresh() {
		const pc = svc.getPC();
		const backpackSlots = svc.getBackpack().map((index) => pc.inventory.getSlotItem(index));
		slots = backpackSlots.filter(Boolean); // GetSlots(SLOT_INVENTORY) defaults to occupied slots.
		hasRoom = slots.length < backpackSlots.length;
		if (!store.items.includes(selected)) selected = null;
		setupScrollBar(bars[0], store.items.length - rows);
		setupScrollBar(bars[1], slots.length - rows);
		backpack.setState(hasRoom ? ButtonState.LOCKED : ButtonState.PRESSED);
		setEncumbranceLabels(win, 0x10000043, 0x10000044, pc, svc.getFont);
		redraw();
	}

	for (const side of [0, 1]) {
		for (let i = 0; i < rows; i++) {
			const button = win.getControl((side ? 11 + offset : 4) + i);
			button.font = number;
			button.setFlags(
				ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.PICTURE,
				BitOp.OR,
			);
		}
		// GUISTORE.py:621–640 — SetupScrollBar(…, SWLBTN0/SWRBTN0) spans the wheel
		// over the column (CommonWindow.py:19–30).
		addScrollbarProxy(win, bars[side], win.getControl(side ? 11 + offset : 4));
	}
	refresh();
	for (const bar of bars) bar.setAction(ControlAction.ValueChange, redraw);
	return {
		selectPC() {
			selected = null;
			for (const bar of bars) bar.setValue(0);
			refresh();
		},
	};
}

/** InitStoreShoppingWindow/UpdateStoreShoppingWindow (GUISTORE.py:282–472,1182–1297). */
export function bindStoreShoppingWindow(win, footer, svc) {
	const { session, getString } = svc;
	const bag = session.store.isBag();
	const rows = svc.isEE ? 6 : 4;
	const selected = [new Map(), new Map()];
	const lists = [[], []];
	const bars = [win.getControl(11), win.getControl(12)];
	const actions = [win.getControl(2), win.getControl(3)];
	const prices = [win.getControl(0x1000002b), win.getControl(0x1000002c)];
	const backpack = win.getControl(44);
	const number = svc.getFont("NUMBER");

	bindStoreFooter(footer, svc, () => win.close());
	createButtonLabel(backpack, 0x10000043, number, "", IE_FONT_ALIGN_TOP);
	createButtonLabel(backpack, 0x10000044, number, "", IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_BOTTOM);
	win.getControl(50).setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
	win.getControl(50).setState(ButtonState.LOCKED);
	if (bag) {
		win.getControl(0x0fffffff).setText(getString(51881));
		win.getControl(0x1000002f).setText("");
		win.getControl(0x10000030).setText("");
	}
	actions[0].setText(getString(bag ? 51882 : 13703));
	actions[1].setText(getString(bag ? 51883 : 13704));

	const getSelection = (side) => lists[side].filter(({ entry }) => selected[side].has(entry));
	const total = (side) =>
		getSelection(side).reduce((sum, row) => sum + row.price * selected[side].get(row.entry), 0);
	const stockAvailable = (entry) =>
		(bag || Boolean(session.store.Flags & F.Sell)) && !(entry.Flags & IE_INV_ITEM.UNDROPPABLE);
	const refusalMessage = {
		space: getString(61794) || "There is no room in the backpack.",
		"bag-full": "The container is full.",
		unsellable: bag
			? "That item cannot be put into this container."
			: "The store will not buy that item.",
	};
	function showError(reason) {
		Log(
			LogLevel.WARNING,
			"GUIScript",
			"GUISTORE {}: transaction refused ({})",
			session.store.Name,
			reason,
		);
		showStoreError(
			svc,
			reason === "gold"
				? getString(11047)
				: (refusalMessage[reason] ?? "The transaction could not be completed."),
		);
	}

	function transact(side) {
		const pc = svc.getPC();
		const chosen = getSelection(side);
		if (!bag && side === 0 && total(0) > session.game.partyGold) {
			showError("gold");
			return;
		}
		let failure;
		if (side === 0) {
			// ToBackpackPressed/BuyPressed fill from the bottom, since removals shift stock.
			for (const { entry, index } of chosen.toReversed()) {
				const result = session.buy(pc, index, selected[0].get(entry));
				if (!result.ok) failure ??= result.reason;
			}
		} else {
			const result = session.sellSelected(
				pc,
				chosen.map(({ index }) => index),
			);
			if (!result.ok) failure = result.reason;
		}
		selected[side].clear();
		refresh();
		if (failure) showError(failure);
	}

	/** SetupItems (GUISTORE.py:1643–1734), item art, names, selection and prices. */
	function redraw() {
		win.getControl(0x10000003).setText(getString(session.store.StoreName));
		win.getControl(0x1000002e).setText(svc.getPC().getName());
		win.getControl(0x1000002a).setText(String(session.game.partyGold));
		for (const side of [0, 1]) {
			actions[side].setState(selected[side].size ? ButtonState.UNPRESSED : ButtonState.DISABLED);
			prices[side].setText(bag ? "" : String(total(side)));
			for (let i = 0; i < rows; i++) {
				const button = win.getControl((side ? 13 : 5) + i);
				const label = win.getControl((side ? 0x1000001e : 0x10000012) + i);
				const row = lists[side][bars[side].value + i];
				const item = setItemIcon(svc.gs, button, row?.entry.ItemResRef);
				const entry = item && row.entry;
				label.setVisible(Boolean(entry));
				button.setText(entry && item.MaxStackAmount > 1 ? String(entry.Usages[0]) : "");
				button.setState(
					!entry
						? ButtonState.DISABLED
						: selected[side].has(entry)
							? ButtonState.SELECTED
							: row.allowed
								? ButtonState.UNPRESSED
								: ButtonState.LOCKED,
				);
				if (!entry) continue;
				const name = getString(item.getItemName(Boolean(entry.Flags & IE_INV_ITEM.IDENTIFIED)));
				svc.gs.setToken("ITEMNAME", name);
				svc.gs.setToken("ITEMCOST", row.price);
				const count = !side && entry.InfiniteSupply !== -1 ? ` (${entry.AmountInStock})` : "";
				label.setText(getString(bag ? 28337 : 10162) + count);
				button.setTooltip(name);
				button.setAction(ControlAction.Click, () => {
					if (row.allowed) {
						if (!selected[side].delete(entry)) selected[side].set(entry, 1);
					}
					redraw();
				});
				button.setAction(ControlAction.RightClick, () => infoWindow(svc, entry, item));
				if (!side && row.allowed) {
					button.setAction(ControlAction.DoubleClick, () => {
						openItemAmountWindow(svc, entry, selected[0].get(entry) ?? 1, (amount) => {
							if (amount) selected[0].set(entry, amount);
							else selected[0].delete(entry);
							redraw();
						});
					});
				} else {
					button.setAction(ControlAction.DoubleClick, null);
				}
			}
		}
	}

	function refresh() {
		const pc = svc.getPC();
		const slots = svc.getBackpack().map((index) => [index, pc.inventory.getSlotItem(index)]);
		lists[0] = session.store.items.map((entry, index) => ({
			entry,
			index,
			allowed: stockAvailable(entry),
			price: session.purchasePrice(entry),
		}));
		lists[1] = slots
			.filter(([, entry]) => entry)
			.map(([index, entry]) => ({
				entry,
				index,
				allowed:
					session.store.Type !== StoreType.Temple &&
					Boolean(session.actionsFor(pc, entry) & F.Sell),
				price: session.salePrice(entry),
			}));
		for (const side of [0, 1]) {
			for (const entry of selected[side].keys()) {
				if (!lists[side].some((row) => row.allowed && row.entry === entry))
					selected[side].delete(entry);
			}
			setupScrollBar(bars[side], lists[side].length - rows);
		}
		backpack.setState(slots.every(([, entry]) => entry) ? ButtonState.PRESSED : ButtonState.LOCKED);
		setEncumbranceLabels(win, 0x10000043, 0x10000044, pc, svc.getFont);
		redraw();
	}

	for (const side of [0, 1]) {
		bars[side].setAction(ControlAction.ValueChange, redraw);
		actions[side].setAction(ControlAction.Click, () => transact(side));
		for (let i = 0; i < rows; i++) {
			const button = win.getControl((side ? 13 : 5) + i);
			button.font = number;
			button.setFlags(
				ButtonFlags.ALIGN_RIGHT |
					ButtonFlags.ALIGN_BOTTOM |
					ButtonFlags.PICTURE |
					ButtonFlags.CHECKBOX,
				BitOp.OR,
			);
			if (side) setSprites(svc.gs, button, "GUIBTBUT", 0, 0, 1, 2, 5);
		}
		// GUISTORE.py:446–455 — SetupScrollBar(…, LBTN0/RBTN0) spans the wheel over
		// the column (CommonWindow.py:19–30).
		addScrollbarProxy(win, bars[side], win.getControl(side ? 13 : 5));
	}
	refresh();
	return {
		selectPC() {
			for (const side of [0, 1]) {
				selected[side].clear();
				bars[side].setValue(0);
			}
			refresh();
		},
	};
}
