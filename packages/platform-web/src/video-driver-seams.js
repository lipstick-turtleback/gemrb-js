// SPDX-License-Identifier: GPL-2.0-or-later
// The Video-driver seams every browser backend owes the engine, in one home.
//
// `core/Video/Video.js` dispatches each native operation through `#host(<name>)`; a missing
// name is logged once and refused, which is how the canvas backend silently lost
// `blitVideoBufferFully` (scaled windows never composited, Window.cpp:208) and the text-input
// trio (CHU text fields, Video.h:140–142) — wave-13 finding S1-14.
//
// The seams here are the adapter-level ones: they map a Video.h member onto a browser API, and
// carry the deviation note where the browser has no equivalent. Drawing seams stay in each
// driver (canvas 2D vs WebGL are genuinely different).
//
// Deviation register (decisions.md r1709): the browser has no relative-mouse configuration
// (`configurePointer`) and no OS text field on the canvas backend (`startTextInput` reports
// state only; characters arrive through the host's key events).

/**
 * Build the shared adapter seams.
 * @param {object} o
 * @param {HTMLCanvasElement|object} o.canvas the stage canvas (title/gamma/pointer host)
 * @param {(message: string) => void} [o.warn] dev-console sink (rule 12), one line per refusal
 * @returns {object} the Video.h members the engine asks for by name
 */
export function driverSeams({
	canvas,
	warn = (message) => console.warn(`video driver: ${message}`),
}) {
	let grabbedInput = false;
	let textInput = false;
	const warned = new Set();
	const warnOnce = (message) => {
		if (warned.has(message)) return;
		warned.add(message);
		warn(message);
	};

	return {
		/** SetWindowTitle (Video.h:121; SDL_SetWindowTitle) — the stage title. */
		setWindowTitle(title) {
			if (typeof document !== "undefined") document.title = String(title ?? "");
		},

		/** ToggleGrabInput (Video.h:133–134; SDL_SetWindowGrab) — pointer lock is the
		 * browser's grab. Returns the new state, which is what Video::toggleGrabInput
		 * answers. */
		toggleGrabInput() {
			grabbedInput = !grabbedInput;
			try {
				if (grabbedInput) canvas.requestPointerLock?.();
				else if (typeof document !== "undefined") document.exitPointerLock?.();
			} catch (error) {
				warnOnce(`toggleGrabInput: ${error.message}`);
			}
			return grabbedInput;
		},

		/** StartTextInput (Video.h:140; SDL_StartTextInput) — see the header deviation note. */
		startTextInput() {
			textInput = true;
		},
		/** StopTextInput (Video.h:141; SDL_StopTextInput). */
		stopTextInput() {
			textInput = false;
		},
		/** InTextInput (Video.h:142) — true while a text control holds the field. */
		inTextInput() {
			return textInput;
		},

		/** TouchInputEnabled (Video.h:144; SDL_GetNumTouchDevices) — the browser exposes
		 * touch capability, not a driver switch. */
		touchInputEnabled() {
			return typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0;
		},

		/** ConfigurePointer (Video.h:146; SDL relative-mouse config) — no browser API;
		 * a deliberate no-op, logged once (rule 12). */
		configurePointer() {
			warnOnce("configurePointer: the browser has no pointer-speed/acceleration API");
		},

		/** SetGamma (Video.h:198) — SDL20Video.cpp:1071–1076 turns the ini values into
		 * multipliers (1 + b * 0.0015, 1 + c * 0.05); CSS filters take the same factors. */
		setGamma(newBrightness, newContrast) {
			const brightness = 1.0 + Number(newBrightness ?? 0) * 0.0015;
			const contrast = 1.0 + Number(newContrast ?? 0) * 0.05;
			if (canvas.style) canvas.style.filter = `brightness(${brightness}) contrast(${contrast})`;
		},

		/** DrawRawGeometry (Video.h:185–189) — the GL geometry path. A browser backend that
		 * cannot take transformed vertex colours refuses once; the engine falls back while
		 * canDrawRawGeometry() stays false. */
		drawRawGeometry() {
			warnOnce("drawRawGeometry is not available on this backend");
		},
		/** CanDrawRawGeometry (Video.h:146) — the software backends cannot. */
		canDrawRawGeometry: () => false,
	};
}
