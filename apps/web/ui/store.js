// Tiny external stores for the host UI layer (Preact subscribes via
// useSyncExternalStore). Rule (AGENTS.md): the sim stays numeric and the
// host resolves TLK text before pushing — stores hold view-ready state.
// SPDX-License-Identifier: GPL-2.0-or-later

/** @template T @param {T} initial */
export function makeStore(initial) {
	let value = initial;
	const subs = new Set();
	return {
		get: () => value,
		/** @param {T} next */
		set(next) {
			value = next;
			for (const fn of subs) fn();
		},
		/** @param {() => void} fn @returns {() => void} unsubscribe */
		subscribe(fn) {
			subs.add(fn);
			return () => subs.delete(fn);
		},
	};
}

/**
 * Game-log window entries (DisplayMessage model, world events only — the
 * user's law: the log narrates the game world, not engine bugs; engine
 * diagnostics live in the debug console `#log` instead).
 * { key, t: epoch ms, cat, name, text } where cat ∈
 *   story   — scripted dialogue / creature speech (DisplayString)
 *   dialog  — the talk window's own lines (choices, ends)
 *   combat  — attacks, hits, wounds
 *   world   — environment events (doors, traps, area travel)
 *   trade   — items, gold, containers, equip/unequip
 *   status  — PC state lines (the `status()` HUD mirror)
 */
export const messages = makeStore([]);

/** Journal window: { open, entries: [{ section, day, text }] }. */
export const journal = makeStore({ open: false, entries: [] });

/** Game Log UI state (P4, spec §10): open by default (existing e2e contract);
 * the compact preview takes over while closed. pin = always-newest law;
 * preset/search/group are view-only — history is never erased by them. */
export const logUi = makeStore({
	open: true,
	pin: true,
	preset: "balanced",
	search: "",
	group: true,
});
export const logIcons = makeStore({});

/** World-space text popups: [{ key, sx, sy, alpha, text }] in screen px. */
export const popups = makeStore([]);

/** Creature inspector: {open, snapshot} where snapshot is a CreatureSnapshot
 * built by apps/web/creature-info.js. Selection lives here (UI state); the
 * content is re-pushed from engine state by main.js while open. */
export const inspect = makeStore({ open: false, snapshot: null });

/**
 * Inventory & trade (chest) windows. Host-pushes snapshots law: the store
 * holds view-ready stacks {resref, count, name, url, equipable} (TLK names
 * and PNG data URLs resolved by apps/web/icons.js before pushing), never sim
 * objects. main.js binds the transfer handlers; the components only call
 * them with a stack index (mutations stay in @grb/sim inventory.js/equip.js).
 * `chestHint` is a placement hint {x,y,seq}: opening a container from a
 * mouse click anchors the chest window at the click (user request); the
 * window adopts the hint only on a new seq, so drags in between stick.
 * `centerSeq` bumps ask both trade panes to snap to a centered pair.
 */
export const trade = makeStore({
	invOpen: false,
	container: null, // null | { name, stacks }
	invStacks: [],
	gold: 0,
	weight: 0,
	// placement hints — {x, y, seq}: the window moves on a NEW seq only, so
	// drags between opens stick (chest near the click, pairs centered)
	chestHint: null,
	invHint: null,
	centerSeq: 0,
	equipped: [], // view-ready [{ slot, label, name, url, resref }]
});

/**
 * Character sheet window: { open, snapshot } where snapshot is host-resolved
 * { name, class, level, xp, hp, hpMax, ac, thac0, attacks (APR as "S/2",
 * the importer's doubled encoding — CREImporter.cpp:1302–1305), stats,
 * thieving, gold } (chargen.js shape + live HP). The "c" key (BG2 CharScreen.py)
 * toggles it; main.js refreshes while open.
 */
// Vitals (#char) opens by default; the equipment paperdoll (#equip) is a
// separate toggle (user request 2026-11-09) — `open` drives #char, `equipOpen`
// drives #equip.
export const char = makeStore({ open: true, equipOpen: false, snapshot: null });

