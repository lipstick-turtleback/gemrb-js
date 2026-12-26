// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextEdit.cpp core/GUI/TextEdit.h
// Purpose: TextEdit implementation for game controls and interface behavior.
// Readiness: 100% (verified)
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import {
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_SINGLE_LINE,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region } from "@gemrb-js/formats/core/Region.js";
import { ColorBlack, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { Control, ControlAction, ControlType } from "./Control.js";
import { GEM_KEY } from "./EventMgr.js";
import { TextContainer } from "./TextSystem/TextContainer.js";

/** TextEditBG (TextEdit.h:19–25) — background slots; only Normal is resolved by
 * GetTextEdit (CHUImporter.cpp:205–256). */
export const TextEditBG = Object.freeze({ Normal: 0, Editing: 1, Over: 2 });

/** TextEdit::TextEditFlags (TextEdit.h:61–65) — synchronous with GUIDefines.py. */
export const TextEditFlags = Object.freeze({ Alpha: 1, Numeric: 2 });

/** TextEdit (TextEdit.cpp) — a single-line editable text Control whose caret,
 * navigation and insert/delete law live in the private TextContainer. */
export class TextEdit extends Control {
	/** TextEdit::Action (TextEdit.h:55–59). */
	static Action = Object.freeze({
		Change: ControlAction.ValueChange,
		Done: ControlAction.CustomAction,
	});

	constructor(frame, maxLength = 32, p = new Point()) {
		super(frame);
		this.ControlType = ControlType.EDIT;
		this.textContainer = new TextContainer(new Region(new Point(), frame.size), null);
		// TextEdit.cpp:21–22 — middle-left single line, white on black.
		this.textContainer.setAlignment(
			IE_FONT_ALIGN_MIDDLE | IE_FONT_ALIGN_LEFT | IE_FONT_SINGLE_LINE,
		);
		this.textContainer.setColors(ColorWhite, ColorBlack);
		this.addSubviewInFrontOfView(this.textContainer);
		// TextEdit.cpp:25 — textContainer.callback = TextChanged.
		this.textContainer.callback = () => this.textChanged();
		/** Max edit text length (TextEdit.h:39); the ctor takes unsigned short, so
		 * -1 (Console.cpp:98) reads 65535 — effectively unlimited. */
		this.max = maxLength & 0xffff;
		this.bgMos = [null, null, null];
		// TextEdit.cpp:28–30 — the CHU caret offsets become the content margin
		// (SetMargin(top, right) also sets bottom=top, left=right), then the
		// accept classes default to alpha+numeric.
		this.caret = p;
		this.textContainer.setMargin(p.y, p.x);
		this.setFlags(TextEditFlags.Alpha | TextEditFlags.Numeric, BitOp.OR);
		// TextEdit.cpp:32 — events on the container interpose the control.
		this.textContainer.setEventProxy(this);
	}

	/** SetFont (TextEdit.cpp:46–49). */
	setFont(font) {
		this.font = font ?? null;
		this.textContainer.setFont(this.font);
		this.centreLine();
	}

	/**
	 * Port deviation (rule 25; EDITMID-1): the constructor asks for the middle of the field
	 * (TextEdit.cpp:21), but a text container always starts at the top, so in a field higher than
	 * its letters the name stood at the upper edge. A field authored with a top margin (the notes
	 * and the biography, which hold several lines) keeps it.
	 */
	centreLine() {
		const line = this.font?.LineHeight ?? 0;
		if (!line || this.caret.y || this.frame.h >= 3 * line) return;
		const top = Math.max(0, Math.floor((this.frame.h - line) / 2));
		this.textContainer.setMargin(top, this.caret.x, 0, this.caret.x);
	}

	/** View::ResizeSubviews has moved the container; the line keeps the middle. */
	sizeChanged(oldSize) {
		super.sizeChanged(oldSize);
		if (this.textContainer) this.centreLine();
	}

	/** SetText (TextEdit.cpp:91–102) — wipe the contents, clamp to max, caret
	 * to the end. DeleteContentsInRect over the whole frame is upstream's
	 * "reset" (:92–93). */
	setText(value) {
		// GUIScript.cpp:1345–1348 — SetText(None) clears the control.
		const string = String(value ?? "");
		const rect = new Region(0, 0, this.frame.w, this.frame.h);
		this.textContainer.deleteContentsInRect(rect);
		this.textContainer.appendText(string.length > this.max ? string.slice(0, this.max) : string);
		this.textContainer.cursorEnd();
	}

	/** QueryText (TextEdit.cpp:121–124). */
	queryText() {
		return this.textContainer.text();
	}

	/** SetBufferLength (TextEdit.cpp:104–113). */
	setBufferLength(buflen) {
		const text = this.textContainer.text();
		if (buflen < text.length) {
			this.max = buflen;
			this.setText(text);
		} else {
			this.max = buflen;
		}
	}

	/** SetAlignment (TextEdit.cpp:40–43). */
	setAlignment(align) {
		this.textContainer.setAlignment(align);
	}

	/** TextEdit::SetBackground(ref, type) (TextEdit.cpp:126–129) — remember the
	 * MOS ref; the loader resolves it (gamedata->GetResourceHolder seam). */
	setBackgroundRef(ref, type = TextEditBG.Normal) {
		this.bgMos[type] = ref;
	}

	/** TextEdit::SetBackground(type) (TextEdit.cpp:131–138) — re-apply the stored
	 * MOS for that state: `gamedata->GetResourceHolder<ImageMgr>(bgMos[type])` then
	 * `GetSprite2D()`, with a missing resource a no-op upstream (the `if (mos)`
	 * guard). A sprite argument stays View::SetBackground.
	 * r1648 W10-UIC-2: the old lookup read `this.services`, which no View ever
	 * carries, so the branch always missed; the gamedata seam is the window
	 * manager's `getImageMgr` (WindowManager.cpp:796–799 uses the same one). */
	setBackground(spriteOrType, type = TextEditBG.Normal) {
		if (typeof spriteOrType === "number") {
			const ref = this.bgMos[spriteOrType] ?? null;
			const imageMgr = ref
				? (this.getWindow()?.manager?.services?.getImageMgr?.(ref) ?? null)
				: null;
			const sprite = imageMgr?.getSprite2D?.() ?? null;
			if (!sprite && ref) {
				// rule-12 port addition: upstream is silent here, but a UI background
				// that silently stays blank is exactly what rule 12 exists for.
				Log(
					LogLevel.WARNING,
					"TextEdit",
					"SetBackground: no image for {} background '{}'",
					type,
					ref,
				);
			}
			if (sprite) super.setBackground(sprite);
			return;
		}
		super.setBackground(spriteOrType);
	}

	/** DidFocus / DidUnFocus (TextEdit.h:88–89) forward to the container. */
	didFocus() {
		this.textContainer.didFocus();
	}
	didUnFocus() {
		this.textContainer.didUnFocus();
	}

	/** OnKeyPress (TextEdit.cpp:52–67) — interpose Return, forward the rest. */
	onKeyPress(key, mod = 0) {
		if (key.keycode === GEM_KEY.RETURN) {
			this.performAction(TextEdit.Action.Done);
			return true;
		}
		if (this.textContainer.onKeyPress(key, mod)) {
			this.performAction(TextEdit.Action.Change);
			return true;
		}
		return false;
	}

	/** OnMouseDown (TextEdit.cpp:69–72) — caret placement happens in the container. */
	onMouseDown(me, mod = 0) {
		return this.textContainer.onMouseDown(me, mod);
	}

	/** OnTextInput (TextEdit.cpp:74–88) — admit characters per the Alpha/Numeric
	 * flag pair (ispunct admits ASCII punctuation, isdigit digits; with both flags
	 * set every other character passes the filter unchanged). */
	onTextInput(te) {
		// TextEdit.cpp:76 — size_t underflow: when the text is already longer
		// than max, (max - len) wraps huge and the insert is unlimited.
		const allowed = Math.min((this.max - this.textContainer.text().length) >>> 0, te.text.length);
		const flags = this.flags & (TextEditFlags.Alpha | TextEditFlags.Numeric);
		let i = flags ? 0 : allowed;
		for (; i < allowed; ++i) {
			const chr = te.text[i];
			const alpha = /[A-Za-z]/u.test(chr);
			const punct = /[!-/:-@[-`{-~]/u.test(chr);
			const digit = /[0-9]/u.test(chr);
			if ((alpha || punct) && (this.flags & TextEditFlags.Alpha) === 0) break;
			else if (digit && (this.flags & TextEditFlags.Numeric) === 0) break;
		}
		this.textContainer.insertText(te.text.slice(0, i));
	}

	/** TextChanged (TextEdit.cpp:115–118). */
	textChanged() {
		this.performAction(TextEdit.Action.Change);
	}
}
