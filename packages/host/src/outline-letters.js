// Smooth letters for a game that has its fonts only as small pictures, as Icewind Dale II does. The game's pictures still decide
// everything about the layout: a letter of a similar outline font is fitted into the ink of the picture it stands for, and is
// shown instead of it where the screen has more than one pixel for each of the game's ("Sharp text and lines").
// packages/engine-docs/mechanics/interface/fonts.md § Outline letters for picture fonts.
// SPDX-License-Identifier: GPL-2.0-or-later

const PALATINO =
	'"Book Antiqua", "Palatino Linotype", Palatino, "URW Palladio L", P052, "TeX Gyre Pagella", Georgia, serif';
const TAHOMA = 'Tahoma, Verdana, "DejaVu Sans", sans-serif';

/**
 * What stands for each picture font of Icewind Dale II: families like it, which is what they were made from, Book Antiqua and Tahoma.
 * `capitals`: the font has capitals in place of its small letters. `heavier`: a line of so many game pixels around the letters,
 * where the picture has more ink.
 * REALMS has Celtic capitals that no usual system font has, and NUMBER and INITIALS are coloured pictures: they stay as they are.
 */
export const OUTLINES = Object.freeze({
	NORMAL: { families: PALATINO, heavier: 0.3 },
	TOOLFONT: { families: PALATINO, heavier: 0.3 },
	STONEBIG: { families: PALATINO },
	STONESML: { families: PALATINO, capitals: true, heavier: 0.3 },
	STONESM2: { families: PALATINO, capitals: true, heavier: 0.3 },
	STONESM3: { families: PALATINO, capitals: true, heavier: 0.3 },
	INFOFONT: { families: TAHOMA, weight: "bold" },
	NUMFONT: { families: TAHOMA, weight: "bold" },
});

/** Letters are measured at this size, so that whole pixels do not matter. */
const MEASURE = 100;
/** A letter is made at most this much wider or narrower than its font has it. */
const STRETCH = 1.3;

/** `video.loadOutlineFont`: the outline font for a picture font, or null where it has to keep its pictures. */
export function loadOutlineFont(name, options) {
	const like = OUTLINES[name.toUpperCase()];
	return like
		? createOutlineFont(`${like.weight ?? "normal"} ${MEASURE}px ${like.families}`, {
				...like,
				...options,
			})
		: null;
}

/**
 * @param {string} css the font at the size `MEASURE`
 * @param {object} options
 * @param {number} options.density pixels for each one of the game's, each way
 * @param {boolean} [options.capitals]
 * @param {number} [options.heavier]
 * @param {(w: number, h: number) => HTMLCanvasElement | OffscreenCanvas} [options.makeCanvas]
 */
export function createOutlineFont(
	css,
	{ density, capitals = false, heavier = 0, makeCanvas = (w, h) => new OffscreenCanvas(w, h) },
) {
	const canvas = makeCanvas(1, 1);
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	const measure = (text) => {
		ctx.font = css;
		const m = ctx.measureText(text);
		return {
			left: -m.actualBoundingBoxLeft,
			top: -m.actualBoundingBoxAscent,
			w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
			h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
		};
	};
	return {
		density,
		/**
		 * How much of each pixel the letter covers, `density` times as many each way as the picture has.
		 * @param {number} chr
		 * @param {{w: number, h: number}} size of the picture
		 * @param {{x: number, y: number, w: number, h: number}} ink where in the picture the letter is
		 * @param {number} [border] a line of so many pixels around the letter, for `around`
		 * @returns {{ letter: Uint8Array, around: Uint8Array | null } | null} null: the picture has to stay
		 */
		draw(chr, size, ink, border = 0) {
			const text = String.fromCharCode(chr);
			const shown = capitals ? text.toUpperCase() : text;
			const box = measure(shown);
			if (shown.length !== 1 || !(box.w > 0 && box.h > 0 && ink.w > 0 && ink.h > 0)) return null;
			const width = size.w * density;
			const height = size.h * density;
			if (canvas.width < width || canvas.height < height) {
				canvas.width = Math.max(canvas.width, width);
				canvas.height = Math.max(canvas.height, height);
			}
			// the line that makes a letter heavier is inside its ink too, but a full stop would be nothing else
			const inside = (length) => Math.max(length - heavier, length / 2);
			const tall = inside(ink.h) / box.h;
			const wide = Math.min(tall * STRETCH, Math.max(tall / STRETCH, inside(ink.w) / box.w));
			const x = ink.x + ink.w / 2 - (box.left + box.w / 2) * wide;
			const y = ink.y + ink.h / 2 - (box.top + box.h / 2) * tall;
			const paint = (line) => {
				ctx.setTransform(1, 0, 0, 1, 0, 0);
				ctx.clearRect(0, 0, width, height);
				ctx.setTransform(wide * density, 0, 0, tall * density, x * density, y * density);
				ctx.font = css; // a canvas that has grown has forgotten it
				ctx.fillText(shown, 0, 0);
				if (line) {
					ctx.lineJoin = "round";
					ctx.lineWidth = line / tall;
					ctx.strokeText(shown, 0, 0);
				}
				const { data } = ctx.getImageData(0, 0, width, height);
				return Uint8Array.from({ length: width * height }, (_, i) => data[i * 4 + 3]);
			};
			return { letter: paint(heavier), around: border ? paint(heavier + 2 * border) : null };
		},
	};
}
