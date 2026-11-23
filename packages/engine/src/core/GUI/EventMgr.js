// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/EventMgr.cpp core/GUI/EventMgr.h
// Purpose: EventMgr implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

/** Mouse buttons, modifiers and special keys shared by GUI controls (EventMgr.h:31–58). */
export const GEM_MB = Object.freeze({ ACTION: 1, MIDDLE: 2, MENU: 4 });
export const GEM_MOD = Object.freeze({ SHIFT: 1, CTRL: 2, ALT: 4 });
export const GEM_KEY = Object.freeze({
	LEFT: 0x81,
	RIGHT: 0x82,
	UP: 0x83,
	DOWN: 0x84,
	DELETE: 0x85,
	RETURN: 0x86,
	BACKSPACE: 0x87,
	TAB: 0x88,
	HOME: 0x8a,
	END: 0x8b,
	ESCAPE: 0x8c,
});

/** Event types (Event.h). */
export const EventType = Object.freeze({
	MouseDown: 1,
	MouseUp: 2,
	MouseMove: 3,
	MouseWheel: 4,
	KeyDown: 5,
	KeyUp: 6,
	TextInput: 7,
	RedrawRequest: 8,
	TouchDown: 9,
	TouchUp: 10,
	TouchMove: 11,
});

export const AllTouchMask =
	(1 << EventType.TouchDown) | (1 << EventType.TouchUp) | (1 << EventType.TouchMove);
export const AllKeyMask = (1 << EventType.KeyDown) | (1 << EventType.KeyUp);
export const eventMaskFromType = (t) => 1 << t;

// EventMgr.cpp:52,143–152,207 — the static modifier bitmask. DispatchEvent
// stores the last key event's mod; the controller stick toggle sets ALT
// explicitly (View.cpp:866,885). Console/GameControl read it via modState.
let modKeys = 0;

/** EventMgr::ModState (EventMgr.cpp:141–144). */
export const modState = (mod) => (modKeys & mod) !== 0;

/** EventMgr::SetModState (EventMgr.cpp:146–153). */
export const setModState = (mod, set) => {
	modKeys = set ? modKeys | mod : modKeys & ~mod;
};

/** EventMgr (EventMgr.cpp) — distributes input events to GUI windows. */
export class EventMgr {
	constructor(services = {}) {
		this.services = services;
		this.touchInputEnabled = false;
		this.DPDelay = 250;
		this.hotKeys = new Map(); // (mod<<16)|key -> [callbacks]
		this.monitors = new Map(); // id -> {mask, cb}
		this.nextMonitorId = 1;
		this.lastKeyDown = 0;
		this.repeatCount = 0;
		this.repeatKey = 0;
		this.mousePos = { x: 0, y: 0 };
	}

	/** CreateMouseBtnEvent / CreateMouseMotionEvent / CreateKeyEvent (EventMgr.cpp). */
	static createMouseBtnEvent(pos, button, down, mod = 0) {
		return { type: down ? EventType.MouseDown : EventType.MouseUp, pos, button, mod };
	}
	static createMouseMotionEvent(pos, mod = 0) {
		return { type: EventType.MouseMove, pos, mod };
	}
	static createKeyEvent(keycode, down, mod = 0) {
		return { type: down ? EventType.KeyDown : EventType.KeyUp, keycode, mod };
	}
	static createTextEvent(text) {
		return { type: EventType.TextInput, text };
	}

	/** RegisterHotKeyCallback / UnRegisterHotKeyCallback (EventMgr.cpp). */
	registerHotKeyCallback(cb, key, mod = 0) {
		const flags = (mod << 16) | key;
		if (!this.hotKeys.has(flags)) this.hotKeys.set(flags, []);
		this.hotKeys.get(flags).push(cb);
	}
	unRegisterHotKeyCallback(cb, key, mod = 0) {
		const flags = (mod << 16) | key;
		const arr = this.hotKeys.get(flags);
		if (arr)
			this.hotKeys.set(
				flags,
				arr.filter((c) => c !== cb),
			);
	}

	/** RegisterEventMonitor / UnRegisterEventMonitor (EventMgr.cpp). */
	registerEventMonitor(cb, mask = -1) {
		const id = this.nextMonitorId++;
		this.monitors.set(id, { mask, cb });
		return id;
	}
	unRegisterEventMonitor(id) {
		this.monitors.delete(id);
	}

	/** DispatchEvent (EventMgr.cpp:175–334) — touch filter, key repeat, hotkeys
	 * (which alone can consume), then the event taps. The WindowManager registered
	 * the first tap (WindowManager.cpp:47) and the GameControl registers MouseMove
	 * and KeyDown taps (GameControl.cpp:116–118); taps get a copy of every event
	 * and cannot consume it (EventMgr.cpp:317–330). The boolean return is a port
	 * addition: it reports whether the WindowManager handled the event, which the
	 * host uses to decide whether the game control should see it. */
	dispatchEvent(e) {
		if (!this.touchInputEnabled && eventMaskFromType(e.type) & AllTouchMask) return false;
		e.time = this.services.getMilliseconds?.() ?? 0;

		if (e.type === EventType.TextInput) {
			if (!e.text || e.text.length === 0) return false;
		} else if (eventMaskFromType(e.type) & AllKeyMask) {
			if (e.type === EventType.KeyDown) {
				if (e.keycode === this.repeatKey && e.time <= this.lastKeyDown + this.DPDelay) {
					this.repeatCount++;
				} else {
					this.repeatCount = 1;
				}
				this.repeatKey = e.keycode;
				this.lastKeyDown = e.time;
			}
			e.repeats = this.repeatCount;
			modKeys = e.mod ?? 0; // EventMgr.cpp:207
			const flags = (e.mod << 16) | e.keycode;
			for (const cb of this.hotKeys.get(flags) ?? []) {
				if (cb(e)) return true; // hotkey consumed
			}
		}

		if (e.pos) this.mousePos = e.pos;

		// WindowManager first (registered in its ctor), then the remaining taps
		// (GameControl's MouseMove/KeyDown monitors) in registration order.
		const handled = this.services.windowManager?.dispatchEvent?.(e) ?? false;
		for (const { mask, cb } of [...this.monitors.values()]) {
			if (mask === -1 || mask & eventMaskFromType(e.type)) cb(e);
		}
		return handled;
	}
}
