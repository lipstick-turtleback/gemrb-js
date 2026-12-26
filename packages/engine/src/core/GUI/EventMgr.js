// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/EventMgr.cpp core/GUI/EventMgr.h
// Purpose: EventMgr implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";

// Event shape (port deviation, r1934): C++'s `Event` is a union of payload
// structs under one tag, and every helper zeroes the whole union first
// (`Event e = {}`) before filling one member. A JS object has no union, so the
// payload members live at the TOP level (`event.deltaX`, `event.button`,
// `event.numFingers`, `event.dTheta`) and an unset field reads as its zero
// default — including `isScreen`, which is false on every non-screen event.
// Consumers therefore read `event.<field>` where upstream reads
// `event.mouse.<field>` or `event.touch.<field>`.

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
	ALT: 0x89,
	HOME: 0x8a,
	END: 0x8b,
	ESCAPE: 0x8c,
	PGUP: 0x8d,
	PGDOWN: 0x8e,
	GRAB: 0x8f,
});
/** GEM_FUNCTIONX (EventMgr.h:58) — function keys occupy 0x90–0x9f. */
export const gemFunctionX = (x) => 0x8f + x;

/** EventMgr.h:63 — FINGER_MAX. */
export const FINGER_MAX = 5;

/** InputAxis (EventMgr.h:62–68). */
export const InputAxis = Object.freeze({
	INVALID: -1,
	LEFT_X: 0,
	LEFT_Y: 1,
	RIGHT_X: 2,
	RIGHT_Y: 3,
});

