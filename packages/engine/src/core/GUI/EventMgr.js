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

/** Event types (EventMgr.h:153–179) — the upstream Event::EventType numbering. */
export const EventType = Object.freeze({
	MouseMove: 0,
	MouseUp: 1,
	MouseDown: 2,
	MouseScroll: 3,
	KeyUp: 4,
	KeyDown: 5,
	TouchGesture: 6,
	TouchUp: 7,
	TouchDown: 8,
	TextInput: 9,
	ControllerAxis: 10,
	ControllerButtonUp: 11,
	ControllerButtonDown: 12,
	RedrawRequest: 13,
});

/** EventTypeMask (EventMgr.h:181–200). */
export const MouseMoveMask = 1 << EventType.MouseMove;
export const MouseUpMask = 1 << EventType.MouseUp;
export const MouseDownMask = 1 << EventType.MouseDown;
export const MouseScrollMask = 1 << EventType.MouseScroll;
export const AllMouseMask = MouseMoveMask | MouseUpMask | MouseDownMask | MouseScrollMask;
export const KeyUpMask = 1 << EventType.KeyUp;
export const KeyDownMask = 1 << EventType.KeyDown;
export const AllKeyMask = KeyUpMask | KeyDownMask;
export const TouchGestureMask = 1 << EventType.TouchGesture;
export const TouchUpMask = 1 << EventType.TouchUp;
export const TouchDownMask = 1 << EventType.TouchDown;
export const AllTouchMask = TouchGestureMask | TouchUpMask | TouchDownMask;
export const TextInputMask = 1 << EventType.TextInput;
export const ControllerButtonUpMask = 1 << EventType.ControllerButtonUp;
export const ControllerButtonDownMask = 1 << EventType.ControllerButtonDown;
export const eventMaskFromType = (t) => 1 << t;

/** EventMgr.h:249 — radius within which consecutive presses count as a repeat. */
const MOUSE_CLICK_RADIUS = 5;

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

// EventMgr.cpp:51–54 — the module-level input statics. Upstream these are class
// statics; the port keeps them at module scope so the WindowManager can query
// them exactly like EventMgr::MouseDown()/FingerDown() without an instance.
let mouseButtonFlags = 0;
const fingerStates = new Map();

/** EventMgr::MouseButtonState (EventMgr.cpp:155–158). */
export const mouseButtonState = (btn) => (mouseButtonFlags & btn) !== 0;
/** EventMgr::MouseDown (EventMgr.cpp:160–163). */
export const mouseDown = () => mouseButtonFlags !== 0;
/** EventMgr::FingerDown (EventMgr.cpp:165–168). */
export const fingerDown = () => fingerStates.size !== 0;

