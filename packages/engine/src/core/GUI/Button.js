// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Button.cpp core/GUI/Button.h
// Purpose: GUI button control — flags, text, anchor, BAM image states.
// Readiness: partial (button core; image-state draw is a host seam)
// Priority: wave 7 (game-UI milestone)
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp } from "../globals.js";
import { Control, ControlType } from "./Control.js";

/** IE_GUI_BUTTON_* flags (Button.h:13–33). */
export const ButtonFlags = Object.freeze({
	NO_IMAGE: 0x00000001,
	PICTURE: 0x00000002,
	SOUND: 0x00000004,
	CAPS: 0x00000008,
	CHECKBOX: 0x00000010,
	RADIOBUTTON: 0x00000020,
	SHADE_BASE: 0x00000040,
	ALIGN_LEFT: 0x00000100,
	ALIGN_RIGHT: 0x00000200,
	ALIGN_TOP: 0x00000400,
	ALIGN_BOTTOM: 0x00000800,
	ANCHOR: 0x00001000,
	LOWERCASE: 0x00002000,
	CENTER_PICTURES: 0x00100000,
	BG1_PAPERDOLL: 0x00200000,
	HORIZONTAL: 0x00400000,
	NO_TOOLTIP: 0x00800000,
});

/** Button (Button.cpp) — a Control with text + BAM image states + anchor. */
export class Button extends Control {
	constructor(frame) {
		super(frame);
		this.ControlType = ControlType.BUTTON;
		this.text = "";
		this.anchor = null;
		this.images = null; // { bam, cycle, unpressed, pressed, selected, disabled }
		this.pictureList = [];
	}

	/** SetAnchor (Button.cpp) — anchor point for ANCHOR buttons. */
	setAnchor(x, y) {
		this.anchor = { x, y };
	}

	setText(t) {
		this.text = t;
		this.markDirty();
	}

	/** SetImage (Button.cpp) — the BAM + per-state cycle indices. */
	setImages(images) {
		this.images = images;
	}

	/** ButtonText (Button.cpp) — CAPS/LOWERCASE text transform. */
	buttonText() {
		if (this.flags & ButtonFlags.CAPS) return this.text.toUpperCase();
		if (this.flags & ButtonFlags.LOWERCASE) return this.text.toLowerCase();
		return this.text;
	}

	setFlags(arg, opcode) {
		return super.setFlags(arg, opcode ?? BitOp.OR);
	}
}
