// Browser input → SDL events, the job SDL's own video backend does for a native window
// (SDL_cocoaevents.m / SDL_x11events.c / SDL_emscriptenevents.c): host keyboard, mouse,
// wheel and window enter/leave become SDL_Event objects in @grb/sdl's queue, and
// SDL_GetModState follows the host modifier keys. GemRB's SDLVideoDriver::PollEvents →
// ProcessEvent (engine plugins/SDLVideo) turns them into EventMgr events, exactly as
// upstream does with libSDL2.
//
// SDL behaviour kept:
// - coordinates are logical renderer pixels (SDL_RenderSetLogicalSize mouse scaling);
// - a pressed button captures the mouse (SDL_HINT_MOUSE_AUTO_CAPTURE): motion and the
//   release keep arriving outside the window, with coordinates outside the window;
// - keysym.sym is the layout's unshifted key, keysym.scancode the physical key;
// - SDL_TEXTINPUT follows a printable SDL_KEYDOWN while text input is active, and a
//   host paste event becomes one SDL_TEXTINPUT (SDL_SendKeyboardText) while active;
// - focus loss releases held keys (SDL_ResetKeyboard sends their SDL_KEYUP);
// - wheel deltas are scaled like SDL's web backend and accumulated into whole steps by
//   SDL_SendMouseWheel (a trackpad's many small deltas no longer each scroll a notch);
// - only DOM buttons 0–2 exist (Emscripten_HandleMouseButton ignores the others).
// SPDX-License-Identifier: GPL-2.0-or-later

