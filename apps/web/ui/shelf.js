// Minimized-window shelf (P2, docs/web/ui-overhaul.md §5.1): one shared
// registry so every WindowPanel chip stacks in a stable order bottom-right.
// The DOM is a projection: chips only restore geometry, never own state.
// SPDX-License-Identifier: GPL-2.0-or-later

import { makeStore } from "./store.js";

/** @type {{ id: string, title: string }[]} */
export const shelf = makeStore([]);

/** @param {string} id @param {string} title */
export function shelfAdd(id, title) {
	if (shelf.get().some((s) => s.id === id)) return;
	shelf.set([...shelf.get(), { id, title }]);
}

/** @param {string} id */
export function shelfRemove(id) {
	shelf.set(shelf.get().filter((s) => s.id !== id));
}

/** Restore callbacks, bound by each minimized WindowPanel (P2). */
const restorers = new Map();
/** @param {string} id @param {() => void} fn */
export function shelfBind(id, fn) {
	restorers.set(id, fn);
}
/** @param {string} id */
export function shelfRestore(id) {
	restorers.get(id)?.();
}
