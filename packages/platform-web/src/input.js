// SPDX-License-Identifier: GPL-2.0-or-later

/**
 * Browser InputService — the event-pump seam of the strict platform interface
 * (docs/engine/platform-interface.md, contracts.js InputService). DOM listeners
 * queue raw InputEvents; the engine polls them and decides actions (the service
 * never interprets). A non-browser host supplies its own event source.
 */

/**
 * @param {EventTarget} target element receiving pointer events (the canvas)
 * @param {EventTarget} [keyTarget] element receiving key events (default window)
 * @returns {import("@grb/engine").InputService & { destroy(): void }}
 */
export function createInputService(target, keyTarget = globalThis.window) {
	const queue = [];
	const mouse = { x: 0, y: 0, buttons: 0 };
	const keys = new Set();
	const push = (ev) => queue.push(ev);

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