/** DOM `KeyboardEvent.code` → SDL_Scancode (USB HID usage). */
function scancodeOf(code, S) {
	let m = /^Key([A-Z])$/.exec(code);
	if (m) return S.A + (m[1].charCodeAt(0) - 65);
	m = /^Digit([0-9])$/.exec(code);
	if (m) return m[1] === "0" ? S.N0 : S.N1 + Number(m[1]) - 1;
	m = /^F([0-9]+)$/.exec(code);
	if (m && Number(m[1]) <= 12) return S.F1 + Number(m[1]) - 1;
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

/** SDL_Keycode for a DOM key event: printable keys are the unshifted layout key. */
function symOf(ev, scancode, SDL) {
	const S = SDL.SDL_SCANCODE;
	// non-character keys are fixed by their scancode (SDL_SCANCODE_TO_KEYCODE)
	if (
		scancode &&
		!(scancode >= S.A && scancode <= S.N0) &&
		![S.RETURN, S.ESCAPE, S.BACKSPACE, S.TAB, S.SPACE, S.DELETE].includes(scancode) &&
		!(scancode >= 45 && scancode <= 56)
	) {
		return SDL.SDL_SCANCODE_TO_KEYCODE(scancode);
	}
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
 * Feed `SDL` from host input on `canvas`.
 * @param {Record<string, any>} SDL a createSDL() instance
 * @param {HTMLCanvasElement} canvas the SDL window's canvas
 * @param {{ signal?: AbortSignal, log?: (m: string) => void }} [opts]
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
	let buttons = 0; // SDL_BUTTON mask held (auto capture)
	const held = new Map(); // scancode -> sym of keys down (reset on blur)

	const modsOf = (ev) =>
		(ev.shiftKey ? SDL.KMOD_LSHIFT : 0) |
		(ev.ctrlKey ? SDL.KMOD_LCTRL : 0) |
		(ev.altKey ? SDL.KMOD_LALT : 0) |
		(ev.metaKey ? SDL.KMOD_LGUI : 0) |
		(ev.getModifierState?.("NumLock") ? SDL.KMOD_NUM : 0) |
		(ev.getModifierState?.("CapsLock") ? SDL.KMOD_CAPS : 0);
	/** Window pixels → logical renderer coordinates. */
	const logical = (ev) => {
		const r = canvas.getBoundingClientRect();
		return {
			x: Math.trunc((ev.clientX - r.left) * (canvas.width / r.width)),
			y: Math.trunc((ev.clientY - r.top) * (canvas.height / r.height)),
		};
	};
	const inForm = (ev) => ev.target?.closest?.("input, textarea, select, [contenteditable]");
	const domButton = (b) =>
		[SDL.SDL_BUTTON_LEFT, SDL.SDL_BUTTON_MIDDLE, SDL.SDL_BUTTON_RIGHT][b] ?? 0;

	on(canvas, "pointerenter", () =>
		SDL.SDL_PushEvent({ type: SDL.SDL_WINDOWEVENT, window: { event: SDL.SDL_WINDOWEVENT_ENTER } }),
	);
	on(canvas, "pointerleave", () =>
		SDL.SDL_PushEvent({ type: SDL.SDL_WINDOWEVENT, window: { event: SDL.SDL_WINDOWEVENT_LEAVE } }),
	);
	on(canvas, "mousedown", (ev) => {
		SDL.setModState(modsOf(ev));
		const button = domButton(ev.button);
		if (!button) return;
		if (button === SDL.SDL_BUTTON_MIDDLE) ev.preventDefault(); // no browser autoscroll
		buttons |= SDL.SDL_BUTTON(button);
		canvas.focus?.({ preventScroll: true });
		const p = logical(ev);
		SDL.SDL_PushEvent({
			type: SDL.SDL_MOUSEBUTTONDOWN,
			button: { which: 0, button, x: p.x, y: p.y, clicks: ev.detail || 1 },
		});
	});
	on(window, "mouseup", (ev) => {
		const button = domButton(ev.button);
		if (!button || !(buttons & SDL.SDL_BUTTON(button))) return;
		SDL.setModState(modsOf(ev));
		buttons &= ~SDL.SDL_BUTTON(button);
		const p = logical(ev);
		SDL.SDL_PushEvent({
			type: SDL.SDL_MOUSEBUTTONUP,
			button: { which: 0, button, x: p.x, y: p.y, clicks: ev.detail || 1 },
		});
	});
	on(window, "mousemove", (ev) => {
		// outside the window SDL only reports motion while a button captures the mouse
		if (ev.target !== canvas && !buttons) return;
		SDL.setModState(modsOf(ev));
		const p = logical(ev);
		SDL.SDL_PushEvent({
			type: SDL.SDL_MOUSEMOTION,
			motion: { which: 0, state: buttons, x: p.x, y: p.y },
		});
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

	const key = (ev, down) => {
		if (inForm(ev)) return;
		SDL.setModState(modsOf(ev));
		const scancode = scancodeOf(ev.code, S);
		const sym = down ? symOf(ev, scancode, SDL) : (held.get(scancode) ?? symOf(ev, scancode, SDL));
		if (scancode && sym < 0x40000000) SDL.setKeymapEntry(scancode, sym);
		if (down) held.set(scancode, sym);
		else held.delete(scancode);
		SDL.SDL_PushEvent({
			type: down ? SDL.SDL_KEYDOWN : SDL.SDL_KEYUP,
			key: { repeat: ev.repeat ? 1 : 0, keysym: { scancode, sym, mod: modsOf(ev) } },
		});
		// SDL_TEXTINPUT follows a printable key while text input is on
		if (down && SDL.SDL_IsTextInputActive() && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey) {
			SDL.SDL_PushEvent({ type: SDL.SDL_TEXTINPUT, text: { text: ev.key } });
		}
		// the window owns its keys; host shortcuts with the platform key still work
		if (!ev.metaKey) ev.preventDefault();
	};
	on(window, "keydown", (ev) => key(ev, true));
	on(window, "keyup", (ev) => key(ev, false));
	on(window, "paste", (ev) => {
		// Desktop SDL delivers a paste to a text-input-active window as one
		// SDL_TEXTINPUT (SDL_SendKeyboardText, clamped to SDL_TEXTINPUTEVENT_TEXT_SIZE-1
		// bytes); the browser exposes the clipboard only inside this event, so the
		// emulation lives here. SDL_GetClipboardText stays empty (read synchronously on
		// the Ctrl+V keydown, before any paste event) — see specs/sdl-compat.md.
		if (inForm(ev) || !SDL.SDL_IsTextInputActive()) return;
		const text = ev.clipboardData?.getData("text/plain");
		if (!text) return;
		ev.preventDefault();
		const bytes = new TextEncoder().encode(text).slice(0, 31); // SDL_TEXTINPUTEVENT_TEXT_SIZE - 1
		SDL.SDL_PushEvent({
			type: SDL.SDL_TEXTINPUT,
			text: { text: new TextDecoder().decode(bytes) },
		});
	});
	on(window, "blur", () => {
		// SDL_ResetKeyboard: release every held key
		for (const [scancode, sym] of held) {
			SDL.SDL_PushEvent({
				type: SDL.SDL_KEYUP,
				key: { repeat: 0, keysym: { scancode, sym, mod: 0 } },
			});
		}
		held.clear();
		SDL.setModState(0);
	});

	return { stop: () => controller.abort() };
}
