// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Tooltip.cpp core/GUI/Tooltip.h
// Purpose: Tooltip implementation for game controls and interface behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
	PrintColors,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";

/** TooltipBackground (Tooltip.h:14–33) — the animated TOOLSCRL-style paper
 * behind tooltip text: one center piece unrolled between two curled ends. */
export class TooltipBackground {
	/**
	 * @param {object} background center paper sprite
	 * @param {object|null} leftbg left curl sprite (Tooltip.cpp:13–20)
	 * @param {object|null} rightbg right curl sprite
	 */
	constructor(background, leftbg = null, rightbg = null) {
		if (!background) throw new Error("TooltipBackground requires a background sprite");
		if (Boolean(leftbg) !== Boolean(rightbg)) {
			// upstream assert(:17); a release build would crash at Draw, so the
			// port refuses the half-configured background loudly (rule 12)
			throw new Error("TooltipBackground requires both or neither curl sprite");
		}
		this.animationSpeed = 0; // no animation by default (Tooltip.h:15)
		this.animationPos = 9999; // Tooltip.h:16
		this.margin = 5; // Tooltip.h:17
		this.background = background;
		this.leftbg = leftbg;
		this.rightbg = rightbg;
		this.reset();
	}

	/** Reset (Tooltip.cpp:22–30). */
	reset() {
		if (this.animationSpeed) {
			// the animation starts with the curls side by side
			this.animationPos = this.leftbg.Frame.w + this.rightbg.Frame.w;
		} else {
			this.animationPos = 9999; // will get clamped at draw times
		}
	}

	setMargin(m) {
		this.margin = m;
	}

	setAnimationSpeed(s) {
		this.animationSpeed = s;
	}

	/** MaxTextSize (Tooltip.cpp:42–45). */
	maxTextSize() {
		return new Size(this.background.Frame.w - this.margin * 2, this.background.Frame.h);
	}

	/**
	 * Draw (Tooltip.cpp:47–80). Blits the paper, curls, then clips the screen to
	 * the unrolled region so Tooltip::Draw's text stays on the paper. Advances
	 * the unroll animation and clamps at the end.
	 */
	draw(video, rgn) {
		const rect = new Region(rgn);
		rect.w += this.margin * 2;
		rect.x -= this.margin;

		const dp = new Point(rect.x, rect.y);
		dp.x += Math.trunc(rect.w / 2);
		dp.x -= Math.trunc(this.animationPos / 2); // start @ left curl pos

		// calculate the unrolled region
		let leftW = 0;
		let rightW = 0;
		if (this.leftbg) {
			leftW = this.leftbg.Frame.w;
			rightW = this.rightbg.Frame.w;
		} else {
			// upstream dereferences the curls unconditionally here (:57); a curl-less
			// background is legal at construction, so the port keeps drawing the
			// center piece (marked addition, rule 12 does not fire: not a failure)
			Log(LogLevel.DEBUG, "GUI", "TooltipBackground drawn without curl sprites");
		}
		const bgclip = new Region(
			dp.x + leftW,
			dp.y - this.background.Frame.y,
			this.animationPos + 1,
			this.background.Frame.h,
		);
		bgclip.w -= leftW + rightW;
		if (this.rightbg) {
			// PORT DEVIATION (decisions.md 2026-12-02 · tooltip right curl gap): upstream
			// ends the paper rightbg.Frame.w-1 px before the right curl's anchor, which
			// only meets the curl when its xpos is w-1 (classic TOOLSCRL: w 10, xpos 9).
			// BG2:EE's TOOLSCRL curl is w 15, xpos 7, leaving a 6 px hole. End the paper
			// 1 px inside the curl's drawn left edge instead; identical for classic art.
			bgclip.w = this.animationPos - this.rightbg.Frame.x - leftW;
		}

		// draw unrolled paper
		// note that there is transparency at the edges... this will get covered up
		// by the right curl's Xpos offset
		video.blitSprite(this.background, new Point(dp.x + this.background.Frame.x + 3, dp.y), bgclip);

		// draw left/right paper curls (the right one has a non-0 xpos in its sprite)
		if (this.leftbg) {
			video.blitSprite(this.leftbg, dp);
			video.blitSprite(this.rightbg, new Point(dp.x + this.animationPos - 1, dp.y));
		}

		// clip the tooltip text to the background
		video.setScreenClip(bgclip);

		// advance the animation
		const maxw = Math.min(this.maxTextSize().w, rect.w) + leftW + rightW;
		if (this.animationPos < maxw) {
			this.animationPos += this.animationSpeed;
		} else {
			this.animationPos = maxw;
		}
	}
}

