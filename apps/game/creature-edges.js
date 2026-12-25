// A dark outline for creatures, paperdolls and items, and a coloured glow for creatures while Tab is held (owner
// request 2026-12-23; docs/engine/mechanics/presentation/rendering.md § Outlines and glow). The ported engine stays as
// it is: this wraps the one method that draws a creature's frames (Actor::DrawActorSprite, Actor.cpp:8325-8352) and
// tells the drawing layer how to show them (COPY_STYLE in packages/sdl/src/render/webgl.js). With nothing to add
// every call goes straight through.
// SPDX-License-Identifier: GPL-2.0-or-later
import {
	Actor,
	BlitFlags,
	Color,
	decodeRLEData,
	getDictionary,
	getGameControl,
	IE,
	mainLogger,
	PixelFormat,
	Region,
	Sprite2D,
} from "@grb/engine";
import { COPY_STYLE } from "@grb/sdl/webgl";
import { installButtonOutline } from "./button-outline.js";
import { enlarge } from "./enlarge.js";
import { createFineFrames } from "./fine-frames.js";
import { createFrameBudget } from "./frame-budget.js";
import { bindSwitch } from "./page-chrome.js";
import { createWorkerScale } from "./scale-client.js";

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

const BLACK = Object.freeze([0, 0, 0]);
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

/** The palette entry of a creature's shadow, which is a part of its frames (Palette.cpp:78-83). */
const SHADOW = 1;

/**
 * Mark the solid pixels of one part of a creature. Its shadow is known by its place in the palette:
 * the engine makes that colour half transparent only when it draws, which is after the first glow.
 */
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
				if (index === SHADOW || (format.HasColorKey && index === format.ColorKey)) continue;
				if (!colors || colors[index * 4 + 3] >= 192) mask[at(x, y)] = 1;
			}
		return;
	}
	// the same pixels without the sprite's own mirroring
	const it = new Sprite2D(sprite.Frame, sprite.pixels, format, sprite.pitch).getIterator();
	for (let y = 0; it && y < h; y++)
		for (let x = 0; x < w; x++, it.advance(1)) if (it.readRGBA().a >= 192) mask[at(x, y)] = 1;
}

/** All parts of a creature as one shape (1 or 0 for each pixel), with `margin` pixels around it. */
function wholeShape(shapes, margin) {
	let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
	for (const { x, y, w, h } of shapes.map((shape) => shape.sprite.Frame)) {
		left = Math.min(left, -x);
		top = Math.min(top, -y);
		right = Math.max(right, w - x);
		bottom = Math.max(bottom, h - y);
	}
	const w = right - left + 2 * margin;
	const h = bottom - top + 2 * margin;
	const box = { x: left - margin, y: top - margin };
	const mask = new Float32Array(w * h);
	for (const shape of shapes) stamp(mask, w, box, shape);
	return { mask, w, h, frame: new Region(-box.x, -box.y, w, h) };
}

/**
 * The light around a whole creature as a white picture that fades out: body, weapon and helmet
 * are one shape, so they share one glow. Behind the creature there is no light but for its rim, which is
 * soft: a wall in front makes it half transparent, and so are a ghost and the seams of a dragon's pieces.
 * @returns {{frame: Region, pixels: Uint8Array}}
 */
export function glowPicture(shapes) {
	const { mask, w, h, frame } = wholeShape(shapes, REACH);
	const other = new Float32Array(w * h);
	const covered = new Uint8Array(w * h);
	for (let pass = 0; pass < 3; pass++) {
		blurTurned(mask, other, w, h);
		blurTurned(other, mask, h, w);
		// after one blur only a pixel with nothing but creature around it is still whole
		if (pass === 0) for (let i = 0; i < mask.length; i++) covered[i] = mask[i] > 0.99 ? 1 : 0;
	}
	const pixels = new Uint8Array(w * h * 4).fill(255);
	for (let i = 0; i < mask.length; i++)
		pixels[i * 4 + 3] = covered[i] ? 0 : Math.round(255 * STRENGTH * Math.min(1, mask[i] * GAIN));
	return { frame, pixels };
}

/** The dark line, in half pixels of the game: where its middle runs outside the creature's edge, how
 * wide it is, how soft on each side, and how dark. */
const LINE = Object.freeze({ middle: 0.5, width: 2, soft: 1, dark: 0.8 });
/** The line of a small icon. */
const THIN_LINE = Object.freeze({ ...LINE, width: 1 });
/** The same for outlines, which take up to 20 bytes for each pixel of the game. With a third of it a fight of
 * twenty creatures made more than half of them again. */
const KEPT_LINES = 3_000_000;