/** EventMgr (EventMgr.cpp) — distributes input events to GUI windows. */
export class EventMgr {
	constructor(services = {}) {
		this.services = services;
		this.touchInputEnabled = false;
		this.DPDelay = 250; // EventMgr.cpp:48
		this.DCDelay = 250; // EventMgr.cpp:47
		this.hotKeys = new Map(); // (mod<<16)|key -> [callbacks]
		this.monitors = new Map(); // id -> {mask, cb}
		this.nextMonitorId = 1;
		this.lastKeyDown = 0;
		this.repeatCount = 0;
		this.repeatKey = 0;
		// EventMgr.cpp:243–265 — the shared mouse/touch press counter.
		this.lastMouseDown = 0;
		this.mouseRepeatCount = 0;
		this.mouseRepeatButton = 0;
		this.mouseRepeatPos = { x: 0, y: 0 };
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

	/** RegisterHotKeyCallback / UnRegisterHotKeyCallback (EventMgr.cpp:328–354):
	 * keys below 0x20 are refused (only some non-printables are allowed upstream). */
	registerHotKeyCallback(cb, key, mod = 0) {
		if (key < 0x20) return false;
		const flags = (mod << 16) | key;
		if (!this.hotKeys.has(flags)) this.hotKeys.set(flags, []);
		this.hotKeys.get(flags).push(cb);
		return true;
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
	 * (which alone can consume), the shared press-repeat counters, then the event
	 * taps. The WindowManager registered the first tap (WindowManager.cpp:47) and
	 * the GameControl registers MouseMove and KeyDown taps (GameControl.cpp:116–118);
	 * taps get a copy of every event and cannot consume it (EventMgr.cpp:317–330).
	 * The boolean return is a port addition: it reports whether the WindowManager
	 * handled the event, which the host uses to decide whether the game control
	 * should see it. */
	dispatchEvent(e) {
		if (!this.touchInputEnabled && eventMaskFromType(e.type) & AllTouchMask) return false;
		e.time = this.services.getMilliseconds?.() ?? 0;
		const mask = eventMaskFromType(e.type);

		if (e.type === EventType.TextInput) {
			if (!e.text || e.text.length === 0) return false;
		} else if (mask & AllKeyMask) {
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
		} else if (mask & (MouseUpMask | MouseDownMask | TouchUpMask | TouchDownMask)) {
			// shared mouse/touch repeat counter (EventMgr.cpp:243–265); the same
			// count rides both the press and its release, like upstream
			const pos = e.pos ?? { x: 0, y: 0 };
			const btn = e.type === EventType.MouseDown ? (e.button ?? 0) : 0;
			if (e.type === EventType.MouseDown || e.type === EventType.TouchDown) {
				this.services.captureMouse?.(true);
				this.services.stopTextInput?.();
				if (
					btn === this.mouseRepeatButton &&
					e.time <= this.lastMouseDown + this.DCDelay &&
					withinRadius(this.mouseRepeatPos, pos, MOUSE_CLICK_RADIUS)
				) {
					this.mouseRepeatCount++;
				} else {
					this.mouseRepeatCount = 1;
				}
				this.mouseRepeatPos = pos;
				this.mouseRepeatButton = btn;
				this.lastMouseDown = e.time;
			} else if (e.type === EventType.MouseUp && !(e.buttonStates ?? 0)) {
				this.services.captureMouse?.(false);
			}
			e.repeats = this.mouseRepeatCount;
		}

		if (mask & AllMouseMask) {
			// set/clear the appropriate buttons (EventMgr.cpp:279–282)
			mouseButtonFlags = e.buttonStates ?? 0;
			if (e.pos) this.mousePos = e.pos;
		} else if (mask & AllTouchMask) {
			// touch finger bookkeeping (EventMgr.cpp:283–305)
			const fingers = e.fingers ?? [];
			if (e.type === EventType.TouchDown && fingers[0]) fingerStates.set(fingers[0].id, fingers[0]);
			else if (e.type === EventType.TouchUp && fingers[0]) fingerStates.delete(fingers[0].id);
			else if (e.type === EventType.TouchGesture) {
				fingerStates.clear();
				for (const finger of fingers) fingerStates.set(finger.id, finger);
			}
			if ((e.numFingers ?? fingers.length) === 1 && e.pos) this.mousePos = e.pos;
		} else {
			// non-screen events stop any native text input session (EventMgr.cpp:307–310)
			this.services.stopTextInput?.();
		}

		// WindowManager first (registered in its ctor), then the remaining taps
		// (GameControl's MouseMove/KeyDown monitors) in registration order.
		const handled = this.services.windowManager?.dispatchEvent?.(e) ?? false;
		for (const { mask: tapMask, cb } of [...this.monitors.values()]) {
			if (tapMask === -1 || tapMask & mask) cb(e);
		}
		return handled;
	}
}

/** BasePoint::IsWithinRadius (Region.cpp:16–21) — squared distance compare. */
function withinRadius(a, b, r) {
	const dx = a.x - b.x;
	const dy = a.y - b.y;
	return dx * dx + dy * dy <= r * r;
}
