// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/OverHeadText.cpp core/Scriptable/OverHeadText.h
// Purpose: OverHeadText implementation for world entities and their state.
// Readiness: 100% (verified)
// Priority: wave 2
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of GemRB core/Scriptable/OverHeadText.{h,cpp} (round 353, wave 2;
// the Draw half completed round 52 — engine-side raster, rule 13). The floating
// text queue over an actor/area is engine state; its draw paints through the
// video seam exactly like upstream: translucent background rect + TextFont print
// anchored to the owner minus the viewport origin (OverHeadText.cpp:131–197).

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_TOP,
	PrintColors,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorBlack } from "@gemrb-js/formats/core/RGBAColor.js";
import { BlitFlags } from "@gemrb-js/formats/core/Sprite2D.js";
import { ScriptableType } from "../Core.js";
import { GUIColors } from "../DisplayMessage.js";

const { ST_ACTOR, ST_AREA, ST_TRIGGER } = ScriptableType;
const maxScrollOffset = 100; // OverHeadText.cpp:20
const maxDelay = 6000; // OverHeadMsg::Draw, OverHeadText.cpp:133
// OverHeadText.cpp:191 — the translucent background layer's colour
const TranslucentBlack = new Color(0x00, 0x00, 0x00, 0x9f);
/** How far a text may move up to leave another readable, in pixels: three lines of names. */
const MOST_RAISED = 60;

/**
 * Port addition (OVERHEAD-1): how far up a text has to go to cover none of those already drawn. 0 when there is no such
 * place nearby: a text far from its owner would seem to belong to somebody else.
 * @param {Region} box
 * @param {Region[]} taken
 */
function raised(box, taken) {
	let top = box.y;
	// bound: every step goes above one more of the taken boxes, and never down again
	for (let step = 0; step <= taken.length; step++) {
		const other = taken.find((r) => r.intersectsRegion(new Region(box.x, top, box.w, box.h)));
		if (!other) return box.y - top;
		top = other.y - box.h;
		if (box.y - top > MOST_RAISED) return 0;
	}
	return 0;
}

/** OverHeadMsg (OverHeadText.h:15–26) — one queued floating message. */
export class OverHeadMsg {
	constructor() {
		this.pos = new Point(-1, -1);
		this.scrollOffset = new Point(-1, -1);
		this.color = ColorBlack;
		this.timeStartDisplaying = 0;
		this.text = "";
	}

	/**
	 * OverHeadMsg::Draw (OverHeadText.cpp:131–197) — timing, fade, scroll, the
	 * EE/IWD2 contrast background, and the centered-top text print. `s` carries
	 * the engine seams: hasFeature, game, time, video, getTextFont, displaymsg,
	 * getGameControl. Returns true while the message is kept, false once expired.
	 * `taken` holds the backgrounds drawn so far in this frame; this one joins them.
	 */
	draw(heightOffset, fallbackPos, ownerType, s, taken = []) {
		let delay = maxDelay; // :133–134
		if (s.hasFeature(GFFlags.ONSCREEN_TEXT) && !this.scrollOffset.isInvalid()) {
			// empirically: right speed/distance, 2px/tick (:135–138)
			delay = Math.trunc((1800 * s.time.ticksPerSec) / s.time.defaultTicksPerSec);
		}

		let time = s.time.ticks2Ms(s.game.gameTime); // :140
		const fontColor = new PrintColors(
			this.color.equals(ColorBlack)
				? // defaults by owner type (:142–151)
					ownerType === ST_ACTOR
					? (s.displaymsg?.getColor?.(GUIColors.FLOAT_TXT_ACTOR) ?? ColorBlack)
					: ownerType === ST_TRIGGER
						? (s.displaymsg?.getColor?.(GUIColors.FLOAT_TXT_INFO) ?? ColorBlack)
						: (s.displaymsg?.getColor?.(GUIColors.FLOAT_TXT_OTHER) ?? ColorBlack)
				: this.color,
			ColorBlack, // :152
		);

		if (time < this.timeStartDisplaying) return true; // too early (:154–156)
		time -= this.timeStartDisplaying; // :157
		if (time >= delay) {
			this.timeStartDisplaying = 0;
			return false; // expired (:158–161)
		} else {
			time = Math.trunc((delay - time) / 10); // :162
			if (time < 256) fontColor.fg.a = 255 - time; // rapid fade-out (:163–167)
		}

		const p = this.pos.isInvalid() ? fallbackPos : this.pos; // :169
		const vp = s.getGameControl?.()?.viewport ?? new Region(0, 0, 0, 0); // :170
		// NOTE (upstream :171): a just-printed message is not offset early
		const rgn = new Region(p.x - 100 - vp.x, p.y - heightOffset - vp.y, 200, 400); // :172
		if (delay !== maxDelay) {
			rgn.y -= maxScrollOffset - this.scrollOffset.y; // :173–174
			this.scrollOffset.y -= 2; // :176
		}

		const font = s.getTextFont?.(); // :194's core->GetTextFont()
		if (!font || !s.video) {
			// marked port addition (rule 12): upstream's globals are always live
			Log(LogLevel.DEBUG, "OverHeadText", "draw skipped: video/textFont seam unavailable");
			return true;
		}

		if (s.hasFeature(GFFlags.RULES_3ED) || s.hasFeature(GFFlags.HAS_EE_EFFECTS)) {
			// a background layer for better contrast (:179–193)
			const rgnBG = new Region(rgn);
			const stringSize = font.stringSize?.(this.text, { size: rgnBG.size }) ?? new Size(); // :185–186
			rgnBG.size = stringSize;
			rgnBG.expandAllSides(3); // :188
			rgnBG.x += Math.trunc((200 - rgnBG.w) / 2) + 3; // :190 — recenter after shrinking
			// Port deviation (rule 25; OVERHEAD-1): two people side by side covered each other's names
			const up = raised(rgnBG, taken);
			rgnBG.y -= up;
			rgn.y -= up;
			taken.push(rgnBG);
			s.video.drawRect?.(rgnBG, TranslucentBlack, true, BlitFlags.BLENDED); // :192
		}
		font.print?.(rgn, this.text, IE_FONT_ALIGN_CENTER | IE_FONT_ALIGN_TOP, fontColor, s.video); // :194

		return true; // :196
	}
}