/**
 * A dark line along the edge of a whole creature, drawn at twice the size over the seam between the
 * creature and the ground. It follows the smooth outline of `enlarge`, by the distance to it.
 * @param {object[]} shapes
 * @param {typeof LINE} [line]
 * @returns {{frame: Region, pixels: Uint8Array, dense: Uint8Array}} at the game's size and at twice that
 */
export function outlinePicture(shapes, line = LINE) {
	const far = Math.ceil(line.middle + line.width / 2 + line.soft) + 1;
	const { mask, w, h, frame } = wholeShape(shapes, Math.ceil(far / 2) + 1);
	const flat = new Uint32Array(w * h);
	for (let i = 0; i < flat.length; i++) flat[i] = mask[i] ? 0xffffffff : 0;
	const fine = enlarge(new Uint8Array(flat.buffer), w, h);
	const W = 2 * w;
	const H = 2 * h;
	/** How far each pixel is from the outline: more than 0 outside, less inside. */
	const away = new Float32Array(W * H);
	for (let i = 0; i < away.length; i++) away[i] = fine[i * 4 + 3] >= 128 ? -far : far;
	// the pixels around one, and how far each is; the clear rim is wider than that
	const [steps, aparts] = [[], []];
	for (let y = -far; y <= far; y++)
		for (let x = -far; x <= far; x++) {
			steps.push(y * W + x);
			aparts.push(Math.hypot(x, y));
		}
	for (let q = far * W; q < (H - far) * W; q++) {
		const alpha = fine[q * 4 + 3];
		if (!alpha) continue;
		if (
			alpha === 255 &&
			fine[q * 4 - 1] &&
			fine[q * 4 + 7] &&
			fine[(q - W) * 4 + 3] &&
			fine[(q + W) * 4 + 3]
		)
			continue;
		// The outline runs through this pixel or beside it: tell the pixels around.
		const own = 0.5 - alpha / 255;
		for (let i = 0; i < steps.length; i++) {
			const o = q + steps[i];
			const known = away[o];
			if (known < 0) {
				if (own - aparts[i] > known) away[o] = own - aparts[i];
			} else if (own + aparts[i] < known) away[o] = own + aparts[i];
		}
	}
	const dense = new Uint8Array(W * H * 4);
	const pixels = new Uint8Array(w * h * 4);
	for (let y = 1; y < H - 1; y++)
		for (let x = 1; x < W - 1; x++) {
			const o = y * W + x;
			if (away[o] === far || away[o] === -far) continue;
			// a little of the neighbours takes the last steps out of the line
			const near = away[o - 1] + away[o + 1] + away[o - W] + away[o + W];
			const off = Math.abs(away[o] * 0.5 + near * 0.125 - line.middle);
			const share = Math.min(1, Math.max(0, (line.width / 2 + line.soft / 2 - off) / line.soft));
			dense[o * 4 + 3] = Math.round(255 * line.dark * share);
			pixels[((y >> 1) * w + (x >> 1)) * 4 + 3] += dense[o * 4 + 3] / 4;
		}
	return { frame, pixels, dense };
}

/** The frame an animation shows after `steps` more, as Animation::NextFrame counts (Animation.cpp:71-124). */
export function frameAhead(anim, steps) {
	const count = anim?.frames?.length;
	if (!count) return null;
	const index = (anim.frameIdx + steps) % count;
	return anim.frames[anim.playReversed ? count - 1 - index : index];
}
/**
 * Whether a creature is drawn in pieces that meet edge to edge, as a dragon is. A body, a shield and a
 * weapon lie over each other instead, even when two of them happen to touch.
 */
export function inPieces(frames) {
	let meet = false;
	for (let i = 1; i < frames.length; i++)
		for (let k = 0; k < i; k++) {
			const [a, b] = [frames[i], frames[k]];
			if (!a || !b) continue;
			// how far the two reach into each other; 0 where they touch
			const across = Math.min(a.w - a.x, b.w - b.x) - Math.max(-a.x, -b.x);
			const down = Math.min(a.h - a.y, b.h - b.y) - Math.max(-a.y, -b.y);
			if (across > 0 && down > 0) return false;
			if (across + down > 0 && across * down === 0) meet = true;
		}
	return meet;
}

/** Animation frames made ahead. One lasts about four drawn pictures, the graphics card needs one to three. */
const AHEAD = 2;

