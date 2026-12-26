// The dark line of creatures (creature-edges.js) around the figure in the inventory and on the color pages, with all it
// wears (owner request 2026-12-25; docs/engine/mechanics/presentation/rendering.md § Outlines and glow). Always there:
// the switch is for creatures in the world. The ported engine stays as it is: this wraps Button::DrawSelf (Button.cpp:134-241).
// SPDX-License-Identifier: GPL-2.0-or-later
import { ButtonFlags } from "@gemrb-js/engine";

const FIGURE = ButtonFlags.PICTURE | ButtonFlags.BG1_PAPERDOLL; // Button_SetPLT, GUIScript.cpp:3432-3499

/**
 * @param {{draw: Function}} lines draws one line around all the parts it gets
 * @param {{prototype: any}} Button the engine's class
 * @returns {() => void} puts the engine's own method back
 */
export function installButtonOutline(lines, Button) {
	const { drawSelf } = Button.prototype;
	Button.prototype.drawSelf = function (video, ...rest) {
		const { pictureList, flags: kind } = this;
		if (!pictureList.length || (kind & FIGURE) >>> 0 !== FIGURE)
			return drawSelf.call(this, video, ...rest);
		let place = null;
		// All parts are drawn from one point; the engine says which.
		const own = Object.getOwnPropertyDescriptor(video, "blitSprite");
		const blit = video.blitSprite;
		video.blitSprite = function (sprite, p, clip, flags, ...more) {
			if (sprite === pictureList[0]) place ??= { p, flags: flags ?? 0 };
			return blit.call(this, sprite, p, clip, flags, ...more);
		};
		try {
			drawSelf.call(this, video, ...rest);
		} finally {
			if (own) Object.defineProperty(video, "blitSprite", own);
			else delete video.blitSprite;
		}
		if (!place) return;
		const parts = pictureList.map((sprite) => ({ first: { currentFrame: () => sprite } }));
		lines.draw(place.p, place.flags, parts, { a: 255 }, [0, 0, 0]);
	};
	return () => {
		Button.prototype.drawSelf = drawSelf;
	};
}