/**
 * The talk window (migrated #dlg onto the window layer — AGENTS.md "next
 * focus" done). Host pushes { open, speaker: { name, race, type } | null,
 * text, options: [{ slot, text }], auto: { kind, slot } | null, anchor:
 * {x,y} | null, seq } — text stays TLK-resolved strings. The window is wide
 * and bottom-centred by default, draggable + resizable (user request
 * 2026-11-08); anchor is the speaker's screen position kept for hosts that
 * want it, it no longer places the window. The keyboard path
 * (DialogHandler.cpp 1–9/Enter/Esc) stays in main.js via getDialogActions.
 */
export const dialog = makeStore({
	open: false,
	speaker: null,
	text: "",
	options: [],
	auto: null,
	anchor: null,
	seq: 0,
});

/** @type {{ act: (slot: number) => void, close: () => void } | null} */
let dialogActions = null;
/** @param {typeof dialogActions} h */
export function bindDialogHandlers(h) {
	dialogActions = h;
}
export function getDialogActions() {
	return dialogActions;
}

/**
 * Equip actions bound by main.js: index targets a backpack stack, slot a
 * SLOTTYPE slot index (mutations stay in @grb/sim equip.js).
 */
/** @type {{ equip: null | ((index: number) => void), unequip: null | ((slot: number) => void), center: null | (() => void) }} */
let equipActions = { equip: null, unequip: null, center: null };
/** @param {Partial<typeof equipActions>} h */
export function bindEquipHandlers(h) {
	equipActions = { ...equipActions, ...h };
}
export function getEquipActions() {
	return equipActions;
}

/**
 * Trade (transfer) actions bound by main.js: index targets a stack in the
 * respective side's item list — stacks move only via @grb/sim inventory.js.
 */
/** @type {{ take: null | ((index: number) => void), put: null | ((index: number) => void) }} */
let tradeActions = { take: null, put: null };
/** @param {Partial<typeof tradeActions>} h */
export function bindTradeHandlers(h) {
	tradeActions = { ...tradeActions, ...h };
}
export function getTradeActions() {
	return tradeActions;
}

// Power-user debug mode (⚙️ ?grbLog=verbose|debug — same param as the engine
// console stream, main.js): the 🔍 verbose log chip starts ON (e2e and devs
// keep watching routine read-outs they used to read off the removed #status
// window).
export const verbose = {
	on: /debug|verbose/i.test(
		typeof location === "undefined"
			? ""
			: (new URLSearchParams(location.search).get("grbLog") ?? ""),
	),
};

// Raw engine messages default to the browser console in every mode.
export const mirrorEngine = { on: false };

let msgSeq = 0;
/** Append a message, keeping the last `max` (GemRB message window scrollback).
 * Accepts a raw string (→ world event) or { cat?, name?, text, t?, key? }. */
export function pushMessage(entry, max = 120) {
	const e = typeof entry === "string" ? { cat: "world", text: entry } : entry;
	const full = { cat: "world", t: Date.now(), key: ++msgSeq, ...e };
	// Burst dedupe (spec §8.7, user report 2026-11-11): the same spoken line
	// can arrive from two seams (dialog reply + DisplayString) milliseconds
	// apart — keep the first, drop the twin. Later identical repeats stay
	// (and collapse visually via the log's grouping view).
	const recent = messages.get().slice(-6);
	if (recent.some((m) => m.text === full.text && full.t - m.t < 500)) return;
	messages.set([...messages.get().slice(-(max - 1)), full]);
}

/** pushMessage with the game-world shape: { cat, name?, text }. */
export function gameLog(cat, text, name = null) {
	pushMessage({ cat, name, text });
}

/** Spellbook (P7, spec §14): {open, known:[{resRef,level,name,url}],
 * memorized:[resRef], castable:boolean}. Host-resolved from CRE + SPL. */
export const spells = makeStore({
	open: false,
	known: [],
	memorized: [],
	castable: false,
	pending: null, // resRef awaiting a target click (targeting mode)
});

/** Map (P7, spec §16): {open}. The window draws the area raster + markers. */
export const mapUi = makeStore({ open: false });

