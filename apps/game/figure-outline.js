// The dark line of creatures (creature-edges.js) around the figure in the inventory and on the color pages, with the
// armor, weapon, shield and helmet it wears (owner request 2026-12-25; docs/engine/mechanics/presentation/
// rendering.md § Creature edges). The ported engine stays as it is: this wraps Button::DrawSelf (Button.cpp:134-241).
// SPDX-License-Identifier: GPL-2.0-or-later
import { ButtonFlags } from "@grb/engine";

const FIGURE = ButtonFlags.PICTURE | ButtonFlags.BG1_PAPERDOLL;
/** Whether the pictures on a button are a figure (Button_SetPLT, GUIScript.cpp:3432-3499); others are items. */
const showsFigure = ({ flags, pictureList }) =>
	pictureList.length > 0 && (flags & FIGURE) >>> 0 === FIGURE;

/**
 * @param {{outline: boolean}} choice read at every draw
 * @param {{draw: Function}} lines draws one line around all the parts it gets
 * @param {{prototype: any}} Button the engine's class
 * @returns {() => void} puts the engine's own method back
 */
export function installFigureOutline(choice, lines, Button) {
	const { drawSelf } = Button.prototype;
	Button.prototype.drawSelf = function (video, ...rest) {
		if (!choice.outline || !showsFigure(this)) return drawSelf.call(this, video, ...rest);
		const parts = this.pictureList.map((sprite) => ({ first: { currentFrame: () => sprite } }));
		let place = null;
		// All parts are drawn from one point; the engine says which.
		const own = Object.getOwnPropertyDescriptor(video, "blitSprite");
		const blit = video.blitSprite;
		video.blitSprite = function (sprite, p, clip, flags, ...more) {
			if (sprite === parts[0].first.currentFrame()) place = { p, flags };
			return blit.call(this, sprite, p, clip, flags, ...more);
		};
		try {
			drawSelf.call(this, video, ...rest);
		} finally {
			if (own) Object.defineProperty(video, "blitSprite", own);
			else delete video.blitSprite;
		}
		if (place) lines.draw(place.p, place.flags ?? 0, parts, { a: 255 }, [0, 0, 0]);
	};
	return () => {
		Button.prototype.drawSelf = drawSelf;
	};
}
