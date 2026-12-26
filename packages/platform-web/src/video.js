// SPDX-License-Identifier: GPL-2.0-or-later

import { MoviePlayer } from "@gemrb-js/engine";

/**
 * Fit a fixed game video mode into the stage without changing its backing surface, which has `density`
 * pixels for each of the game's, each way. Enlarged pixels stay hard. When the surface has more pixels
 * than the screen shows there, it is shrunk smoothly: skipping rows took the crossbar out of an H
 * (SHARPSHRINK-1).
 */
export function fitCanvasToStage(canvas, stage, frame, density = 1) {
	const scale = Math.min(stage.clientWidth / frame.w, stage.clientHeight / frame.h);
	const width = Math.max(1, Math.floor(frame.w * scale));
	canvas.style.width = `${width}px`;
	canvas.style.height = `${Math.max(1, Math.floor(frame.h * scale))}px`;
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

/**
 * The browser's movie codec, shaped as the ported `MoviePlayer`.
 *
 * libVLC is a native library, so `VLCPlayer` models it as a platform backend
 * (`plugins/VLCPlayer/VLCPlayer.js` header); the browser's equivalent decoder is the
 * `HTMLVideoElement`. That element is the codec seam, not a second movie implementation —
 * everything upstream's `MoviePlayer` owns stays here by inheritance: the `isPlaying` state
 * machine (`MoviePlayer.h:68`, `MoviePlayer.cpp:36–39,68`) that `Interface::PlayingMovie`
 * (`Interface.cpp:4278–4282`) reports and the SDL driver's cutscene gate reads
 * (`SDLVideo.cpp:135`), plus `SetSubtitles`/`EnableSubtitles` and `Stop`
 * (`MoviePlayer.cpp:96–101`, used by `Interface.cpp:1994`). The decode loop
 * (`MoviePlayer.cpp:41–94`) is the element's; its controls law
 * (`MoviePlayer.cpp:128–141`, `MoviePlayer.h:116–120`) is mirrored on the element events.
 */
class BrowserMoviePlayer extends MoviePlayer {
	/** @param {(signal: AbortSignal, player: BrowserMoviePlayer) => any} playback */
	constructor(playback) {
		super({});
		this.playback = playback;
		this.controller = null;
		this.stopped = false;
	}

	/** Play (`MoviePlayer.cpp:41–94`) — the element decodes, the port's state machine runs. */
	play(_win) {
		this.stopped = false;
		this.controller = new AbortController();
		this.isPlaying = true; // isPlaying (MoviePlayer.cpp:68)
		const done = (value) => {
			this.isPlaying = false;
			this.controller = null;
			return value;
		};
		const result = this.playback(this.controller.signal, this);
		if (result?.then) {
			return result.then(done, (error) => {
				console.error(`Movie playback failed: ${error?.message ?? error}`);
				return done(false);
			});
		}
		return done(result);
	}

	/** Stop (`MoviePlayer.cpp:96–101`) — `Interface::StopMovie` (`Interface.cpp:1994`). */
	stop() {
		this.stopped = true;
		super.stop();
		this.controller?.abort();
	}
}

/**
 * Interface.cpp:2140,2228 — browser playback of the EE's WebM movies. The movie is looked up in
 * upstream's order: the localized folder, the game's `movies` folder (Interface.cpp:254–258), then
 * the BIF archives through the engine's ResourceManager (PST:EE keeps all of its movies there).
 * A loose file is streamed by the browser; an archived one is read whole.
 * @param {any} canvas
 * @param {any} filesystem the host's game filesystem
 * @param {AbortSignal} signal host shutdown
 * @param {() => number} getVolume `Volume Movie`, 0–100
 * @param {{ languagePath?: () => string, readArchived?: (ref: string) => Uint8Array|null }} [sources]
 */
export function createWebMovieFactory(canvas, filesystem, signal, getVolume, sources = {}) {
	return (ref) => {
		if (!/^[a-z0-9_]{1,8}$/i.test(ref)) return null;
		const name = `movies/${ref.toLowerCase()}.wbm`;
		return new BrowserMoviePlayer(async (own, player) => {
			if (signal.aborted) return false;
			const language = sources.languagePath?.();
			const localized = language ? `${language}/${name}` : null;
			// A filesystem that cannot answer is asked for the plain path, and its own error says so.
			const has = (candidate) => filesystem.existsSync?.(candidate) ?? candidate === name;
			const path = localized && has(localized) ? localized : name;
			const archived = has(path) ? null : (sources.readArchived?.(ref) ?? null);
			let url = archived ? null : filesystem.mediaUrl?.(path);
			let objectURL = false;
			if (archived) {
				url = URL.createObjectURL(new Blob([archived], { type: "video/webm" }));
				objectURL = true;
			} else if (!url) {
				const file = await filesystem.open(path);
				try {
					const blob = file.blob ?? (await file.ready?.());
					if (!blob) throw new Error(`No browser media source for ${path}`);
					if (signal.aborted) return false;
					url = URL.createObjectURL(blob);
					objectURL = true;
				} finally {
					await file.close();
				}
			}
			const doc = canvas.ownerDocument;
			const video = doc.createElement("video");
			const events = new AbortController();
			let timer;
			const listen = { signal: events.signal };
			try {
				return await new Promise((resolve) => {
					if (signal.aborted) {
						resolve(false);
						return;
					}
					const parent = canvas.parentElement;
					if (!parent) {
						throw new Error(`No display for movie ${ref}`);
					}
					video.style.cssText =
						"position:absolute;inset:0;width:100%;height:100%;background:#000;z-index:10;outline:none";
					video.volume = Math.min(1, Math.max(0, getVolume() / 100));
					video.playsInline = true;
					video.tabIndex = 0;
					// MoviePlayerControls (MoviePlayer.cpp:128–141, MoviePlayer.h:116–120): 's'
					// toggles the subtitles, any other key or a press on the picture stops the movie.
					const control = (event) => {
						event.preventDefault();
						event.stopPropagation();
						if (event.type === "keydown" && event.key === "s") {
							player.enableSubtitles(!player.subtitlesEnabled());
							return;
						}
						player.stop();
					};
					doc.addEventListener("keydown", control, { ...listen, capture: true });
					video.addEventListener("pointerdown", control, listen);
					// Stop (MoviePlayer.cpp:96–101) and a host shutdown both end playback; a
					// stopped movie still counts as played (PlayMovie's loop just ends, :2244).
					own.addEventListener("abort", () => resolve(player.stopped), listen);
					signal.addEventListener("abort", () => resolve(false), listen);
					video.addEventListener("ended", () => resolve(true), listen);
					video.addEventListener(
						"error",
						() => {
							console.error(`Movie ${ref}: ${video.error?.message || "media unavailable"}`);
							resolve(false);
						},
						listen,
					);
					video.addEventListener("playing", () => clearTimeout(timer), listen);
					timer = setTimeout(() => {
						console.warn(`Movie ${ref}: playback did not start`);
						resolve(false);
					}, 15000);
					video.src = url;
					parent.append(video);
					video.focus();
					const failed = (error) => {
						if (events.signal.aborted) return;
						// A page that opened by itself has had no click yet, and browsers then
						// allow a movie only without its sound.
						if (error.name === "NotAllowedError" && !video.muted) {
							console.warn(`Movie ${ref}: no sound before the first click on the page`);
							video.muted = true;
							return video.play().catch(failed);
						}
						console.error(`Movie ${ref}: ${error.message}`);
						resolve(false);
					};
					video.play().catch(failed);
				});
			} finally {
				events.abort();
				clearTimeout(timer);
				video.pause();
				video.removeAttribute("src");
				video.load();
				video.remove();
				if (objectURL) URL.revokeObjectURL(url);
			}
		});
	};
}
