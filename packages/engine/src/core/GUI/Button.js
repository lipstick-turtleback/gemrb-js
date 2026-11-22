// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/Button.cpp core/GUI/Button.h
// Purpose: Button implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { BitOp, GFFlags } from "../globals.js";
import { Point, Region } from "../Region.js";
import { BlitFlags } from "../Sprite2D.js";
import { VideoDriver } from "../Video/Video.js";
import { Control, ControlAction, ControlType } from "./Control.js";
import { GEM_KEY, GEM_MB } from "./EventMgr.js";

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
		this.state = ButtonState.UNPRESSED;
		this.anchor = null;
		this.images = null; // { bam, cycle, unpressed, pressed, selected, disabled }
		this.buttonImages = Array(ButtonImage.None).fill(null);
		this.picture = null;
		this.pictureList = [];
		this.font = null; // SetFont (Button.cpp:391), e.g. NUMBER for stack counts
		// ButtonBorder[MAX_NUM_BORDERS=3] (Button.h:55–63,176): selection/disabled overlays.
		this.borders = Array(3).fill(null);
	}

	/** SetBorder (Button.cpp:369–378; GUIScript.cpp Button_SetBorder): the Python
	 * order is (index, color, enabled, filled, rect); rect defaults to the full button. */
	setBorder(index, color, enabled = false, filled = false, rect = null) {
		if (index < 0 || index >= this.borders.length) return;
		this.borders[index] = {
			rect: rect ?? new Region(new Point(), this.frame.size),
			color,
			filled,
			enabled,
		};
		this.markDirty();
	}

	/** EnableBorder (Button.cpp:380–388). */
	enableBorder(index, enabled) {
		const border = this.borders[index];
		if (!border || border.enabled === enabled) return;
		border.enabled = enabled;
		this.markDirty();
	}

	/** SetAnchor (Button.cpp) — anchor point for ANCHOR buttons. */
	setAnchor(x, y) {
		this.anchor = { x, y };
	}

	setText(t) {
		this.text = t;
		this.markDirty();
	}

	/** SetState (Button.cpp:315–335), including the disabled view flag. */
	setState(state) {
		if (state < ButtonState.UNPRESSED || state > ButtonState.LOCKED_PRESSED) return;
		this.setDisabled(state === ButtonState.DISABLED);
		if (this.state === state) return;
		this.state = state;
		this.markDirty();
	}

	/** OnMouseDown (Button.cpp:460–479): with an item on the cursor only drop targets react. */
	onMouseDown(point, event) {
		if (
			this.window?.manager?.services?.getDraggedItem?.() &&
			!this.supportsAction(ControlAction.DragDropDest)
		)
			return true;
		if (event?.button === GEM_MB.ACTION) {
			this.setState(
				this.state === ButtonState.LOCKED ? ButtonState.LOCKED_PRESSED : ButtonState.PRESSED,
			);
		}
		return super.onMouseDown(point, event);
	}

	/** OnMouseUp (Button.cpp:481–505): a click while dragging an item is a drop. */
	onMouseUp(point, event) {
		this.onMouseCancel();
		if (
			this.window?.manager?.services?.getDraggedItem?.() &&
			event?.button === GEM_MB.ACTION &&
			!event.mod
		) {
			// if something was dropped, but it isn't handled here: it didn't happen
			if (!this.supportsAction(ControlAction.DragDropDest)) return false;
			return this.performAction(ControlAction.DragDropDest);
		}
		return super.onMouseUp(point, event);
	}

	onKeyPress(key) {
		// The browser exposes inventory slots as keyboard-focusable controls.
		if (key.keycode === GEM_KEY.RETURN && this.window?.manager?.services?.getDraggedItem?.()) {
			return this.performAction(ControlAction.DragDropDest);
		}
		return super.onKeyPress(key);
	}

	onMouseCancel() {
		// A lost host pointer capture unwinds the press without dispatching a click.
		if (this.state === ButtonState.LOCKED_PRESSED) this.state = ButtonState.LOCKED;
		else if (this.state === ButtonState.PRESSED) this.state = ButtonState.UNPRESSED;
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
	getStateImage(state = this.state) {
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

	/** SetPicture (Button.cpp:598–614) fits an oversized picture to the button width. */
	setPicture(picture) {
		this.pictureList.length = 0;
		const ratio = picture && this.frame.w > 0 ? Math.ceil(picture.Frame.w / this.frame.w) : 1;
		this.picture = ratio > 1 ? (VideoDriver?.spriteScaleDown(picture, ratio) ?? picture) : picture;
		this.setFlags(ButtonFlags.PICTURE, this.picture ? BitOp.OR : BitOp.NAND);
		this.markDirty();
	}

	/** StackPicture / ClearPictureList (Button.cpp:631–645) — composite icons. */
	stackPicture(picture) {
		this.pictureList.push(picture);
		this.setFlags(ButtonFlags.PICTURE, BitOp.OR);
		this.markDirty();
	}
	clearPictureList() {
		this.pictureList.length = 0;
		this.markDirty();
	}

	/** Base image, centered picture and the composite list (Button.cpp:109–221). */
	drawImage(video, { frame = this.frame, state = this.state, hasFeature } = {}) {
		const image = this.getStateImage(state);
		let flags = this.flags & ButtonFlags.SHADE_BASE ? BlitFlags.HALFTRANS : BlitFlags.NONE;
		if (this.isDisabled() && hasFeature?.(GFFlags.GREY_DISABLED_CONTROLS)) flags |= BlitFlags.GREY;
		if (image) video.blitSprite(image, frame.origin, frame, flags);
		if (this.picture && this.flags & ButtonFlags.PICTURE) {
			const { w, h, x, y } = this.picture.Frame;
			const position = new Point(
				frame.x + Math.trunc(frame.w / 2) - Math.trunc(w / 2) + x,
				frame.y + Math.trunc(frame.h / 2) - Math.trunc(h / 2) + y,
			);
			video.blitSprite(this.picture, position, frame, flags);
		}
		if (this.pictureList.length && this.flags & ButtonFlags.PICTURE) {
			const first = this.pictureList[0].Frame;
			let offset = new Point();
			if (this.flags & ButtonFlags.CENTER_PICTURES) {
				offset = new Point(Math.trunc(frame.w / 2), Math.trunc(frame.h / 2));
			} else if (!(this.flags & ButtonFlags.BG1_PAPERDOLL)) {
				offset = new Point(
					Math.trunc(frame.w / 2) - Math.trunc(first.w / 2) + first.x,
					Math.trunc(frame.h / 2) - Math.trunc(first.h / 2) + first.y,
				);
			}
			const blit = this.flags & ButtonFlags.HORIZONTAL ? BlitFlags.HALFTRANS : BlitFlags.NONE;
			const at = new Point(frame.x + offset.x, frame.y + offset.y);
			for (const picture of this.pictureList) video.blitSprite(picture, at, null, blit);
		}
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