/** Draws pictures made of whole creatures and keeps the last ones: a walk repeats its few frames. */
export function createPictures(video, picture, keptPixels, budget = createFrameBudget()) {
	const ids = new WeakMap();
	let nextId = 0;
	const kept = new Map(); // in the order of use
	let size = 0;
	const idOf = (pixels) => {
		if (!ids.has(pixels)) ids.set(pixels, nextId++);
		return ids.get(pixels);
	};
	/** The parts of a creature as they are `steps` animation frames from now. */
	const shapesOf = (flags, parts, steps) => {
		const shapes = [];
		let key = "";
		for (const part of parts ?? []) {
			const sprite = steps ? frameAhead(part.first, steps) : part.first?.currentFrame?.();
			if (!sprite?.format || !ArrayBuffer.isView(sprite.pixels)) continue;
			const mirror = (sprite.renderFlags ^ flags) & MIRRORS;
			const { x, y } = sprite.Frame;
			key += `${idOf(sprite.pixels)},${x},${y},${mirror};`;
			shapes.push({ sprite, palette: part.second ?? part.palette, mirror });
		}
		return { shapes, key };
	};
	/** The picture for `key`, made now if there is time for it; it becomes the last one used. */
	const take = ({ shapes, key }, ahead) => {
		let made = kept.get(key);
		if (made) kept.delete(key);
		else {
			if (!shapes.length || !budget.allows(ahead)) return null;
			made = budget.run(() => {
				const { frame, pixels, dense } = picture(shapes);
				if (dense) video.setDensePixels?.(pixels, 2, dense, () => true);
				size += frame.w * frame.h;
				return video.createSprite(frame, pixels, PixelFormat.rgba32Bit());
			});
		}
		kept.set(key, made);
		for (const [old, sprite] of kept) {
			if (size <= keptPixels || old === key) break;
			kept.delete(old);
			size -= sprite.Frame.w * sprite.Frame.h;
			sprite.dispose();
		}
		return made;
	};
	return {
		get size() {
			return size;
		},
		/** Make the picture for a coming frame. @returns {boolean} false to ask again later */
		prepare(flags, parts, steps) {
			const ahead = shapesOf(flags, parts, steps);
			return !ahead.shapes.length || take(ahead, true) !== null;
		},
		/** Draws nothing when there was no time to make the picture; the next frames have it. */
		draw(p, flags, parts, tint, color) {
			const made = take(shapesOf(flags, parts, 0), false);
			if (!made) return;
			// light keeps its colour in the dark; what hides or fades the creature stays in force
			const own = (flags & ~(MIRRORS | BlitFlags.GREY | BlitFlags.SEPIA)) | BlitFlags.BLENDED;
			const [r, g, b] = color;
			video.blitGameSprite(made, p, own | BlitFlags.COLOR_MOD, new Color(r, g, b, tint.a));
		},
	};
}

export const createGlows = (video, keptPixels = KEPT_PIXELS, budget = undefined) =>
	createPictures(video, glowPicture, keptPixels, budget);

/**
 * Draw creatures in the chosen style from now on.
 * @param {{setCopyStyle: (style: number) => boolean}} video
 * @param {{art: boolean, outline: boolean, circles: boolean}} choice read at every draw, so a switch works at once
 * @param {{prototype: any}} [ActorClass]
 * @param {() => boolean} [revealed] true while the glow shows
 * @returns {() => void} puts the engine's own method back
 */
