// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/Scriptable/OverHeadText.cpp core/Scriptable/OverHeadText.h
// Purpose: OverHeadText implementation for world entities and their state.
// Readiness: 100% (verified)
// Priority: wave 2
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of GemRB core/Scriptable/OverHeadText.{h,cpp} (round 353, wave 2).
// The floating-text queue over an actor/area. The message queue, timing and
// display lifecycle are engine state (model); the pixel rendering (font, colors,
// viewport, background layer) is presentation and rides the `renderMessage` host
// seam (rule 5). OverHeadMsg.Draw's timing/expiry half is ported here; its drawing
// half belongs to the host.

import { ScriptableType } from "../Core.js";
import { GFFlags } from "../globals.js";
import { Point } from "../Region.js";
import { ColorBlack } from "../RGBAColor.js";

const { ST_ACTOR, ST_AREA } = ScriptableType;
const maxScrollOffset = 100; // OverHeadText.cpp:24
const maxDelay = 6000; // OverHeadMsg::Draw, OverHeadText.cpp:159

/** OverHeadMsg (OverHeadText.h:18–26) — one queued floating message. */
export class OverHeadMsg {
	constructor() {
		this.pos = new Point(-1, -1);
		this.scrollOffset = new Point(-1, -1);
		this.color = ColorBlack;
		this.timeStartDisplaying = 0;
		this.text = "";
	}

	/**
	 * The timing/expiry half of OverHeadMsg::Draw (OverHeadText.cpp:158–196).
	 * Returns true while the message should be kept, false once it expires (and
	 * zeroes timeStartDisplaying). The fade/scroll draw itself is the host's job.
	 */
	drawTiming(timeMs, hasFeature, time) {
		let delay = maxDelay;
		if (hasFeature(GFFlags.ONSCREEN_TEXT) && !this.scrollOffset.isInvalid()) {
			delay = Math.trunc((1800 * time.ticksPerSec) / time.defaultTicksPerSec);
		}
		if (timeMs < this.timeStartDisplaying) return true; // rescheduled for the future
		const elapsed = timeMs - this.timeStartDisplaying;
		if (elapsed >= delay) {
			this.timeStartDisplaying = 0;
			return false;
		}
		if (delay !== maxDelay) this.scrollOffset.y -= 2; // 2px/tick scroll
		return true;
	}
}

/** OverHeadText (OverHeadText.h:28–46). */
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
		return {
			hasFeature: () => false,
			game: { gameTime: 0 },
			time: {
				ticksPerSec: 15,
				defaultTicksPerSec: 15,
				ticks2Ms: (t) => Math.trunc((t * 1000) / 15),
			},
			renderMessage: () => true,
			...this.services,
		};
	}

	/** GetText (OverHeadText.cpp:18–21). */
	getText(idx = 0) {
		return this.messages[idx].text;
	}

	/** Empty (OverHeadText.h:36). */
	empty(idx = 0) {
		return this.messages[idx].text === "";
	}

	/** IsDisplaying (OverHeadText.h:37). */
	isDisplaying() {
		return this.displaying; // GemRB member isDisplaying
	}

	/** SetText (OverHeadText.cpp:25–72). */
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

	/** Display (OverHeadText.cpp:74–98). */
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

	/** FixPos (OverHeadText.cpp:101–104) — follow the owner's position. */
	fixPos(pos, idx = 0) {
		this.messages[idx].pos = pos;
	}

	/** GetHeightOffset (OverHeadText.cpp:106–114). */
	getHeightOffset() {
		if (this.owner.Type === ST_ACTOR) return (this.owner.circleSize ?? 0) * 50;
		return 100;
	}

	/**
	 * Draw (OverHeadText.cpp:116–141) — advance the queue, drop expired messages
	 * (keeping the reserved slot 0), and hand each live message to the host render
	 * seam. Returns nothing; the host reads the rendered state.
	 */
	draw(render) {
		if (!this.displaying) return;
		const s = this.svc();
		const renderMessage = render ?? s.renderMessage;
		const height = this.getHeightOffset();
		const timeMs = s.time.ticks2Ms(s.game.gameTime);
		let show = false;
		for (let i = 0; i < this.messages.length; i++) {
			const msg = this.messages[i];
			if (msg.timeStartDisplaying === 0) continue;
			if (msg.timeStartDisplaying > timeMs) {
				show = true;
				continue;
			}
			// OverHeadText.cpp:169–176 positions the text before advancing the scroll.
			const position = msg.pos.isInvalid() ? this.owner.Pos : msg.pos;
			const scroll = msg.scrollOffset.isInvalid() ? 0 : maxScrollOffset - msg.scrollOffset.y;
			const anchor = new Point(position.x, position.y - height - scroll);
			if (msg.drawTiming(timeMs, s.hasFeature, s.time)) {
				// rendering (font/color/viewport/background) is the host's job
				if (renderMessage(msg, height, this.owner.Pos, this.owner.Type, anchor)) show = true;
			} else if (i !== 0) {
				// always keep the one reserved slot
				this.messages.splice(i, 1);
				i--;
			}
		}
		if (!show) this.displaying = false;
	}
}
