// Browser input → SDL events, the job SDL's own video backend does for a native window
// (SDL_cocoaevents.m / SDL_x11events.c / SDL_emscriptenevents.c): host keyboard, mouse,
// wheel and window enter/leave become SDL_Event objects in @gemrb-js/sdl's queue, and
// SDL_GetModState follows the host modifier keys. GemRB's SDLVideoDriver::PollEvents →
// ProcessEvent (engine plugins/SDLVideo) turns them into EventMgr events, exactly as
// upstream does with libSDL2.
//
// SDL behaviour kept:
// The adapter only translates host events into the senders a video backend calls
// (createSDL's sendMouseMotion/sendMouseButton/sendMouseWheel, sendKeyboardKey/Text,
// resetKeyboard, sendWindowEvent, sendTouch); SDL's own bookkeeping — relative motion,
// click counts, key state and repeat, focus dedupe — is the proxy's (audit SWA-3…6).
//
// - coordinates are logical renderer pixels (SDL_RenderSetLogicalSize mouse scaling);
// - a pressed button captures the mouse (SDL_HINT_MOUSE_AUTO_CAPTURE): motion and the
//   release keep arriving outside the window, with coordinates outside the window;
// - a press is delivered at its own point: a motion to it goes first (dropped by SDL when
//   the mouse is already there), then SDL_SendMouseButton;
// - mouseenter/mouseleave are Emscripten_HandleMouseFocus: a motion to the crossing
//   point, then SDL_WINDOWEVENT_ENTER/LEAVE; window focus/blur are Emscripten_HandleFocus
//   (blur resets the keyboard first, then FOCUS_LOST);
// - keysym.sym is the layout's unshifted key, keysym.scancode the physical key; the
//   modifier state is synced from the host per event, with left/right bits taken from
//   which modifier keys SDL holds down (SDL_SendKeyboardKeyInternal's KMOD_L*/KMOD_R*);
// - SDL_TEXTINPUT follows a printable SDL_KEYDOWN, like Emscripten_HandleKeyPress after
//   the keydown (SDL_SendKeyboardText posts it only while text input is on);
// - the clipboard: a browser reveals clipboard text only in the paste event that FOLLOWS
//   the Ctrl+V keydown, while GemRB reads SDL_GetClipboardText ON that keydown
//   (SDL20Video.cpp:1015–1027). So the Ctrl+V keydown is held until its paste event has
//   filled @gemrb-js/sdl's clipboard mirror (or the task ends without one), then delivered:
//   the driver's own paste branch runs, as on desktop SDL. Host deviation (macOS):
//   GemRB only tests KMOD_CTRL, but a Mac browser fires paste for Cmd+V, never for
//   Ctrl+V — so there Cmd+V is delivered as that same Ctrl+V keydown (GUI bits → LCTRL)
//   and nothing else is remapped (decisions.md 2026-12-02);
// - focus loss releases held keys (SDL_ResetKeyboard sends their SDL_KEYUP);
// - wheel deltas are scaled like SDL's web backend and accumulated into whole steps by
//   SDL_SendMouseWheel (a trackpad's many small deltas no longer each scroll a notch);
// - only DOM buttons 0–2 exist (Emscripten_HandleMouseButton ignores the others);
// - touch is SDL touch (Emscripten_HandleTouch): device 1, finger = pointer id, x/y
//   normalized to the canvas, pressure 1. @gemrb-js/sdl's SDL_SendTouch then emulates the
//   first finger as a mouse with which = SDL_TOUCH_MOUSEID (GemRB drops those and reads
//   the fingers, SDL20Video.cpp:986). The browser's own compatibility mouse events for a
//   touch are cancelled, as the Emscripten backend cancels them.
// SPDX-License-Identifier: GPL-2.0-or-later

