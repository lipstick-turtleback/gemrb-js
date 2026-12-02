// SDL_Event as the C union it is (SDL_events.h, SDL 2.30, 56 bytes, little-endian).
// GemRB's driver reads union members that are not the event's own: event.jdevice.which
// on SDL_CONTROLLERDEVICE* (SDL20Video.cpp:787,797), event.tfinger.pressure on
// SDL_MULTIGESTURE (:894), event.key.keysym.sym on every event (SDLVideo.cpp:152) and
// (event.button ?? event.motion).which on motion. In C those read the shared bytes. A
// plain JS object reused across SDL_PollEvent calls would instead keep stale members.
// So the queue stores encoded bytes, and SDL_PollEvent installs every member on the
// caller's event as a view over one 56-byte buffer (AGENTS.md rule 23).
// SPDX-License-Identifier: GPL-2.0-or-later

import * as E from "./SDL_events.js";

export const SDL_EVENT_SIZE = 56;
export const SDL_RELEASED = 0;
export const SDL_PRESSED = 1;

// field: [offset, kind] — kinds: u8 u16 i16 u32 i32 i64 f32 str32 (char[32])
const WINDOW = { windowID: [8, "u32"], event: [12, "u8"], data1: [16, "i32"], data2: [20, "i32"] };
const KEYSYM = { scancode: [16, "i32"], sym: [20, "i32"], mod: [24, "u16"], unused: [28, "u32"] };
const KEY = { windowID: [8, "u32"], state: [12, "u8"], repeat: [13, "u8"], keysym: KEYSYM };
const TEXT = { windowID: [8, "u32"], text: [12, "str32"] };
const MOTION = {
	windowID: [8, "u32"],
	which: [12, "u32"],
	state: [16, "u32"],
	x: [20, "i32"],
	y: [24, "i32"],
	xrel: [28, "i32"],
	yrel: [32, "i32"],
};
const BUTTON = {
	windowID: [8, "u32"],
	which: [12, "u32"],
	button: [16, "u8"],
	state: [17, "u8"],
	clicks: [18, "u8"],
	x: [20, "i32"],
	y: [24, "i32"],
};
const WHEEL = {
	windowID: [8, "u32"],
	which: [12, "u32"],
	x: [16, "i32"],
	y: [20, "i32"],
	direction: [24, "u32"],
	preciseX: [28, "f32"],
	preciseY: [32, "f32"],
	mouseX: [36, "i32"],
	mouseY: [40, "i32"],
};
const DEVICE = { which: [8, "i32"] };
const CAXIS = { which: [8, "i32"], axis: [12, "u8"], value: [16, "i16"] };
const CBUTTON = { which: [8, "i32"], button: [12, "u8"], state: [13, "u8"] };
const TFINGER = {
	touchId: [8, "i64"],
	fingerId: [16, "i64"],
	x: [24, "f32"],
	y: [28, "f32"],
	dx: [32, "f32"],
	dy: [36, "f32"],
	pressure: [40, "f32"],
	windowID: [44, "u32"],
};
const MGESTURE = {
	touchId: [8, "i64"],
	dTheta: [16, "f32"],
	dDist: [20, "f32"],
	x: [24, "f32"],
	y: [28, "f32"],
	numFingers: [32, "u16"],
};
const DGESTURE = {
	touchId: [8, "i64"],
	gestureId: [16, "i64"],
	numFingers: [24, "u32"],
	error: [28, "f32"],
	x: [32, "f32"],
	y: [36, "f32"],
};
const COMMON = { type: [0, "u32"], timestamp: [4, "u32"] };

/** Every union member by its C name. */
export const MEMBERS = Object.freeze({
	common: COMMON,
	window: WINDOW,
	key: KEY,
	text: TEXT,
	motion: MOTION,
	button: BUTTON,
	wheel: WHEEL,
	jdevice: DEVICE,
	cdevice: DEVICE,
	caxis: CAXIS,
	cbutton: CBUTTON,
	tfinger: TFINGER,
	mgesture: MGESTURE,
	dgesture: DGESTURE,
	quit: COMMON,
});

/** The member an event of `type` carries (what SDL fills when it sends one). */
export function memberForType(type) {
	switch (type) {
		case E.SDL_WINDOWEVENT:
			return "window";
		case E.SDL_KEYDOWN:
		case E.SDL_KEYUP:
			return "key";
		case E.SDL_TEXTINPUT:
			return "text";
		case E.SDL_MOUSEMOTION:
			return "motion";
		case E.SDL_MOUSEBUTTONDOWN:
		case E.SDL_MOUSEBUTTONUP:
			return "button";
		case E.SDL_MOUSEWHEEL:
			return "wheel";
		case E.SDL_CONTROLLERAXISMOTION:
			return "caxis";
		case E.SDL_CONTROLLERBUTTONDOWN:
		case E.SDL_CONTROLLERBUTTONUP:
			return "cbutton";
		case E.SDL_CONTROLLERDEVICEADDED:
		case E.SDL_CONTROLLERDEVICEREMOVED:
			return "cdevice";
		case E.SDL_FINGERDOWN:
		case E.SDL_FINGERUP:
		case E.SDL_FINGERMOTION:
			return "tfinger";
		case E.SDL_MULTIGESTURE:
			return "mgesture";
		case E.SDL_DOLLARGESTURE:
			return "dgesture";
		default:
			return null;
	}
}

const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();

