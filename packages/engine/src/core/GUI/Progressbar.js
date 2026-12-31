// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Progressbar.cpp core/GUI/Progressbar.h
// Purpose: Progressbar implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { Control, ControlAction, ControlType, INVALID_VALUE } from "./Control.js";

/**
 * Progressbar (Progressbar.cpp) — linear (PST/IWD: a filling MOS plus a cap) or
 * animated (BG2: one BAM frame per knob step) progress bar. GemRB-specific CHU
 * control (IE_GUI_PROGRESSBAR), created by CHUImporter::GetProgressbar.
 */
export class Progressbar extends Control {
	/** Progressbar::Action (Progressbar.h:34–38) — EndReached = ACTION_CUSTOM(0). */
	static Action = Object.freeze({ EndReached: ControlAction.EndReached });

	/** Progressbar (Progressbar.cpp:15–21) — the knob-step count is the only ctor state;
	 * the value range is always (0, 100). */
	constructor(frame, KnobStepsCount = 0) {
		super(frame);
		this.ControlType = ControlType.PROGRESSBAR;
		this.KnobStepsCount = KnobStepsCount; // Progressbar.h:52
		this.KnobPos = new Point(); // Progressbar.h:54 — relative to BackGround2
		this.CapPos = new Point(); // Progressbar.h:55
		this.BackGround2 = null; // Progressbar.h:51 — the filling MOS
		this.PBarCap = null; // Progressbar.h:58 — the linear cap MOS
		this.PBarAnim = null; // Progressbar.h:60 — the animated knob cycle
		this.warnedMissingCap = false; // port addition (rule 12, GTRBPCAP-1): once per control
		this.setValueRange(0, 100); // Progressbar.cpp:22
	}

	/** IsOpaque (Progressbar.cpp:25–33): a filling sprite without transparency. */
	isOpaque() {
		if (super.isOpaque()) return true;
		return Boolean(this.BackGround2 && this.BackGround2.hasTransparency() === false);
	}

	/** DrawSelf (Progressbar.cpp:36–64). */
	drawSelf(video, drawFrame) {
		const val = this.value;

		if (val >= 100 && this.KnobStepsCount && this.BackGround2) {
			// animated progbar end stage
			video.blitSprite(this.BackGround2, new Point(drawFrame.x, drawFrame.y));
			return; // done for animated progbar
		}

		if (!this.KnobStepsCount) {
			// linear progressbar (pst, iwd)
			if (!this.BackGround2) {
				// upstream dereferences BackGround2 unconditionally here (:49); an
				// unresolved MOS is legal in the headless port, so log instead (rule 12)
				Log(LogLevel.WARNING, "GUI", "Progressbar drawn without a filling sprite");
				return;
			}
			const size = this.BackGround2.Frame.size;
			// Count = val * size.w / 100 as an unsigned ieDword product (C++ wraps).
			const Count = Math.trunc(((val * size.w) >>> 0) / 100);
			const r = new Region(
				drawFrame.x + this.KnobPos.x,
				drawFrame.y + this.KnobPos.y,
				Count,
				size.h,
			);
			video.blitSprite(this.BackGround2, new Point(r.x, r.y), r);

			if (!this.PBarCap) {
				// Port addition (rule 12; GTRBPCAP-1): IWD:EE's authored load screen has no end
				// cap art, so this is a standing property of the control, not a per-frame event.
				// One line per control keeps the diagnostic and stops it flooding the log at
				// every draw of a load screen (rule 21: bounded, no per-frame log growth).
				if (!this.warnedMissingCap) {
					this.warnedMissingCap = true;
					// Name the control (rule 12): a cap that is absent must send the reader to one place.
					const win = this.getWindow();
					const pack = win?.firstScriptingRef?.()?.scriptingGroup?.() ?? "no pack";
					Log(
						LogLevel.WARNING,
						"GUI",
						"Progressbar drawn without a cap sprite ({} window {} control {})",
						pack,
						win ? String(win.windowId) : "-",
						String(this.controlId),
					);
				}
				return;
			}
			const p = new Point(drawFrame.x + this.CapPos.x, drawFrame.y + this.CapPos.y);
			p.x += Count - this.PBarCap.Frame.w;
			video.blitSprite(this.PBarCap, p);
			return;
		}

		// animated progressbar (bg2)
		const Count = Math.trunc(((val * this.KnobStepsCount) >>> 0) / 100);
		for (let i = 0; i < Count && this.PBarAnim; i++) {
			const Knob = this.PBarAnim.getFrame(i);
			// upstream blits every knob at Point() (:62) — screen origin, not the control
			// frame; kept verbatim (the loading-screen bars expect it)
			video.blitSprite(Knob, new Point());
		}
	}

	/** UpdateState (Progressbar.cpp:67–75) — EndReached when the bar hits 100. */
	updateState(sum) {
		if (sum === INVALID_VALUE) return;
		if (this.value === 100) this.performAction(ControlAction.EndReached);
	}

	/** SetImages (Progressbar.cpp:77–82). */
	setImages(bg, cap) {
		this.BackGround2 = bg;
		this.PBarCap = cap;
		this.markDirty();
	}

	/** SetAnimation (Progressbar.cpp:84–88). */
	setAnimation(arg) {
		this.PBarAnim = arg;
	}

	/** SetSliderPos (Progressbar.cpp:89–94) — the MOS coordinates for filler/cap. */
	setSliderPos(knob, cap) {
		this.KnobPos = knob;
		this.CapPos = cap;
	}
}
