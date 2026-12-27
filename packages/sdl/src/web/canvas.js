// The canvas as SDL's window: its size on the page, the full screen, and the pointer held while a button is down.
// SPDX-License-Identifier: Zlib

/**
 * Fit a fixed game video mode into the stage without changing its backing surface, which has `density`
 * pixels for each of the game's, each way. Enlarged pixels stay hard. When the surface has more pixels
 * than the screen shows there, it is shrunk smoothly: skipping rows took the crossbar out of an H
 * (SHARPSHRINK-1).
 */
export function fitCanvasToStage(canvas, stage, frame, density = 1) {
	const scale = Math.min(stage.clientWidth / frame.w, stage.clientHeight / frame.h);
	// A strip below one CSS pixel or half a frame pixel is rounding error at the
	// stage edge (e.g. 1366×768 fitted to 1920×1080). Keep genuine letterboxing.
	const fit = (length, limit) =>
		Math.max(1, limit - length < Math.max(1, scale / 2) ? limit : Math.floor(length));
	const width = fit(frame.w * scale, stage.clientWidth);
	canvas.style.width = `${width}px`;
	canvas.style.height = `${fit(frame.h * scale, stage.clientHeight)}px`;
	const ratio = canvas.ownerDocument?.defaultView?.devicePixelRatio ?? 1;
	canvas.style.imageRendering = frame.w * density > Math.ceil(width * ratio) ? "auto" : "pixelated";
}

/** Can the page keep the Esc key while it fills the screen? Chrome and Edge can, on https and localhost. */
export const canHoldEscape = (view = globalThis) =>
	typeof view?.navigator?.keyboard?.lock === "function";

/**
 * Esc closes a game window; the browser would leave the full screen with it. With the key locked,
 * a press goes to the game and holding Esc leaves the full screen: the browser keeps that way out.
 */
function holdEscape(view, held) {
	if (!canHoldEscape(view)) return;
	const { keyboard } = view.navigator;
	if (!held) keyboard.unlock?.();
	else
		keyboard
			.lock(["Escape"])
			.catch((error) => console.warn("Video: Esc leaves the full screen", error.message));
}

/** SetFullscreenMode (SDL20Video.cpp:1078–1103) — transition the host display from a user
 * gesture. This is the browser's analogue of SDL_SetWindowFullscreen, not a port of the driver. */
export function setCanvasFullscreen(canvas, enabled) {
	const root = canvas.parentElement ?? canvas;
	const doc = canvas.ownerDocument;
	if (enabled ? doc?.fullscreenElement === root : !doc?.fullscreenElement) return true;
	try {
		const request = enabled ? root.requestFullscreen?.() : doc?.exitFullscreen?.();
		if (!request) {
			console.warn("Video: fullscreen change is unavailable", enabled);
			return false;
		}
		request.then(
			() => holdEscape(doc?.defaultView, enabled),
			(error) => console.warn("Video: fullscreen change refused", error.message),
		);
		return true;
	} catch (error) {
		console.warn("Video: fullscreen change failed", error.message);
		return false;
	}
}

const mouseCaptures = new WeakMap();

/**
 * SDL20Video.cpp:1112–1115 SDL_CaptureMouse on the host: the Pointer Events capture of
 * the window canvas. GemRB captures on every press and releases when the last button is
 * up (EventMgr.cpp:259–274) so drags keep reporting outside the window; pointer capture
 * is the same contract — motion and the release keep targeting the canvas even past the
 * page edge. The engine handles the press a frame after the host saw it (SDL_PollEvent
 * inside SwapBuffers), so the capture targets the pointer of the latest press; one
 * tracker per canvas (WeakMap) so a re-boot never stacks listeners.
 * @param {HTMLCanvasElement} canvas
 * @returns {(enabled: boolean) => boolean}
 */
export function canvasMouseCapture(canvas) {
	const known = mouseCaptures.get(canvas);
	if (known) return known;
	let pointerId = null;
	let down = false;
	canvas.addEventListener?.("pointerdown", (ev) => {
		pointerId = ev.pointerId;
		down = true;
	});
	const lift = (ev) => {
		if (ev.pointerId === pointerId) down = false;
	};
	canvas.addEventListener?.("pointerup", lift);
	canvas.addEventListener?.("pointercancel", lift);
	const capture = (enabled) => {
		if (pointerId === null) {
			if (!enabled) return true;
			console.warn("Video: mouse capture requested before any press on the canvas");
			return false;
		}
		// Press and release landed in one frame: the button is already up, which is
		// exactly where SDL's capture would have ended (EventMgr.cpp:272–274) — the
		// browser would throw NotFoundError for a lifted touch, so there is nothing to do.
		if (enabled && !down) return true;
		try {
			if (enabled) canvas.setPointerCapture(pointerId);
			else if (canvas.hasPointerCapture?.(pointerId)) canvas.releasePointerCapture(pointerId);
			return true;
		} catch (error) {
			console.warn("Video: mouse capture change failed", enabled, pointerId, error.message);
			return false;
		}
	};
	mouseCaptures.set(canvas, capture);
	return capture;
}
