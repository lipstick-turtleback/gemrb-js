// The films in MVE files, which no browser knows, decoded by the engine's own players.
// SPDX-License-Identifier: GPL-2.0-or-later

import { BufferFormat, createMoviePlayer } from "@gemrb-js/engine";

/** So far behind, the film goes on from here instead of hurrying after the clock: the page was in the background. */
const LOST_MS = 1000;

/** 5 bits of colour as 8. */
const EIGHT_BITS = Uint8Array.from({ length: 32 }, (_, five) => (five << 3) | (five >> 2));
const opaque = (r, g, b) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;

/**
 * Brightness and two planes of colour, a quarter of the size each, in the range of television (BT.601), as SDL reads YV12. The
 * red one comes first: the driver, too, takes the two the other way round than their names say (SDL20Video.h:158).
 */
function paintYUV(image, width, [ys, yPitch, vs, vPitch, us, uPitch]) {
	const { data } = image; // clamps by itself
	for (let y = 0, at = 0; y < image.height; y++) {
		for (let x = 0; x < width; x++, at += 4) {
			const light = 1.164 * (ys[y * yPitch + x] - 16);
			const u = us[(y >> 1) * uPitch + (x >> 1)] - 128;
			const v = vs[(y >> 1) * vPitch + (x >> 1)] - 128;
			data[at] = light + 1.596 * v;
			data[at + 1] = light - 0.813 * v - 0.391 * u;
			data[at + 2] = light + 2.018 * u;
			data[at + 3] = 255;
		}
	}
}

/** Words of RGB555, or bytes that count into the palette. */
function paintRGB(image, pixels, palette) {
	const colors = new Uint32Array(image.data.buffer);
	if (pixels instanceof Uint16Array) {
		for (let i = 0; i < colors.length; i++) {
			const p = pixels[i];
			colors[i] = opaque(EIGHT_BITS[(p >> 10) & 31], EIGHT_BITS[(p >> 5) & 31], EIGHT_BITS[p & 31]);
		}
		return;
	}
	const table = Uint32Array.from({ length: 256 }, (_, i) => {
		const { r, g, b } = palette.getColorAt(i);
		return opaque(r, g, b);
	});
	for (let i = 0; i < colors.length; i++) colors[i] = table[pixels[i]];
}

/** The drawing buffer the players copy their pictures to (`VideoBuffer::CopyPixels`), here a 2D context of the film's size. */
export function movieBuffer(context, { width, height, format }) {
	const image = context.createImageData(width, height);
	return {
		size: () => ({ w: width, h: height }),
		copyPixels(_region, pixels, pitch, ...rest) {
			if (format === BufferFormat.YV12) paintYUV(image, width, [pixels, pitch, ...rest]);
			else paintRGB(image, pixels, rest[0]);
			context.putImageData(image, 0, 0);
		},
	};
}

/** Resolves after so many milliseconds, or at once when the film is stopped. */
function pause(ms, signal) {
	return new Promise((resolve) => {
		const done = () => {
			clearTimeout(timer);
			signal.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, Math.max(0, ms));
		signal.addEventListener("abort", done);
	});
}

/** The film's size: Bink says it in its header, the older format with its first pictures (MVE_OC_VIDEO_BUFFERS). */
function sizeOf(player) {
	const { width, height } = player.gstData ?? {};
	return width ? { width, height } : { width: player.movieSize.w, height: player.movieSize.h };
}

/**
 * MoviePlayer::Play (MoviePlayer.cpp:41–94) for a page, whose thread may not sleep between two pictures as upstream's does. The
 * player gets a clock of its own, which goes on only where the player sleeps, and here the page waits until its real clock is
 * there too. So the film keeps up with its sound, however long a picture took.
 * @param {HTMLCanvasElement} picture @param {string} ref @param {Uint8Array} bytes
 * @param {AbortSignal} signal the player skips the film, or the page closes
 * @returns {Promise<boolean>} whether the film was played, also when it was skipped
 */
export async function playMVE(picture, ref, bytes, signal) {
	const player = createMoviePlayer(`${ref}.mve`, { name: `${ref}.mve`, bytes }); // names what is wrong with a film
	if (!player) return false;
	let filmTime = 1; // microseconds; 0 stands for "not yet begun" (BIKPlayer.cpp:211)
	player.services.getMicroseconds = () => filmTime;
	player.services.sleep = (us) => {
		filmTime += us;
	};
	try {
		const { width, height } = sizeOf(player);
		if (!width || !height) {
			console.error(`Movie ${ref}: a film without a size`);
			return false;
		}
		picture.width = width;
		picture.height = height;
		const format = player.movieFormat;
		const buffer = movieBuffer(picture.getContext("2d"), { width, height, format });
		let began = performance.now();
		while (!signal.aborted && player.decodeFrame(buffer)) {
			const early = began + filmTime / 1000 - performance.now();
			if (early < -LOST_MS) began -= early;
			await pause(early, signal);
		}
		return true;
	} finally {
		player.audioPlayer?.stop();
		player.stop();
	}
}
