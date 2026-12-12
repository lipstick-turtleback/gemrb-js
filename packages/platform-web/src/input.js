// SPDX-License-Identifier: GPL-2.0-or-later

import { EventMgr, GEM_KEY, GEM_MOD, gemFunctionX } from "@grb/engine";

/** SDLVideo.cpp:57–110 TranslateKeycode — DOM key names to the shared GEM_* keys. */
const SPECIAL_KEYS = {
	ArrowLeft: GEM_KEY.LEFT,
	ArrowRight: GEM_KEY.RIGHT,
	ArrowUp: GEM_KEY.UP,
	ArrowDown: GEM_KEY.DOWN,
	Enter: GEM_KEY.RETURN,
	Tab: GEM_KEY.TAB,
	Escape: GEM_KEY.ESCAPE,
	Home: GEM_KEY.HOME,
	End: GEM_KEY.END,
	PageUp: GEM_KEY.PGUP,
	PageDown: GEM_KEY.PGDOWN,
	Delete: GEM_KEY.DELETE,
	Backspace: GEM_KEY.BACKSPACE,
	ScrollLock: GEM_KEY.GRAB,
};
// SDLVideo.cpp:104–109 — F1..F12 become GEM_FUNCTIONX(1)..(12).
for (let i = 1; i <= 12; i++) SPECIAL_KEYS[`F${i}`] = gemFunctionX(i);

export function modifiersFromDom(event) {
	return (
		(event.shiftKey ? GEM_MOD.SHIFT : 0) |
		(event.ctrlKey ? GEM_MOD.CTRL : 0) |
		(event.altKey ? GEM_MOD.ALT : 0)
	);
}

/** SDL_GetKeyFromScancode equivalent: the DOM layout key (`event.code`) yields the
 * UNSHIFTED keycode — SDLVideo.cpp:217 derives character from the scancode, and the
 * sym from the layout, so shift+Digit1 still reports keycode '1' (SDLVideo.cpp:57–110). */
function layoutKeycode(code) {
	let m = /^Key([A-Z])$/.exec(code);
	if (m) return m[1].toLowerCase().charCodeAt(0);
	m = /^(?:Digit|Numpad)([0-9])$/.exec(code);
	if (m) return m[1].charCodeAt(0);
	return null;
}

/** Convert DOM keys into the shared event shape (EventMgr.h:31–52). */
export function keyEventFromDom(event) {
	const special = SPECIAL_KEYS[event.key];
	if (!special && event.key.length !== 1) return null;
	const keycode =
		special ?? layoutKeycode(event.code ?? "") ?? event.key.toLowerCase().charCodeAt(0);
	// createKeyEvent derives `character` from the unshifted keycode (+SHIFT → upper,
	// EventMgr.cpp:437–444), exactly like upstream's scancode-derived character
	const e = EventMgr.createKeyEvent(keycode, event.type === "keydown", modifiersFromDom(event));
	if (special) e.character = ""; // non-printable specials carry no character
	return e;
}
