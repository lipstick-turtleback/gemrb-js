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

/** Message log window entries: { key, name, text } (displaymsg model). */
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
 * holds view-ready stacks {resref, count, name, url} (TLK names and PNG
 * data URLs resolved by apps/web/icons.js before pushing), never sim
 * objects. main.js binds the transfer handlers; the components only call
 * them with a stack index (mutations stay in @grb/sim inventory.js).
 */
export const trade = makeStore({
	invOpen: false,
	container: null, // null | { name, stacks }
	invStacks: [],
	gold: 0,
});

/** @type {{ take: null | ((index: number) => void), put: null | ((index: number) => void), close: null | (() => void) }} */
let tradeActions = { take: null, put: null, close: null };

/** @param {Partial<typeof tradeActions>} h */
export function bindTradeHandlers(h) {
	tradeActions = { ...tradeActions, ...h };
}

export function getTradeActions() {
	return tradeActions;
}

/** Append a message, keeping the last `max` (GemRB chat window scrollback). */
export function pushMessage(entry, max = 60) {
	messages.set([...messages.get().slice(-(max - 1)), entry]);
}
