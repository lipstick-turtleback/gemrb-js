// SPDX-License-Identifier: GPL-2.0-or-later
// Decodes the short films the Enhanced Edition areas show as water, mist and light (AREAFILM-1). A <video> element
// plays them off the page; the engine asks for the newest picture when it draws (engine core/AreaFilm.js FilmSource).

/** A film that nobody asked for a picture this long rests until the next time. */
const REST_AFTER_MS = 1000;

class WebFilm {
	/** @param {string} ref @param {Uint8Array} bytes @param {Document} doc */
	constructor(ref, bytes, doc) {
		this.ref = ref;
		this.read_at = performance.now();
		this.moving = true;
		this.fresh = null;
		this.shown = false;
		this.copying = false;
		this.closed = false;
		this.life = new AbortController(); // lets go of the shutdown signal
		this.buffers = [null, null]; // one is read while the other is written
		this.url = URL.createObjectURL(new Blob([bytes], { type: "video/webm" }));
		const video = doc.createElement("video");
		this.video = video;
		video.muted = true;
		video.loop = true;
		video.playsInline = true;
		video.addEventListener("error", () =>
			console.error(`Film ${ref}: ${video.error?.message || "cannot be decoded"}`),
		);
		video.src = this.url;
		video.requestVideoFrameCallback(this.#frame);
		this.#play();
	}

	#play() {
		this.video.play().catch((error) => {
			if (error.name !== "AbortError") console.error(`Film ${this.ref}: ${error.message}`); // a pause came first
		});
	}

	#frame = () => {
		if (this.closed) return;
		this.video.requestVideoFrameCallback(this.#frame);
		if (performance.now() - this.read_at > REST_AFTER_MS) this.video.pause();
		if (!this.copying) this.#copy();
	};

	async #copy() {
		this.copying = true;
		const frame = new VideoFrame(this.video);
		try {
			const { width, height } = frame.visibleRect;
			const size = width * height * 4;
			if (this.buffers[0]?.length !== size) this.buffers[0] = new Uint8Array(size);
			const [pixels] = this.buffers;
			await frame.copyTo(pixels, { format: "RGBA" });
			this.buffers.reverse();
			this.fresh = { width, height, pixels };
			this.shown = true;
		} catch (error) {
			console.error(`Film ${this.ref}: ${error.message}`);
		} finally {
			frame.close();
			this.copying = false;
		}
	}

	read(moving) {
		this.read_at = performance.now();
		const play = moving || !this.shown; // the first picture comes in a paused game too
		if (play && this.video.paused) this.#play();
		else if (!play && !this.video.paused) this.video.pause();
		const { fresh } = this;
		this.fresh = null;
		return fresh;
	}

	close() {
		this.closed = true;
		this.life.abort();
		this.video.pause();
		this.video.removeAttribute("src");
		this.video.load();
		URL.revokeObjectURL(this.url);
	}
}

/**
 * @param {(ref: string) => Uint8Array | null} readArchived the file of a film
 * @param {Document} doc
 * @param {AbortSignal} signal host shutdown: every film ends
 * @returns {(ref: string) => WebFilm | null}
 */
export function createWebFilms(readArchived, doc, signal) {
	return (ref) => {
		const bytes = readArchived(ref);
		if (!bytes) return null;
		if (
			typeof VideoFrame !== "function" ||
			!("requestVideoFrameCallback" in HTMLVideoElement.prototype)
		) {
			console.warn(`Film ${ref}: this browser gives no pictures of a video`);
			return null;
		}
		const film = new WebFilm(ref, bytes, doc);
		signal.addEventListener("abort", () => film.close(), { once: true, signal: film.life.signal });
		return film;
	};
}