/** DOM `KeyboardEvent.code` → SDL_Scancode (USB HID usage). */
function scancodeOf(code, S) {
	let m = /^Key([A-Z])$/.exec(code);
	if (m) return S.A + (m[1].charCodeAt(0) - 65);
	m = /^Digit([0-9])$/.exec(code);
	if (m) return m[1] === "0" ? S.N0 : S.N1 + Number(m[1]) - 1;
	m = /^F([0-9]+)$/.exec(code);
	if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return S.F1 + Number(m[1]) - 1;
	if (m && Number(m[1]) >= 13 && Number(m[1]) <= 24) return S.F13 + Number(m[1]) - 13;
	m = /^Numpad([0-9])$/.exec(code);
	if (m) return m[1] === "0" ? S.KP_0 : S.KP_1 + Number(m[1]) - 1;
	const named = {
		Enter: S.RETURN,
		Escape: S.ESCAPE,
		Backspace: S.BACKSPACE,
		Tab: S.TAB,
		Space: S.SPACE,
		Minus: 45,
		Equal: 46,
		BracketLeft: 47,
		BracketRight: 48,
		Backslash: 49,
		Semicolon: 51,
		Quote: 52,
		Backquote: 53,
		Comma: 54,
		Period: 55,
		Slash: 56,
		IntlBackslash: S.NONUSBACKSLASH,
		IntlRo: S.INTERNATIONAL1,
		IntlYen: S.INTERNATIONAL3,
		ContextMenu: S.APPLICATION,
		PrintScreen: S.PRINTSCREEN,
		NumpadEqual: S.KP_EQUALS,
		CapsLock: S.CAPSLOCK,
		ScrollLock: S.SCROLLLOCK,
		Pause: S.PAUSE,
		Insert: S.INSERT,
		Home: S.HOME,
		PageUp: S.PAGEUP,
		Delete: S.DELETE,
		End: S.END,
		PageDown: S.PAGEDOWN,
		ArrowRight: S.RIGHT,
		ArrowLeft: S.LEFT,
		ArrowDown: S.DOWN,
		ArrowUp: S.UP,
		NumLock: S.NUMLOCK,
		NumpadDivide: S.KP_DIVIDE,
		NumpadMultiply: S.KP_MULTIPLY,
		NumpadSubtract: S.KP_MINUS,
		NumpadAdd: S.KP_PLUS,
		NumpadEnter: S.KP_ENTER,
		NumpadDecimal: S.KP_PERIOD,
		ControlLeft: S.LCTRL,
		ShiftLeft: S.LSHIFT,
		AltLeft: S.LALT,
		MetaLeft: S.LGUI,
		ControlRight: S.RCTRL,
		ShiftRight: S.RSHIFT,
		AltRight: S.RALT,
		MetaRight: S.RGUI,
	};
	return named[code] ?? 0;
}

/** Keys whose keycode is the layout's character rather than fixed by the scancode. */
function isCharacterKey(scancode, S) {
	return (
		(scancode >= S.A && scancode <= S.N0) ||
		(scancode >= 45 && scancode <= 56) ||
		scancode === S.NONUSBACKSLASH ||
		scancode === S.INTERNATIONAL1 ||
		scancode === S.INTERNATIONAL3 ||
		[S.RETURN, S.ESCAPE, S.BACKSPACE, S.TAB, S.SPACE, S.DELETE].includes(scancode)
	);
}

/** SDL_Keycode for a DOM key event: printable keys are the unshifted layout key. */
function symOf(ev, scancode, SDL) {
	const S = SDL.SDL_SCANCODE;
	// non-character keys are fixed by their scancode (SDL_SCANCODE_TO_KEYCODE)
	if (scancode && !isCharacterKey(scancode, S)) return SDL.SDL_SCANCODE_TO_KEYCODE(scancode);
	if (scancode) {
		// the layout's unshifted character for this physical key
		if (ev.key.length === 1 && !ev.shiftKey) return ev.key.toLowerCase().charCodeAt(0);
		return SDL.SDL_GetKeyFromScancode(scancode);
	}
	return ev.key.length === 1 ? ev.key.toLowerCase().charCodeAt(0) : SDL.SDLK_UNKNOWN;
}

