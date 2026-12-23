// Soft edges and a coloured glow for creatures (owner request 2026-12-23;
// docs/engine/mechanics/presentation/rendering.md § Creature edges). The ported engine stays as it
// is: this wraps the one method that draws a creature's frames (Actor::DrawActorSprite,
// Actor.cpp:8325-8352) and tells the drawing layer how to show them (COPY_STYLE in
// packages/sdl/src/render/webgl.js). With both switches off every call goes straight through.
// SPDX-License-Identifier: GPL-2.0-or-later
import {
	Actor,
	BlitFlags,
	Color,
	decodeRLEData,
	IE,
	mainLogger,
	PixelFormat,
	Region,
} from "@grb/engine";
import { COPY_STYLE } from "@grb/sdl/webgl";
import { createFineFrames } from "./fine-frames.js";
import { createNeuralScale } from "./neural-frames.js";

export const GLOW = Object.freeze({
	friend: Object.freeze([70, 255, 90]),
	/** A party member who is not selected: dimmer, as the engine draws that circle. */
	waiting: Object.freeze([35, 128, 45]),
	neutral: Object.freeze([215, 215, 215]),
	enemy: Object.freeze([255, 60, 45]),
});

/** The glow for a creature's allegiance; null for the dead. */
export function glowFor(actor) {
	if (actor.getStat(IE.IE_STATE_ID) & IE.STATE_DEAD) return null;
	const ea = actor.getStat(IE.IE_EA);
	if (ea <= IE.EA_GOODCUTOFF)
		return actor.isPC?.() && !actor.Selected && !actor.Over ? GLOW.waiting : GLOW.friend;
	return ea >= IE.EA_EVILCUTOFF ? GLOW.enemy : GLOW.neutral;
}

const MIRRORS = BlitFlags.MIRRORX | BlitFlags.MIRRORY;
/** Three box blurs of this radius come close to a Gaussian one. */
const BLUR = 2;
/** How far the light reaches past the creature, in pixels of the game. */
export const REACH = 3 * BLUR;
/** The light is this strong where the creature ends, and fades from there. */
const GAIN = 1.7;
const STRENGTH = 0.85;
/** Pixels of glow kept ready, 4 bytes each here and as many on the graphics card. */
const KEPT_PIXELS = 4_000_000;

/** One box blur along the lines of `from`, written to `to` with rows and columns swapped. */
function blurTurned(from, to, w, h) {
	const share = 1 / (2 * BLUR + 1);
	for (let y = 0; y < h; y++) {
		let sum = 0;
		for (let x = 0; x < BLUR; x++) sum += from[y * w + x];
		for (let x = 0; x < w; x++) {
			if (x + BLUR < w) sum += from[y * w + x + BLUR];
			if (x > BLUR) sum -= from[y * w + x - BLUR - 1];
			to[x * h + y] = sum * share;
		}
	}
}

/** Mark the solid pixels of one part of a creature; shadows are half transparent. */
function stamp(mask, width, box, { sprite, palette, mirror }) {
	const { w, h } = sprite.Frame;
	const { format } = sprite;
	const at = (x, y) =>
		(-sprite.Frame.y - box.y + (mirror & BlitFlags.MIRRORY ? h - 1 - y : y)) * width +
		(-sprite.Frame.x - box.x + (mirror & BlitFlags.MIRRORX ? w - 1 - x : x));
	if (format.Bpp === 1) {
		const colors = (palette ?? format.palette)?.colorData();
		const pixels = format.RLE
			? decodeRLEData(sprite.pixels, sprite.Frame.size, format.ColorKey)
			: sprite.pixels;
		for (let y = 0, i = 0; y < h; y++)
			for (let x = 0; x < w; x++, i++) {
				const index = pixels[i];
				if (format.HasColorKey && index === format.ColorKey) continue;
				if (!colors || colors[index * 4 + 3] >= 192) mask[at(x, y)] = 1;
			}
		return;
	}
	const flat = sprite.copy();
	flat.renderFlags = BlitFlags.NONE;
	const it = flat.getIterator();
	for (let y = 0; it && y < h; y++)
		for (let x = 0; x < w; x++, it.advance(1)) if (it.readRGBA().a >= 192) mask[at(x, y)] = 1;
}

