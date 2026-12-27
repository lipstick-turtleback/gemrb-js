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
import { gameProfile } from "../games/index.js";
import { buttonSetPicture, spriteFromPy } from "../plugins/GUIScript/GUIScript.js";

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
 * @param {string} frame a frame of the game's profile
 * @param {string|{ResRef: string, Sprite: object|null}} portrait a name, or what GetPlayerPortrait gives
 * @param {string} [fallback]
 */
export function setPortrait(svc, button, frame, portrait, fallback = null) {
	const named = typeof portrait === "string";
	const opening = gameProfile(svc).portraits?.[frame];
	if (!button || !opening)
		return buttonSetPicture(svc, button, named ? portrait : portrait.Sprite, fallback);
	const ref = named ? portrait : (portrait.ResRef ?? "");
	// a character without a portrait clears the button; a name that is not there gives the default
	let sprite = named ? (spriteFromPy(svc, ref) ?? spriteFromPy(svc, fallback)) : portrait.Sprite;
	const [left, top, wide, high] = opening;
	const [w, h] = [wide - 2 * PORTRAIT_BORDER, high - 2 * PORTRAIT_BORDER];
	button.setFrame(new Region(left + PORTRAIT_BORDER, top + PORTRAIT_BORDER, w, h));
	if (sprite) {
		sprite = betterSize(svc, ref, sprite, { w, h });
		if (VideoDriver) sprite = VideoDriver.spriteCover(sprite, w, h);
		else Log(LogLevel.WARNING, "PortraitFrames", "No video driver to resize {} with", ref);
	}
	return buttonSetPicture(svc, button, sprite, fallback);
}
