// The movies of a game, played by the browser.
// SPDX-License-Identifier: GPL-2.0-or-later

import { MoviePlayer } from "@gemrb-js/engine";
import { playMVE } from "./mve-movie.js";

/**
 * The browser's movie codec, shaped as the ported `MoviePlayer`.
 *
 * libVLC is a native library, so `VLCPlayer` models it as a platform backend
 * (`plugins/VLCPlayer/VLCPlayer.js` header); the browser's equivalent decoder is the
 * `HTMLVideoElement`. That element is the codec seam, not a second movie implementation —
 * everything upstream's `MoviePlayer` owns stays here by inheritance: the `isPlaying` state
 * machine (`MoviePlayer.h:68`, `MoviePlayer.cpp:36–39,68`) that `Interface::PlayingMovie`
 * (`Interface.cpp:4276–4280`) reports and the SDL driver's cutscene gate reads
 * (`SDLVideo.cpp:135`), plus `SetSubtitles`/`EnableSubtitles` and `Stop`
 * (`MoviePlayer.cpp:96–101`, used by `Interface.cpp:1999`). The decode loop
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

	/** Stop (`MoviePlayer.cpp:96–101`) — `Interface::StopMovie` (`Interface.cpp:1999`). */
	stop() {
		this.stopped = true;
		super.stop();
		this.controller?.abort();
	}
}

const COVER =
	"position:absolute;inset:0;width:100%;height:100%;background:#000;z-index:10;outline:none";

/**
 * MoviePlayerControls (MoviePlayer.cpp:128–141, MoviePlayer.h:116–120): 's' toggles the subtitles, any other key or a press on
 * the picture stops the movie.
 */
function bindControls(doc, picture, player, listen) {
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
	picture.addEventListener("pointerdown", control, listen);
}

/** The older games keep MVE films, which no browser knows: the engine's own player decodes them onto a canvas of ours. */
async function showMVE(canvas, ref, bytes, { own, signal, player }) {
	const doc = canvas.ownerDocument;
	const picture = doc.createElement("canvas");
	const events = new AbortController();
	picture.style.cssText = `${COVER};object-fit:contain`;
	picture.tabIndex = 0;
	bindControls(doc, picture, player, { signal: events.signal });
	try {
		canvas.parentElement.append(picture);
		picture.focus();
		const played = await playMVE(picture, ref, bytes, AbortSignal.any([own, signal]));
		return signal.aborted ? false : played;
	} finally {
		events.abort();
		picture.remove();
	}
}

/**
 * Interface.cpp:2145,2233 — browser playback of the EE's WebM movies. The movie is looked up in
 * upstream's order: the localized folder, the game's `movies` folder (Interface.cpp:254–258), then
 * the BIF archives through the engine's ResourceManager (PST:EE keeps all of its movies there).
 * A game with none of these has an MVE of that name (MVEMOVIE-1).
 * A loose file is streamed by the browser; an archived one is read whole.
 * @param {any} canvas
 * @param {any} filesystem the host's game filesystem
 * @param {AbortSignal} signal host shutdown
 * @param {() => number} getVolume `Volume Movie`, 0–100
 * @param {{ languagePath?: () => string, readArchived?: (ref: string) => Uint8Array|null,
 *   readMVE?: (ref: string) => Uint8Array|null }} [sources]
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
			const mve = archived || has(path) ? null : (sources.readMVE?.(ref) ?? null);
			if (mve) return showMVE(canvas, ref, mve, { own, signal, player });
			// A game that ships no film of that name (IWD:EE has no death.wbm, only its
			// GUIWORLD death window) says so once. Handing the missing path on would make the
			// page 404 and the element report a misleading decode error (rule 12).
			if (!archived && !has(path)) {
				console.warn(`Movie ${ref}: the game has no ${path}`);
				return false;
			}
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
					video.style.cssText = COVER;
					video.volume = Math.min(1, Math.max(0, getVolume() / 100));
					video.playsInline = true;
					video.tabIndex = 0;
					bindControls(doc, video, player, listen);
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