/**
 * Host wheel deltas → SDL wheel steps, as SDL's web backend does
 * (SDL_emscriptenevents.c Emscripten_HandleWheel, SDL2): 100 pixels or 3 lines make a
 * step, a page makes 80; y is negated (SDL: y > 0 = away from the user). Whole-step
 * accumulation is SDL_SendMouseWheel's job (createSDL().sendMouseWheel).
 * @param {{deltaX: number, deltaY: number, deltaMode: number}} ev
 */
export function wheelSteps(ev) {
	let dx = ev.deltaX;
	let dy = ev.deltaY;
	if (ev.deltaMode === 0) {
		dx /= 100; // DOM_DELTA_PIXEL
		dy /= 100;
	} else if (ev.deltaMode === 1) {
		dx /= 3; // DOM_DELTA_LINE
		dy /= 3;
	} else if (ev.deltaMode === 2) {
		dx *= 80; // DOM_DELTA_PAGE
		dy *= 80;
	}
	return { x: dx, y: -dy };
}

/**
 * Whether a keydown carries text, as the browser's keypress would (Emscripten_HandleKeyPress):
 * one code point (astral ones are two UTF-16 units), and no Ctrl or Cmd shortcut —
 * Ctrl+Alt is AltGr on Windows layouts and does type text (audit SWA-6).
 * @param {{ key: string, ctrlKey: boolean, altKey: boolean, metaKey: boolean }} ev
 */
export function keyText(ev) {
	if ([...ev.key].length !== 1) return "";
	if (ev.metaKey || (ev.ctrlKey && !ev.altKey)) return "";
	return ev.key;
}

/**
 * Feed `SDL` from host input on `canvas`.
 * @param {Record<string, any>} SDL a createSDL() instance
 * @param {HTMLCanvasElement} canvas the SDL window's canvas
 * @param {{ signal?: AbortSignal, macPaste?: boolean }} [opts]
 *   macPaste: deliver Cmd+V as Ctrl+V (default: detected from the host platform)
 * @returns {{ stop: () => void }}
 */
