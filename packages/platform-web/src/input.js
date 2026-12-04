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

/**
 * Browser InputService — the event-pump seam of the strict platform interface
 * (docs/engine/platform-interface.md, contracts.js InputService). DOM listeners
 * queue raw InputEvents; the engine polls them and decides actions (the service
 * never interprets). A non-browser host supplies its own event source.
 */

/**
 * @param {EventTarget} target element receiving pointer events (the video surface)
 * @param {EventTarget} [keyTarget] element receiving key events (default: the window)
 * @param {(level: string, message: string, data?: object) => void} [log] host logger;
 *   defaults to the console so a dropped event is never silent (rule 12)
 * @returns {import("@grb/engine").InputService & { destroy(): void }}
 */
export function createInputService(
	target,
	keyTarget = globalThis.window,
	log = (level, message, data) => console.warn(`[input] ${level}: ${message}`, data ?? ""),
) {
	const queue = [];
	const mouse = { x: 0, y: 0, buttons: 0 };
	const keys = new Set();
	// Rule 21: the queue is drained once per frame by pollEvents(), so a stalled or
	// backgrounded loop would grow it without bound while the pointer moves. Cap it and
	// drop the **oldest** motion events first (they are superseded by the newest position
	// anyway), logging the drop once per burst so it is never silent (rule 12, r1702 H7).
	const MAX_QUEUE = 512;
	let dropped = 0;
	const push = (ev) => {
		queue.push(ev);
		while (queue.length > MAX_QUEUE) {
			const motion = queue.findIndex((q) => q.type === "mousemove");
			queue.splice(motion >= 0 ? motion : 0, 1);
			dropped++;
		}
		if (dropped && queue.length <= MAX_QUEUE) {
			log("warning", `input queue overflow: dropped ${dropped} event(s) beyond ${MAX_QUEUE}`, {
				dropped,
				queued: queue.length,
			});
			dropped = 0;
		}
	};

	const onMove = (e) => {
		mouse.x = e.offsetX ?? e.clientX;
		mouse.y = e.offsetY ?? e.clientY;
		push({ type: "mousemove", x: mouse.x, y: mouse.y });
	};
	const onDown = (e) => {
		mouse.buttons = e.buttons;
		push({
			type: "mousedown",
			x: e.offsetX ?? e.clientX,
			y: e.offsetY ?? e.clientY,
			button: e.button,
		});
	};
	const onUp = (e) => {
		mouse.buttons = e.buttons;
		push({
			type: "mouseup",
			x: e.offsetX ?? e.clientX,
			y: e.offsetY ?? e.clientY,
			button: e.button,
		});
	};
	const onWheel = (e) => push({ type: "wheel", x: mouse.x, y: mouse.y, delta: e.deltaY });
	const onKeyDown = (e) => {
		keys.add(e.code);
		push({ type: "keydown", key: e.code });
	};
	const onKeyUp = (e) => {
		keys.delete(e.code);
		push({ type: "keyup", key: e.code });
	};

	target.addEventListener("mousemove", onMove);
	target.addEventListener("mousedown", onDown);
	target.addEventListener("mouseup", onUp);
	target.addEventListener("wheel", onWheel);
	keyTarget?.addEventListener("keydown", onKeyDown);
	keyTarget?.addEventListener("keyup", onKeyUp);

	return {
		pollEvents() {
			const out = queue.slice();
			queue.length = 0;
			return out;
		},
		mouseState() {
			return { ...mouse };
		},
		setCursor(kind) {
			if (target.style) target.style.cursor = kind;
		},
		keyState(code) {
			return keys.has(code);
		},
		destroy() {
			target.removeEventListener("mousemove", onMove);
			target.removeEventListener("mousedown", onDown);
			target.removeEventListener("mouseup", onUp);
			target.removeEventListener("wheel", onWheel);
			keyTarget?.removeEventListener("keydown", onKeyDown);
			keyTarget?.removeEventListener("keyup", onKeyUp);
		},
	};
}