/** OverHeadText (OverHeadText.h:35–50). */
export class OverHeadText {
	constructor(owner, services = {}) {
		this.owner = owner;
		this.services = services;
		this.displaying = false;
		// the first message is reserved for regular overhead text; the rest are
		// PST-only (actors: full queue at one position; areas: disparate positions).
		this.messages = [new OverHeadMsg()];
	}

	svc() {
		// The upstream globals behind OverHeadMsg::Draw (:140–194) arrive as
		// injected seams: video (the driver), getTextFont (core->GetTextFont,
		// Interface.cpp:1674–1677), displaymsg (Interface.cpp:554) and
		// getGameControl (core->GetGameControl). Boot wires them; a missing seam
		// skips the paint with a logged refusal (rule 12 — upstream is silent).
		// `core->Time` — the live TimeStruct the game already carries (`Scriptable.svc().getTime`
		// answers the same object). The bag used to hard-code 15 ticks/second and a 15-based
		// Ticks2Ms, so with any non-default Maximum Frame Rate a floating string lived 1800 ms
		// instead of `1800·ticksPerSec/15` (3600 ms at 60 fps) and the PST anti-overlap gap
		// stayed 150+30·lines instead of scaling (OverHeadText.cpp:51, :137;
		// SCREENTEXT-1, r2117). The fallback keeps the 15 the oracle's defaultTicksPerSec is.
		const clock = this.services?.game?.time ?? this.services?.time ?? null;
		const s = {
			hasFeature: () => false,
			game: { gameTime: 0 },
			time: {
				ticksPerSec: clock?.ticksPerSec ?? 15,
				defaultTicksPerSec: clock?.defaultTicksPerSec ?? 15,
				// Interface.h:116 — `ticks * 1000 / defaultTicksPerSec` in an `unsigned int`, so
				// the product wraps at 2^32 before the division; a Number product does not
				// (SCREENTEXT-2, r2117).
				ticks2Ms: (n) => clock?.ticks2Ms?.(n) ?? Math.trunc((Math.imul(n, 1000) >>> 0) / 15),
			},
			video: null,
			getTextFont: null,
			displaymsg: null,
			getGameControl: null,
			...this.services,
		};
		const call = (v) => (typeof v === "function" ? v() : (v ?? null));
		return {
			...s,
			video: call(s.video),
			getTextFont: () => call(s.getTextFont),
			displaymsg: call(s.displaymsg),
			getGameControl: () => call(s.getGameControl),
		};
	}