/** Merchant window (store): {open, name, gold, sale:[{index,resref,name,url,
 * price,stock,infinite}], sell:[{invIndex,resref,name,url,price,count}]}. */
export const merchant = makeStore({ open: false, name: "", gold: 0, sale: [], sell: [] });

let merchantActions = null;
/** @param {{ buy:(i:number)=>void, sell:(i:number)=>void, close:()=>void }} h */
export function bindMerchantHandlers(h) {
	merchantActions = h;
}
export function getMerchantActions() {
	return merchantActions;
}

let spellActions = null;
/** @param {{ cast:(resRef:string, onSelf:boolean)=>void }} h */
export function bindSpellHandlers(h) {
	spellActions = h;
}
export function getSpellActions() {
	return spellActions;
}

/** Overland world map (WMP): {open, map, selected}. map is a parsed WMP map
 * (areas/links); the window draws nodes and the host handles travel. */
export const worldmap = makeStore({ open: false, map: null, selected: null });

let worldMapActions = null;
/** @param {{ travel:(areaResRef:string)=>void, close:()=>void }} h */
export function bindWorldMapHandlers(h) {
	worldMapActions = h;
}
export function getWorldMapActions() {
	return worldMapActions;
}

/** Item hover tooltip: {show, x, y, name, lines:[string]}. */
export const itemTip = makeStore({ show: false, x: 0, y: 0, name: "", lines: [] });

let itemTipActions = null;
/** @param {{ show:(resref:string,x:number,y:number)=>void, hide:()=>void }} h */
export function bindItemTip(h) {
	itemTipActions = h;
}
export function getItemTipActions() {
	return itemTipActions;
}

let itemUseActions = null;
/** @param {{ use:(resref:string)=>void }} h */
export function bindItemUse(h) {
	itemUseActions = h;
}
export function getItemUseActions() {
	return itemUseActions;
}

/** UI preferences (P8, spec §20): persisted to localStorage `grb-prefs`. */
export const prefs = makeStore({
	open: false,
	scale: 100,
	density: "compact",
	blur: true,
	autoPause: false,
});

/** Help overlay (P8): {open}. */
export const help = makeStore({ open: false });

/** Item drag (P6, spec §12): null or {from:"inv"|"chest", index, url, name,
 * x, y}. A projection of the pointer; the drop dispatches the same transfer
 * handlers as clicks. */
export const dragItem = makeStore(null);

/** Item detail popover (P6, spec §12.3): {open, x, y, item} where item is the
 * host-resolved describe() result (icon/name/desc/weight/price/count). */
export const itemDetail = makeStore({ open: false, x: 0, y: 0, item: null });

/** Describe seam (P6): main.js binds icons.describe + TLK description. */
let itemDescribe = null;
/** @param {(resref: string) => Promise<object>} fn */
export function bindItemDescribe(fn) {
	itemDescribe = fn;
}
export function getItemDescribe() {
	return itemDescribe;
}

/** Party dock (P3, spec §8): view-ready members pushed by main.js —
 * { id, name, hp, hpMax, selected, dead, sleep, held, poison, url }.
 * Selection lives in the sim (sim.selectedParty); the dock is a projection
 * and sends intentions back through the dock seam. */
export const party = makeStore({ members: [] });

/**
 * The party dock sends selection and camera requests to the host.
 * @type {{ select: (id: number, additive: boolean) => void, center: (id: number) => void } | null}
 */
let dockActions = null;
/** @param {NonNullable<typeof dockActions>} h */
export function bindDockHandlers(h) {
	dockActions = h;
}
export function getDockActions() {
	return dockActions;
}

/**
 * Nav-rail / shell action seam (P1, spec §4): main.js binds the same window
 * toggles the hotkeys use, so rail buttons and keys can never drift apart.
 * @type {{ toggleInventory: () => void, toggleChar: (open?: boolean) => void, toggleEquip: (open?: boolean) => void, toggleJournal: (open?: boolean) => void } | null}
 */
let uiActions = null;
/** @param {NonNullable<typeof uiActions>} h */
export function bindUiActions(h) {
	uiActions = h;
}
export function getUiActions() {
	return uiActions;
}