function read(dv, [off, kind]) {
	switch (kind) {
		case "u8":
			return dv.getUint8(off);
		case "u16":
			return dv.getUint16(off, true);
		case "i16":
			return dv.getInt16(off, true);
		case "u32":
			return dv.getUint32(off, true);
		case "i32":
			return dv.getInt32(off, true);
		case "i64":
			return Number(dv.getBigInt64(off, true));
		case "f32":
			return dv.getFloat32(off, true);
		case "str32": {
			const bytes = new Uint8Array(dv.buffer, dv.byteOffset + off, 32);
			const end = bytes.indexOf(0);
			return fromUtf8.decode(bytes.subarray(0, end < 0 ? 32 : end));
		}
		default:
			throw new Error(`SDL_Event: unknown field kind ${kind}`);
	}
}

function write(dv, [off, kind], value) {
	const n = Number(value) || 0;
	switch (kind) {
		case "u8":
			return dv.setUint8(off, n);
		case "u16":
			return dv.setUint16(off, n, true);
		case "i16":
			return dv.setInt16(off, n, true);
		case "u32":
			return dv.setUint32(off, n >>> 0, true);
		case "i32":
			return dv.setInt32(off, n | 0, true);
		case "i64":
			return dv.setBigInt64(off, BigInt(Math.trunc(n)), true);
		case "f32":
			return dv.setFloat32(off, n, true);
		case "str32": {
			// SDL_strlcpy into char[32]: at most 31 bytes, never a split UTF-8 sequence
			let bytes = utf8.encode(String(value ?? ""));
			if (bytes.length > 31) {
				let cut = 31;
				while (cut > 0 && (bytes[cut] & 0xc0) === 0x80) cut--;
				bytes = bytes.subarray(0, cut);
			}
			const dst = new Uint8Array(dv.buffer, dv.byteOffset + off, 32);
			dst.fill(0);
			dst.set(bytes);
			return undefined;
		}
		default:
			throw new Error(`SDL_Event: unknown field kind ${kind}`);
	}
}

const isField = (spec) => Array.isArray(spec);

function writeMember(dv, layout, values) {
	if (!values) return;
	for (const [name, spec] of Object.entries(layout)) {
		if (!(name in values)) continue;
		if (isField(spec)) write(dv, spec, values[name]);
		else writeMember(dv, spec, values[name]);
	}
}

/**
 * Encode a host-built event object ({type, <member>: {...}}) into union bytes, the way
 * SDL's senders fill an SDL_Event: the type's member, the press state from the type and
 * the push timestamp. Returns null when `type` is missing.
 */
export function encodeEvent(event, timestamp) {
	if (!event || typeof event.type !== "number") return null;
	const bytes = new Uint8Array(SDL_EVENT_SIZE);
	const dv = new DataView(bytes.buffer);
	write(dv, COMMON.type, event.type);
	write(dv, COMMON.timestamp, timestamp);
	const member = memberForType(event.type);
	if (member) {
		writeMember(dv, MEMBERS[member], event[member]);
		const pressed =
			event.type === E.SDL_KEYDOWN ||
			event.type === E.SDL_MOUSEBUTTONDOWN ||
			event.type === E.SDL_CONTROLLERBUTTONDOWN;
		const released =
			event.type === E.SDL_KEYUP ||
			event.type === E.SDL_MOUSEBUTTONUP ||
			event.type === E.SDL_CONTROLLERBUTTONUP;
		if ((pressed || released) && event[member]?.state === undefined) {
			write(dv, MEMBERS[member].state, pressed ? SDL_PRESSED : SDL_RELEASED);
		}
	}
	return bytes;
}

function viewOf(dv, layout) {
	const view = {};
	for (const [name, spec] of Object.entries(layout)) {
		if (isField(spec)) {
			Object.defineProperty(view, name, {
				enumerable: true,
				get: () => read(dv, spec),
				set: (v) => write(dv, spec, v),
			});
		} else {
			const sub = viewOf(dv, spec);
			Object.defineProperty(view, name, { enumerable: true, get: () => sub });
		}
	}
	return view;
}

const UNION = Symbol("SDL_Event union bytes");

/**
 * Make `event` an SDL_Event union (once) and copy `bytes` into it. Every member is an
 * accessor over the same buffer, so any member read aliases exactly as in C.
 */
export function fillEvent(event, bytes) {
	let own = event[UNION];
	if (!own) {
		own = new Uint8Array(SDL_EVENT_SIZE);
		const dv = new DataView(own.buffer);
		// earlier plain members would shadow the union: drop them (a C struct has none)
		for (const k of Object.keys(event)) delete event[k];
		Object.defineProperty(event, UNION, { value: own });
		Object.defineProperty(event, "type", {
			enumerable: true,
			configurable: true,
			get: () => read(dv, COMMON.type),
			set: (v) => write(dv, COMMON.type, v),
		});
		for (const [name, layout] of Object.entries(MEMBERS)) {
			const view = viewOf(dv, layout);
			Object.defineProperty(event, name, {
				enumerable: false,
				configurable: true,
				get: () => view,
			});
		}
	}
	own.set(bytes);
	return event;
}

/** A standalone SDL_Event union filled from a host-built object (tests, tools). */
export function makeSDLEvent(event, timestamp = 0) {
	const bytes = encodeEvent(event, timestamp);
	if (!bytes) throw new TypeError("makeSDLEvent: event without a numeric type");
	return fillEvent({}, bytes);
}