	/** GetText (OverHeadText.cpp:15–19). */
	getText(idx = 0) {
		return this.messages[idx].text;
	}

	/** Empty (OverHeadText.h:39–39). */
	empty(idx = 0) {
		return this.messages[idx].text === "";
	}

	/** IsDisplaying (OverHeadText.h:40–40). */
	isDisplaying() {
		return this.displaying; // GemRB member isDisplaying
	}

	/** SetText (OverHeadText.cpp:21–62). */
	setText(newText, display = true, append = true, newColor = ColorBlack) {
		const s = this.svc();
		let idx = 0;
		if (newText === "") {
			this.messages[idx].pos.invalidate();
			this.display(false, idx);
			return;
		}

		// always append for actors and areas ... unless it's the head hp ratio
		let spaceOut = false;
		if (
			append &&
			s.hasFeature(GFFlags.ONSCREEN_TEXT) &&
			(this.owner.Type === ST_ACTOR || this.owner.Type === ST_AREA)
		) {
			idx = this.messages.length;
			this.messages.push(new OverHeadMsg());
			if (this.owner.Type === ST_ACTOR)
				this.messages[idx].scrollOffset = new Point(0, maxScrollOffset);
			spaceOut = true;
		} else {
			this.messages[idx].scrollOffset.invalidate();
		}
		this.messages[idx].pos.invalidate();
		this.messages[idx].text = newText;
		this.messages[idx].color = newColor;
		this.display(display, idx);

		// ensure a minimum time gap to avoid overlap
		if (spaceOut && this.messages.length > 2) {
			const msg = this.messages[idx - 1];
			const lines = (msg.text.match(/\n/g) ?? []).length;
			const minGap = Math.trunc(
				((150 + 30 * lines) * s.time.ticksPerSec) / s.time.defaultTicksPerSec,
			);
			if (msg.timeStartDisplaying > this.messages[idx].timeStartDisplaying) {
				// previous message was already bumped forward
				this.messages[idx].timeStartDisplaying = msg.timeStartDisplaying + minGap;
			} else {
				const delta = this.messages[idx].timeStartDisplaying - msg.timeStartDisplaying;
				if (delta < minGap) this.messages[idx].timeStartDisplaying += minGap - delta;
			}
		}
	}

	/** Display (OverHeadText.cpp:64–87). */
	display(show, idx = 0) {
		const s = this.svc();
		if (show) {
			this.displaying = true;
			this.messages[idx].timeStartDisplaying = s.time.ticks2Ms(s.game.gameTime);
			return true;
		} else if (this.displaying) {
			// is this the last displaying message?
			if (this.messages.length === 1) {
				this.displaying = false;
				this.messages[idx].timeStartDisplaying = 0;
			} else {
				this.messages.splice(idx, 1);
				let showing = false;
				for (const msg of this.messages) showing = showing || msg.timeStartDisplaying !== 0;
				if (!showing) this.displaying = false;
			}
			return true;
		}
		return false;
	}

	/** FixPos (OverHeadText.cpp:89–92) — follow the owner's position. */
	fixPos(pos, idx = 0) {
		this.messages[idx].pos = pos;
	}

	/** GetHeightOffset (OverHeadText.cpp:94–101). */
	getHeightOffset() {
		if (this.owner.Type === ST_ACTOR) return (this.owner.circleSize ?? 0) * 50;
		return 100;
	}

	/**
	 * Draw (OverHeadText.cpp:104–127) — advance the queue, drop expired messages
	 * (keeping the reserved slot 0), and paint each live message through the
	 * engine raster seams. Returns nothing.
	 * @param {Region[]} [taken] the backgrounds of the texts already drawn in this frame
	 */
	draw(taken = []) {
		if (!this.displaying) return; // :106–108
		const s = this.svc();
		const height = this.getHeightOffset(); // :110
		let show = false;
		for (let i = 0; i < this.messages.length; i++) {
			const msg = this.messages[i];
			if (msg.timeStartDisplaying === 0) continue; // :114
			if (msg.draw(height, this.owner.Pos, this.owner.Type, s, taken)) {
				show = true; // :115–116
			} else if (i !== 0) {
				// always keep the one reserved slot (:117–120)
				this.messages.splice(i, 1);
				i--;
			}
		}
		if (!show) this.displaying = false; // :124–126
	}
}
