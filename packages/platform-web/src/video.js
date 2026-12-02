// SPDX-License-Identifier: GPL-2.0-or-later

/** Fit a fixed game video mode into the stage without changing its backing surface. */
export function fitCanvasToStage(canvas, stage) {
	const scale = Math.min(stage.clientWidth / canvas.width, stage.clientHeight / canvas.height);
	canvas.style.width = `${Math.max(1, Math.floor(canvas.width * scale))}px`;
	canvas.style.height = `${Math.max(1, Math.floor(canvas.height * scale))}px`;
}

/** SDL20Video.cpp:1061–1086 — transition the host display from a user gesture. */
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
		request.catch((error) => console.warn("Video: fullscreen change refused", error.message));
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

/** Interface.cpp:2140,2228 — browser playback of the EE's standalone WebM movies. */
export function createWebMovieFactory(canvas, filesystem, signal, getVolume) {
	return (ref) => {
		if (!/^[a-z0-9_]{1,8}$/i.test(ref)) return null;
		const path = `movies/${ref.toLowerCase()}.wbm`;
		return {
			async play() {
				if (signal.aborted) return false;
				let url = filesystem.mediaUrl?.(path);
				let objectURL = false;
				if (!url) {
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
							"position:absolute;inset:0;width:100%;height:100%;background:#000;z-index:10";
						video.volume = Math.min(1, Math.max(0, getVolume() / 100));
						video.playsInline = true;
						video.tabIndex = 0;
						// SDLVideo.cpp movie event handling permits Escape to skip a movie.
						doc.addEventListener(
							"keydown",
							(event) => {
								if (event.key !== "Escape") return;
								event.preventDefault();
								event.stopPropagation();
								resolve(true);
							},
							{ ...listen, capture: true },
						);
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
						video.play().catch((error) => {
							if (events.signal.aborted) return;
							if (error.name === "NotAllowedError") {
								video.controls = true;
								return;
							}
							console.error(`Movie ${ref}: ${error.message}`);
							resolve(false);
						});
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
			},
		};
	};
}

/**
 * Browser VideoService — the raster seam of the strict platform interface
 * (docs/engine/platform-interface.md, contracts.js VideoService). Wraps a 2D
 * canvas so the portable engine core blits/fills/lines through this service
 * instead of touching canvas globals. A non-browser host supplies its own
 * VideoService (software rasterizer, SDL, …) with the same shape.
 *
 * Surfaces are RGBA byte buffers ({width, height, data}); blit uploads them via
 * ImageData. Colors are packed 0xRRGGBBAA numbers.
 */

/** Pack a CSS rgba() string from a 0xRRGGBBAA number. */
function cssColor(rgba) {
	const r = (rgba >>> 24) & 0xff;
	const g = (rgba >>> 16) & 0xff;
	const b = (rgba >>> 8) & 0xff;
	const a = (rgba & 0xff) / 255;
	return `rgba(${r},${g},${b},${a})`;
}

/**
 * @param {HTMLCanvasElement} canvas the on-screen (or offscreen) target
 * @returns {import("@grb/engine").VideoService}
 */
export function createVideoService(canvas) {
	const ctx = canvas.getContext("2d");
	let tint = null;
	let clip = null;
	let clipDepth = 0; // H-9: save/restore pairing across repeated setClip calls

	function makeSurface(w, h) {
		return { width: w, height: h, data: new Uint8Array(w * h * 4) };
	}

	function upload(src) {
		// ImageData needs a Uint8ClampedArray view over the RGBA bytes.
		const img = new ImageData(
			new Uint8ClampedArray(src.data.buffer, src.data.byteOffset, src.data.length),
			src.width,
			src.height,
		);
		return img;
	}

	return {
		createCanvas: makeSurface,
		blit(src, dx, dy) {
			ctx.putImageData(upload(src), dx, dy);
		},
		blitScaled(src, dx, dy, dw, dh) {
			// putImageData ignores transforms; scale via a temp canvas drawImage.
			const tmp = document.createElement("canvas");
			tmp.width = src.width;
			tmp.height = src.height;
			tmp.getContext("2d").putImageData(upload(src), 0, 0);
			ctx.drawImage(tmp, dx, dy, dw, dh);
		},
		fillRect(x, y, w, h, rgba) {
			ctx.fillStyle = cssColor(rgba);
			ctx.fillRect(x, y, w, h);
		},
		drawLine(x0, y0, x1, y1, rgba) {
			ctx.strokeStyle = cssColor(rgba);
			ctx.beginPath();
			ctx.moveTo(x0, y0);
			ctx.lineTo(x1, y1);
			ctx.stroke();
		},
		drawText(text, x, y, style = {}) {
			ctx.fillStyle = cssColor(style.color ?? 0xffffffff);
			ctx.font = style.font ?? "12px monospace";
			ctx.fillText(text, x, y);
		},
		setPalette(_pal) {
			// Palette application happens at BAM decode (core); the canvas service
			// receives already-RGBA surfaces, so this is a no-op seam.
		},
		setTint(rgba) {
			tint = rgba;
		},
		setClip(rect) {
			clip = rect;
			if (rect) {
				ctx.save();
				clipDepth++;
				ctx.beginPath();
				ctx.rect(rect.x, rect.y, rect.w, rect.h);
				ctx.clip();
			} else if (clipDepth > 0) {
				ctx.restore();
				clipDepth--;
			}
		},
		present() {
			// A visible canvas presents itself; an offscreen buffer host would
			// flush here. Tint overlay applied on present when set.
			if (tint != null) {
				ctx.fillStyle = cssColor(tint);
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			void clip;
		},
		screenSize() {
			return { w: canvas.width, h: canvas.height };
		},
	};
}
