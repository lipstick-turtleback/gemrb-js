// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Button.cpp core/GUI/Button.h
// Purpose: Button implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp, GFFlags } from "../globals.js";
import { BlitFlags } from "../Sprite2D.js";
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

/** ButtonImage (Button.h:65–72). */
export const ButtonImage = Object.freeze({
	Unpressed: 0,
	Pressed: 1,
	Selected: 2,
	Disabled: 3,
	None: 4,
});

/** Button::State (Button.h:87–98). */
export const ButtonState = Object.freeze({
	UNPRESSED: 0,
	PRESSED: 1,
	SELECTED: 2,
	DISABLED: 3,
	LOCKED: 4,
	FAKEDISABLED: 5,
	FAKEPRESSED: 6,
	LOCKED_PRESSED: 7,
});

/** Button (Button.cpp) — a Control with text + BAM image states + anchor. */
export class Button extends Control {
	constructor(frame) {
		super(frame);
		this.ControlType = ControlType.BUTTON;
		this.text = "";
		this.anchor = null;
		this.images = null; // { bam, cycle, unpressed, pressed, selected, disabled }
		this.buttonImages = Array(ButtonImage.None).fill(null);
		this.picture = null;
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

	/** Authored BAM references exposed for inspection. */
	setImages(images) {
		this.images = images;
	}

	/** SetImage (Button.cpp:52–83). */
	setImage(type, image) {
		if (type === ButtonImage.None) {
			this.buttonImages.fill(null);
			this.setFlags(ButtonFlags.NO_IMAGE, BitOp.AND);
		} else {
			this.buttonImages[type] = image;
		}
		this.markDirty();
	}

	/** State image selection (Button.cpp:120–143). */
	getStateImage(state = ButtonState.UNPRESSED) {
		if (this.flags & ButtonFlags.NO_IMAGE) return null;
		switch (state) {
			case ButtonState.PRESSED:
			case ButtonState.FAKEPRESSED:
				return this.buttonImages[ButtonImage.Pressed];
			case ButtonState.SELECTED:
				return this.buttonImages[ButtonImage.Selected];
			case ButtonState.DISABLED:
			case ButtonState.FAKEDISABLED:
				return this.buttonImages[ButtonImage.Disabled];
			default:
				return this.buttonImages[ButtonImage.Unpressed];
		}
	}

	/** Base-image pass of DrawSelf (Button.cpp:109–143). */
	drawImage(video, { frame = this.frame, state = ButtonState.UNPRESSED, hasFeature } = {}) {
		const image = this.getStateImage(state);
		if (!image) return;
		let flags = this.flags & ButtonFlags.SHADE_BASE ? BlitFlags.HALFTRANS : BlitFlags.NONE;
		if (this.isDisabled() && hasFeature?.(GFFlags.GREY_DISABLED_CONTROLS)) flags |= BlitFlags.GREY;
		video.blitSprite(image, frame.origin, frame, flags);
	}

	/** HitTest (Button.cpp:645–655) uses the unpressed image for every state. */
	hitTest(p) {
		if (!super.hitTest(p)) return false;
		const image = this.buttonImages[ButtonImage.Unpressed];
		return Boolean(
			this.picture || this.pictureList.length || !image || !image.isPixelTransparent(p),
		);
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
