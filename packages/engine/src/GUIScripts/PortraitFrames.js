// SPDX-License-Identifier: GPL-2.0-or-later
// Port addition: no upstream counterpart — the big portraits of BG2:EE fill the frames painted for them.
// Port deviation (rule 25; RECPORTRAIT-1, CGPORTRAIT-1, PORTFILL-1).
//
// GemRB shows the picture that is stored, at its own size: `Button::SetPicture` only divides one that is
// too wide by a whole number (Button.cpp:604–606). The game's own help for custom portraits says that
// pictures "larger or smaller will be resized to fit the frame" (strref of GUIREC window 19).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { VideoDriver } from "../core/Video/Video.js";
import { buttonSetPicture, spriteFromPy } from "../plugins/GUIScript/GUIScript.js";
import { isBG2EE } from "./GameCheck.js";

/**
 * The opening of each painted frame, inside its window, measured in the window art of BG2:EE: the
 * controls of the files are 2 to 9 pixels off, or as large as the ornament around the frame. The uneven
 * inner edges of the painted frames lie outside these openings.
 */
export const PORTRAIT_OPENINGS = Object.freeze({
	creation: [769, 169, 222, 334], // GUICG 0, control 12
	creationChoice: [401, 108, 221, 343], // GUICG 11, control 1
	creationCustom: [49, 217, 174, 276], // GUICG 18, control 0
	creationCustomSmall: [923, 541, 59, 106], // GUICG 18, control 1
	record: [357, 106, 174, 268], // GUIREC 2, control 2
	dualClass: [135, 188, 178, 248], // GUIREC 5, control 6
	choice: [323, 184, 221, 343], // GUIREC 18, control 0
	custom: [59, 193, 175, 260], // GUIREC 19, control 0
	customSmall: [755, 498, 70, 98], // GUIREC 19, control 1
});

/** The dark line left free between a portrait and its frame, on all four sides (owner request). */
export const PORTRAIT_BORDER = 1;

/**
 * A portrait comes in two large sizes, `…M` (169×266) and `…L` (210×330). The better one for a frame is
 * the smallest that covers it, or the largest there is.
 */
function betterSize(svc, ref, sprite, { w, h }) {
	const other = { L: "M", M: "L" }[ref.slice(-1).toUpperCase()];
	const name = ref.slice(0, -1) + other;
	if (!other || !svc.gameData?.exists?.(name, SClassID.IE_BMP_CLASS_ID, true)) return sprite;
	const made = spriteFromPy(svc, name);
	if (!made) return sprite;
	const [small, large] = made.Frame.w < sprite.Frame.w ? [made, sprite] : [sprite, made];
	return small.Frame.w >= w && small.Frame.h >= h ? small : large;
}

/**
 * `Button.SetPicture (portrait, default)` for one of the frames above.
 * @param {object} svc
 * @param {object|null} button
 * @param {keyof typeof PORTRAIT_OPENINGS} frame
 * @param {string|{ResRef: string, Sprite: object|null}} portrait a name, or what GetPlayerPortrait gives
 * @param {string} [fallback]
 */
export function setPortrait(svc, button, frame, portrait, fallback = null) {
	const named = typeof portrait === "string";
	if (!button || !isBG2EE(svc))
		return buttonSetPicture(svc, button, named ? portrait : portrait.Sprite, fallback);
	const ref = named ? portrait : (portrait.ResRef ?? "");
	// a character without a portrait clears the button; a name that is not there gives the default
	let sprite = named ? (spriteFromPy(svc, ref) ?? spriteFromPy(svc, fallback)) : portrait.Sprite;
	const [left, top, wide, high] = PORTRAIT_OPENINGS[frame];
	const [w, h] = [wide - 2 * PORTRAIT_BORDER, high - 2 * PORTRAIT_BORDER];
	button.setFrame(new Region(left + PORTRAIT_BORDER, top + PORTRAIT_BORDER, w, h));
	if (sprite) {
		sprite = betterSize(svc, ref, sprite, { w, h });
		if (VideoDriver) sprite = VideoDriver.spriteCover(sprite, w, h);
		else Log(LogLevel.WARNING, "PortraitFrames", "No video driver to resize {} with", ref);
	}
	return buttonSetPicture(svc, button, sprite, fallback);
}
