// One engine per page (ONEENGINE-1). Whatever ends a game replaces the page: with it go every listener, timer,
// frame loop, sound and picture of the old engine, and the next game starts as on a first visit.
// SPDX-License-Identifier: GPL-2.0-or-later

import { mainLogger } from "@gemrb-js/engine";

/** What the old page leaves for the new one. It is read once; `index.html` looks at it too. */
export const RESTART_KEY = "grb.restart";

/** The parts of the address that lead into one certain game or moment. */
const INTO_A_GAME = [
	"save",
	"saveWorldMap",
	"scenario",
	"area",
	"debug",
	"hero",
	"campaign",
	"chargen",
	"prepare",
];

/**
 * The address of the new page.
 * @param {string} href the address now
 * @param {{game?: string, imported?: string, play?: string}} source where the game's files are; `play` names a game
 *   of the library
 * @param {boolean} [again] the same moment once more, for "Try again"
 */
export function restartAddress(href, source, again = false) {
	const url = new URL(href);
	for (const key of ["game", "imported", "play", ...(again ? [] : INTO_A_GAME)])
		url.searchParams.delete(key);
	for (const [key, value] of Object.entries(source)) url.searchParams.set(key, value);
	return url.toString();
}

/**
 * @param {{to: "welcome"|"game", films?: number}} note `welcome` waits there for "Continue"; `films`
 *   are the opening films seen already (Start.py's SeenIntroVideos)
 */
export function noteRestart(note, storage = () => globalThis.sessionStorage) {
	try {
		storage().setItem(RESTART_KEY, JSON.stringify(note));
	} catch (error) {
		// the page still starts over, on the welcome screen when its address names no game
		mainLogger.warning("Host", "Could not leave a note for the next page: {}", error.message);
	}
}

/** @returns {{to: string, films: number}} what the page before left, and `to: ""` when it left nothing */
export function takeRestart(storage = () => globalThis.sessionStorage) {
	try {
		const store = storage();
		const text = store.getItem(RESTART_KEY);
		store.removeItem(RESTART_KEY);
		const { to = "", films = 0 } = JSON.parse(text) ?? {};
		return { to, films: Number.isSafeInteger(films) ? films : 0 };
	} catch (error) {
		mainLogger.warning("Host", "Could not read the note of the page before: {}", error.message);
		return { to: "", films: 0 };
	}
}

/**
 * Whether the page opens a game by itself (owner, 2026-12-25): when the page before asked for it, or when an address that
 * names a game is opened. A reload waits on the welcome screen for the player. `index.html` has the same rule.
 * @param {{to: string}} left takeRestart's
 * @param {string} search the address's own part after "?"
 * @param {string} [way] how the page was reached, by the browser's word
 */
export function opensItself({ to }, search, way = wayHere()) {
	if (to) return to === "game";
	const named = new URLSearchParams(search);
	return (
		way !== "reload" && ["game", "imported", "play", ...INTO_A_GAME].some((key) => named.has(key))
	);
}
const wayHere = () =>
	globalThis.performance?.getEntriesByType?.("navigation")[0]?.type ?? "navigate";