export function createSDLInput(SDL, canvas, opts = {}) {
	const controller = new AbortController();
	const signal = opts.signal
		? AbortSignal.any([opts.signal, controller.signal])
		: controller.signal;
	const on = (target, type, fn, extra = {}) =>
		target.addEventListener(type, fn, { signal, ...extra });
	const S = SDL.SDL_SCANCODE;
	let heldPaste = null; // the Ctrl+V key ({ scancode, sym, mod }) waiting for its paste event
	let heldPasteTimer = 0;
	const releasePaste = () => {
		clearTimeout(heldPasteTimer);
		const held = heldPaste;
		heldPaste = null;
		if (!held) return;
		// the driver reads SDL_GetModState when it handles the key (SDL20Video.cpp:1015);
		// sendKeyboardKey installs the event's mod as the modifier state
		SDL.sendKeyboardKey(SDL.SDL_PRESSED, held.scancode, held.sym, held.mod);
	};
	const nav = globalThis.navigator;
	const macPaste =
		opts.macPaste ?? /mac/i.test(nav?.userAgentData?.platform ?? nav?.platform ?? "");

	/**
	 * The host modifier flags as KMOD_* bits. Left/right come from which modifier keys SDL
	 * holds (counting the key this event is about); a flag with neither key held (pressed
	 * before the page had focus) reports the left bit.
	 */
	const modsOf = (ev, scancode = 0, down = false) => {
		const ks = SDL.SDL_GetKeyboardState();
		const isDown = (sc) => (sc === scancode ? down : ks[sc] === 1);
		const side = (flag, left, right, lsc, rsc) => {
			if (!flag) return 0;
			return (isDown(lsc) ? left : 0) | (isDown(rsc) ? right : 0) || left;
		};
		return (
			side(ev.shiftKey, SDL.KMOD_LSHIFT, SDL.KMOD_RSHIFT, S.LSHIFT, S.RSHIFT) |
			side(ev.ctrlKey, SDL.KMOD_LCTRL, SDL.KMOD_RCTRL, S.LCTRL, S.RCTRL) |
			side(ev.altKey, SDL.KMOD_LALT, SDL.KMOD_RALT, S.LALT, S.RALT) |
			side(ev.metaKey, SDL.KMOD_LGUI, SDL.KMOD_RGUI, S.LGUI, S.RGUI) |
			(ev.getModifierState?.("NumLock") ? SDL.KMOD_NUM : 0) |
			(ev.getModifierState?.("CapsLock") ? SDL.KMOD_CAPS : 0) |
			(ev.getModifierState?.("ScrollLock") ? SDL.KMOD_SCROLL : 0)
		);
	};
	/** Window pixels → 0..1 over the canvas, the one rect read per event
	 * (Emscripten_HandleTouch: targetX / client_w). */
	const normalized = (ev) => {
		const r = canvas.getBoundingClientRect();
		return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
	};
	/** Page pixels → window pixels: the canvas's own size, less its density. */
	const logical = (ev) => {
		const p = normalized(ev);
		const density = SDL.pixelDensity ?? 1;
		return {
			x: Math.trunc((p.x * canvas.width) / density),
			y: Math.trunc((p.y * canvas.height) / density),
		};
	};
	const motionTo = (ev) => {
		const p = logical(ev);
		SDL.sendMouseMotion(p.x, p.y);
	};
	/** A mouse event's modifiers become SDL's, then the pointer moves to it: every mouse
	 * report starts here (Emscripten_HandleMouseButton/Move read the event's modifiers). */
	const track = (ev) => {
		SDL.setModState(modsOf(ev));
		motionTo(ev);
	};
	const inForm = (ev) => ev.target?.closest?.("input, textarea, select, [contenteditable]");
	const domButton = (b) =>
		[SDL.SDL_BUTTON_LEFT, SDL.SDL_BUTTON_MIDDLE, SDL.SDL_BUTTON_RIGHT][b] ?? 0;
	const heldButton = (button) => SDL.SDL_GetMouseState() & SDL.SDL_BUTTON(button);

	// --- mouse focus (Emscripten_HandleMouseFocus) ---
	const crossing = (windowevent) => (ev) => {
		motionTo(ev);
		SDL.sendWindowEvent(windowevent);
	};
	on(canvas, "mouseenter", crossing(SDL.SDL_WINDOWEVENT_ENTER));
	on(canvas, "mouseleave", crossing(SDL.SDL_WINDOWEVENT_LEAVE));

	// --- touch (SDL_emscriptenevents.c Emscripten_HandleTouch) ---
	const TOUCH_ID = 1;
	if (canvas.style) canvas.style.touchAction = "none"; // the page must not pan or zoom
	const touchHandler = (down) => (ev) => {
		if (ev.pointerType !== "touch") return;
		ev.preventDefault(); // no compatibility mouse events for this touch
		SDL.addTouch(TOUCH_ID);
		const p = normalized(ev);
		if (down === null) SDL.sendTouchMotion(TOUCH_ID, ev.pointerId, p.x, p.y, 1);
		else SDL.sendTouch(TOUCH_ID, ev.pointerId, down, p.x, p.y, 1);
	};
	on(canvas, "pointerdown", touchHandler(true));
	on(canvas, "pointermove", touchHandler(null));
	on(canvas, "pointerup", touchHandler(false));
	on(canvas, "pointercancel", touchHandler(false));

	// --- mouse (Emscripten_HandleMouseButton / _HandleMouseMove) ---
	on(canvas, "mousedown", (ev) => {
		const button = domButton(ev.button);
		if (!button) return;
		if (button === SDL.SDL_BUTTON_MIDDLE) ev.preventDefault(); // no browser autoscroll
		canvas.focus?.({ preventScroll: true });
		track(ev);
		SDL.sendMouseButton(SDL.SDL_PRESSED, button);
	});
	on(window, "mouseup", (ev) => {
		const button = domButton(ev.button);
		if (!button || !heldButton(button)) return; // SDL drops a release of a button it never saw
		track(ev);
		SDL.sendMouseButton(SDL.SDL_RELEASED, button);
	});
	on(window, "mousemove", (ev) => {
		// outside the window SDL only reports motion while a button captures the mouse
		if (ev.target !== canvas && !SDL.SDL_GetMouseState()) return;
		track(ev);
	});
	on(
		canvas,
		"wheel",
		(ev) => {
			ev.preventDefault();
			const { x, y } = wheelSteps(ev);
			SDL.sendMouseWheel(x, y, SDL.SDL_MOUSEWHEEL_NORMAL);
		},
		{ passive: false },
	);
	on(canvas, "contextmenu", (ev) => ev.preventDefault());

	// --- keyboard (Emscripten_HandleKey / _HandleKeyPress) ---
	const key = (ev, down) => {
		if (inForm(ev)) return;
		const scancode = scancodeOf(ev.code, S);
		// a release reports the keycode SDL's keymap holds now (SDL_SendKeyboardKey)
		const sym = down ? symOf(ev, scancode, SDL) : SDL.SDL_GetKeyFromScancode(scancode);
		if (down && scancode && sym < 0x40000000) SDL.setKeymapEntry(scancode, sym);
		releasePaste(); // keep event order: a held Ctrl+V goes before anything later
		let mod = modsOf(ev, scancode, down);
		const state = down ? SDL.SDL_PRESSED : SDL.SDL_RELEASED;
		const cmdPaste = macPaste && ev.metaKey && !ev.ctrlKey;
		if (down && (ev.ctrlKey || cmdPaste) && !ev.altKey && sym === SDL.SDLK_v) {
			if (cmdPaste) mod = (mod & ~SDL.KMOD_GUI) | SDL.KMOD_LCTRL;
			// leave the browser's paste default in place; its paste event (same task)
			// fills the mirror and releases the key, the timer covers "no paste event"
			heldPaste = { scancode, sym, mod };
			heldPasteTimer = setTimeout(releasePaste, 0);
			return;
		}
		if (!scancode) SDL.setModState(mod); // SDL drops an unknown key; the sync still holds
		SDL.sendKeyboardKey(state, scancode, sym, mod);
		if (down) {
			const text = keyText(ev);
			if (text) SDL.sendKeyboardText(text);
		}
		// the window owns its keys; host shortcuts with the platform key still work
		if (!ev.metaKey) ev.preventDefault();
	};
	on(window, "keydown", (ev) => key(ev, true));
	on(window, "keyup", (ev) => key(ev, false));
	on(window, "paste", (ev) => {
		if (inForm(ev)) return;
		const text = ev.clipboardData?.getData("text/plain") ?? "";
		SDL.setClipboardMirror(text);
		if (heldPaste) {
			ev.preventDefault(); // the engine consumes it through SDL_GetClipboardText
			releasePaste();
		}
	});
	// what the page copies is the system clipboard from now on
	const mirrorSelection = () => {
		const text = canvas.ownerDocument?.getSelection?.()?.toString();
		if (text) SDL.setClipboardMirror(text);
	};
	on(window, "copy", mirrorSelection);
	on(window, "cut", mirrorSelection);

	// --- window focus (Emscripten_HandleFocus) ---
	on(window, "focus", () => SDL.sendWindowEvent(SDL.SDL_WINDOWEVENT_FOCUS_GAINED));
	on(window, "blur", () => {
		releasePaste();
		SDL.resetKeyboard(); // key-ups for every held key
		// modifiers synced from mouse events have no key to release: keep only the locks
		SDL.setModState(SDL.SDL_GetModState() & (SDL.KMOD_NUM | SDL.KMOD_CAPS | SDL.KMOD_SCROLL));
		SDL.sendWindowEvent(SDL.SDL_WINDOWEVENT_FOCUS_LOST);
	});

	signal.addEventListener("abort", () => clearTimeout(heldPasteTimer), { once: true });
	return { stop: () => controller.abort() };
}
