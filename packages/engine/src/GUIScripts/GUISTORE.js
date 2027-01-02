// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUISTORE.py — BG2 shopping, stealing and inventory-opened containers.

import { AnimationFlags } from "@gemrb-js/formats/core/Animation.js";
import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { IE } from "@gemrb-js/formats/includes/ie_stats.js";
import { Button, ButtonFlags, ButtonState } from "../core/GUI/Button.js";
import { ControlAction } from "../core/GUI/Control.js";
import {
	getGuiDictionary,
	getScriptingView,
	viewAddAlias,
} from "../core/GUI/GUIScriptInterface.js";
import { TextAreaFlags } from "../core/GUI/TextArea.js";
import { TextEdit, TextEditFlags } from "../core/GUI/TextEdit.js";
import { ViewFlags } from "../core/GUI/View.js";
import { ModalShadow, WindowAction, WindowFlags, WindowPosition } from "../core/GUI/Window.js";
import { IE_INV_ITEM, SLOT } from "../core/Inventory.js";
import { StoreActionFlags as F, StoreType } from "../core/Store.js";
import { ITEM_BAG, ITEM_PC, ITEM_STORE } from "../core/StoreSession.js";
import { corrects, hasBG2Pages, textRef } from "../games/index.js";
import { DS } from "../includes/defsounds.js";
import {
	closeRighthandStore as bindingsCloseRighthandStore,
	getRighthandStore as bindingsGetRighthandStore,
	loadRighthandStore as bindingsLoadRighthandStore,
	controlSetColor,
	gameGetPartyGold,
	gameSetPartyGold,
	getItemDict,
	PY_BINDINGS,
	setAnimation,
	setItemIcon,
	setSpellIcon,
	setSprites,
	setViewTooltip,
} from "../plugins/GUIScript/GUIScript.js";
import { centerDrawing, nameItem, placePage, titleCase } from "./ChuMeasures.js";
import { addScrollbarProxy } from "./CommonWindow.js";
import { showDescription } from "./Descriptions.js";
import { isAnyEE, isBG1, isBG2OrEE, isIWD1, isIWD2, isPST, SV_HEIGHT } from "./GameCheck.js";
import { deleteControl } from "./GUIClasses.js";
import { asksToConfirm, getPlayerName } from "./GUICommon.js";
import {
	closeTopWindow,
	createTopWinLoader,
	iwd2PagesAtTop,
	openWindowOnce,
	setSelectionChangeHandler,
} from "./GUICommonWindows.js";
// GUISTORE.py:135–138 imports GUIINV inside CloseStoreWindow to dodge a cycle; GUIINV does not
// import this module, so the port can hoist it.
import { openInventoryWindow } from "./GUIINV.js";
import { createButtonLabel, ITM_ACTIONS, setEncumbranceLabels } from "./InventoryCommon.js";
import { insetParchment } from "./StatDetails.js";

/**
 * A list row's name label. Port deviation (rule 25; STOREROW-1): the Enhanced Editions and IWD2 author
 * these labels level with the row's icon but with the text at the top (alignment 16), so a
 * one-line name sat above the middle of its picture. The text is centred on the row.
 */
export function rowName(svc, win, id) {
	const label = win.getControl(id);
	if (label && (isAnyEE(svc) || corrects(svc, "STOREROW-1")))
		label.setAlignment(IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_MIDDLE);
	return label;
}

/** GUICommonWindows.getView (GUICommonWindows.js:64–66) — alias lookup first,
 * then the host svc seam. */
function view(name, svc) {
	return getScriptingView(name, 0) ?? svc?.getView?.(name, 0) ?? null;
}

/**
 * SetupScrollBar (GUISTORE.py:104–109): `SetVarAssoc(VarName, GetVar(VarName) or 0,
 * 0, max(0, Count))`. The dictionary binding is the law, not a convenience — the
 * caller's redraw reads the top index back through the variable, and CloseBag
 * resets it to 0, so an unbound bar left every identify/heal/rumour/steal column
 * stuck on its first row (`r1710` bug: `bar.value` moved, the variable did not).
 */
/** GUIScript.cpp:100 — the one right-hand store: a bag opened from the shop pane is
 * shopped as a second store. r1708: it lived as a local inside the shopping pane, so
 * GetPC's shopper reset and CloseStoreWindow (GUISTORE.py:117–121, 1003) could not close
 * it. Round 38 (STORE17-F10) went one step further: the script kept its *own* copy of the
 * static, so the bindings (`GemRB.GetStoreItem(…, STORE_BAG)`, `ChangeStoreItem`) and the
 * pane could disagree about whether a bag was open. The binding module owns the one
 * variable now — these three are the script-facing names for it, no local state. */
export const loadRighthandStore = (svc, storeRef) =>
	bindingsLoadRighthandStore({ gameData: svc.gameData }, storeRef);

/** GemRB_CloseRighthandStore (GUIScript.cpp:6723–6728): save it to the cache and unload. */
export const closeRighthandStore = (svc) => bindingsCloseRighthandStore({ gameData: svc.gameData });

/** The open right-hand store, or null (`GemRB.GetStore(STORE_BAG)`, GUISTORE.py:441). */
export const getRighthandStore = bindingsGetRighthandStore;

/**
 * GetPC (GUISTORE.py:991–1009) — the store's indices and the open bag belong to the
 * **shopper**, so a change of the selected PC resets the four row indices, closes the
 * right-hand bag store and drops the marked rows. The port had no PC-change law at all,
 * so switching the party leader inside a store kept the previous shopper's scroll
 * positions and bag (r1702 H3). Returns the active PC and whether it changed.
 */
let previousPC = null;
/** GetSlots answers slot-TABLE ROWS (GUIScript.cpp:9048 pushes the loop index), while
 * Inventory.getSlotItem takes the slot ID. `core->QuerySlot(i)` (Interface.cpp:2818–2824) is
 * the row→id translation `GemRB.GetSlotItem` itself performs (:8851) — the store does it at the
 * boundary so every index it stores is already an id.
 * @param {object} svc the facade
 * @param {number[]} rows slot-table rows
 * @returns {number[]} slot ids
 */
function slotIds(svc, rows) {
	return rows.map((row) => svc.game?.slotTable?.querySlot?.(row) ?? row);
}

function storePC(svc) {
	// GUISTORE.py:994/1006 — GemRB.GameGetSelectedPCSingle().
	const pc = svc.GameGetSelectedPCSingle?.() ?? null;
	if (!previousPC) {
		previousPC = pc;
		return { pc, changed: false };
	}
	if (previousPC === pc) return { pc, changed: false };
	previousPC = pc;
	// :999–1004 — the four indices, then UnselectBag / CloseRighthandStore / UnselectNoRedraw.
	for (const name of ["RightIndex", "RightTopIndex", "Index", "TopIndex"]) svc.setVar?.(name, 0);
	closeRighthandStore(svc); // GemRB.CloseRighthandStore (GUIScript.cpp:6723–6728)
	return { pc, changed: true };
}

/** The store windows share one "previous shopper" (upstream's module global): closing the
 * store forgets it, so reopening starts clean rather than firing a spurious reset. */
export function resetStorePC() {
	previousPC = null;
}

function setupScrollBar(bar, count, varName = "TopIndex", svc = null) {
	if (!bar) return null;
	const max = Math.max(0, count);
	// GetVar(VarName) or 0: the engine's GUI dictionary first (that is the map
	// Control::SetValue writes into), the service seam as the fallback.
	const dictionary = getGuiDictionary();
	const current = Number(
		dictionary?.has?.(varName) ? dictionary.get(varName) : (svc?.getVar?.(varName) ?? 0),
	);
	const initial = Number.isFinite(current) ? current : 0;
	bar.setValueRange(0, max);
	bar.bindDictVariable(varName, initial, [0, max]);
	return bar;
}

/**
 * UpdateStoreCommon's title (GUISTORE.py:970–989): the store's name in upper case — except on
 * IWD2, which passes the raw StrRef to `SetText` because Targos' name "wouldn't fit as uppercase
 * either" (:974–978). Every pane's title goes through here.
 * Port deviation (rule 25; HEADCASE-1): in the Enhanced Editions it is written like every other heading.
 * @returns {string|null} text to draw, or null when the store has no name (StoreName == -1)
 */
function storeTitleText(svc, getString, storeName) {
	if (storeName === -1 || storeName == null) return null;
	const text = getString(storeName);
	return isIWD2(svc) ? text : titleCase(text.toUpperCase(), svc);
}

/**
 * "Cure Light Wounds - 10 GP" in a label too narrow for it: the price goes to the second line as a whole.
 * Port addition: upstream breaks the line at any space, also between the number and its coins.
 */
export function keepPriceWhole(label, text) {
	const wide = (words) => label.font?.stringSizeWidth?.(words, 0) > label.frame.w;
	const [, name, price] = /^(.*\S) (\d+ \S+(?: \(\d+\))?)$/.exec(text) ?? [];
	return name && wide(text) && !wide(name) ? `${name}\n${price}` : text;
}

/**
 * SetupItems' label text (GUISTORE.py:1712–1728). Three tiers, and the order matters:
 * the inventory/steal pair first (PST excluded), then IWD1/IWD2's shared 24890, then
 * BG2/EE's 28337, and only for the games no tier claims the steal arm shows the item
 * name and everything else an empty label; a normal shop row falls through to the
 * `itemnamecost` caption (10162). The port hardcoded 28337/10162, which put the BG2
 * caption in front of a steal row on BG2/EE and the wrong caption on IWD entirely.
 */
function setupItemsLabel(svc, getString, { inventory, steal, name }) {
	if ((inventory || steal) && !isPST(svc)) {
		if (isIWD1(svc) || isIWD2(svc)) return getString(24890);
		if (hasBG2Pages(svc)) return getString(textRef(svc, 28337));
		if (steal) return name;
		return "";
	}
	return getString(storeStrrefs(svc).itemnamecost); // strrefs["itemnamecost"] (:76)
}

function press(win, id, text, action) {
	const button = win.getControl(id);
	button.setText(text);
	button.setAction(ControlAction.Click, action);
	return button;
}

/**
 * ItemButtonCount (GUISTORE.py:44–48): `if GameCheck.IsIWD2 () or GameCheck.IsAnyEE ()`
 * then 6 else 4 — the IWD2 half is *not* an EE check, so `isEE` alone short-changes IWD2
 * by two rows in every store pane (shopping, identify, steal, heal, rumour).
 */
function itemButtonCount(svc) {
	// Both spellings: the boot svc carries the frozen flags *and* `gameType`, so a harness
	// that only knows one of them still gets the law (see boot's guiGameFamilyFlags).
	const iwd2 = isIWD2(svc) || svc?.isIWD2 === true;
	const anyEE = isAnyEE(svc) || svc?.isEE === true;
	return iwd2 || anyEE ? 6 : 4;
}

/**
 * InfoWindow (GUISTORE.py:1522–1583). `item` is the `GemRB.GetItem` dict (INV-36), as the
 * Python passes it. Exported as `infoWindow`: a Python module function is reachable from
 * the module surface (`GUISTORE.InfoWindow` in a GUIScript), so the port keeps that
 * reachability — the GUI harness drives it directly instead of faking a whole store pane
 * (port addition, rule 13).
 */
export function infoWindow(svc, entry, item) {
	// STORE-CENTRE-1: as tall as the page with its bar, and right over them
	const place = corrects(svc, "STORE-CENTRE-1")
		? WindowPosition.Hmid | WindowPosition.Vmid
		: storeWindowPlacement(svc);
	const win = svc.loadWindow?.(storeWindowIDs(svc).iteminfo, "GUISTORE", place);
	if (!win) {
		Log(
			LogLevel.ERROR,
			"GUISTORE",
			"InfoWindow: GUISTORE:{} is unavailable for '{}'",
			storeWindowIDs(svc).iteminfo,
			entry.ItemResRef,
		);
		return;
	}
	if (!item) {
		// upstream subscripts the None GetItem answered and raises; a logged refusal instead
		Log(LogLevel.ERROR, "GUISTORE", "InfoWindow: no item data for '{}'", entry.ItemResRef);
		return;
	}
	placePage(win, svc, "storeItem"); // before the text is laid out
	const identified = Boolean(entry.Flags & IE_INV_ITEM.IDENTIFIED);
	const pst = isPST(svc);
	// :1528–1536 — which label carries the name differs per family
	// Port deviation (rule 25; STORENAME-1): in IWD2 the second label is red and says that an item is not identified.
	const names = corrects(svc, "STORENAME-1");
	const [nameId, fakeId] =
		hasBG2Pages(svc) || names
			? [0x10000000, 0x10000007]
			: pst
				? [0x0fffffff, 0x10000000]
				: [0x10000007, 0x10000000];
	// :1538–1542 — Window.AliasControls: the text area, Done and description-icon ids
	const alias = pst ? { INFTA: 4, INFBTN: 3, INFIMG: 6 } : { INFTA: 5, INFBTN: 4, INFIMG: 7 };
	win.getControl(fakeId)?.setText(names && !identified ? svc.getString(17108) : ""); // :1544–1545 fake label
	// :1547–1555 — the description bam, only in BG1, BG2/EE and PST
	if (isBG1(svc) || hasBG2Pages(svc) || pst) {
		const button = win.getControl(alias.INFIMG);
		button.setFlags(
			ButtonFlags.PICTURE | ButtonFlags.CENTER_PICTURES | ButtonFlags.NO_IMAGE,
			BitOp.OR,
		);
		button.setState(ButtonState.LOCKED);
		setItemIcon(svc.gs, button, entry.ItemResRef, pst ? 1 : 2);
		if (corrects(svc, "ITEMART-1")) centerDrawing(button);
	}
	// :1557–1561 — the slot bam
	const slot = win.getControl(2);
	slot.setState(ButtonState.LOCKED);
	slot.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
	setItemIcon(svc.gs, slot, entry.ItemResRef, 0);
	const text = win.getControl(alias.INFTA);
	if (isIWD1(svc)) svc.Control_SetFont?.(text, "TOOLFONT", 1); // :1564–1565
	// :1566–1571 — Label/TextArea.SetText resolve the strref
	win
		.getControl(nameId)
		?.setText(svc.getString(identified ? item.ItemNameIdentified : item.ItemName));
	nameItem(win, { name: nameId, icon: 2, drawing: alias.INFIMG }, svc);
	showDescription(text, svc.getString(identified ? item.ItemDescIdentified : item.ItemDesc), svc);
	// GUISTORE.py:1578–1580 — "hide the empty button": BG2/EE and IWD2 DELETE control 9
	// (Window.DeleteControl), they do not just hide it. A hidden control stays in the window's
	// control list, so it keeps focus/hotkey/mouse dispatch upstream's removal takes away.
	if (hasBG2Pages(svc) || isIWD2(svc)) deleteControl(win, 9, "GUISTORE");
	const done = press(win, alias.INFBTN, svc.getString(storeStrrefs(svc).done), () => win.close());
	win.displayModal(ModalShadow.Gray);
	win.setFocused(done);
}