/**
 * The light around a whole creature as a white picture that fades out: body, weapon and helmet
 * are one shape, so they share one glow.
 * @returns {{frame: Region, pixels: Uint8Array}}
 */
export function glowPicture(shapes) {
	let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
	for (const { x, y, w, h } of shapes.map((shape) => shape.sprite.Frame)) {
		left = Math.min(left, -x);
		top = Math.min(top, -y);
		right = Math.max(right, w - x);
		bottom = Math.max(bottom, h - y);
	}
	const w = right - left + 2 * REACH;
	const h = bottom - top + 2 * REACH;
	const box = { x: left - REACH, y: top - REACH };
	const mask = new Float32Array(w * h);
	const other = new Float32Array(w * h);
	for (const shape of shapes) stamp(mask, w, box, shape);
	for (let pass = 0; pass < 3; pass++) {
		blurTurned(mask, other, w, h);
		blurTurned(other, mask, h, w);
	}
	const pixels = new Uint8Array(w * h * 4).fill(255);
	for (let i = 0; i < mask.length; i++)
		pixels[i * 4 + 3] = Math.round(255 * STRENGTH * Math.min(1, mask[i] * GAIN));
	return { frame: new Region(-box.x, -box.y, w, h), pixels };
}

/** Draws glows and keeps the last ones: a walk repeats its few frames over and over. */
export function createGlows(video, keptPixels = KEPT_PIXELS) {
	const ids = new WeakMap();
	let nextId = 0;
	const kept = new Map(); // in the order of use
	let size = 0;
	const idOf = (pixels) => {
		if (!ids.has(pixels)) ids.set(pixels, nextId++);
		return ids.get(pixels);
	};
	return {
		get size() {
			return size;
		},
		draw(p, flags, parts, tint, color) {
			const shapes = [];
			let key = "";
			for (const part of parts ?? []) {
				const sprite = part.first?.currentFrame?.();
				if (!sprite?.format || !ArrayBuffer.isView(sprite.pixels)) continue;
				const mirror = (sprite.renderFlags ^ flags) & MIRRORS;
				const { x, y } = sprite.Frame;
				key += `${idOf(sprite.pixels)},${x},${y},${mirror};`;
				shapes.push({ sprite, palette: part.second ?? part.palette, mirror });
			}
			if (!shapes.length) return;
			let glow = kept.get(key);
			if (glow) kept.delete(key);
			else {
				const { frame, pixels } = glowPicture(shapes);
				glow = video.createSprite(frame, pixels, PixelFormat.rgba32Bit());
				size += frame.w * frame.h;
			}
			kept.set(key, glow);
			for (const [old, sprite] of kept) {
				if (size <= keptPixels || old === key) break;
				kept.delete(old);
				size -= sprite.Frame.w * sprite.Frame.h;
				sprite.dispose();
			}
			// light keeps its colour in the dark; what hides or fades the creature stays in force
			const own = (flags & ~(MIRRORS | BlitFlags.GREY | BlitFlags.SEPIA)) | BlitFlags.BLENDED;
			const [r, g, b] = color;
			video.blitGameSprite(glow, p, own | BlitFlags.COLOR_MOD, new Color(r, g, b, tint.a));
		},
	};
}

/**
 * Draw creatures in the chosen style from now on.
 * @param {{setCopyStyle: (style: number) => boolean}} video
 * @param {{soft: boolean, glow: boolean, circles: boolean}} choice read at every draw, so a switch works at once
 * @param {{prototype: any}} [ActorClass]
 * @returns {() => void} puts the engine's own method back
 */