const PLATE = Object.freeze({
	WIDTH: 330,
	PAD: 10,
	AWAY: 22, // from the pointer
	GROUND: new Color(12, 10, 8, 250),
	EDGE: new Color(146, 118, 72, 255),
	TEXT: new PrintColors(new Color(232, 224, 204, 255), ColorBlack),
});
/** The measure of a text in lines of this width, however many there are. */
const room = (width) => ({
	size: new Size(width, 2000),
	numChars: 0,
	numLines: 0,
	forceBreak: true,
});

/** Tooltip (Tooltip.cpp:83–128) — text plus background, centered at a point. */
export class Tooltip {
	/**
	 * @param {string} s text
	 * @param {object} fnt Font
	 * @param {{fg: object, bg: object}} cols PrintColors
	 * @param {TooltipBackground|null} bg background
	 * @param {object} [plateFont] the lettering of the plate (STATWHY-1)
	 */
	constructor(s, fnt, cols, bg, plateFont = fnt) {
		this.font = fnt;
		this.plateFont = plateFont ?? fnt;
		this.background = bg;
		this.colors = cols;
		this.text = "";
		this.textSize = new Size(0, 0);
		this.plate = false;
		this.setText(s);
	}

	/** GetText (Tooltip.h:46). */
	getText() {
		return this.text;
	}

	/** SetText (Tooltip.cpp:89–100). */
	setText(t) {
		this.text = t ?? "";

		// NOTE: arbitrary fallback size which doesn't come into play with original data
		const metrics = {
			size: this.background ? this.background.maxTextSize() : new Size(128, 128),
			numChars: 0,
			numLines: 0,
			forceBreak: true,
		};
		if (this.font) {
			this.textSize = this.font.stringSize(this.text, metrics);
		} else {
			// Interface::CreateTooltip always supplies a font upstream (Interface.cpp:1973–1980);
			// a headless tooltip
			// without one still behaves (empty size) instead of crashing.
			Log(LogLevel.WARNING, "GUI", "Tooltip has no font; text size stays 0");
			this.textSize = new Size(0, 0);
		}

		// Port addition (rule 25, STATWHY-1): what does not fit on the paper gets a plate instead.
		const paper = this.background?.maxTextSize();
		const whole = paper && this.font ? this.font.stringSize(this.text, room(paper.w)) : null;
		this.plate = whole !== null && whole.h > paper.h;
		if (this.plate) this.textSize = this.plateFont.stringSize(this.text, room(PLATE.WIDTH));

		if (this.background) this.background.reset();
	}

	/**
	 * Port addition (STATWHY-1): the text on a dark plate beside the pointer, all of it on the screen.
	 * The game's paper is as high as two lines, and an explanation has more.
	 */
	drawPlate(video, pos, screen) {
		const [w, h] = [this.textSize.w + 2 * PLATE.PAD, this.textSize.h + 2 * PLATE.PAD];
		let x = pos.x + PLATE.AWAY;
		if (x + w > screen.w) x = pos.x - PLATE.AWAY - w; // the other side
		const y = Math.max(0, Math.min(pos.y + PLATE.AWAY, screen.h - h));
		const plate = new Region(Math.max(0, x), y, w, h);
		video.drawRect(plate, PLATE.GROUND, true, BlitFlags.BLENDED);
		video.drawRect(plate, PLATE.EDGE, false);
		const inside = new Region(plate.x + PLATE.PAD, y + PLATE.PAD, this.textSize.w, this.textSize.h);
		this.plateFont.print(inside, this.text, IE_FONT_ALIGN_LEFT, PLATE.TEXT, video);
	}

	/** TextSize (Tooltip.cpp:102–105) — returns the `textSize` Size field. Upstream's PascalCase
	 * name is kept because the camelCase spelling is the field itself (wave-16 W16-S5-06: the
	 * doc comment used to stand over no body). */
	TextSize() {
		return this.textSize;
	}

	/** Draw (Tooltip.cpp:107–126) — centered at pos. */
	draw(video, pos) {
		if (this.text.length === 0) return;

		const textr = new Region(pos, this.textSize);
		// the tooltip is centered at pos
		textr.x -= Math.trunc(textr.w / 2);

		if (this.background) {
			const maxs = this.background.maxTextSize();

			this.background.draw(video, textr);
			textr.h = maxs.h;
			textr.y = pos.y - Math.trunc(textr.h / 2);
		}

		this.font?.print(
			textr,
			this.text,
			IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_MIDDLE,
			this.colors,
			video,
		);
	}
}
