// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: the films of the Enhanced Edition areas (AREAFILM-1); GemRB only names them (AreaAnimation.h:73).

import { isAnimationFrozen } from "@gemrb-js/formats/core/Animation.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { PixelFormat } from "@gemrb-js/formats/core/Video/Pixels.js";

/**
 * What the host gives for a film. `read` answers the newest picture once, as RGBA, or null when there is none since
 * the last call. While `moving` is false the film stands still; it also rests when nobody reads it.
 * @typedef {{ read(moving: boolean): { width: number, height: number, pixels: Uint8Array } | null, close(): void }} FilmSource
 */

/** A film of half the size may have this much blank filling at the right and lower edge, in pixels of the map. */
const MOST_FILLING = 64;

/**
 * Port addition (rule 25; AREAFILM-2): how much larger than stored a film is on the map. The Black Pits' films are doubled and cut, those of Siege of
 * Dragonspear fill the size the area gives, mostly one to one.
 */
export function filmScale(film, size) {
	const fits = (stored, given) => 2 * stored >= given && 2 * stored - given < MOST_FILLING;
	if (fits(film.w, size.w) && fits(film.h, size.h)) return { x: 2, y: 2 };
	return { x: size.w / film.w, y: size.h / film.h };
}

/** A film that repeats, and the sprite of its newest picture. */
export class AreaFilm {
	/** @param {FilmSource} source */
	constructor(source) {
		this.source = source;
		this.sprite = null;
		this.transparent = null; // known with the first picture
	}

	/** Draws the newest picture from the corner of `dst`; what is beyond `dst` is filling. Until the first one is decoded there is nothing to draw.
	 * A film with transparency is laid over the map by it; in any other `clearBlack` says that its black is not seen. */
	draw(video, dst, flags, tint, moving = !isAnimationFrozen(), clearBlack = true) {
		const picture = this.source.read(moving);
		if (picture) this.#show(video, picture);
		if (!this.sprite) return;
		let blend = flags;
		if (this.transparent) blend |= BlitFlags.BLENDED;
		else if (clearBlack) blend |= BlitFlags.ONE_MINUS_DST;
		video.blitSpriteScaled(this.sprite, filmScale(this.sprite.Frame, dst), dst, blend, tint);
	}

	#show(video, { width, height, pixels }) {
		if (this.sprite?.Frame.w !== width || this.sprite.Frame.h !== height) {
			this.sprite?.dispose?.();
			const own = new Uint8Array(width * height * 4);
			this.sprite = video.createSprite(
				new Region(0, 0, width, height),
				own,
				PixelFormat.rgba32Bit(),
			);
		}
		if (!this.sprite) return;
		if (this.transparent === null) {
			this.transparent = false;
			for (let i = 3; i < width * height * 4 && !this.transparent; i += 4)
				this.transparent = pixels[i] < 255;
		}
		this.sprite.lockSprite().set(pixels.subarray(0, width * height * 4));
		this.sprite.unlockSprite();
	}

	close() {
		this.source.close();
		this.sprite?.dispose?.();
		this.sprite = null;
	}
}

/** The films in use, the last used at the end. An area has at most three at one hour of the day. */
export class AreaFilms {
	/**
	 * @param {(ref: string) => FilmSource | null} open
	 * @param {(ref: string) => boolean} has does the game hold such a film?
	 * @param {number} [most]
	 */
	constructor(open, has, most = 6) {
		this.open = open;
		this.has = has;
		this.most = most;
		this.films = new Map();
		this.refused = new Set(); // films that did not open are not tried on every frame; as many as the areas name
	}

	/** @returns {AreaFilm | null} */
	get(ref) {
		if (this.refused.has(ref)) return null;
		let film = this.films.get(ref);
		if (film) this.films.delete(ref);
		else {
			const source = this.open(ref);
			if (!source) {
				this.refused.add(ref);
				Log(LogLevel.ERROR, "AreaFilm", "Cannot open the film {}", ref);
				return null;
			}
			film = new AreaFilm(source);
			if (this.films.size >= this.most) {
				const [oldest, unused] = this.films.entries().next().value;
				this.films.delete(oldest);
				unused.close();
			}
		}
		this.films.set(ref, film);
		return film;
	}

	close() {
		for (const film of this.films.values()) film.close();
		this.films.clear();
	}
}