export function installCreatureEdges(video, choice, ActorClass = Actor, revealed = () => false) {
	const proto = ActorClass.prototype;
	const plain = proto.drawActorSprite;
	const budget = createFrameBudget();
	const glows = createGlows(video, KEPT_PIXELS, budget);
	const lines = createPictures(video, outlinePicture, KEPT_LINES, budget);
	let refused = false;
	// With more than one real pixel for each of the game's, enlarged frames can use them.
	const log = (msg) => mainLogger.warning("CreatureEdges", "{}", msg);
	const inWorker = createWorkerScale("creatures", log);
	const scale = (...picture) => {
		const finish = inWorker(...picture);
		return () => {
			const fine = finish();
			return fine === undefined ? enlarge(...picture) : fine;
		};
	};
	const fine = createFineFrames(video, { scale, budget });
	const blit = video.blitGameSpriteWithPalette;
	let refine = false;
	let piece = false;
	video.blitGameSpriteWithPalette = function (sprite, palette, p, flags, tint) {
		const twin = refine ? fine.of(sprite, palette, piece) : null;
		if (twin) return this.blitGameSprite(twin, p, flags, tint);
		return blit.call(this, sprite, palette, p, flags, tint);
	};
	const readied = new WeakMap(); // animation → the frame it was at when all of the next were there
	/** Make what the creature shows next, so that it is there in time. */
	const lookAhead = (flags, parts, glow, line) => {
		const lead = parts?.[0]?.first;
		if (!(lead?.frames?.length > 1) || readied.get(lead) === lead.frameIdx) return;
		for (let steps = 1; steps <= AHEAD; steps++) {
			let done = true;
			if (refine) {
				const sprites = parts.map((part) => frameAhead(part.first, steps));
				const pieces = inPieces(sprites.map((sprite) => sprite?.Frame));
				for (const [i, part] of parts.entries())
					if (!fine.prepare(sprites[i], part.second ?? part.palette, pieces)) done = false;
			}
			if (glow && !glows.prepare(flags, parts, steps)) done = false;
			if (line && !lines.prepare(flags, parts, steps)) done = false;
			if (!done) return;
		}
		readied.set(lead, lead.frameIdx);
	};
	proto.drawActorSprite = function (p, flags, parts, tint) {
		const setStyle = video.setCopyStyle;
		const glow = revealed();
		const frames = choice.art && video.density > 1;
		const nothing = !(frames || glow || choice.outline);
		// a shadow has no outline and nothing to glow
		if (refused || nothing || parts === this.currentStance?.shadow)
			return plain.call(this, p, flags, parts, tint);
		try {
			const color = glow && tint?.a !== 0 ? glowFor(this) : null;
			if (color && setStyle(COPY_STYLE.SMOOTH)) {
				const faded = tint.a < 255 ? BlitFlags.ALPHA_MOD : 0;
				glows.draw(p, flags | faded, parts, tint, color);
			}
			piece = frames && inPieces((parts ?? []).map((part) => part.first?.currentFrame?.()?.Frame));
			if (!setStyle(frames ? COPY_STYLE.RIM : COPY_STYLE.PLAIN)) {
				refused = true;
				mainLogger.warning(
					"CreatureEdges",
					"This renderer cannot draw finer creatures, glows or outlines",
				);
			}
			refine = frames && !refused;
			const drawn = plain.call(this, p, flags, parts, tint);
			const line = choice.outline && tint?.a !== 0 && setStyle(COPY_STYLE.PLAIN);
			if (line)
				lines.draw(p, tint.a < 255 ? flags | BlitFlags.ALPHA_MOD : flags, parts, tint, BLACK);
			if (!refused && tint?.a !== 0) lookAhead(flags, parts, color !== null, line);
			return drawn;
		} finally {
			refine = false;
			setStyle(COPY_STYLE.PLAIN);
		}
	};
	// The mark on whoever is attacked, cast at or talked to is drawn elsewhere and stays.
	const circle = proto.drawCircle;
	const wish = circleWish();
	proto.drawCircle = function (p) {
		if (!choice.circles && wish.changed()) choice.wantCircles?.();
		if (choice.circles) circle.call(this, p);
	};
	return () => {
		proto.drawActorSprite = plain;
		proto.drawCircle = circle;
		video.blitGameSpriteWithPalette = blit;
	};
}

/**
 * Whoever moves the slider "Marker Feedback" or turns on "Colored Markers" on the game's own page wants to
 * see circles, which are off at first on this page. Asked only while a circle would be drawn.
 */
function circleWish() {
	const now = () =>
		["GUI Feedback Level", "Colored Markers"].map((name) => getDictionary().get(name));
	let last = now();
	return {
		changed() {
			const [level, colored] = now();
			// a game that has not read its settings yet has none
			const moved = last[0] !== undefined && level !== undefined && level !== last[0];
			const turnedOn = last[1] === 0 && colored === 1;
			last = [level, colored];
			return moved || turnedOn;
		},
	};
}

/** Tab is held: the engine outlines doors and containers and names people (GameControl.dispatchEvent). */
const detailsRevealed = () => getGameControl()?.tabReveal === true;

/** The page's switches. `?outline=` and `?circles=` (1 or 0) set them for one visit.
 * @param {{art: boolean}} detail bindDetail's: whether to draw enlarged frames
 * @param {{Button: Function, changed: () => void}} [windows] for paperdolls and icons; a window is drawn
 *   again only when it is asked for */
export function bindCreatureEdges(video, params, detail, windows) {
	const choice = {
		get art() {
			return detail.art;
		},
	};
	for (const [what, id, key, query] of [
		["outline", "outlines", "grb.creatureOutline", "outline"],
		["circles", "creature-circles", "grb.creatureCircles", "circles"],
	]) {
		const apply = (on) => {
			choice[what] = on;
			if (what === "outline") windows?.changed();
		};
		bindSwitch(id, key, apply, params.get(query));
	}
	choice.wantCircles = () => {
		const el = document.getElementById("creature-circles");
		el.checked = true;
		el.dispatchEvent(new Event("change"));
	};
	const restore = installCreatureEdges(video, choice, Actor, detailsRevealed);
	if (!windows) return restore;
	// a window that has no time for its line now would not ask again
	const atOnce = { allows: () => true, run: (work) => work() };
	const pictures = (line) =>
		createPictures(video, (shapes) => outlinePicture(shapes, line), KEPT_LINES, atOnce);
	const lines = { thick: pictures(LINE), thin: pictures(THIN_LINE) };
	const restoreButtons = installButtonOutline(choice, lines, windows.Button);
	return () => {
		restoreButtons();
		restore();
	};
}
