// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/ScrollBar.cpp core/GUI/ScrollBar.h
// Purpose: ScrollBar implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { ControlType } from "./Control.js";
import { Slider } from "./Slider.js";

/** ScrollBar (ScrollBar.cpp) — a Slider with scroll images + a target TextArea. */
export class ScrollBar extends Slider {
	constructor(frame) {
		super(frame);
		this.ControlType = ControlType.SCROLLBAR;
		this.images = null; // { bam, cycle, upUnpressed, upPressed, downUnpressed, downPressed, trough, slider }
		this.textareaId = 0;
		this.textarea = null;
	}

	setImages(images) {
		this.images = images;
	}

	/** SetTextarea (ScrollBar.cpp) — attach the scrolled TextArea. */
	setTextarea(ta) {
		this.textarea = ta;
	}
}
