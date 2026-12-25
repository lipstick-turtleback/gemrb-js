// The dark line of creatures (creature-edges.js) on the buttons of the windows (owner request 2026-12-25; docs/engine/
// mechanics/presentation/rendering.md § Outlines and glow): around the figure in the inventory and on the color pages
// with all it wears, and around items and spells in their slots. The ported engine stays as it is: this wraps
// Button::DrawSelf (Button.cpp:134-241).
// SPDX-License-Identifier: GPL-2.0-or-later
import { ButtonFlags } from "@grb/engine";
import { ICON_BUTTON } from "./window-art.js";

const FIGURE = ButtonFlags.PICTURE | ButtonFlags.BG1_PAPERDOLL;
/** Spell icons are at most this wide and high, items 47: a line as thick as theirs would look heavy. */
const SMALL_ICON = 32;
const NONE = [];

/** The pictures on a button that share one line: a figure (Button_SetPLT, GUIScript.cpp:3432-3499) or an icon. */
function outlined({ flags, picture, pictureList, frame }) {
	if (pictureList.length) return (flags & FIGURE) >>> 0 === FIGURE ? pictureList : NONE;
	const small = frame.w <= ICON_BUTTON && frame.h <= ICON_BUTTON;
	return picture && small && flags & ButtonFlags.PICTURE ? [picture] : NONE;
}

/**
 * @param {{outline: boolean}} choice read at every draw
 * @param {{thick: {draw: Function}, thin: {draw: Function}}} lines each draws one line around all the parts it gets
 * @param {{prototype: any}} Button the engine's class
 * @param {{of: Function}} shadows createIconShadows': the line goes around the thing, not around its shadow
 * @returns {() => void} puts the engine's own method back
 */
export function installButtonOutline(choice, lines, Button, shadows) {
	const { drawSelf } = Button.prototype;
	Button.prototype.drawSelf = function (video, ...rest) {
		const pictures = choice.outline ? outlined(this) : NONE;
		if (!pictures.length) return drawSelf.call(this, video, ...rest);
		// The line of an icon lies under it: over it, it would take width from thin shafts and hilts.
		const under = pictures !== this.pictureList;
		const alone = under ? shadows?.of(pictures[0]) : null;
		if (alone === undefined && shadows) return drawSelf.call(this, video, ...rest); // the next picture has it
		const shapes = alone ? [alone.clean] : pictures;
		const parts = shapes.map((sprite) => ({ first: { currentFrame: () => sprite } }));
		const { w, h } = pictures[0].Frame;
		const { draw } = under && Math.max(w, h) <= SMALL_ICON ? lines.thin : lines.thick;
		const line = ({ p, flags }) => draw(p, flags ?? 0, parts, { a: 255 }, [0, 0, 0]);
		let place = null;
		// All parts are drawn from one point; the engine says which.
		const own = Object.getOwnPropertyDescriptor(video, "blitSprite");
		const blit = video.blitSprite;
		video.blitSprite = function (sprite, p, clip, flags, ...more) {
			if (sprite === pictures[0] && !place) {
				place = { p, flags };
				if (under) line(place);
			}
			return blit.call(this, sprite, p, clip, flags, ...more);
		};
		try {
			drawSelf.call(this, video, ...rest);
		} finally {
			if (own) Object.defineProperty(video, "blitSprite", own);
			else delete video.blitSprite;
		}
		if (place && !under) line(place);
	};
	return () => {
		Button.prototype.drawSelf = drawSelf;
	};
}