/** OpenItemAmountWindow (GUISTORE.py:1301–1386). */
function openItemAmountWindow(svc, entry, amount, select) {
	// GUISTORE.py:1303–1311 — IWD1/IWD2 use the 20-pane amount window, BG2/EE the 16-pane one,
	// and every other game type has none at all (`else: return`).
	const wid = isIWD1(svc) || isIWD2(svc) ? 20 : hasBG2Pages(svc) ? 16 : 0;
	if (!wid) {
		Log(
			LogLevel.WARNING,
			"GUISTORE",
			"OpenItemAmountWindow: no amount window for this game type (GUISTORE.py:1305–1311)",
		);
		return;
	}
	const win = svc.loadWindow?.(wid, "GUISTORE");
	if (!win) {
		Log(LogLevel.ERROR, "GUISTORE", `OpenItemAmountWindow: GUISTORE:${wid} is unavailable`);
		return;
	}
	const icon = win.getControl(0);
	icon.setFlags(ButtonFlags.PICTURE | ButtonFlags.NO_IMAGE, BitOp.SET);
	setItemIcon(svc.gs, icon, entry.ItemResRef);
	const edit = win.getControl(6);
	edit.setFlags(TextEditFlags.Alpha, BitOp.NAND); // GUISTORE.py:1333
	edit.setText(String(amount));
	const max = entry.InfiniteSupply === -1 ? 999 : entry.AmountInStock;
	const constrain = (value) => Math.max(0, Math.min(max, value));
	const read = () => Number.parseInt(edit.queryText(), 10) || 0;
	for (const [id, step] of [
		[3, 1],
		[4, -1],
	]) {
		const stepper = win.getControl(id);
		stepper.setAction(ControlAction.Click, () => {
			edit.setText(String(constrain(read() + step)));
		});
		stepper.setActionInterval(200); // GUISTORE.py:1346, :1351
	}
	const confirm = () => {
		select(constrain(read()));
		win.close();
	};
	// GUISTORE.py:1330–1335 binds nothing to the amount field. Upstream's TextEdit fires
	// `Action::Done` on Return (TextEdit.cpp:52–56, `ControlAction.CustomAction` in the
	// port's TextEdit.js:37) and OpenItemAmountWindow leaves that action unset, so Enter is a
	// no-op there and the Done button (:1361–1364) is the only confirm path. The earlier port
	// confirmed the purchase on Enter — a QoL deviation (W18-S6-07); kept as a logged no-op
	// so the "Enter does nothing" answer is in the console (rule 12).
	edit.setAction(ControlAction.CustomAction, () => {
		Log(
			LogLevel.DEBUG,
			"GUISTORE",
			"OpenItemAmountWindow: Enter is a no-op upstream (TextEdit.cpp:52–56, GUISTORE.py:1330–1335); press Done",
		);
	});
	press(win, 2, svc.getString(storeStrrefs(svc).done), confirm).makeDefault();
	press(win, 1, svc.getString(storeStrrefs(svc).cancel), () => win.close());
	win.displayModal(ModalShadow.Gray);
	win.setFocused(edit);
}

/** OpenStoreWindow (GUISTORE.py:215–264) and GetStore (GUIScript.cpp:7062–7073,7162–7181).
 * The host hands the existing services to its interim panel until their CHU scripts are ported.
 */
/** ChangeStoreView (GUISTORE.py:176–184): focus the top window, live portraits. */
function changeStoreView(svc, fn) {
	const top = view("WIN_TOP", svc);
	top?.focus?.();
	view("PORTWIN", svc)?.setDisabled(false);
	return fn();
}

/**
 * The store's service dispatch — GUISTORE.py's footer tabs, each an `Open<X>Window ()`
 * module call (`:68–104`). Upstream they are module functions over the `Store`/`Window`
 * globals; the port's module globals are `storeTab`/`storeWindow`, and the bag the store
 * was opened with is passed straight in by whoever holds it. A tab upstream has not
 * ported yet logs and stays on the current service (rule 12).
 * @param {string} tab buy|steal|identify|cures|donate|drinks|rooms
 * @param {object} svc the store's binding surface
 * @returns {object|null} the pane window that became the top window
 */
export function openStoreService(tab, svc) {
	if (!svc) {
		Log(LogLevel.ERROR, "GUISTORE", "openStoreService({}): no store services bound", tab);
		return null;
	}
	// Re-selecting the current service keeps the window; a fresh open still loads.
	if (tab === storeTab && view("WIN_TOP", svc)) return view("WIN_TOP", svc);
	if (
		tab !== "buy" &&
		tab !== "steal" &&
		tab !== "identify" &&
		tab !== "cures" &&
		tab !== "donate" &&
		tab !== "drinks" &&
		tab !== "rooms"
	) {
		Log(
			LogLevel.WARNING,
			"GUISTORE",
			"OpenStoreWindow: service '{}' is not ported yet; staying on '{}'",
			tab,
			storeTab,
		);
		return null;
	}
	storeTab = tab;
	const topwin = changeStoreView(svc, () =>
		tab === "steal"
			? openStoreStealWindow(svc)
			: tab === "identify"
				? openStoreIdentifyWindow(svc)
				: tab === "cures"
					? openStoreHealWindow(svc)
					: tab === "donate"
						? openStoreDonateWindow(svc)
						: tab === "drinks"
							? openStoreRumourWindow(svc)
							: tab === "rooms"
								? openStoreRentWindow(svc)
								: openStoreShoppingWindow(svc),
	);
	if (!topwin) return null;
	if (storeWindow) bindStoreFooter(storeWindow, svc, () => closeStoreWindow(svc), tab);
	return topwin;
}

/** The footer half of OpenStoreWindow (GUISTORE.py:228–262); exported for the per-game pins. */
export function bindStoreFooter(footer, svc, close, active = "buy") {
	const store = storeSession?.store ?? null;
	press(footer, 0, svc.getString(storeStrrefs(svc).done), close);
	// GUISTORE.py:78–91 — the per-game `storebams`; the port used the classic tuple for every
	// game and four buttons everywhere (CHU-71).
	const storebams = isIWD1(svc) ? STOREBAMS_IWD1 : isPST(svc) ? STOREBAMS_PST : STOREBAMS_CLASSIC;
	// :236–239 — the store-type icon; IWD2's footer has none.
	if (!isIWD2(svc)) {
		const icon = footer.getControl(5);
		const bam = storebams[store.Type];
		if (!bam) {
			// Upstream indexes the tuple and raises; rule 12 names it instead.
			Log(LogLevel.WARNING, "GUISTORE", "no store icon for store type {}", store.Type);
		} else if (icon) {
			setSprites(svc.gs, icon, bam, 0, 0, 0, 0, 0);
			icon.setState(ButtonState.LOCKED);
		}
	}

	// GUISTORE.py:187–195 store_funcs index the same action order; the sequence is
	// Store['StoreButtons'] (GUIScript.cpp:7065–7073), not a flag scan.
	const storetips = isPST(svc) ? STORETIPS_PST : STORETIPS_CLASSIC; // :71, :84
	const services = storeButtons(store).map(({ action, tab }) => [action, storetips[action], tab]);
	const buttonCount = isPST(svc) ? 7 : 4; // StoreButtonCount (:77, :89)
	for (let i = 0; i < buttonCount; i++) {
		const button = footer.getControl(i + 1);
		if (!button) {
			Log(LogLevel.WARNING, "GUISTORE", "store footer has no button {}", i + 1);
			continue;
		}
		let service = services[i];
		// :246–247 — "iwd2 has no steal window"
		if (service && isIWD2(svc) && service[0] === 2) service = undefined;
		if (!service) {
			button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			setViewTooltip(svc.gs, button, ""); // :260
			button.setState(ButtonState.DISABLED);
			continue;
		}
		const [cycle, tip, tab] = service;
		// :250–255 — each family draws the buttons from its own BAM and frames.
		if (isIWD1(svc) || isIWD2(svc)) setSprites(svc.gs, button, "GUISTBBC", cycle, 1, 2, 0, 0);
		else if (isPST(svc)) setSprites(svc.gs, button, storebams[cycle], 0, 0, 1, 2, 0);
		else setSprites(svc.gs, button, "GUISTBBC", cycle, 0, 1, 2, 0);
		// GUISTORE.py:71 storetips are StrRefs; the binding resolves them via GetString.
		setViewTooltip(svc.gs, button, tip);
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		button.setState(
			tab === active ? ButtonState.SELECTED : tab ? ButtonState.UNPRESSED : ButtonState.DISABLED,
		);
		if (tab) {
			button.setAction(ControlAction.Click, () => {
				if (tab === active) button.setState(ButtonState.SELECTED);
				// GUISTORE.py:71–104 — each footer tab is an `Open<X>Window ()` module
				// call, not a bag member; the dispatch lives in this module.
				else openStoreService(tab, svc);
			});
		}
	}
}

/** The store pages' encumbrance display (GUISTORE.py:413–422, :596–606): PST has one
 * NUMBER-font button, everyone else two labels on the backpack button. The port used the
 * labels on every game and dropped the IWD2/PST colours (CHU-76). */
export function setupStoreEncumbrance(win, svc, backpack, number, pstId) {
	if (isPST(svc)) {
		const button = win.getControl(pstId);
		if (!button) {
			Log(LogLevel.WARNING, "GUISTORE", "no PST encumbrance button {}", pstId);
			return;
		}
		button.setState(ButtonState.LOCKED);
		button.setFlags(ButtonFlags.NO_IMAGE, BitOp.SET);
		button.font = number;
		return;
	}
	if (!backpack) {
		Log(LogLevel.WARNING, "GUISTORE", "no backpack button for the encumbrance labels");
		return;
	}
	const labels = [
		createButtonLabel(backpack, 0x10000043, number, "", IE_FONT_ALIGN_TOP),
		createButtonLabel(backpack, 0x10000044, number, "", IE_FONT_ALIGN_RIGHT | IE_FONT_ALIGN_BOTTOM),
	];
	if (!isAnyEE(svc)) return;
	// Port deviation (rule 25; STOREPACK-1): this button is larger than the panel the backpack is
	// painted on, so both weights lay across the window's frame. They keep to the panel.
	for (const [i, edge] of [IE_FONT_ALIGN_TOP, IE_FONT_ALIGN_BOTTOM].entries()) {
		labels[i].setFrame(new Region(4, 0, backpack.frame.w - 4, backpack.frame.h - 12));
		labels[i].setAlignment(IE_FONT_ALIGN_CENTER | edge);
	}
}

/** SetEncumbranceLabels at the redraws (GUISTORE.py:1295–1298, :1638–1641). */
function storeEncumbranceLabels(win, svc, pc, pstId) {
	const ctx = {
		isPST: isPST(svc),
		isIWD2: isIWD2(svc),
		getString: svc.getString,
		setColor: (control, color) => controlSetColor(svc.gs, control, color),
	};
	if (ctx.isPST) setEncumbranceLabels(win, pstId, null, pc, svc.getFont, ctx);
	else setEncumbranceLabels(win, 0x10000043, 0x10000044, pc, svc.getFont, ctx);
}

/** ErrorWindow (GUISTORE.py:1999–2013). */
function showStoreError(svc, message) {
	const dialog = svc.loadWindow?.(storeWindowIDs(svc).error, "GUISTORE");
	if (!dialog) {
		Log(
			LogLevel.ERROR,
			"GUISTORE",
			"ErrorWindow: GUISTORE:{} is unavailable ({})",
			storeWindowIDs(svc).error,
			message,
		);
		return;
	}
	dialog.getControl(3).setText(message);
	const done = press(dialog, 0, svc.getString(storeStrrefs(svc).done), () => dialog.close());
	dialog.displayModal(ModalShadow.Gray);
	dialog.setFocused(done);
}

