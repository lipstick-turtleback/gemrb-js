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
// window) and the engine→log mirror starts OFF — the console already streams
// every line, and mirroring the DEBUG tier (tick + Scripting + Action, ~30
// lines/s) would churn the 120-entry scrollback and evict the world lines
// the window is for (user classification law 2026-11-10). Mutated by the
// category chips so the mirror follows what the user sees.
export const verbose = {
	on: /debug|verbose/i.test(
		typeof location === "undefined"
			? ""
			: (new URLSearchParams(location.search).get("grbLog") ?? ""),
	),
};

// Gates the mainLogger→Game Log mirror (main.js). Starts as the inverse of
// `verbose` (power-user mode streams the console only) and follows the 🔧
// chip: you mirror what you can see.
export const mirrorEngine = { on: !verbose.on };

let msgSeq = 0;
/** Append a message, keeping the last `max` (GemRB message window scrollback).
 * Accepts a raw string (→ world event) or { cat?, name?, text, t?, key? }. */
export function pushMessage(entry, max = 120) {
	const e = typeof entry === "string" ? { cat: "world", text: entry } : entry;
	const full = { cat: "world", t: Date.now(), key: ++msgSeq, ...e };
	messages.set([...messages.get().slice(-(max - 1)), full]);
}

/** pushMessage with the game-world shape: { cat, name?, text }. */
export function gameLog(cat, text, name = null) {
	pushMessage({ cat, name, text });
}