/** ControllerButton (EventMgr.h:70–87). */
export const ControllerButton = Object.freeze({
	INVALID: -1,
	A: 0,
	B: 1,
	X: 2,
	Y: 3,
	BACK: 4,
	GUIDE: 5,
	START: 6,
	LEFTSTICK: 7,
	RIGHTSTICK: 8,
	LEFTSHOULDER: 9,
	RIGHTSHOULDER: 10,
	DPAD_UP: 11,
	DPAD_DOWN: 12,
	DPAD_LEFT: 13,
	DPAD_RIGHT: 14,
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

/** EventTypeMask (EventMgr.h:177–210). */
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
/** EventMgr.h:250 — radius for drag events (consumed by the View drag slice). */
export const MOUSE_DRAG_RADIUS = 10;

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
let controllerButtonFlags = 0; // EventMgr.cpp:54 — controllerButtonStates
const fingerStates = new Map();
const staticMousePos = { x: 0, y: 0 }; // EventMgr.cpp:53 — static Point mousePos

/** EventMgr::MouseButtonState (EventMgr.cpp:155–158). */
export const mouseButtonState = (btn) => (mouseButtonFlags & btn) !== 0;
/** EventMgr::MouseDown (EventMgr.cpp:160–163). */
export const mouseDown = () => mouseButtonFlags !== 0;
/** EventMgr::MousePos (EventMgr.h:305) — the static cursor position. */
export const mousePos = () => ({ ...staticMousePos });
/** EventMgr::FingerState (EventMgr.h:307). */
export const fingerState = (id) => fingerStates.get(id) ?? null;
/** EventMgr::FingerDown (EventMgr.cpp:165–168). */
export const fingerDown = () => fingerStates.size !== 0;
/** EventMgr::NumFingersDown (EventMgr.h:309). */
export const numFingersDown = () => fingerStates.size;
/** EventMgr::ControllerButtonState (EventMgr.cpp:170–173). */
export const controllerButtonState = (btn) => (controllerButtonFlags & btn) !== 0;

/** ControllerBtnToMouseBtn (EventMgr.cpp:76–88) — the mouse-mapped buttons. */
function controllerBtnToMouseBtn(btn) {
	switch (btn) {
		case ControllerButton.A:
			return GEM_MB.ACTION;
		case ControllerButton.B:
			return GEM_MB.MENU;
		case ControllerButton.LEFTSTICK:
			return GEM_MB.MIDDLE;
		default:
			return 0;
	}
}

/** MouseEventFromTouch (EventMgr.cpp:60–73). */
export function mouseEventFromTouch(te, down) {
	return {
		pos: { x: te.pos.x, y: te.pos.y },
		deltaX: te.deltaX ?? 0,
		deltaY: te.deltaY ?? 0,
		buttonStates: down ? GEM_MB.ACTION : 0,
		button: GEM_MB.ACTION,
		repeats: 1,
	};
}

/** MouseEventFromController (EventMgr.cpp:90–113). */
export function mouseEventFromController(ce, down) {
	const p = mousePos();
	const btn = controllerBtnToMouseBtn(ce.button);
	const odd = ((ce.axis ?? 0) & 1) !== 0; // ce.axis % 2 — right stick is X
	return {
		pos: p,
		deltaX: odd ? ce.axisDelta : 0,
		deltaY: odd ? 0 : ce.axisDelta,
		buttonStates: down ? btn : 0,
		button: btn,
		repeats: ce.repeats ? ce.repeats : 1,
	};
}

/** KeyEventFromController (EventMgr.cpp:115–139) — only the DPad maps. */
export function keyEventFromController(ce) {
	const map = {
		[ControllerButton.DPAD_UP]: GEM_KEY.UP,
		[ControllerButton.DPAD_DOWN]: GEM_KEY.DOWN,
		[ControllerButton.DPAD_LEFT]: GEM_KEY.LEFT,
		[ControllerButton.DPAD_RIGHT]: GEM_KEY.RIGHT,
	};
	return { keycode: map[ce.button] ?? 0 };
}

/** EventMgr (EventMgr.cpp) — distributes input events to GUI windows. */
export class EventMgr {
	// EventMgr.cpp:47–49 — GemRB keeps these as class statics (one shared input
	// state for the process); Interface::Setup writes them (Interface.cpp:322–323),
	// and Projectile/Triggers/TextArea read them. Instance reads delegate here.
	static TouchInputEnabled = false; // EventMgr.cpp:49
	static DCDelay = 250; // EventMgr.cpp:47
	static DPDelay = 250; // EventMgr.cpp:48

	get touchInputEnabled() {
		return EventMgr.TouchInputEnabled;
	}
	get DCDelay() {
		return EventMgr.DCDelay;
	}
	get DPDelay() {
		return EventMgr.DPDelay;
	}

	constructor(services = {}) {
		this.services = services;
		this.hotKeys = new Map(); // (mod<<16)|key -> [callbacks]
		this.monitors = new Map(); // id -> {mask, cb}
		this.nextMonitorId = 1;
		this.lastKeyDown = 0;
		/** @type {((event: object) => boolean) | null} see dispatchEvent */
		this.keyCapture = null;
		this.repeatCount = 0;
		this.repeatKey = 0;
		// EventMgr.cpp:243–265 — the shared mouse/touch press counter.
		this.lastMouseDown = 0;
		this.mouseRepeatCount = 0;
		this.mouseRepeatButton = 0;
		this.mouseRepeatPos = { x: 0, y: 0 };
		// EventMgr.cpp:216–241 — the controller button press counter.
		this.lastControllerDown = 0;
		this.controllerRepeatCount = 0;
		this.controllerRepeatButton = 0;
		this.mousePos = { x: 0, y: 0 };
	}

	/** Event creation (EventMgr.cpp:380–530) — every helper is static, exactly
	 * like upstream, and stamps the mode flags (isScreen, mod) the dispatch and
	 * the Window conversion read. */
	static createMouseBtnEvent(pos, button, down, mod = 0) {
		if (!button) {
			// upstream asserts (EventMgr.cpp:388); the port logs and keeps going
			Log(LogLevel.ERROR, "EventMgr", "CreateMouseBtnEvent called without a button");
		}
		const e = EventMgr.createMouseMotionEvent(pos, mod);
		if (down) {
			e.type = EventType.MouseDown;
			e.buttonStates |= button;
		} else {
			e.type = EventType.MouseUp;
			e.buttonStates &= ~button;
		}
		e.button = button;
		return e;
	}
	/** CreateMouseMotionEvent (EventMgr.cpp:387–404) — live button flags plus the
	 * point-relative delta. */
	static createMouseMotionEvent(pos, mod = 0) {
		const p = mousePos();
		return {
			type: EventType.MouseMove,
			pos,
			mod,
			buttonStates: mouseButtonFlags,
			// delta = MousePos() - pos, the upstream direction (EventMgr.cpp:398–399)
			deltaX: p.x - pos.x,
			deltaY: p.y - pos.y,
			isScreen: true,
		};
	}
	/** CreateMouseWheelEvent (EventMgr.cpp:406–413) — a motion event retagged, with
	 * the wheel vector replacing the motion delta. */
	static createMouseWheelEvent(vec, mod = 0) {
		const e = EventMgr.createMouseMotionEvent(mousePos(), mod);
		e.type = EventType.MouseScroll;
		e.deltaX = vec.x;
		e.deltaY = vec.y;
		return e;
	}
	/** CreateKeyEvent (EventMgr.cpp:415–434) — printable window plus SHIFT case.
	 * `key` is `KeyboardKey` = `unsigned short` upstream (EventMgr.h:90), so the
	 * argument and the stored `keycode`/`character` are 16-bit: a scancode-masked
	 * `SDL_Keycode` (`SDLK_KP_5` = 0x4000005d) arrives as 0x005d, exactly the
	 * value upstream's printable test (`key >= ' ' && key < GEM_LEFT`) and the
	 * hotkey table see (INPT-2). */
	static createKeyEvent(keycode, down, mod = 0) {
		const key = keycode & 0xffff; // KeyboardKey conversion (EventMgr.h:90)
		let character = 0;
		if (key >= 0x20 && key < GEM_KEY.LEFT) {
			// printable — SHIFT uppercases it (EventMgr.cpp:429–431; the raw
			// keycode stays as-is, only the character translates)
			character = key;
			if (mod & GEM_MOD.SHIFT)
				character = String.fromCharCode(character).toUpperCase().charCodeAt(0);
		}
		return {
			type: down ? EventType.KeyDown : EventType.KeyUp,
			keycode: key,
			character,
			mod,
			isScreen: false,
		};
	}
	static createTouchEvent(fingers, numFingers, down, pressure = 0.0) {
		if (numFingers > FINGER_MAX) {
			// upstream owner is "EventManager" (EventMgr.cpp:439) — kept verbatim
			Log(
				LogLevel.ERROR,
				"EventManager",
				"cannot create a touch event with {} fingers; max is {}.",

				numFingers,
				FINGER_MAX,
			);
			return null;
		}
		const e = {
			type: down ? EventType.TouchDown : EventType.TouchUp,
			pos: { x: 0, y: 0 },
			deltaX: 0,
			deltaY: 0,
			fingers: [],
			numFingers,
			pressure,
			mod: 0,
			isScreen: true,
		};
		if (numFingers) {
			for (let i = 0; i < numFingers; ++i) {
				const f = fingers[i];
				e.pos.x += f.x ?? f.pos?.x ?? 0;
				e.pos.y += f.y ?? f.pos?.y ?? 0;
				if (Math.abs(f.deltaX ?? 0) > Math.abs(e.deltaX)) e.deltaX = f.deltaX;
				if (Math.abs(f.deltaY ?? 0) > Math.abs(e.deltaY)) e.deltaY = f.deltaY;
				e.fingers[i] = f;
			}
			// the event position is the average of the fingers (EventMgr.cpp:461–462);
			// ScreenEvent::x/y are int, so the division truncates toward zero
			e.pos.x = Math.trunc(e.pos.x / numFingers);
			e.pos.y = Math.trunc(e.pos.y / numFingers);
		}
		return e;
	}
	/** CreateTouchGesture (EventMgr.cpp:471–482) — the gesture rides a copy of the
	 * touch event with mod cleared and the rotation/pinch deltas added. */
	static createTouchGesture(touch, rotation, pinch) {
		return {
			...touch,
			type: EventType.TouchGesture,
			dTheta: rotation,
			dDist: pinch,
			mod: 0,
			isScreen: true,
		};
	}
	/** CreateTextEvent (EventMgr.cpp:489–501) — the `const char*` overload only
	 * converts to String, so both forms land one text payload. */
	static createTextEvent(text) {
		return { type: EventType.TextInput, text, isScreen: false };
	}
	/** CreateControllerAxisEvent (EventMgr.cpp:498–507). */
	static createControllerAxisEvent(axis, delta, pct) {
		return { type: EventType.ControllerAxis, axis, axisPct: pct, axisDelta: delta, isScreen: true };
	}
	/** CreateControllerButtonEvent (EventMgr.cpp:509–525) — the static button mask
	 * is stamped before the pressed bit is applied, and both are local. */
	static createControllerButtonEvent(button, down) {
		let states = controllerButtonFlags;
		if (down) states |= button;
		else states &= ~button;
		return {
			type: down ? EventType.ControllerButtonDown : EventType.ControllerButtonUp,
			buttonStates: states,
			button,
			isScreen: true,
		};
	}
	/** CreateRedrawRequestEvent (EventMgr.cpp:527–533). */
	static createRedrawRequestEvent() {
		return { type: EventType.RedrawRequest, isScreen: false };
	}

	/** RegisterHotKeyCallback / UnRegisterHotKeyCallback (EventMgr.cpp:328–354):
	 * keys below 0x20 are refused (only some non-printables are allowed upstream).
	 * `key` is `KeyboardKey` (unsigned short, EventMgr.h:90) upstream, so it
	 * truncates before the refusal test and the `mod << 16 | key` packing — the
	 * same 16 bits CreateKeyEvent stores (INPT-2). */
	registerHotKeyCallback(cb, key, mod = 0) {
		const hotKey = key & 0xffff; // KeyboardKey conversion (EventMgr.h:90)
		if (hotKey < 0x20) {
			// EventMgr.cpp:328–332 refuses these silently; rule 12 requires a line
			Log(LogLevel.WARNING, "EventMgr", `RegisterHotKeyCallback: key ${hotKey} below 0x20 refused`);
			return false;
		}
		const flags = (mod << 16) | hotKey;
		if (!this.hotKeys.has(flags)) this.hotKeys.set(flags, []);
		this.hotKeys.get(flags).push(cb);
		return true;
	}
	unRegisterHotKeyCallback(cb, key, mod = 0) {
		const flags = (mod << 16) | (key & 0xffff); // KeyboardKey (EventMgr.h:90)
		const arr = this.hotKeys.get(flags);
		if (arr)
			this.hotKeys.set(
				flags,
				arr.filter((c) => c !== cb),
			);
	}

	/** RegisterEventMonitor / UnRegisterEventMonitor (EventMgr.cpp:364–375) — the
	 * upstream `static size_t id` is this instance's counter. */
	registerEventMonitor(cb, mask = -1) {
		const id = this.nextMonitorId++;
		this.monitors.set(id, { mask, cb });
		return id;
	}
	unRegisterEventMonitor(id) {
		this.monitors.delete(id);
	}

	/** DispatchEvent (EventMgr.cpp:175–334) — touch filter, key repeat, hotkeys
	 * (which alone can consume), the controller-button statics/counter, the shared
	 * mouse/touch press-repeat counter and screen bookkeeping, then the event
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
					// `static unsigned char repeatCount` (EventMgr.cpp:190): the counter wraps at 255, so
					// a long-held key re-fires the hotkey chain every 256 presses instead of growing
					// without bound (KEY30-3, r2122). `& 0xff` is the `unsigned char` store.
					this.repeatCount = (this.repeatCount + 1) & 0xff;
				} else {
					this.repeatCount = 1;
				}
				this.repeatKey = e.keycode;
				this.lastKeyDown = e.time;
			}
			e.repeats = this.repeatCount;
			modKeys = e.mod ?? 0; // EventMgr.cpp:207
			const flags = (e.mod << 16) | e.keycode;
			// Port addition (ASSIGNKEYS-1): the page that waits for a key to bind reads it here, before
			// that key can run what it is bound to now.
			if (this.keyCapture?.(e)) return true;
			for (const cb of this.hotKeys.get(flags) ?? []) {
				if (cb(e)) return true; // hotkey consumed
			}
		} else if (mask & (ControllerButtonUpMask | ControllerButtonDownMask)) {
			// controller button bookkeeping (EventMgr.cpp:215–241): the flags
			// static, the A/B/LEFTSTICK mirror into the mouse flags so stick
			// motion carries correct drag states, and the double-press counter
			controllerButtonFlags = e.buttonStates ?? 0;
			const mouseBtn = controllerBtnToMouseBtn(e.button ?? 0);
			if (mouseBtn) {
				if (e.type === EventType.ControllerButtonDown) mouseButtonFlags |= mouseBtn;
				else mouseButtonFlags &= ~mouseBtn;
			}
			if (e.type === EventType.ControllerButtonDown) {
				if (
					(e.button ?? 0) === this.controllerRepeatButton &&
					e.time <= this.lastControllerDown + this.DCDelay
				) {
					this.controllerRepeatCount++;
				} else {
					this.controllerRepeatCount = 1;
				}
				this.controllerRepeatButton = e.button ?? 0;
				this.lastControllerDown = e.time;
			}
			e.repeats = this.controllerRepeatCount;
		} else if (e.isScreen !== false) {
			// Every mouse/touch event carries a screen position. Hosts build such
			// events directly, so a missing isScreen flag counts as screen
			// (only the helpers and keyboard/text/redraw events stamp false).
			if (mask & (MouseUpMask | MouseDownMask | TouchUpMask | TouchDownMask)) {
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
						// `static unsigned char repeatCount` (EventMgr.cpp:252,265,276): the counter
						// wraps at 255, so the 256th press in a row stores 0 and the 257th 1 —
						// exactly the keyboard branch above (`& 0xff` is the `unsigned char` store;
						// GCI56-1, r2149).
						this.mouseRepeatCount = (this.mouseRepeatCount + 1) & 0xff;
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
				if (e.pos) {
					this.mousePos = e.pos;
					staticMousePos.x = e.pos.x;
					staticMousePos.y = e.pos.y;
				}
			} else if (mask & AllTouchMask) {
				// touch finger bookkeeping (EventMgr.cpp:283–305)
				const fingers = e.fingers ?? [];
				if (e.type === EventType.TouchDown && fingers[0])
					fingerStates.set(fingers[0].id, fingers[0]);
				else if (e.type === EventType.TouchUp && fingers[0]) fingerStates.delete(fingers[0].id);
				else if (e.type === EventType.TouchGesture) {
					fingerStates.clear();
					for (const finger of fingers) fingerStates.set(finger.id, finger);
				}
				if ((e.numFingers ?? fingers.length) === 1 && e.pos) {
					this.mousePos = e.pos;
					staticMousePos.x = e.pos.x;
					staticMousePos.y = e.pos.y;
				}
			}
			// controller axis events are screen events with no bookkeeping here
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