/** Init/Update/RedrawStoreStealWindow (GUISTORE.py:537–630,1604–1642). */
export function bindStoreStealWindow(win, footer, svc) {
	resetStorePC(); // seed the shopper exactly like the shopping pane (see bindStoreShoppingWindow)
	// GUISTORE.py:195 — `Store` is the module global; no store member is read off the svc
	// bag (r2101).
	if (!storeSession) {
		Log(LogLevel.ERROR, "GUISTORE", "store pane bound without a session");
		return;
	}
	const session = storeSession;
	const { getString } = svc;
	const { store } = session;
	const rows = itemButtonCount(svc);
	const offset = Number(svc.isEE);
	placePage(win, svc, "storeSteal");
	const bars = [win.getControl(9 + offset), win.getControl(10 + offset)];
	const backpack = win.getControl(37);
	const number = svc.getFont("NUMBER");
	let selected = null;
	// Port deviation (rule 25; STEAL-SCROLL-1): the marked item's index in the store. Upstream's
	// StealPressed (GUISTORE.py:1585–1600) passes the button's row, so after a scroll it steals a
	// different item from the one SelectSteal (:1042–1053) marked.
	let selectedIndex = null;
	let slots;
	let hasRoom;
	// Upstream binds the radio bar in OpenStoreWindow (:239–257), after the bar exists.
	if (footer) bindStoreFooter(footer, svc, () => win.close(), "steal");
	// InitStoreStealWindow (GUISTORE.py:561–577): SetupBorders on SWLBTN/SWRBTN
	for (let i = 0; i < rows; i++) {
		for (const base of [4, 11 + offset]) {
			const btn = win.getControl(base + i);
			if (btn) setupBorders(btn, svc);
		}
	}
	setupStoreEncumbrance(win, svc, backpack, number, 22); // :596–606

	const steal = press(win, 1, getString(storeStrrefs(svc).steal), () => {
		if (selectedIndex == null) {
			Log(LogLevel.WARNING, "GUISTORE", "StealPressed: no row selected");
			return;
		}
		const result = session.steal(storePC(svc).pc, selectedIndex);
		if (result.closed) {
			// GUISTORE.py:1599–1600 — StealFailed closes the WHOLE store, not just the
			// top window: the module teardown plus this window (a no-op when they're
			// the same, guarded by closeWindow's is-open check)
			closeStoreWindow(svc);
			win.close?.();
			return;
		}
		// StealPressed (GUISTORE.py:1594–1597): a passed skill check plays DEF_STOLEN even
		// when ChangeStoreItem then fails (no room); upstream shows no error window.
		svc.PlaySound?.(DS.DS_STOLEN); // GUISTORE.py:1596 PlaySound(DEF_STOLEN)
		if (!result.ok) {
			Log(LogLevel.WARNING, "GUISTORE", "StealPressed: ChangeStoreItem failed ({})", result.reason);
		}
		refresh();
	});

	function redraw() {
		const pc = storePC(svc).pc;
		// Store::GetRealStockSize/GetItem(idx, true) (Store.cpp:65–77, :162–180) — the same
		// trigger-aware view the pane list uses (found-issues TRADE-STORES-3).
		const stock = session.stockView();
		win.getControl(0x10000002).setText(storeTitleText(svc, getString, store.StoreName) ?? "");
		// GUISTORE.py:985 (UpdateStoreCommon) — `GetPlayerName (pc, 0)` is the short name
		// (REC-1, r2148).
		win.getControl(0x10000027).setText(getPlayerName(pc, 0));
		win.getControl(0x10000023).setText(String(gameGetPartyGold(session)));
		steal.setState(selected && hasRoom ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		for (const side of [0, 1]) {
			for (let i = 0; i < rows; i++) {
				const button = win.getControl((side ? 11 + offset : 4) + i);
				const label = rowName(svc, win, (side ? 0x10000019 : 0x1000000f) + i);
				const entry = (side ? slots : stock)[bars[side].value + i];
				// SetupItems(…, steal=True) (GUISTORE.py:1645–1708): overlays off, then
				// unusable (border 1) and unidentified (border 0); no not-sellable border
				button.enableBorder(0, false);
				button.enableBorder(1, false);
				button.enableBorder(2, false);
				// SetupItems (GUISTORE.py:1658–1659): `Item = GemRB.GetItem(...)`, then the icon
				const item = entry ? getItemDict(svc.gs, entry.ItemResRef) : null;
				setItemIcon(svc.gs, button, item ? entry.ItemResRef : "");
				if (item) {
					// :1669 — GemRB.CanUseItemType(SLOT_ANY, Slot['ItemResRef'], pc)
					if (!PY_BINDINGS.CanUseItemType(svc.gs, SLOT.ANY, entry.ItemResRef, pc))
						button.enableBorder(1, true);
					if (!(entry.Flags & IE_INV_ITEM.IDENTIFIED)) button.enableBorder(0, true);
				}
				const name = item
					? getString(
							entry.Flags & IE_INV_ITEM.IDENTIFIED ? item.ItemNameIdentified : item.ItemName,
						)
					: "";
				const eligible = !side && item && session.canSteal(entry, pc);
				button.setState(
					!item
						? ButtonState.DISABLED
						: entry === selected && !side
							? ButtonState.SELECTED
							: eligible
								? ButtonState.UNPRESSED
								: // GUISTORE.py:1665, :1675–1680 — what cannot be stolen is greyed out, and so
									// is the thief's own pack, as on the buy page.
									ButtonState.DISABLED,
				);
				button.setText(item?.MaxStackAmount > 1 ? String(entry.Usages[0]) : "");
				button.setTooltip(name);
				label.setVisible(Boolean(item));
				if (item) svc.SetToken("ITEMNAME", name);
				label.setText(
					item ? setupItemsLabel(svc, getString, { inventory: false, steal: true, name }) : "",
				);
				button.setAction(ControlAction.RightClick, item && (() => infoWindow(svc, entry, item)));
				button.setAction(
					ControlAction.Click,
					eligible
						? () => {
								if (selected === entry) {
									selected = null;
									selectedIndex = null;
								} else {
									selected = entry;
									selectedIndex = bars[side].value + i;
								}
								redraw();
							}
						: null,
				);
			}
		}
	}

	function refresh() {
		const pc = storePC(svc).pc;
		// GUISTORE.py:451 — GemRB.GetSlots(pc, SLOT_INVENTORY) is the FILLED backpack, and the
		// bag button's state comes from the empty ones (:1240).
		slots = slotIds(svc, svc.GetSlots(pc, SLOT.INVENTORY)).map((id) =>
			pc.inventory.getSlotItem(id),
		);
		hasRoom = svc.GetSlots(pc, SLOT.INVENTORY, -1).length > 0;
		const stock = session.stockView();
		if (!stock.includes(selected)) {
			selected = null;
			selectedIndex = null;
		}
		setupScrollBar(bars[0], stock.length - rows, "LeftTopIndex", svc);
		setupScrollBar(bars[1], slots.length - rows, "RightTopIndex", svc);
		backpack.setState(hasRoom ? ButtonState.LOCKED : ButtonState.PRESSED);
		storeEncumbranceLabels(win, svc, pc, 22); // :1638–1641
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
		/** UpdateStoreStealWindow (GUISTORE.py:609–629) — the focus handler
		 * (GUICommonWindows.py:190–192 `window.OnFocus(selectionHandler)`): re-read
		 * the shopper's backpack, re-range the bars and redraw. Upstream keeps the
		 * marked store row and the scroll positions (the selection lives in the
		 * engine's SHOP_SELECT bits, not in the GUI), so neither is reset here. */
		selectPC() {
			// GetPC (:990–1008) — a new shopper drops the marked store row (the port keeps the
			// selection in the GUI, upstream in the SHOP_SELECT bits).
			if (storePC(svc).changed) selected = null;
			refresh();
		},
	};
}

/** InitStoreShoppingWindow/UpdateStoreShoppingWindow (GUISTORE.py:282–472,1183–1298). */
/** SetupBorders (GUISTORE.py:267–280): the three store-slot overlays, all filled and off —
 * 0 unidentified (per-game color), 1 unusable, 2 not sellable. */
function setupBorders(btn, svc) {
	const unusable = new Color(255, 128, 128, 64);
	const disabled = new Color(61, 47, 24, 100);
	const id = isBG2OrEE(svc)
		? new Color(0, 0, 128, 160)
		: isPST(svc)
			? new Color(128, 0, 0, 100)
			: new Color(32, 32, 192, 128);
	btn.setBorder(0, id, false, true);
	btn.setBorder(1, unusable, false, true);
	btn.setBorder(2, disabled, false, true);
}

// GUISTORE.py:401–405 (`SetText (24892)`) and :1267 (`SetText (37452)`): the inactive and
// active labels of the close-container button.
const BAG_CLOSE_HINT = 24892;
const BAG_CLOSE = 37452;

/**
 * One row's contribution to BuySum/SellSum — GUISTORE.py:1211–1235, the only money law on
 * this pane. `qty` is `Slot['Purchased']`, `bagOpen` is upstream's `Bag`
 * (`GemRB.GetStore(STORE_BAG)`, :441 — the **righthand** store, not the current one),
 * `salePrice`/`purchasePrice` are `GetRealPrice("sell"|"buy")` from the store session and
 * `needsIdentification` is the row's SHOP_ID flag.
 *
 * In an inventory window both sums are row counters, not money (:1217–1220, :1224–1227);
 * otherwise the left side is `sell * qty` floored to `qty` (:1221–1223) and the right side
 * `buy`, multiplied by `qty` only while a bag is open (:1227–1228), with an un-identified
 * row worth exactly 1 (:1233–1235). Kept here as one function so the packing/flooring/
 * SHOP_ID branches have a pin of their own (TRADE-STORES-6, r2139).
 *
 * @param {{ side: 0 | 1 | boolean, qty: number, inventory?: boolean, bagOpen?: boolean,
 *   purchasePrice?: number, salePrice?: number, needsIdentification?: boolean }} row
 * @returns {number}
 */
export function storeRowSubtotal({
	side,
	qty,
	inventory = false,
	bagOpen = false,
	purchasePrice = 0,
	salePrice = 0,
	needsIdentification = false,
}) {
	if (inventory) return 1; // :1217–1220, :1224–1227
	if (!side) {
		const price = purchasePrice * qty;
		return price <= 0 ? qty : price; // :1221–1223
	}
	let price = salePrice; // :1228–1232
	if (bagOpen) price *= qty; // :1227–1228
	return needsIdentification ? 1 : price; // :1233–1235
}

export function bindStoreShoppingWindow(win, footer, svc) {
	resetStorePC(); // a freshly opened pane seeds the shopper, so the first focus cannot fire a reset
	// GUISTORE.py:195 — `Store` is the module global; no store member is read off the svc
	// bag (r2101).
	if (!storeSession) {
		Log(LogLevel.ERROR, "GUISTORE", "store pane bound without a session");
		return;
	}
	const session = storeSession;
	const { getString } = svc;
	const bag = session.store.isBag();
	const rows = itemButtonCount(svc);
	const selected = [new Map(), new Map()];
	const lists = [[], []];
	placePage(win, svc, "storeBuy");
	const bars = [win.getControl(11), win.getControl(12)];
	const actions = [win.getControl(2), win.getControl(3)];
	const prices = [win.getControl(0x1000002b), win.getControl(0x1000002c)];
	const backpack = win.getControl(44);
	const number = svc.getFont("NUMBER");

	// GUISTORE.py:1137–1184 — the shop owns the second store while its bag is open; it
	// is the module's rhstore (GUIScript.cpp:100), read live so GetPC and CloseStoreWindow
	// can close it.
	// OpenStoreWindow (:174) — `Inventory = GemRB.GetView ("WIN_INV") is not None`, the same
	// expression the close/leave paths read. `?? bag` made a container look like an open
	// inventory window, which flipped the two sums, the price labels, SetupItems' quote and the
	// two action captions all at once (ST-6/ST-8/ST-10, r1920).
	const inventory = storeInventory ?? Boolean(view("WIN_INV", svc));

	function releaseRightStore() {
		closeRighthandStore(svc); // GUIScript.cpp:6723–6728
	}

	function resetShoppingSelection() {
		for (const name of ["RightIndex", "RightTopIndex", "Index", "TopIndex"]) svc.setVar?.(name, 0);
		selected[0].clear();
		selected[1].clear();
	}

	function closeBag() {
		// GUISTORE.py:1159–1171 — `if not Bag: return`; with a bag, reset the four indices,
		// CloseRighthandStore, UnselectNoRedraw, redraw. There is no "current store is a
		// container" arm: a container that is merely open leaves this a no-op, and the button
		// that calls it stays locked (:1265–1273, STORE17-F6, r2107).
		if (!getRighthandStore()) return;
		resetShoppingSelection();
		releaseRightStore();
		refresh();
	}

	function openBag(entry) {
		if (inventory || getRighthandStore()) return;
		if (!svc.gameData?.getStore(entry.ItemResRef)) {
			Log(LogLevel.ERROR, "GUISTORE", "OpenBag: store '{}' is unavailable", entry.ItemResRef);
			return;
		}
		resetShoppingSelection();
		loadRighthandStore(svc, entry.ItemResRef); // GUIScript.cpp:6695–6708
		refresh();
	}

	/**
	 * ITM_F_CONTAINER (GUIDefines.py:378 = ITMActions::CAN_STUFF) — `Item['Function'] &
	 * ITM_F_CONTAINER` (:1148, :1694), where the word is what `GemRB.GetItem` computes: a
	 * SLOT_BAG item type whose `.sto` exists (GUIScript.cpp:9218–9223). `item` is that dict
	 * (`getItemDict`, INV-36); the word's law lives once, in `itemFunction`.
	 */
	function isContainer(item) {
		if (!item) return false;
		return Boolean(item.Function & ITM_ACTIONS.STUFF); // the dict's Function word
	}

	// GUISTORE.py binds the footer radio bar in OpenStoreWindow (:239–257), after
	// the store bar exists; a loader without it binds later (deviation noted).
	if (footer) bindStoreFooter(footer, svc, () => win.close());
	// InitStoreShoppingWindow (GUISTORE.py:339–360): SetupBorders on every item button
	for (let i = 0; i < rows; i++) {
		for (const base of [5, 13]) {
			const btn = win.getControl(base + i);
			if (btn) setupBorders(btn, svc);
		}
	}
	setupStoreEncumbrance(win, svc, backpack, number, 25); // :413–422
	// GUISTORE.py:401–405 — the close-container button starts DISABLED, carries text 24892 and
	// presses CloseBag; RedrawStoreShoppingWindow flips it while a container is open
	// (:1265–1273). The port set NO_IMAGE|LOCKED once here and never touched it again, so the
	// button stayed invisible and dead for the whole session.
	const closeBagButton = win.getControl(50);
	if (closeBagButton) {
		closeBagButton.setState(ButtonState.DISABLED);
		closeBagButton.setText(getString(BAG_CLOSE_HINT));
		closeBagButton.setAction(ControlAction.Click, () => closeBag());
	}
	if (bag) {
		// :322–328 — the title is per family: IWD's 26291, BG2/EE's 51881, otherwise empty. The
		// port wrote BG2's strref everywhere (CHU-72).
		win
			.getControl(0x0fffffff)
			?.setText(
				isIWD1(svc) || isIWD2(svc)
					? getString(26291)
					: hasBG2Pages(svc)
						? getString(textRef(svc, 51881))
						: "",
			);
		win.getControl(0x1000002f).setText("");
		win.getControl(0x10000030).setText("");
	}
	// GUISTORE.py:374–405 — with an inventory window the buttons become "put in the
	// backpack"/"put in the bag": 26287/26288 on IWD1/IWD2, 51882/51883 on BG2/EE, an empty
	// caption for every other family. Without one they are always plain Buy/Sell (:76–78),
	// bag or not.
	const captionOf = (side) => {
		if (!inventory) return side ? storeStrrefs(svc).sell : storeStrrefs(svc).buy;
		if (isIWD1(svc) || isIWD2(svc)) return side ? 26288 : 26287;
		if (hasBG2Pages(svc)) return side ? textRef(svc, 51883) : textRef(svc, 51882);
		return 0; // nothing to say
	};
	actions[0].setText(captionOf(0) === 0 ? "" : getString(captionOf(0)));
	actions[1].setText(captionOf(1) === 0 ? "" : getString(captionOf(1)));

	const getSelection = (side) => lists[side].filter(({ entry }) => selected[side].has(entry));
	/**
	 * BuySum / SellSum accumulated row by row — GUISTORE.py:1211–1231. With an inventory window both
	 * sums count **1 per selected row** — they are row counters, not money; without one the
	 * left side is `GetRealPrice("sell") * Purchased` (floored to `Purchased`) and the right
	 * side `GetRealPrice("buy")`, times `Purchased` only in bag mode, with a SHOP_ID row
	 * worth exactly 1. Getting this wrong is invisible on the label (it blanks in inventory
	 * mode) but decides when BUY/SELL enable and what `BuyPressed`'s gold gate compares to.
	 */
	const subtotal = (side, row) =>
		storeRowSubtotal({
			side,
			qty: selected[side].get(row.entry),
			inventory,
			// :1227–1228's `Bag` is the righthand store (STORE17-F5, r2107)
			bagOpen: Boolean(getRighthandStore()),
			purchasePrice: side ? 0 : session.purchasePrice(row.entry),
			salePrice: side ? session.salePrice(row.entry) : 0,
			needsIdentification: Boolean(row.needsIdentification),
		});
	const total = (side) => getSelection(side).reduce((sum, row) => sum + subtotal(side, row), 0);
	// len(GemRB.GetSlots(pc, SLOT_INVENTORY, -1)) — empty backpack slots (:1239–1240)
	const freeSlots = () => svc.GetSlots(storePC(svc).pc, SLOT.INVENTORY, -1).length;
	// Stock (left side) buttons enable on SHOP_BUY — store flag Buy(1) gates the party
	// buying FROM the store (GUISTORE.py:1680); Sell(2) gates the right-side sell.
	const stockAvailable = (entry) =>
		(bag || Boolean(session.store.Flags & F.Buy)) && !(entry.Flags & IE_INV_ITEM.UNDROPPABLE);
	// BuyPressed's only player-facing refusal is ErrorWindow(itemstoocostly) (GUISTORE.py:1068–
	// 1069); failed ChangeStoreItem calls just log upstream (GUIScript.cpp:7511–7621, e.g.
	// "Store is full."), so the other refusals are logged here too (rule 12).
	function showError(reason) {
		Log(
			LogLevel.WARNING,
			"GUIScript",
			"GUISTORE {}: transaction refused ({})",
			session.store.Name,
			reason,
		);
		if (reason === "gold") showStoreError(svc, getString(storeStrrefs(svc).itemstoocostly));
	}

	function transact(side) {
		const pc = storePC(svc).pc;
		const chosen = getSelection(side);
		if (!bag && side === 0 && total(0) > gameGetPartyGold(session)) {
			showError("gold");
			return;
		}
		let failure;
		if (getRighthandStore()) {
			const source = side ? getRighthandStore() : session.store;
			const destination = side ? session.store : getRighthandStore();
			for (const row of chosen.toReversed()) {
				const { entry } = row;
				const amount = selected[side].get(entry);
				const result = session.transferBetweenStores(
					source,
					destination,
					entry,
					amount,
					side ? F.Sell : F.Buy,
				);
				// GUISTORE.py:1076–1082, 1113–1133: Buy charges on success.
				// Sell credits the precomputed quote, even when a transfer fails.
				// Both are `GemRB.GameSetPartyGold` assignments (`:1085`, `:1132`), not
				// `Game::AddGold`: no GotGold/LostGold float and no clamp (STORE17-F1, r2107).
				if (side || result.ok)
					session.setPartyGold(
						gameGetPartyGold(session) + (side ? subtotal(side, row) : -subtotal(side, row)),
					);
				if (!result.ok) failure ??= result.reason;
			}
			// :1132–1133 — the credit is made and DEF_SOLD plays unconditionally: upstream does
			// not gate the sound on any individual ChangeStoreItem result (STORE17-F7, r2107).
			if (side) svc.PlaySound?.(DS.DS_SOLD);
		} else if (side === 0) {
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
			// GUISTORE.py:1132–1133 — the credit and DEF_SOLD happen outside both branches,
			// unconditionally, with the loop's own note "what if the transaction fails?":
			// the sound is not a success signal (STORE17-F7, r2107).
			if (!result.ok) failure = result.reason;
			svc.PlaySound?.(DS.DS_SOLD);
		}
		selected[side].clear();
		refresh();
		if (failure) showError(failure);
	}

	/** SetupItems (GUISTORE.py:1644–1735), item art, names, selection and prices. */
	function redraw() {
		win
			.getControl(0x10000003)
			.setText(storeTitleText(svc, getString, session.store.StoreName) ?? "");
		// GUISTORE.py:985 via :1186,1386,1603 — the short name (REC-1, r2148).
		win.getControl(0x1000002e).setText(getPlayerName(storePC(svc).pc, 0));
		win.getControl(0x1000002a).setText(String(gameGetPartyGold(session)));
		for (const side of [0, 1]) {
			// RedrawStoreShoppingWindow (GUISTORE.py:1232–1258): BuySum/SellSum drive the buttons;
			// buying also needs a free backpack slot per selected entry. From the inventory
			// (bags) every selected item counts 1 and the price labels stay empty.
			const sum = inventory ? selected[side].size : total(side);
			const enabled = sum > 0 && (side === 1 || selected[0].size <= freeSlots());
			actions[side].setState(enabled ? ButtonState.UNPRESSED : ButtonState.DISABLED);
			prices[side].setText(inventory ? "" : String(sum));
			const top = topIndex(side);
			for (let i = 0; i < rows; i++) {
				const button = win.getControl((side ? 13 : 5) + i);
				const label = rowName(svc, win, (side ? 0x1000001e : 0x10000012) + i);
				const row = lists[side][top + i];
				// SetupItems (GUISTORE.py:1645–1647): every overlay starts off
				button.enableBorder(0, false);
				button.enableBorder(1, false);
				button.enableBorder(2, false);
				// SetupItems (GUISTORE.py:1658–1659): `Item = GemRB.GetItem(...)`, then the icon
				const item = row ? getItemDict(svc.gs, row.entry.ItemResRef) : null;
				setItemIcon(svc.gs, button, item ? row.entry.ItemResRef : "");
				const entry = item && row.entry;
				const canOpenBag =
					side === 1 &&
					entry &&
					!inventory &&
					!getRighthandStore() &&
					session.store.Type !== StoreType.Temple &&
					isContainer(item);
				label.setVisible(Boolean(entry));
				if (entry) {
					const pc = storePC(svc).pc;
					// :1668–1669 — not usable by this PC
					if (!PY_BINDINGS.CanUseItemType(svc.gs, SLOT.ANY, entry.ItemResRef, pc))
						button.enableBorder(1, true);
					// :1702–1703 — the right (PC) side greys what the store will not take
					if (side && !row.allowed && !canOpenBag && !selected[side].has(entry))
						button.enableBorder(2, true);
					// :1706–1708 — SHOP_ID: unidentified (Store::AcceptableItemType, Store.cpp:97–99)
					if (!(entry.Flags & IE_INV_ITEM.IDENTIFIED)) button.enableBorder(0, true);
				}
				button.setText(entry && item.MaxStackAmount > 1 ? String(entry.Usages[0]) : "");
				button.setState(
					!entry
						? ButtonState.DISABLED
						: selected[side].has(entry)
							? ButtonState.SELECTED
							: row.allowed || canOpenBag
								? ButtonState.UNPRESSED
								: // GUISTORE.py:1659,1688–1690 — `state` starts DISABLED and only
									// SHOP_SELECT / SHOP_STEAL / SHOP_BUY promote it; LOCKED is not
									// blocked by Button::OnPress, so an ineligible row was clickable.
									ButtonState.DISABLED,
				);
				if (!entry) {
					button.setTooltip("");
					for (const action of [
						ControlAction.Click,
						ControlAction.RightClick,
						ControlAction.DoubleClick,
					])
						button.setAction(action, null);
					continue;
				}
				const name = getString(
					entry.Flags & IE_INV_ITEM.IDENTIFIED ? item.ItemNameIdentified : item.ItemName,
				);
				svc.SetToken("ITEMNAME", name);
				svc.SetToken("ITEMCOST", row.price);
				const count =
					(!side || getRighthandStore()) && entry.InfiniteSupply !== -1
						? ` (${entry.AmountInStock})`
						: "";
				const caption = setupItemsLabel(svc, getString, { inventory, steal: false, name }) + count;
				label.setText(keepPriceWhole(label, caption));
				button.setTooltip(name);
				button.setAction(ControlAction.Click, () => {
					if (row.allowed) {
						if (!selected[side].delete(entry)) selected[side].set(entry, 1);
					}
					redraw();
				});
				button.setAction(ControlAction.RightClick, () => infoWindow(svc, entry, item));
				if (row.allowed && (!side || getRighthandStore())) {
					button.setAction(ControlAction.DoubleClick, () => {
						openItemAmountWindow(svc, entry, selected[side].get(entry) ?? 1, (amount) => {
							if (amount) selected[side].set(entry, amount);
							else selected[side].delete(entry);
							redraw();
						});
					});
				} else if (canOpenBag) {
					button.setAction(ControlAction.DoubleClick, () => openBag(entry));
				} else {
					button.setAction(ControlAction.DoubleClick, null);
				}
			}
		}
		// GUISTORE.py:1265–1277 — the close-container button is live and labelled exactly
		// while a container is open (NO_IMAGE is *cleared*), and dead otherwise — inside
		// `GameCheck.IsBG2OrEE ()`, so no other CHU pack's control 50 is touched here.
		if (closeBagButton && hasBG2Pages(svc)) {
			// GUISTORE.py:1265–1273 — the condition is `Bag`, the *righthand* store: a bag
			// opened the ordinary way leaves the button LOCKED with no text, and `CloseBag`
			// returns on its first line (`:1159–1170`). The port's `isBag() || rhstore` made
			// it live for a current-store container and tore the whole store down on press
			// (STORE17-F6, r2107).
			if (getRighthandStore()) {
				closeBagButton.setText(getString(textRef(svc, BAG_CLOSE)));
				closeBagButton.setState(ButtonState.UNPRESSED); // IE_GUI_BUTTON_ENABLED
				closeBagButton.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
			} else {
				closeBagButton.setText(null); // SetText (None) → no label
				closeBagButton.setState(ButtonState.LOCKED);
				closeBagButton.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
			}
		}
	}

	/** RedrawStoreShoppingWindow reads `LeftTopIndex`/`RightTopIndex` (:1188–1189,1232). */
	function topIndex(side) {
		const named = Number(svc.getVar?.(side ? "RightTopIndex" : "LeftTopIndex") ?? 0);
		return Number.isFinite(named) ? named : (bars[side].value ?? 0);
	}

	function refresh() {
		const pc = storePC(svc).pc;
		// GUISTORE.py:616 — the steal pane lists the PC's FILLED backpack slots.
		const slots = slotIds(svc, svc.GetSlots(pc, SLOT.INVENTORY)).map((id) => [
			id,
			pc.inventory.getSlotItem(id),
		]);
		// Store::GetRealStockSize/GetItem(idx, true) (Store.cpp:65–77, :162–180): the pane
		// lists only the entries whose Condition holds, and its row index is that view's
		// index — the same index `buy`/`steal` resolve (found-issues TRADE-STORES-3).
		lists[0] = session.stockView().map((entry, index) => ({
			entry,
			index,
			allowed: getRighthandStore()
				? Boolean(session.isValidStoreItem(pc, entry, ITEM_STORE, getRighthandStore()) & F.Buy)
				: stockAvailable(entry),
			// GUISTORE.py:1672–1684 — `Price = max(1, GetRealPrice(pc, "buy", …))` (the
			// party's payout: the store buys), then `if not Inventory: Price = max(1,
			// GetRealPrice(pc, "sell", …))` (the charge: the store sells). The port had
			// both arms swapped, so a merchant quoted its payout while charging the
			// markup price (found-issues TRADE-STORES-2).
			price: Math.max(1, inventory ? session.salePrice(entry) : session.purchasePrice(entry)),
		}));
		lists[1] = getRighthandStore()
			? getRighthandStore().items.map((entry, index) => {
					const flags = session.isValidStoreItem(pc, entry, ITEM_BAG, getRighthandStore());
					const price = session.salePrice(entry, pc);
					return {
						entry,
						index,
						allowed: Boolean(flags & F.Sell) && price > 0,
						price: Math.max(1, price),
						quote: price,
						needsIdentification: Boolean(flags & F.ID),
					};
				})
			: slots
					.filter(([, entry]) => entry)
					.map(([index, entry]) => {
						const flags = session.isValidStoreItem(pc, entry, ITEM_PC);
						return {
							entry,
							index,
							allowed:
								session.store.Type !== StoreType.Temple &&
								Boolean(flags & F.Sell) &&
								// GUISTORE.py:1692–1694 — Price = 1 in bag/inventory mode, else the
								// real price; the row is enabled only when `Price > 0`
								(session.store.isBag() ? 1 : session.salePrice(entry)) > 0,
							// GUISTORE.py:1677 — the sell column floors the real price at 1 as well.
							price: Math.max(1, session.salePrice(entry)),
							quote: session.saleQuote(pc, entry),
							// GUISTORE.py:1233–1235 — a SHOP_ID row is worth exactly 1 in SellSum,
							// on the plain inventory path too (the rhstore path already had it).
							needsIdentification: Boolean(flags & F.ID),
						};
					});
		for (const side of [0, 1]) {
			for (const entry of selected[side].keys()) {
				if (!lists[side].some((row) => row.allowed && row.entry === entry))
					selected[side].delete(entry);
			}
			setupScrollBar(
				bars[side],
				lists[side].length - rows,
				side ? "RightTopIndex" : "LeftTopIndex",
				svc,
			);
		}
		// GUISTORE.py:1237–1244 — PRESSED only when the backpack has **no empty slot left**.
		// `slots` above is the FILLED list (GetSlots' default flag), so testing it for
		// emptiness was tautological and the icon always read PRESSED (W17-S6-16).
		backpack.setState(freeSlots() === 0 ? ButtonState.PRESSED : ButtonState.LOCKED);
		storeEncumbranceLabels(win, svc, pc, 25); // :1295–1298
		redraw();
	}

	for (const side of [0, 1]) {
		bars[side].setAction(ControlAction.ValueChange, redraw);
		actions[side].setAction(ControlAction.Click, () => transact(side));
		for (let i = 0; i < rows; i++) {
			const button = win.getControl((side ? 13 : 5) + i);
			button.font = number;
			button.setFlags(
				ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM | ButtonFlags.PICTURE,
				BitOp.OR,
			);
			// SetVarAssoc("LBTN"+i, "LeftIndex", i) / ("RBTN"+i, "RightIndex", i)
			// (GUISTORE.py:346,355): the row index OpenBag reads back through the
			// variable. Without it every double press opened row 0's container.
			// CHECKBOX is not in upstream's flag set and would have turned the
			// binding into an XOR of the shared index variable.
			button.bindDictVariable(side ? "RightIndex" : "LeftIndex", i);
			if (side) setSprites(svc.gs, button, "GUIBTBUT", 0, 0, 1, 2, 5);
		}
		// GUISTORE.py:446–455 — SetupScrollBar(…, LBTN0/RBTN0) spans the wheel over
		// the column (CommonWindow.py:19–30).
		addScrollbarProxy(win, bars[side], win.getControl(side ? 13 : 5));
	}
	refresh();
	return {
		releaseRightStore,
		/** UpdateStoreShoppingWindow (GUISTORE.py:435–465) — the focus handler
		 * (GUICommonWindows.py:190–192 `window.OnFocus(selectionHandler)`), so it
		 * runs on **every press**: a press focuses the window before the release
		 * (Window.cpp:398–401). Upstream only re-ranges the two bars and redraws —
		 * the marked rows live in the engine's SHOP_SELECT bits, which a focus
		 * does not touch. Wiping the port's `selected` maps here therefore ate the
		 * row the player had just marked, and `redraw` disabled BUY/SELL again
		 * before the release could fire their click (release over a disabled
		 * target is absorbed, Window.cpp:588–591) — i.e. the store never sold or
		 * bought anything. Keep the maps; `refresh()` still prunes rows that are
		 * no longer in stock/eligible (RedrawStoreShoppingWindow only counts
		 * SHOP_SELECT rows of valid items, GUISTORE.py:1189–1231). */
		selectPC() {
			// GetPC (GUISTORE.py:991–1009): a new shopper resets the indices and drops the
			// rows marked for the previous one; the same shopper keeps its marks.
			if (storePC(svc).changed) resetShoppingSelection();
			refresh();
		},
	};
}

/** GUISTORE.py:97–102 — StoreWindowPlacement: centered by default; top-aligned when the screen
 * is short (<600) or, on IWD2, too low for the windows below. Upstream says 934 there, with 600 in
 * its formula where the page's 433 belongs; 767 is enough (IWD2CENTRE-1).
 *
 * Port deviation (rule 25, STORE-FIT-1): the EE packs have the same need and upstream misses it.
 * Their page is 598 px high with a 112 px bar under it, so centering the page alone pushes the bar
 * and its Done button off a 768 px screen. The limit is upstream's own formula with the EE sizes,
 * (710 − 598) × 2 + 598; the packs author both windows from the top of the screen anyway. */
export function storeWindowPlacement(svc) {
	const h = svc?.getSystemVariable?.(SV_HEIGHT) ?? 0;
	const eeBar = corrects(svc, "STORE-FIT-1");
	if (h < 600 || (svc?.isIWD2 && iwd2PagesAtTop(svc)) || (eeBar && h < 822)) {
		return WindowPosition.Hmid | WindowPosition.Top;
	}
	return WindowPosition.Hmid | WindowPosition.Vmid;
}

/** Port deviation (rule 25, STORE-BAR-1): the EE buy and steal pages author the backpack button
 * (44 on the buy page, 37 on the steal page) one pixel past their own bottom edge. ScrollView::ContentView::ResizeToSubviews
 * (ScrollView.cpp:39–68) then finds 599 px of content in a 598 px window and shows the window's
 * scrollbar beside the page. The button is cut to the page's edge. */
function trimBackpackOverhang(win) {
	for (const id of [44, 37]) {
		const button = win.getControl(id);
		const over = button ? button.frame.y + button.frame.h - win.frame.h : 0;
		if (over <= 0) continue;
		const { x, y, w, h } = button.frame;
		button.setFrame(new Region(x, y, w, h - over));
	}
}

/** Port deviation (owner directive, 2026-12-16; STORE-CENTRE-1): the EE page and its bar read as one
 * window, so the pair is centred on the screen. Upstream places the page alone and hangs the
 * bar under it (GUISTORE.py:97–102, :161–162), which leaves the pair high or low. */
function centreStorePair(topwin, storewin, svc) {
	if (!corrects(svc, "STORE-CENTRE-1")) return;
	const h = svc?.getSystemVariable?.(SV_HEIGHT) ?? 0;
	if (h <= 0) return; // no screen size to centre on
	const { x, w, h: pageH } = topwin.frame;
	const y = Math.max(0, Math.trunc((h - pageH - storewin.frame.h) / 2));
	topwin.setFrame(new Region(x, y, w, pageH));
}

/** PositionStoreWinRelativeTo (GUISTORE.py:146–162) — the service window sits
 * above the store bar, which snaps below it; IWD2 overlaps instead and joins the two
 * windows with the alpha channel (ST-5). Exported so the placement law can be pinned
 * without a live store (the harness passes the svc the module global would hold). */
export function positionStoreWinRelativeTo(topwin, svc = storeSvc) {
	const storewin = view("WIN_STORE", svc); // :147 — GetView("WIN_STORE")
	if (!storewin) return;
	trimBackpackOverhang(topwin);
	centreStorePair(topwin, storewin, svc);
	// :151–153 — a zero-size Escape button, so Esc closes the joined pane.
	const esc = new Button(new Region(0, 0, 0, 0));
	esc.controlId = 99;
	topwin.addSubview(esc);
	esc.makeEscape(); // MakeEscape = SetHotKey(GEM_ESCAPE, 0, false), GUIClasses.py:349–350
	const iwd2 = svc?.isIWD2 === true;
	// :157 — IWD2 blends the two windows instead of stacking them.
	if (iwd2) topwin.setFlags(WindowFlags.AlphaChannel, BitOp.OR);
	const frame = new Region(topwin.frame.x, topwin.frame.y, storewin.frame.w, storewin.frame.h);
	if (!iwd2) frame.y = topwin.frame.y + topwin.frame.h; // :159–161
	storewin.setFrame(frame);
}

let storeWindow = null;
let storeTab = "buy";
// GUISTORE.py:174 — `Inventory`, decided once by OpenStoreWindow. The inventory window itself
// closes as the bag's page takes its place, so it cannot be asked again later. null = no store.
let storeInventory = null;
let storeSvc = null;
// GUISTORE.py:33–44 — `Store`, `Bag`, `inventory_slots`, `ItemButtonCount` are module globals the GUI
// functions reach directly; `EnterStore`/EF_OPENSTORE runs OpenStoreWindow with NO arguments. The port
// keeps the same shape: the engine binds the session it created for the store ref (the async prefetch
// is the documented deviation, decisions r1690) and the module reads it, instead of the host threading
// a `svc.session` bag through every pane (r2101).
let storeSession = null;
let storeRef = "";

/** Bind the session the engine opened for `ref` (OpenStoreWindow's `Store = GemRB.GetStore()`). */
export function bindStoreSession(session, ref = "") {
	storeSession = session ?? null;
	storeRef = session ? String(ref ?? "") : "";
	return storeSession;
}

/** The bound session — the module global a host or a test inspects. */
export function getStoreSession() {
	return storeSession;
}

function svcIsIWD2(svc = storeSvc) {
	return Boolean(svc?.isIWD2);
}

/** OpenStoreShoppingWindow (GUISTORE.py:468) + InitStoreShoppingWindow's WINSHOP
 * alias (:282–287). The selection handler is UpdateStoreShoppingWindow's party
 * rebind, exposed by bindStoreShoppingWindow's returned selectPC(). */
export function openStoreShoppingWindow(svc, button = null) {
	let bound = null;
	const window = createTopWinLoader(
		svc,
		storeWindowIDs(svc).shop,
		"GUISTORE",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(win) => {
			viewAddAlias(win, "WINSHOP", 0, true);
			bound = bindStoreShoppingWindow(win, svc.getView?.("WIN_STORE") ?? null, svc);
			positionStoreWinRelativeTo(win);
		},
		() => bound?.selectPC(),
		false,
		storeWindowPlacement(svc),
	)(button);
	if (window) {
		const onClose = window.eventHandlers.get(WindowAction.Closed);
		window.setEventHandler(WindowAction.Closed, () => {
			bound?.releaseRightStore?.();
			onClose?.();
		});
	}
	return window;
}

/**
 * GetStore StoreButtons (GUIScript.cpp:7065–7073, 7144–7163): the per-store-type
 * footer sequence, StoreActionType values (Store.h:39–47). Optional actions
 * (:0x80) appear only while the store's flag allows them; None slots are dropped.
 * @param {import("../core/Store.js").Store} store
 * @returns {Array<{ action: number, tab: string | null }>}
 */
function storeButtons(store) {
	const OPTIONAL = 0x80;
	const storeBits = [F.Buy | F.Sell, F.ID, F.Steal, F.Cure, F.Donate, F.Drink, F.Rent];
	const tabs = ["buy", "identify", "steal", "cures", "donate", "drinks", "rooms"];
	// EnumArray rows, in StoreType order (Store.h:31–39), verbatim from upstream.
	const table = [
		[0, 1 | OPTIONAL, 2 | OPTIONAL, 4 | OPTIONAL, 3 | OPTIONAL, 5 | OPTIONAL, 6 | OPTIONAL], // store
		[5, 0 | OPTIONAL, 1 | OPTIONAL, 2 | OPTIONAL, 4 | OPTIONAL, 3 | OPTIONAL, 6 | OPTIONAL], // tavern
		[6, 0 | OPTIONAL, 5 | OPTIONAL, 2 | OPTIONAL, 1 | OPTIONAL, 4 | OPTIONAL, 3 | OPTIONAL], // inn
		[3, 4 | OPTIONAL, 0 | OPTIONAL, 1 | OPTIONAL, 2 | OPTIONAL, 5 | OPTIONAL, 6 | OPTIONAL], // temple
		[0, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f, 0x7f], // iwd container (BG2Cont row)
		[0, 1 | OPTIONAL, 5 | OPTIONAL, 3 | OPTIONAL, 0x7f, 0x7f, 0x7f], // own container
		[0, 2 | OPTIONAL, 4 | OPTIONAL, 3 | OPTIONAL, 0x7f, 0x7f, 0x7f], // gemrb temple 2
	];
	const out = [];
	for (const bit of table[Math.min(store.Type, table.length - 1)] ?? []) {
		if (bit & OPTIONAL) {
			const action = bit & ~OPTIONAL;
			if (!(store.Flags & storeBits[action])) continue;
			out.push({ action, tab: tabs[action] });
		} else if (bit === 0x7f) {
		} else {
			out.push({ action: bit, tab: tabs[bit] });
		}
	}
	return out;
}

/** IsValidStoreItem (GUIScript.cpp:7224–7302) for ITEM_PC (GUISTORE.py:31) — the SELECTED flag report is
 * inside the engine law now, not duplicated here (w10 GS-4). */
function eligible(pc, item, session) {
	if (!item) return 0;
	return session.isValidStoreItem(pc, item, ITEM_PC);
}

/** UpdateStoreCommon (GUISTORE.py:970–989) for the identify window ids. */
function updateStoreIdentifyLabels(win, svc, bag) {
	const store = storeSession?.store ?? null;
	const title = storeTitleText(svc, svc.getString, store.StoreName);
	if (title !== null) win.getControl(0x10000000).setText(title);
	const pc = storePC(svc).pc;
	// GetPlayerName(pc, 0) — the long name, the same accessor every other pane uses (:984–985).
	win
		.getControl(0x10000005)
		.setText(bag ? svc.getString(bag.StoreName) : (pc?.getName?.() ?? pc?.Name ?? ""));
	win.getControl(0x10000001).setText(String(gameGetPartyGold(svc)));
}

/** bindStoreIdentifyWindow (GUISTORE.py:470–509 init, :1386–1451 redraw,
 * :1028–1032 select, :1456–1488 identify, BG2/EE ids: IDBTN 8+i, labels
 * 0x1000000c+i, bar 7, button 5, textarea 23, price 0x10000003). */
export function bindStoreIdentifyWindow(win, footer, svc) {
	// GUISTORE.py:195 — `Store` is the module global; no store member is read off the svc
	// bag (r2101).
	if (!storeSession) {
		Log(LogLevel.ERROR, "GUISTORE", "store pane bound without a session");
		return;
	}
	const session = storeSession;
	const { getString } = svc;
	const rows = itemButtonCount(svc);
	placePage(win, svc, "storeIdentify");
	const bar = win.getControl(7);
	const identify = win.getControl(5);
	const textarea = win.getControl(23);
	const price = win.getControl(0x10000003);
	// GUISTORE.py:489–490 — `SetFlags(IE_GUI_TEXTAREA_AUTOSCROLL)`: View_SetFlags'
	// Operation defaults to SET, so the identify pane's flag word is replaced too (RS-4).
	textarea?.setFlags(TextAreaFlags.AutoScroll, BitOp.SET);
	if (isAnyEE(svc)) insetParchment(textarea);

	// Upstream binds the radio bar in OpenStoreWindow (:239–257), after the bar exists.
	if (footer) bindStoreFooter(footer, svc, () => win.close(), "identify");
	identify.setText(getString(storeStrrefs(svc).identify));
	identify.setAction(ControlAction.Click, identifyPressed);
	identify.setAction(ControlAction.RightClick, () =>
		infoIdentifyWindow(getGuiDictionary().get("Index")),
	);

	// GUISTORE.py:1406–1413 — the row caption's control id moves with the game family:
	// 0x1000000c normally, 0x1000000d on IWD2 (`grrr`) and 0x10000009 on PST.
	const labelBase = isIWD2(svc) ? 0x1000000d : isPST(svc) ? 0x10000009 : 0x1000000c;
	const rowButtons = Array.from({ length: rows }, (_, i) => {
		const button = win.getControl(8 + i);
		button.bindDictVariable("Index", i); // GUISTORE.py:505
		// GUISTORE.py:507–508 — IWD1/IWD2 repaint the row icon from the shared GUISTMSC
		// frames (cycle 0, unpressed 1, pressed 2, selected 0, disabled 3). Every other
		// game keeps the CHU-authored picture. Upstream order: VarAssoc, sprites, borders.
		if (isIWD1(svc) || isIWD2(svc)) setSprites(svc.gs, button, "GUISTMSC", 0, 1, 2, 0, 3);
		setupBorders(button, svc); // InitStoreIdentifyWindow (GUISTORE.py:510)
		button.enableBorder(0, false);
		button.font = svc.getFont("NUMBER");
		button.setFlags(ButtonFlags.ALIGN_RIGHT | ButtonFlags.ALIGN_BOTTOM, BitOp.OR);
		button.setAction(ControlAction.Click, selectID);
		button.setAction(ControlAction.RightClick, (btn) => infoIdentifyWindow(btn.value));
		return { button, label: rowName(svc, win, labelBase + i) };
	});
	getGuiDictionary().delete("Index"); // GemRB.SetVar("Index", None), GUISTORE.py:516

	let slots = [];

	function redraw() {
		// UpdateStoreCommon's name arm (:979–986): `if Bag: Label.SetText (Bag['StoreName'])` —
		// the identify pane is reachable for a container too, and it must show the bag's name.
		updateStoreIdentifyLabels(win, svc, session.store.isBag() ? session.store : null);
		const pc = storePC(svc).pc;
		const top = Number(svc.getVar?.("TopIndex") ?? 0);
		const idPrice = session.store.IDPrice;
		let selected = 0;
		for (const index of slots) {
			const flags = eligible(pc, pc.inventory.getSlotItem(index), session);
			if (flags & F.ID && flags & F.Select) selected++;
		}
		for (const [i, row] of rowButtons.entries()) {
			const slot = top + i < slots.length ? pc.inventory.getSlotItem(slots[top + i]) : null;
			if (slot) {
				const item = getItemDict(svc.gs, slot.ItemResRef); // GemRB.GetItem
				setItemIcon(svc.gs, row.button, slot.ItemResRef, 0);
				row.button.setText(item && item.MaxStackAmount > 1 ? String(slot.Usages?.[0] ?? 0) : "");
				row.button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
				row.button.setFlags(ButtonFlags.PICTURE, BitOp.OR);
				const flags = eligible(pc, slot, session);
				if (flags & F.ID) {
					row.button.setState(flags & F.Select ? ButtonState.SELECTED : ButtonState.UNPRESSED);
					svc.SetToken?.("ITEMNAME", getString(item?.ItemName ?? -1));
					svc.SetToken?.("ITEMCOST", String(idPrice));
					row.button.enableBorder(0, true);
				} else {
					row.button.setState(ButtonState.DISABLED);
					svc.SetToken?.("ITEMNAME", getString(item?.ItemNameIdentified ?? -1));
					svc.SetToken?.("ITEMCOST", "0");
					row.button.enableBorder(0, false);
				}
				row.label.setText(keepPriceWhole(row.label, getString(storeStrrefs(svc).itemnamecost)));
			} else {
				row.button.setState(ButtonState.DISABLED);
				row.button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
				row.button.setFlags(ButtonFlags.PICTURE, BitOp.NAND);
				row.button.setText("");
				row.label.setText("");
			}
		}
		identify.setState(selected ? ButtonState.UNPRESSED : ButtonState.DISABLED);
		price.setText(String(idPrice * selected));
	}

	function selectID(btn) {
		const pc = storePC(svc).pc;
		const index = slots[btn.value + Number(svc.getVar?.("TopIndex") ?? 0)];
		const item = pc?.inventory.getSlotItem(index);
		if (!(eligible(pc, item, session) & F.ID)) {
			Log(LogLevel.DEBUG, "GUISTORE", "Identify selection refused for slot {}", index);
			return;
		}
		// ChangeStoreItem (GUIScript.cpp:7511) with SHOP_ID|SHOP_SELECT (GUIDefines.py:305): TOGGLE selected
		item.Flags ^= IE_INV_ITEM.SELECTED;
		redraw();
	}

	function identifyPressed() {
		const pc = storePC(svc).pc;
		const toID = slots.filter((index) => {
			const item = pc?.inventory.getSlotItem(index);
			const flags = eligible(pc, item, session);
			return flags & F.Select && flags & F.ID;
		});
		const endGold = gameGetPartyGold(svc) - session.store.IDPrice * toID.length;
		if (endGold < 0) {
			Log(LogLevel.DEBUG, "GUISTORE", "Identify: insufficient gold for {} item(s)", toID.length);
			showStoreError(svc, getString(storeStrrefs(svc).idtoocostly));
			return;
		}
		for (const index of toID) {
			const result = session.identify(pc, index);
			if (!result.ok) {
				Log(LogLevel.WARNING, "GUISTORE", "Identify failed for slot {} ({})", index, result.reason);
			} else {
				const item = pc.inventory.getSlotItem(index);
				const gameItem = item ? getItemDict(svc.gs, item.ItemResRef) : null; // GemRB.GetItem
				if (textarea) {
					textarea.appendText(getString(gameItem?.ItemNameIdentified ?? -1));
					textarea.appendText("\n\n");
					textarea.appendText(getString(gameItem?.ItemDescIdentified ?? -1));
					textarea.appendText("\n\n\n");
				} else {
					Log(
						LogLevel.WARNING,
						"GUISTORE",
						"IdentifyPressed: identify window has no textarea control 23",
					);
				}
			}
			// GUISTORE.py:1482 — `GemRB.GameSetPartyGold (EndGold)` runs inside the loop,
			// assigning the absolute total `gold - IDPrice * len(toID)` the precheck
			// validated. It is not a per-item debit, so an item whose identify refused is
			// still paid for (ST-21).
			if (svc.game)
				gameSetPartyGold(svc, endGold); // :1484
			else {
				Log(LogLevel.ERROR, "GUISTORE", "IdentifyPressed: no game to charge for slot {}", index);
			}
		}
		update();
	}

	function infoIdentifyWindow(row) {
		// GUISTORE.py:1489–1497 omits TopIndex. Use the same offset as SelectID (:1030).
		const top = Number(svc.getVar?.("TopIndex") ?? 0);
		const slot = Number.isInteger(row)
			? storePC(svc).pc?.inventory.getSlotItem(slots[top + row])
			: null;
		const item = slot && getItemDict(svc.gs, slot.ItemResRef); // GemRB.GetItem
		if (!item) {
			Log(LogLevel.DEBUG, "GUISTORE", "Identify details: no item on row {} at offset {}", row, top);
			return;
		}
		infoWindow(svc, slot, item);
	}

	function update() {
		// GetSlots defaults to filled slots (GUISTORE.py:524, GUIScript.cpp:9012–9069).
		slots = slotIds(svc, svc.GetSlots(storePC(svc).pc, SLOT.INVENTORY));
		setupScrollBar(bar, slots.length - rows, "TopIndex", svc);
		redraw();
	}

	bar.setAction(ControlAction.ValueChange, redraw);
	update();
	return { selectPC: update };
}

/** OpenStoreIdentifyWindow (GUISTORE.py:535) + InitStoreIdentifyWindow alias law. */
export function openStoreIdentifyWindow(svc, button = null) {
	let bound = null;
	const window = createTopWinLoader(
		svc,
		storeWindowIDs(svc).ident,
		"GUISTORE",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(win) => {
			bound = bindStoreIdentifyWindow(win, svc.getView?.("WIN_STORE") ?? null, svc);
			positionStoreWinRelativeTo(win);
		},
		() => bound?.selectPC(),
		false,
		storeWindowPlacement(svc),
	)(button);
	return window;
}

/** GetRealCurePrice (GUISTORE.py:1735–1747): raisdead.2da prices the raise-dead
 * spells by the selected PC's class level sum. */
function realCurePrice(cure, pc, svc) {
	const table = svc.gameData?.loadTable?.("raisdead", true) ?? null;
	if (!table) {
		// Upstream would fail on the None.GetValue; the port falls back to the STO price
		// (rule 12: a fallback is still a refusal and must name itself).
		Log(
			LogLevel.WARNING,
			"GUISTORE",
			"GetRealCurePrice: raisdead.2da is unavailable; using the STO price {} for {}",
			cure.Price,
			cure.CureResRef,
		);
		return cure.Price;
	}
	const levelSum = pc?.getStat?.(IE.IE_CLASSLEVELSUM) ?? 0;
	const raising = Number(table.queryField(String(levelSum), "VALUE") ?? 0);
	const ref = String(cure.CureResRef).toLowerCase();
	if (ref === "sppr504") return raising;
	if (ref === "sppr712") return Math.floor((150 * raising) / 100);
	return cure.Price;
}

const INVALID_STRREF = 0xffffffff;

/**
 * GetSpellDesc (GUIScript.cpp:7818–7825, used by GetStoreCure at :7857–7858): a store
 * cure's description is `speldesc.2da`'s DESCRIPTION column, **not** the SPL's own
 * description — the temple list and the cure modal therefore show different strings in
 * the original. A missing table yields INVALID (nothing drawn), exactly like upstream.
 */
function spellDescRef(ref, svc) {
	const table = svc.gameData?.loadTable?.("speldesc", true) ?? null;
	if (!table) return INVALID_STRREF;
	const value = table.queryFieldAsStrRef?.(String(ref).toUpperCase(), "DESCRIPTION");
	return value === undefined || value === null ? INVALID_STRREF : Number(value) >>> 0;
}

/** bindStoreHealWindow (GUISTORE.py:704–738 init, :747–801 update/redraw,
 * :1735–1747 price, :1841–1907 info/purchase; BG2/EE ids: HWSBAR 7, HEALBTN 5, HWTA
 * 23, HWPRICE 0x10000003, gold 0x10000001, title 0x10000000, rows 8+i, labels
 * 0x1000000c+i). */
export function bindStoreHealWindow(win, footer, svc) {
	// GUISTORE.py:195 — `Store` is the module global; no store member is read off the svc
	// bag (r2101).
	if (!storeSession) {
		Log(LogLevel.ERROR, "GUISTORE", "store pane bound without a session");
		return;
	}
	const session = storeSession;
	const { getString } = svc;
	const rows = itemButtonCount(svc);
	viewAddAlias(win, "WINHEAL", 0, false);
	placePage(win, svc, "storeCures");
	const bar = win.getControl(7);
	const heal = win.getControl(5);
	const textarea = win.getControl(23);
	if (isAnyEE(svc)) insetParchment(textarea);
	const priceLabel = win.getControl(0x10000003);

	// Upstream binds the radio bar in OpenStoreWindow (:239–257), after the bar exists.
	if (footer) bindStoreFooter(footer, svc, () => win.close(), "cures");
	heal.setText(getString(textRef(svc, storeStrrefs(svc).heal)));
	heal.setAction(ControlAction.Click, buyHeal);

	// GUISTORE.py:753–755 — the cure rows' caption ids: 0x1000000c normally, +1 on IWD2
	// ("grrr") and 0x10000008 on PST.
	const labelBase = isIWD2(svc) ? 0x1000000d : isPST(svc) ? 0x10000008 : 0x1000000c;
	const initialIndex = svc.getVar?.("Index") ?? 0;
	const rowButtons = Array.from({ length: rows }, (_, i) => {
		const button = win.getControl(8 + i);
		button.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
		button.bindDictVariable("Index", i);
		button.setAction(ControlAction.Click, () => {
			svc.setVar?.("Index", i);
			update();
		});
		button.setAction(ControlAction.RightClick, () => {
			// Button.cpp:501–505 only toggles a radio button on primary clicks.
			// GUISTORE.py:1844–1847 reads Index, so set it from the clicked row here.
			svc.setVar?.("Index", i);
			infoHealWindow();
		});
		return { button, label: rowName(svc, win, labelBase + i) };
	});
	svc.setVar?.("Index", initialIndex);
	// GUISTORE.py:740–743 — bind TopIndex and forward the cure column's wheel input.
	setupScrollBar(bar, session.store.CuresCount - rows, "TopIndex", svc);
	if (bar) {
		addScrollbarProxy(win, bar, rowButtons[0].button);
		bar.setAction(ControlAction.ValueChange, update);
	}

	function cureTarget(spell) {
		return spell.ext_headers?.[0]?.Target ?? spell.extHeaders?.[0]?.Target ?? 0;
	}

	function canReceiveCure(pc, spell) {
		if (!pc || !spell) return false;
		// GUISTORE.py:768–781 — the IWD1 and PST data skip this target check.
		const dead = Boolean(pc.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD);
		return isIWD1(svc) || isPST(svc) || dead === (cureTarget(spell) === 3);
	}

	function update() {
		const store = session.store;
		const title = storeTitleText(svc, getString, store.StoreName);
		if (title !== null) win.getControl(0x10000000).setText(title);
		win.getControl(0x10000001).setText(String(gameGetPartyGold(svc)));

		const pc = storePC(svc).pc;
		const top = Number(svc.getVar?.("TopIndex") ?? 0);
		const index = Number(svc.getVar?.("Index") ?? 0) + top;
		let description = "";
		let price = "0";
		let canBuy = false;

		for (const [i, row] of rowButtons.entries()) {
			const cure = store.getCure(top + i);
			if (cure) {
				const spell = svc.getSpell?.(cure.CureResRef) ?? null;
				setSpellIcon(svc.gs, row.button, cure.CureResRef, 1);
				row.button.setFlags(ButtonFlags.NO_IMAGE, BitOp.NAND);
				row.button.setFlags(ButtonFlags.PICTURE, BitOp.OR);
				const available = canReceiveCure(pc, spell);
				if (!available) {
					row.button.setDisabled(true);
					row.button.setBorder(0, { r: 200, g: 0, b: 0, a: 100 }, true, true);
				} else {
					row.button.setDisabled(false);
					row.button.setBorder(0, null, false, false);
				}
				const curePrice = String(realCurePrice(cure, pc, svc));
				svc.SetToken?.("ITEMNAME", getString(spell?.SpellName ?? -1));
				svc.SetToken?.("ITEMCOST", curePrice);
				row.label.setText(keepPriceWhole(row.label, getString(storeStrrefs(svc).itemnamecost)));
				if (top + i === index) {
					// GUISTORE.py:784–786 — `TextArea.SetText (Cure['Description'])`, i.e.
					// GetStoreCure's speldesc lookup (GUIScript.cpp:7858), not the SPL's desc.
					description = getString(spellDescRef(cure.CureResRef, svc));
					price = curePrice;
					canBuy = available;
				}
			} else {
				row.button.setDisabled(true);
				row.button.setFlags(ButtonFlags.NO_IMAGE, BitOp.OR);
				row.button.setFlags(ButtonFlags.PICTURE, BitOp.NAND);
				row.button.setBorder(0, null, false, false);
				row.label.setText("");
			}
		}
		textarea?.setText?.(description);
		priceLabel.setText(price);
		// Port correction to GUISTORE.py:788–794: scrolling can put a shaded
		// cure under the selected row. Apply the same target check to Heal.
		heal.setDisabled(!canBuy);
		win.redrawControls("Index");
	}

	function buyHeal() {
		const top = Number(svc.getVar?.("TopIndex") ?? 0);
		const index = Number(svc.getVar?.("Index") ?? 0) + top;
		const cure = session.store.getCure(index);
		if (!cure) {
			Log(LogLevel.WARNING, "GUISTORE", "BuyHeal: cure {} is missing", index);
			return;
		}
		const pc = storePC(svc).pc;
		const spell = svc.getSpell?.(cure.CureResRef) ?? null;
		if (!canReceiveCure(pc, spell)) {
			Log(
				LogLevel.WARNING,
				"GUISTORE",
				"BuyHeal: cure {} is unavailable for the selected character",
				cure.CureResRef,
			);
			update();
			return;
		}
		const gold = gameGetPartyGold(svc);
		const price = realCurePrice(cure, pc, svc);
		if (gold < price) {
			showStoreError(svc, getString(storeStrrefs(svc).spelltoocostly));
			return;
		}
		// GUISTORE.py:1886 — `GemRB.GameSetPartyGold (gold - price)` (STORE17-F1, r2107).
		session.setPartyGold(gold - price);
		const target = cureTarget(spell);
		// GUISTORE.py:1888–1895: non-living spells cast from the store owner so the
		// temple teleport works; everything else casts from the PC itself. Upstream passes
		// `Store['StoreOwner']` (an id) as ApplySpell's casterID and lets the binding resolve
		// it (GET_ACTOR_GLOBAL + the FindPC/area/game chain, GUIScript.cpp:11329–11337), so
		// the port does not look the actor up itself.
		const ownerId = target === 3 ? (session.store.StoreOwnerID ?? 0) : 0;
		svc.ApplySpell?.(pc, cure.CureResRef, ownerId);
		// Sound: GUISTORE.py:1897–1904 — storespl.2da's SOUND when that table is loaded
		// (everything but IWD2, :206–209), otherwise the PST speldesc SOUND_EFFECT, and
		// only when neither table exists the spell's own completion sound.
		const ref = String(cure.CureResRef).toUpperCase();
		const iwd2 = isIWD2(svc) || svc?.isIWD2 === true;
		const spellTable = iwd2 ? null : (svc.gameData?.loadTable?.("storespl", true) ?? null);
		const cureTable =
			spellTable || !isPST(svc) ? null : (svc.gameData?.loadTable?.("speldesc", true) ?? null);
		let sound;
		if (spellTable) sound = spellTable.queryField(ref, "SOUND");
		else if (cureTable) sound = cureTable.queryField(ref, "SOUND_EFFECT");
		else sound = spell?.CompletionSound ?? "";
		if (sound) svc.playSound?.(sound);
		update();
	}

	function infoHealWindow() {
		const index = Number(svc.getVar?.("Index") ?? 0) + Number(svc.getVar?.("TopIndex") ?? 0);
		const cure = session.store.getCure(index);
		if (!cure) {
			Log(LogLevel.WARNING, "GUISTORE", "InfoHealWindow: cure {} is missing", index);
			return;
		}
		update();
		// InfoHealWindow (GUISTORE.py:1841–1873): the cureinfo modal, GUISTORE:14.
		const dialog = svc.loadWindow?.(
			storeWindowIDs(svc).cureinfo,
			"GUISTORE",
			storeWindowPlacement(svc),
		);
		if (!dialog) {
			Log(
				LogLevel.WARNING,
				"GUISTORE",
				"InfoHealWindow: could not open GUISTORE:14 for {}",
				cure.CureResRef,
			);
			return;
		}
		const spell = svc.getSpell?.(cure.CureResRef) ?? null;
		dialog.getControl(0x10000000).setText(getString(spell?.SpellName ?? -1));
		const icon = dialog.getControl(2);
		setSpellIcon(svc.gs, icon, cure.CureResRef, 1);
		showDescription(dialog.getControl(3), getString(spell?.SpellDesc ?? -1), svc);
		press(dialog, 5, getString(storeStrrefs(svc).done), () => dialog.close());
		dialog.displayModal(ModalShadow.Gray);
	}

	update();
	return { selectPC: update };
}

/** OpenStoreHealWindow (GUISTORE.py:805, the cure-count math at :742–743; InitStoreHealWindow alias law). */
export function openStoreHealWindow(svc, button = null) {
	let bound = null;
	const window = createTopWinLoader(
		svc,
		storeWindowIDs(svc).heal,
		"GUISTORE",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(win) => {
			bound = bindStoreHealWindow(win, svc.getView?.("WIN_STORE") ?? null, svc);
			positionStoreWinRelativeTo(win);
		},
		() => bound?.selectPC(),
		false,
		storeWindowPlacement(svc),
	)(button);
	return window;
}

/** IncreaseReputation (GUIScript.cpp:4863–4880): the donation must reach the
 * repmod.2da limit (row 8) before reputation row 4 raises it. */
function increaseReputation(svc, donation) {
	const limit = svc.gameData?.getReputationMod?.(8) ?? 0;
	if (limit > donation) return 0;
	const increase = svc.gameData?.getReputationMod?.(4) ?? 0;
	if (increase) svc.game?.setReputation((svc.game?.reputation ?? 0) + increase);
	return increase;
}

/** bindStoreDonateWindow (GUISTORE.py:634–686 init, :688–698 update,
 * :1805–1838 DonateGold; BG2 ids: DONATE 3, field 5, + 6, − 7, title
 * 0x10000007, gold 0x10000008, graphics 10). */
export function bindStoreDonateWindow(win, footer, svc) {
	// GUISTORE.py:195 — `Store` is the module global; no store member is read off the svc
	// bag (r2101).
	if (!storeSession) {
		Log(LogLevel.ERROR, "GUISTORE", "store pane bound without a session");
		return;
	}
	const session = storeSession;
	const { getString } = svc;
	viewAddAlias(win, "WINDONAT", 0, false);
	placePage(win, svc, "storeDonate");
	const textarea = win.getControl(0);
	const graphics = win.getControl(10);
	const donate = win.getControl(3);
	const field = win.getControl(5);

	if (footer) bindStoreFooter(footer, svc, () => win.close(), "donate");
	if (graphics) {
		graphics.setFlags(ButtonFlags.PICTURE, BitOp.OR);
		graphics.setState(ButtonState.LOCKED);
	}
	donate.setText(getString(storeStrrefs(svc).donate));
	donate.setAction(ControlAction.Click, () => donateGold(svc));
	donate.makeDefault(); // GUISTORE.py:655–666 — Enter submits from the numeric field.

	field.setText("0");
	// Port deviation (rule 25; DONATE-ZERO-1): a click puts the caret before the lone "0"
	// (TextContainer.cpp:845–850), so typing 500 made 5000, cut to the whole purse. The first
	// digit takes the zero's place.
	let shown = "0";
	field.setAction(TextEdit.Action.Change, () => {
		const text = field.queryText();
		const beforeZero = shown === "0" && field.textContainer.cursorPos === 1;
		if (beforeZero && /^[1-9]0$/.test(text)) field.setText(text[0]);
		update();
	});
	field.setFlags(TextEditFlags.Alpha, BitOp.NAND); // numeric-only entry (GUISTORE.py:662)
	win.setFocused(field);

	// QueryInteger (GUIClasses.py:266) — an empty or non-numeric entry reads 0, where
	// `Number(text)` is NaN and made "+" write "NaN" into the field (DT-1, r1922).
	const queryInteger = () => {
		const value = Number.parseInt(field.queryText?.() ?? "", 10);
		return Number.isFinite(value) ? value : 0;
	};
	const setAmount = (amount) => {
		const max = gameGetPartyGold(svc);
		let number = Number.isFinite(amount) ? amount : 0;
		if (number < 0) number = 0;
		else if (number > max) number = max;
		field.setText(String(number));
		donate.setDisabled(!number);
		shown = String(number);
	};
	const plus = win.getControl(6);
	const minus = win.getControl(7);
	plus.setAction(ControlAction.Click, () => setAmount(queryInteger() + 1));
	plus.setActionInterval(50);
	minus.setAction(ControlAction.Click, () => setAmount(queryInteger() - 1));
	minus.setActionInterval(50);

	function update() {
		const title = storeTitleText(svc, getString, session.store.StoreName);
		if (title !== null) win.getControl(0x10000007).setText(title);
		win.getControl(0x10000008).setText(String(gameGetPartyGold(svc)));
		// int("0"+text) tolerates empty/garbage entries the way upstream does.
		let donation = queryInteger();
		const gold = gameGetPartyGold(svc);
		if (donation > gold) {
			donation = gold;
			field.setText(String(gold));
		}
		donate.setDisabled(!donation);
		shown = field.queryText();
	}

	function donateGold(svcInner) {
		if (textarea) {
			// GUISTORE.py:1809 — `SetFlags(IE_GUI_TEXTAREA_AUTOSCROLL)` goes through
			// View_SetFlags (GUIScript.cpp:2291–2311), whose Operation defaults to SET: the
			// flag word is *replaced*, not or-ed (RS-4).
			textarea.setFlags(TextAreaFlags.AutoScroll, BitOp.SET);
		} else {
			Log(LogLevel.WARNING, "GUISTORE", "DonateGold: donate window has no textarea control 0");
		}
		if (graphics) setAnimation(svcInner.gs, graphics, "DONATE", 0, AnimationFlags.Once);
		const donation = queryInteger();

		// Donations can buy a rumour (donarumr.2da factor, capped at 100 —
		// GUISTORE.py:1818–1824, the cap is from the original).
		const rumourTable = svcInner.gameData?.loadTable?.("donarumr", true) ?? null;
		const factor = Number(rumourTable?.queryField("RUMORRATE", "VALUE") ?? 0);
		const chance = Math.min(factor * donation, 100);
		const text = svcInner.GetRumour?.(chance, session.store.RumoursTemple ?? "") ?? -1;
		// GUISTORE.py:1825 — `GemRB.GameSetPartyGold (gold - donation)` (STORE17-F1, r2107).
		session.setPartyGold(gameGetPartyGold(svcInner) - donation);
		const good = increaseReputation(svcInner, donation);
		if (textarea) {
			textarea.appendText(
				getString(good ? storeStrrefs(svcInner).donorgood : storeStrrefs(svcInner).donorfail),
			);
			textarea.appendText("\n\n");
			if (text > -1) {
				textarea.appendText(getString(text));
				textarea.appendText("\n\n");
			}
		}

		svcInner.playSound?.(good ? DS.DS_DONATE1 : DS.DS_DONATE2);
		update();
	}

	update();
	return { selectPC: update };
}

/** OpenStoreDonateWindow (GUISTORE.py:702). */
export function openStoreDonateWindow(svc, button = null) {
	let bound = null;
	const window = createTopWinLoader(
		svc,
		storeWindowIDs(svc).donate,
		"GUISTORE",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(win) => {
			bound = bindStoreDonateWindow(win, svc.getView?.("WIN_STORE") ?? null, svc);
			positionStoreWinRelativeTo(win);
		},
		() => bound?.selectPC(),
		false,
		storeWindowPlacement(svc),
	)(button);
	return window;
}

/** bindStoreRumourWindow (GUISTORE.py:807–848 init, :850–887 update,
 * :1909–1933 GulpDrink). */
export function bindStoreRumourWindow(win, footer, svc) {
	// GUISTORE.py:195 — `Store` is the module global; no store member is read off the svc
	// bag (r2101).
	if (!storeSession) {
		Log(LogLevel.ERROR, "GUISTORE", "store pane bound without a session");
		return;
	}
	const session = storeSession;
	const { getString } = svc;
	const pst = isPST(svc);
	const iwd2 = isIWD2(svc);
	const bg1 = isBG1(svc);
	const rows = itemButtonCount(svc) + 1; // ItemButtonCount + 1 (GUISTORE.py:850–855)
	viewAddAlias(win, "WINRUMOR", 0, false);
	// GUISTORE.py:807–818 — PST remaps the title/gold labels (its window has no 0x10000011
	// pair) and drops control 16; every other game aliases the two high labels.
	const titleId = pst ? 0x1000000a : 0x10000011;
	const goldId = pst ? 0x1000000b : 0x10000012;
	if (pst) deleteControl(win, 16, "GUISTORE");
	const titleLabel = win.getControl(titleId);
	const goldLabel = win.getControl(goldId);
	if (!titleLabel)
		Log(LogLevel.WARNING, "GUISTORE", "Rumour window has no title control {}", titleId);
	if (!goldLabel) Log(LogLevel.WARNING, "GUISTORE", "Rumour window has no gold control {}", goldId);
	const textarea = win.getControl(13); // GUISTORE.py:1912 — rumour and refusal text
	// GUISTORE.py:826–830: the "rumors" caption goes on control 13 for IWD2 and PST,
	// on control 11 everywhere else — that control *is* the pane's text area on BG2.
	const caption = win.getControl(iwd2 || pst ? 13 : 11);
	const quality = win.getControl(12);
	// GUISTORE.py:821–824 — the five classic price labels are deleted unless IWD2 or BG1
	// fills them. (An earlier port revision hid them for every game, keeping them alive
	// under BG1's own price path; Window.DeleteControl now exists — see RS-2.)
	if (!(iwd2 || bg1)) {
		for (let i = 0; i < 5; i++) deleteControl(win, 0x10000005 + i, "GUISTORE");
	}
	if (caption) caption.setText(getString(storeStrrefs(svc).rumors));
	else {
		Log(
			LogLevel.WARNING,
			"GUISTORE",
			"Rumour window has no caption control {}",
			iwd2 || pst ? 13 : 11,
		);
	}
	// GUISTORE.py:827–832 — the tavern-quality BAM is loaded for BG1 and BG2/EE only.
	if (bg1 || hasBG2Pages(svc)) {
		if (quality) {
			// Tavern quality image: TVRNQUL0–3 chosen by flags bits 9–10.
			setSprites(svc.gs, quality, `TVRNQUL${(session.store.Flags >> 9) & 3}`, 0, 0, 0, 0, 0);
			quality.setState(ButtonState.LOCKED);
		} else {
			Log(LogLevel.WARNING, "GUISTORE", "Rumour window has no tavern-quality control 12");
		}
	}
	// Deviation (documented in docs/engine/decisions.md, RS-3): GUISTORE.py:834–845 arms
	// the drink list through control 5 and a `StoreDrinkCount - 5` range. On BG2:EE's
	// GUISTORE window 8 control 5 is the sixth *drink row*; the authored scrollbar follows
	// the rows (control 7 = ItemButtonCount + 1), so the port takes that control and gives
	// it the range that matches the visible rows. Measured from the shipped CHU.
	placePage(win, svc, "storeDrinks");
	const bar = win.getControl(rows);
	bar?.setVisible(true); // "falsely linked to a TextArea" (:834–836)
	setupScrollBar(bar, session.store.DrinksCount - rows, "TopIndex", svc); // GUISTORE.py:841–845
	// GUISTORE.py:852–859 — BG2/EE and PST list the drinks on controls 0..rows−1; IWD2
	// starts at control 40 and keeps one extra row.
	const offset = iwd2 ? 40 : 0;
	const drinkButtonCount = rows + (iwd2 ? 1 : 0);
	const rowButtons = [];
	for (let i = 0; i < drinkButtonCount; i++) {
		const button = win.getControl(i + offset);
		if (!button) {
			Log(LogLevel.WARNING, "GUISTORE", "Rumour window has no drink row control {}", i + offset);
			rowButtons.push(null);
			continue;
		}
		button.bindDictVariable("Index", i);
		button.setAction(ControlAction.Click, () => gulpDrink(svc, i));
		rowButtons.push(button);
	}

	bar?.setAction(ControlAction.ValueChange, update);

	function update() {
		const title = storeTitleText(svc, getString, session.store.StoreName);
		if (title !== null) titleLabel?.setText(title);
		goldLabel?.setText(String(gameGetPartyGold(svc)));
		const top = Number(svc.getVar?.("TopIndex") ?? 0);
		for (const [i, button] of rowButtons.entries()) {
			if (!button) continue;
			const drink = session.store.getDrink(top + i);
			// GUISTORE.py:861–886 — IWD2 and BG1 draw the price in a separate label;
			// every other game shows the `itemnamecost` caption with the two tokens.
			const costLabel = iwd2
				? win.getControl(0x10000000 + 29 + i)
				: bg1
					? win.getControl(0x10000005 + i)
					: null;
			if (drink) {
				if (iwd2) {
					button.setText(getString(drink.DrinkName));
					costLabel?.setText(String(drink.Price));
				} else {
					svc.SetToken?.("ITEMNAME", getString(drink.DrinkName));
					svc.SetToken?.("ITEMCOST", String(drink.Price));
					button.setText(getString(storeStrrefs(svc).itemnamecost));
					if (bg1) {
						// :872–875 — BG1 overwrites the caption with the drink's own name
						// and writes the price beside it.
						costLabel?.setText(String(drink.Price));
						button.setText(getString(drink.DrinkName));
					}
				}
				button.setState(ButtonState.ENABLED);
			} else {
				button.setText("");
				button.setDisabled(true);
				if (iwd2 || bg1) costLabel?.setText("");
			}
		}
	}

	function gulpDrink(svcInner, row) {
		if (textarea) {
			// GUISTORE.py:1914 — `SetFlags(IE_GUI_TEXTAREA_AUTOSCROLL)` replaces the flag
			// word (View_SetFlags defaults to SET, GUIScript.cpp:2291–2311), it does not
			// or it in (RS-4).
			textarea.setFlags(TextAreaFlags.AutoScroll, BitOp.SET);
		} else {
			Log(LogLevel.WARNING, "GUISTORE", "GulpDrink: rumour window has no textarea control 13");
		}
		const pc = storePC(svcInner).pc;
		if (!pc) {
			Log(LogLevel.WARNING, "GUISTORE", "GulpDrink: no selected PC");
			return;
		}
		// GUISTORE.py:1913 — GetPlayerStat(pc, IE_INTOXICATION, 1) reads the BASE stat
		// (GUIScript.cpp:6140–6153); :1924 SetPlayerStat writes the base stat too (F3).
		const intox = pc.getBase?.(IE.IE_INTOXICATION) ?? pc.getStat(IE.IE_INTOXICATION) ?? 0;
		if (intox > 80) {
			// Too drunk (:1914–1917): the drink is refused, no gold is spent.
			if (textarea) {
				textarea.appendText(getString(storeStrrefs(svcInner).toodrunk));
				textarea.appendText("\n\n");
			}
			return;
		}
		const index = Number(svcInner.getVar?.("TopIndex") ?? 0) + row;
		const drink = session.store.getDrink(index);
		if (!drink) {
			Log(LogLevel.WARNING, "GUISTORE", `GulpDrink: no drink at index ${index}`);
			return;
		}
		const purchase = session.buyDrink(index);
		if (!purchase.ok) {
			if (purchase.reason === "gold")
				showStoreError(svcInner, getString(storeStrrefs(svcInner).drinktoocostly));
			else Log(LogLevel.WARNING, "GUISTORE", "GulpDrink {} refused: {}", index, purchase.reason);
			return;
		}
		// GulpDrink law (:1923–1925): intoxication rises by the drink's Strength.
		pc.setBase(IE.IE_INTOXICATION, intox + drink.Strength);
		const text = svcInner.GetRumour?.(drink.Strength, session.store.RumoursTavern ?? "") ?? -1;
		if (text > -1 && textarea) {
			textarea.appendText(getString(text));
			textarea.appendText("\n\n");
		}
		svcInner.PlaySound?.(DS.DS_DRUNK); // GUISTORE.py:1932
		update();
	}

	update();
	return { selectPC: update };
}

/** OpenStoreRumourWindow (GUISTORE.py:888–889). */
export function openStoreRumourWindow(svc, button = null) {
	let bound = null;
	const window = createTopWinLoader(
		svc,
		storeWindowIDs(svc).rumour,
		"GUISTORE",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(win) => {
			bound = bindStoreRumourWindow(win, svc.getView?.("WIN_STORE") ?? null, svc);
			positionStoreWinRelativeTo(win);
		},
		() => bound?.selectPC(),
		false,
		storeWindowPlacement(svc),
	)(button);
	return window;
}

/** GUISTORE.py:79–90 — the store-type icons and, on PST, the seven footer buttons' BAMs. */
const STOREBAMS_CLASSIC = ["STORSTOR", "STORTVRN", "STORINN", "STORTMPL", "STORBAG", "STORBAG"];
const STOREBAMS_IWD1 = ["STORSTOR", "STORTVRN", "STORINN", "STORTMPL", "STORSTOR", "STORSTOR"];
const STOREBAMS_PST = ["SSBBS", "SSBIDNT", "SSBSTEL", "SSBHEAL", "SSBDON", "SSBRMR", "SSBRENT"];

/** GUISTORE.py:71 / :84 — the footer tooltips; PST has its own seven. */
const STORETIPS_CLASSIC = [14288, 14292, 14291, 12138, 15013, 14289, 14287];
const STORETIPS_PST = [44970, 44971, 44972, 67294, 45121, 45119, 45120];

/** GUISTORE.py:74 / :87 — the window ids. PST's CHU numbers its windows differently; the port
 * hard-coded the BG2 column, so every PST store page loaded the wrong window (CHU-71). */
const WINDOW_IDS_CLASSIC = {
	shop: 2,
	ident: 4,
	steal: 6,
	donate: 9,
	heal: 5,
	rumour: 8,
	rent: 7,
	iteminfo: 12,
	cureinfo: 14,
	rentconfirm: 11,
	error: 10,
};
const WINDOW_IDS_PST = {
	shop: 4,
	ident: 5,
	steal: 7,
	donate: 10,
	heal: 6,
	rumour: 9,
	rent: 8,
	iteminfo: 13,
	cureinfo: 13,
	rentconfirm: 12,
	error: 11,
};

/** GUISTORE.py:75 / :88 — the strrefs, with BG1's heal button reusing "buy" (:92–93). */
const STRREFS_CLASSIC = {
	done: 11973,
	cancel: 13727,
	buy: 13703,
	sell: 13704,
	identify: 14133,
	steal: 14179,
	donate: 15101,
	heal: 8786,
	rumors: 14144,
	rent: 14293,
	itemnamecost: 10162,
	restedfor: 16476,
	rest: 17199,
	confirmrest: 15358,
	itemstoocostly: 11047,
	spelltoocostly: 11048,
	drinktoocostly: 11049,
	toodrunk: 10832,
	idtoocostly: 11050,
	roomtoocostly: 11051,
	donorgood: 10468,
	donorfail: 10469,
};
const STRREFS_PST = {
	done: 1403,
	cancel: 4196,
	identify: 44971,
	buy: 45303,
	sell: 45304,
	steal: 45305,
	rent: 45306,
	donate: 45307,
	heal: 8836,
	rumors: 0,
	itemnamecost: 45374,
	restedfor: 19262,
	rest: 4242,
	confirmrest: 4241,
	itemstoocostly: 50081,
	spelltoocostly: 50082,
	drinktoocostly: 50083,
	toodrunk: 0,
	idtoocostly: 50084,
	roomtoocostly: 50085,
	donorgood: 26914,
	donorfail: 26914,
};
const STRREFS_BG1 = { ...STRREFS_CLASSIC, heal: STRREFS_CLASSIC.buy };

/** The module's `windowIDs` for this game (GUISTORE.py:74, :87). */
export function storeWindowIDs(svc) {
	return isPST(svc) ? WINDOW_IDS_PST : WINDOW_IDS_CLASSIC;
}

/** The module's `strrefs` for this game (GUISTORE.py:75, :88, :92–93). */
export function storeStrrefs(svc) {
	if (isPST(svc)) return STRREFS_PST;
	return isBG1(svc) ? STRREFS_BG1 : STRREFS_CLASSIC;
}

/** BG2/BG2:EE room tables (GUISTORE.py:72–73). */
/** The room name/description strrefs: GUISTORE.py:72–73, with PST's own pair at
 * :85–86. IWD1/IWD2 use the classic tuple (they only remap their CHUs, not the text). */
const roomNamesClassic = [14294, 14295, 14296, 14297];
const roomDescClassic = [17389, 17517, 17521, 17519];
const roomNamesPST = [45308, 45310, 45313, 45316];
const roomDescPST = [66865, 66866, 66867, 66868];

/** bindStoreRentWindow (GUISTORE.py:891–936 init, :938–964 update,
 * RentRoom :1968–1997 and RentConfirm :1938–1966). BG2 ids: room icons 0–3, radio
 * labels 4–7, RentBTN 11, RENTTA 12, title 0x10000008, gold 0x10000009,
 * RENTLBL 0x1000000d; PST remaps RentBTN 8 / RENTTA 9 / title 0x1000000a /
 * gold 0x1000000b / RENTLBL 0x1000000c (:894–902). */
export function bindStoreRentWindow(win, footer, svc) {
	// GUISTORE.py:195 — `Store` is the module global; no store member is read off the svc
	// bag (r2101).
	if (!storeSession) {
		Log(LogLevel.ERROR, "GUISTORE", "store pane bound without a session");
		return;
	}
	const session = storeSession;
	const { getString } = svc;
	const pst = isPST(svc);
	const roomNames = pst ? roomNamesPST : roomNamesClassic;
	const roomDesc = pst ? roomDescPST : roomDescClassic;
	viewAddAlias(win, "WINRENT", 0, false);
	placePage(win, svc, "storeRooms");
	const rentBtn = win.getControl(pst ? 8 : 11);
	const rentTA = win.getControl(pst ? 9 : 12);
	const rentLbl = win.getControl(pst ? 0x1000000c : 0x1000000d);
	const titleId = pst ? 0x1000000a : 0x10000008;
	const goldId = pst ? 0x1000000b : 0x10000009;
	const titleLabel = win.getControl(titleId);
	const goldLabel = win.getControl(goldId);
	if (!titleLabel)
		Log(LogLevel.WARNING, "GUISTORE", "Rent window has no title control {}", titleId);
	if (!goldLabel) Log(LogLevel.WARNING, "GUISTORE", "Rent window has no gold control {}", goldId);
	if (footer) bindStoreFooter(footer, svc, () => win.close(), "rooms");

	// GUISTORE.py:907–914 — RentIndex is seeded *before* the SetVarAssoc loop, and the
	// seed's test is `Store['StoreRoomPrices'][i] or 0 >= 0`. The store dictionary spells
	// an unavailable room as None (GUIScript.cpp:7147–7159), which `or 0` turns into 0,
	// so the seed always lands on tier 0; the loop below then overwrites it with the last
	// tier that has a truthy price (SetVarAssoc writes the variable back, GUIScript.cpp
	// :1872–1883). Pinned by r1924-store-rent.test.js (RT-1).
	let rentIndex = 0;
	for (let tier = 0; tier < 4; tier++) {
		const ok = session.getRoomPrice(tier) ?? 0; // None → 0
		if (ok >= 0) {
			rentIndex = tier;
			break;
		}
	}
	svc.setVar?.("RentIndex", rentIndex);

	const bg1 = isBG1(svc);
	for (let i = 0; i < 4; i++) {
		const price = session.getRoomPrice(i); // None when the AvailableRooms bit is clear
		const icon = win.getControl(i);
		const radio = win.getControl(i + 4);
		if (radio) {
			radio.setText(getString(roomNames[i]));
			radio.setFlags(ButtonFlags.RADIOBUTTON, BitOp.OR);
			// GUISTORE.py:929–932 — BG1's room label needs its own sprites.
			if (bg1) setSprites(svc.gs, radio, "GUISTROC", 0, 1, 2, 0, 3);
		}
		for (const [label, button] of [
			["icon", icon],
			["radio", radio],
		]) {
			if (!button) {
				Log(LogLevel.WARNING, "GUISTORE", "Rent window has no room {} control {}", label, i);
				continue;
			}
			if (!price) {
				// :920–922/:932–934 — `if not ok`, i.e. a None *or zero* price is disabled.
				button.setState(ButtonState.DISABLED);
				continue;
			}
			button.bindDictVariable("RentIndex", i);
			button.setAction(ControlAction.Click, () => {
				svc.setVar?.("RentIndex", i);
				update();
			});
		}
	}

	rentBtn?.setText(getString(storeStrrefs(svc).rent));
	rentBtn?.setAction(ControlAction.Click, () => rentRoom(svc));
	if (!rentBtn) Log(LogLevel.WARNING, "GUISTORE", "Rent window has no RENTBTN control");

	function update() {
		const portwin = view("PORTWIN", svc);
		if (portwin) portwin.setDisabled(true); // :939–941
		const title = storeTitleText(svc, getString, session.store.StoreName);
		if (title !== null) titleLabel?.setText(title);
		goldLabel?.setText(String(gameGetPartyGold(svc)));
		const index = svc.getVar?.("RentIndex");
		// Synchronize the authored radios after a scripted RentIndex write.
		// SetVar does not redraw the controls bound through SetVarAssoc.
		win.redrawControls("RentIndex");
		// GUISTORE.py:952–963 — `if RentIndex is not None:`; the price is read again from
		// the store dictionary, where an unavailable room is None → `or 0` → 0.
		if (index !== null && index !== undefined && rentBtn) {
			if (rentTA) {
				// Python's negative index wraps (:958); a -1 seed reaches the last room.
				const descIndex = ((Number(index) % 4) + 4) % 4;
				rentTA.setText(getString(roomDesc[descIndex]));
			}
			rentLbl?.setText(String(session.getRoomPrice(index) ?? 0));
			rentBtn.setState(ButtonState.ENABLED);
		} else {
			rentLbl?.setText("0");
			rentBtn?.setState(ButtonState.DISABLED);
		}
	}

	async function rentRoom(svcInner) {
		const index = svcInner.getVar?.("RentIndex");
		const price = session.getRoomPrice(index);
		// Port guard (deviation RT-2): upstream (:1970–1980) reads `StoreRoomPrices[RentIndex] or 0`
		// and would open the confirm modal for 0 gold when the tier is unavailable, then rest the
		// party for free. The port refuses with a log instead; the pane's own enable law already
		// keeps an unavailable tier out of reach, so this is only a scripted-write backstop.
		if (price === null || price < 0) {
			Log(
				LogLevel.WARNING,
				"GUISTORE",
				"RentRoom: room {} is unavailable at {}",
				index,
				session.store.Name,
			);
			return;
		}
		const gold = gameGetPartyGold(svcInner);
		if (gold < price) {
			showStoreError(svcInner, getString(storeStrrefs(svcInner).roomtoocostly)); // roomtoocostly
			return;
		}

		if (!asksToConfirm(svcInner)) {
			rentBtn?.setDisabled(true); // as RT-3 below; no second night while the first one passes
			await rentConfirm(svcInner, null, index);
			rentBtn?.setDisabled(false);
			update();
			return;
		}
		// RentRoom (GUISTORE.py:1978–1997): the GUISTORE:11 confirm modal.
		const confirm = svcInner.loadWindow?.(storeWindowIDs(svcInner).rentconfirm, "GUISTORE");
		if (!confirm) {
			Log(LogLevel.WARNING, "GUISTORE", "RentRoom: GUISTORE:11 rent confirm window missing");
			return;
		}
		press(confirm, 0, getString(storeStrrefs(svcInner).rest), () =>
			rentConfirm(svcInner, confirm, index),
		).makeDefault();
		press(confirm, 1, getString(storeStrrefs(svcInner).cancel), () => confirm.close()).makeEscape();
		confirm.getControl(3)?.setText(getString(storeStrrefs(svcInner).confirmrest));
		confirm.displayModal(ModalShadow.Gray);
	}

	async function rentConfirm(svcInner, confirm, index) {
		// Port guard (deviation RT-3): upstream's RestParty is synchronous (:1938–1966), so the
		// confirm button cannot be pressed twice; the port's rest seam returns a promise, so the
		// button is disabled before the payment to keep a double click from charging twice.
		confirm?.getControl(0).setDisabled(true);
		const result = session.rentRoom(index);
		if (!result.ok) {
			Log(
				LogLevel.WARNING,
				"GUISTORE",
				"RentConfirm: room {} at {} refused ({})",
				index,
				session.store.Name,
				result.reason,
			);
			confirm?.close();
			if (result.reason === "gold")
				showStoreError(svcInner, getString(storeStrrefs(svcInner).roomtoocostly));
			return;
		}
		const restTable = svcInner.gameData?.loadTable?.("restheal", true) ?? null;
		const healFor = restTable?.queryFieldSigned(index, 0) ?? 0; // GUISTORE.py:1943–1944
		// GemRB.RestParty (GUIScript.js:4405, GUIScript.cpp:11617–11655) — the binding's own
		// name is capitalised, like GetRumour below: the GUIScript service object carries the
		// Python binding names, not the boot facade's camelCase seams (r2208).
		if (!svcInner.RestParty) {
			Log(LogLevel.WARNING, "GUISTORE", "RentConfirm: no RestParty binding on svc");
		}
		const info = (await svcInner.RestParty?.(18, 1, healFor)) ?? {
			Error: true,
			ErrorMsg: -1,
			Cutscene: false,
		};
		confirm?.close();
		if (info.Error) {
			// Port deviation (rule 25; RENT-REFUND-1): GUISTORE.py:1942 pays before RestParty and keeps
			// the gold when the rest is refused, so a scattered party paid for no night at all.
			gameSetPartyGold(svcInner, gameGetPartyGold(svcInner) + result.cost);
			update();
			showStoreError(svcInner, getString(info.ErrorMsg ?? -1));
			return;
		}
		if (info.Cutscene) {
			closeStoreWindow(svcInner);
			return;
		}
		// restedfor (GUISTORE.py:1959–1965): HP token, index cleared, room enabled.
		svcInner.SetToken?.("HP", String(healFor));
		rentTA?.setText(getString(storeStrrefs(svcInner).restedfor));
		svcInner.setVar?.("RentIndex", null);
		win.getControl((index ?? 0) + 4)?.setState(ButtonState.ENABLED);
		update();
	}

	update();
	return { selectPC: update };
}

/** OpenStoreRentWindow (GUISTORE.py:968). */
export function openStoreRentWindow(svc, button = null) {
	let bound = null;
	const window = createTopWinLoader(
		svc,
		storeWindowIDs(svc).rent,
		"GUISTORE",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(win) => {
			bound = bindStoreRentWindow(win, svc.getView?.("WIN_STORE") ?? null, svc);
			positionStoreWinRelativeTo(win);
		},
		() => bound?.selectPC(),
		false,
		storeWindowPlacement(svc),
	)(button);
	return window;
}

/** OpenStoreStealWindow (GUISTORE.py:632), BG2 ids handled inside the bind. */
export function openStoreStealWindow(svc, button = null) {
	let bound = null;
	const window = createTopWinLoader(
		svc,
		storeWindowIDs(svc).steal,
		"GUISTORE",
		(id, pack, pos) => openWindowOnce(id, pack, pos, svc),
		(win) => {
			bound = bindStoreStealWindow(win, svc.getView?.("WIN_STORE") ?? null, svc);
			positionStoreWinRelativeTo(win);
		},
		// GUISTORE.py:632 passes UpdateStoreStealWindow: a click on a portrait changes the thief.
		() => bound?.selectPC(),
		false,
		storeWindowPlacement(svc),
	)(button);
	return window;
}

/** OpenStoreWindow (GUISTORE.py:166–260), BG2/EE law. svc carries the store
 * session (`svc.session`), GameGetSelectedPCSingle, GetSlots, loadWindow, getView, setVar,
 * gamePause, leaveStore, and optionally reopenInventory. The service bar (GUISTORE:3)
 * loads after the top window so the placement snap (PositionStoreWinRelativeTo,
 * :146–162) lands; footer tabs re-run the service law through the module's
 * openStoreService, which routes buy/identify/steal/cures/donate/drinks/rooms to their
 * ported windows and logs (rule 12) only for an unknown tab. */
export function openStoreWindow(svc) {
	if (storeWindow && view("WIN_STORE", svc) === storeWindow) {
		Log(LogLevel.DEBUG, "GUISTORE", "OpenStoreWindow: a store is already open");
		return storeWindow;
	}
	const store = storeSession?.store ?? null;
	if (!store) {
		Log(LogLevel.ERROR, "GUISTORE", "OpenStoreWindow: no bound store session (bindStoreSession)");
		return null;
	}
	storeSvc = svc;
	// A fresh store window seeds its own shopper (GetPC's `PreviousPC`, GUISTORE.py:994–1008):
	// without it a PreviousPC left over from an earlier store fires a spurious
	// index reset on the first read and GulpDrink's TopIndex+row pick goes wrong (r2071).
	resetStorePC();
	// The first StoreButtons action is the store's own service (temple: cures).
	// GUISTORE.py:197–205 — `store_buttons[0]` decides the pane the store opens on.
	const firstTab = storeButtons(store)[0]?.tab ?? "buy";
	const inventory = Boolean(view("WIN_INV", svc));
	storeInventory = inventory;
	// No page of this store is up yet. A tab name here made openStoreService take the open
	// inventory (WIN_TOP) for the page, so a bag never opened from it (STORE-BAG-OPEN-1).
	storeTab = null;

	const topwin = openStoreService(firstTab, svc);
	if (!topwin) {
		storeInventory = null;
		Log(LogLevel.ERROR, "GUISTORE", "OpenStoreWindow: page '{}' did not open", firstTab);
		return null;
	}

	// repmodst rides the session price law (boot.openStoreSession); storespl and
	// the temple tables belong to the heal increment (deviation above).
	if (!inventory) svc.gamePause?.(1, 3); // GUISTORE.py:202–204
	svc.setVar?.("Action", 0);

	storeWindow = svc.loadWindow?.(3, "GUISTORE", storeWindowPlacement(svc)) ?? null;
	if (!storeWindow) {
		Log(LogLevel.ERROR, "GUISTORE", "OpenStoreWindow: the GUISTORE:3 bar is unavailable");
		return null;
	}
	storeWindow.setFlags(ViewFlags.IgnoreEvents, BitOp.OR); // GUISTORE.py:218
	viewAddAlias(storeWindow, "WIN_STORE", 0, true); // :222
	positionStoreWinRelativeTo(topwin);

	view("OPTWIN", svc)?.setDisabled(true); // GUISTORE.py:225–227
	bindStoreFooter(storeWindow, svc, () => closeStoreWindow(svc), storeTab);
	return storeWindow;
}

/** CloseStoreWindow (GUISTORE.py:112–137). */
export function closeStoreWindow(svc, top = view("WIN_TOP", svc)) {
	const inventory = storeInventory ?? Boolean(view("WIN_INV", svc)); // :134
	storeInventory = null;
	if (storeWindow) {
		storeWindow.close();
		storeWindow = null;
	}
	top?.close?.();
	closeRighthandStore(svc); // GUISTORE.py:117–121 — UnselectBag + CloseRighthandStore
	// :123 — `GemRB.LeaveStore ()`, the binding (GUIScript.cpp:7080–7093), which closes the
	// current store on the core and re-enables the portrait; the host's own `leaveStore(ref)`
	// member was an invented stand-in (r2101).
	if (typeof svc.LeaveStore !== "function")
		Log(LogLevel.ERROR, "GUISTORE", "CloseStoreWindow: no LeaveStore binding");
	svc.LeaveStore?.();
	view("OPTWIN", svc)?.setDisabled(false);
	view("PORTWIN", svc)?.setDisabled(false);
	// :135–142 — with the inventory up it reopens; otherwise the game resumes, the selection
	// handler is cleared and the top window closes.
	if (inventory) openInventoryWindow(svc);
	else {
		svc.gamePause?.(0, 3);
		setSelectionChangeHandler(null);
		closeTopWindow(svc);
	}
	bindStoreSession(null); // the next store starts with no shopper memory or session
	resetStorePC();
}