export function installCreatureEdges(video, choice, ActorClass = Actor) {
	const proto = ActorClass.prototype;
	const plain = proto.drawActorSprite;
	const glows = createGlows(video);
	let refused = false;
	// With more than one real pixel for each of the game's, the frames have twins that use them.
	const scale = createNeuralScale((msg) => mainLogger.warning("CreatureEdges", "{}", msg));
	const fine = video.density > 1 ? createFineFrames(video, { scale }) : null;
	const blit = video.blitGameSpriteWithPalette;
	let refine = false;
	if (fine)
		video.blitGameSpriteWithPalette = function (sprite, palette, p, flags, tint) {
			const twin = refine ? fine.of(sprite, palette) : null;
			if (twin) return this.blitGameSprite(twin, p, flags, tint);
			return blit.call(this, sprite, palette, p, flags, tint);
		};
	proto.drawActorSprite = function (p, flags, parts, tint) {
		const setStyle = video.setCopyStyle;
		// a shadow has no edge to soften and nothing to glow
		if (refused || !(choice.soft || choice.glow) || parts === this.currentStance?.shadow)
			return plain.call(this, p, flags, parts, tint);
		try {
			const color = choice.glow && tint?.a !== 0 ? glowFor(this) : null;
			if (color && setStyle(COPY_STYLE.SMOOTH)) {
				const faded = tint.a < 255 ? BlitFlags.ALPHA_MOD : 0;
				glows.draw(p, flags | faded, parts, tint, color);
			}
			if (!setStyle(choice.soft ? COPY_STYLE.SOFT : COPY_STYLE.PLAIN)) {
				refused = true;
				mainLogger.warning("CreatureEdges", "This renderer cannot draw soft edges or glows");
			}
			refine = choice.soft && !refused;
			return plain.call(this, p, flags, parts, tint);
		} finally {
			refine = false;
			setStyle(COPY_STYLE.PLAIN);
		}
	};
	// The mark on whoever is attacked, cast at or talked to is drawn elsewhere and stays.
	const circle = proto.drawCircle;
	proto.drawCircle = function (p) {
		if (choice.circles) circle.call(this, p);
	};
	return () => {
		proto.drawActorSprite = plain;
		proto.drawCircle = circle;
		if (fine) video.blitGameSpriteWithPalette = blit;
	};
}

/** A checkbox whose choice is remembered; `forced` ("1" or "0" from the address) wins, `first` is its start. */
function bindSwitch(id, key, forced, apply, first = "0") {
	const el = document.getElementById(id);
	if (!el) {
		mainLogger.error("CreatureEdges", "The page has no #{} switch", id);
		return;
	}
	try {
		el.checked = (forced ?? localStorage.getItem(key) ?? first) === "1";
	} catch (error) {
		mainLogger.warning("CreatureEdges", "Could not read {}: {}", key, error.message);
	}
	apply(el.checked);
	el.addEventListener("change", () => {
		apply(el.checked);
		try {
			localStorage.setItem(key, el.checked ? "1" : "0");
		} catch (error) {
			mainLogger.warning("CreatureEdges", "Could not save {}: {}", key, error.message);
		}
	});
}

/** The page's switches. `?softedges=`, `?glow=` and `?circles=` (1 or 0) set them for one visit. */
export function bindCreatureEdges(video, params) {
	const choice = { soft: false, glow: false, circles: true };
	bindSwitch("soft-edges", "grb.softEdges", params.get("softedges"), (on) => {
		choice.soft = on;
	});
	bindSwitch("creature-glow", "grb.creatureGlow", params.get("glow"), (on) => {
		choice.glow = on;
	});
	const showCircles = (on) => {
		choice.circles = on;
	};
	bindSwitch("creature-circles", "grb.creatureCircles", params.get("circles"), showCircles, "1");
	return installCreatureEdges(video, choice);
}
