// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextArea.cpp core/GUI/TextArea.h
// Purpose: TextArea implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import {
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_RIGHT,
} from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { BitOp, GFFlags } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import { Color, ColorWhite } from "@gemrb-js/formats/core/RGBAColor.js";
import { GUIColors } from "../DisplayMessage.js";
import { getDisplayMessage, hasFeature, setTimer } from "../Interface.js";
import { Control, ControlAction, ControlType, INVALID_VALUE } from "./Control.js";
import { EventMgr, KeyDownMask } from "./EventMgr.js";
import { ScrollView } from "./ScrollView.js";
import { GemMarkupParser } from "./TextSystem/GemMarkup.js";
import {
	ContentContainer,
	FEW_LINES,
	TextContainer,
	TextSpan,
} from "./TextSystem/TextContainer.js";
import { AutoresizeFlags, View, ViewFlags } from "./View.js";

/** TextArea flags (TextArea.h:241–243). */
export const TextAreaFlags = Object.freeze({
	AutoScroll: 1, // scroll to the bottom when new text is appended
	ClearHistory: 2, // purge old data as new data is added
	Editable: 4, // text is editable
});

/** TextArea COLOR_TYPE indices (TextArea.h:131–139; the TA_COLOR_* mirrors at
 * GUIDefines.py:63–68 the GUIScript passes to SetColor). */
export const COLOR_TYPE = Object.freeze({
	NORMAL: 0, // standard text color
	INITIALS: 1,
	BACKGROUND: 2,
	OPTIONS: 3,
	HOVER: 4,
	SELECTED: 5,
});

/** COLOR_TYPE index → the `colors` slot key on TextArea. */
const COLOR_KEY = {
	[COLOR_TYPE.NORMAL]: "normal",
	[COLOR_TYPE.INITIALS]: "initials",
	[COLOR_TYPE.BACKGROUND]: "background",
	[COLOR_TYPE.OPTIONS]: "options",
	[COLOR_TYPE.HOVER]: "hover",
	[COLOR_TYPE.SELECTED]: "selected",
};

/** TextArea::SpanSelector (TextArea.cpp:18–216) — a vertical stack of selectable
 * option spans (dialog replies / listbox rows). Each option is a TextContainer;
 * hover and selection recolor the span, and selecting reports the option's value
 * back to the TextArea (UpdateStateWithSelection → the bound dictionary variable). */
/** OptSpan (TextArea.h:74–87) — an option's TextContainer: preset colors, never
 * editable, and a mouse-leave forwards to the selector as MouseOver. */
class OptSpan extends TextContainer {
	constructor(frame, font, fg, bg) {
		super(frame, font);
		this.setColors(fg, bg); // :75–78
	}
	onMouseLeave(event) {
		// forward OnMouseLeave to superview (TextArea.h:81–85)
		this.superView?.mouseOver?.(event);
	}
	editable() {
		return false; // :87
	}
}

export class SpanSelector extends ContentContainer {
	constructor(ta, opts, numbered, margin) {
		super(new Region(0, 0, ta.frame.w, 0));
		// TextArea.cpp:21 — the selector must not stretch with the textarea's width
		// resize; its own SizeChanged relayouts the option rows.
		this.setFlags(AutoresizeFlags.RESIZE_WIDTH, BitOp.NAND);
		this.ta = ta;
		this.size = opts.length;
		this.margin = margin;
		// TextArea.cpp:28–29 — the numerical prefix column width so option text
		// columns stay aligned: a right-aligned TextSpan of "N. - " sized to
		// numFrame, then the option itself in a flex frame (w=-1: the remainder).
		const prefix = (number) => ta.style?.optionPrefix?.(number) ?? `${number}. - `;
		const numWidth = (ta.font?.stringSizeWidth?.(prefix(opts.length), 0) ?? 0) + 3;
		const numFrame = new Size(numWidth, ta.font?.LineHeight ?? 0);
		const flexFrame = new Size(-1, 0);
		this.numWidth = numWidth;
		// TextArea.cpp:65–72 — the context id is the EventMgr key-monitor id,
		// registered only for numbered (dialog) selectors; list selectors use -1.
		this.id = -1;
		this.selected = -1;
		this.hoverSpan = null;
		this.selectedSpan = null;
		this.spans = []; // the option OptSpans, in option order
		const origin = new Point(margin.left, margin.top);
		const r = new Region(origin.x, origin.y, this.frame.w, 0);
		r.w = Math.max(r.w - margin.left - margin.right, 0);
		r.h = Math.max(r.h - margin.top - margin.bottom, 0);
		const optionColors = { fg: ta.colors.options, bg: ta.colors.background };
		const selectedCol = { fg: ta.colors.selected, bg: ta.colors.background };
		for (let i = 0; i < opts.length; i++) {
			const selOption = new OptSpan(r, ta.font, optionColors.fg, optionColors.bg);
			selOption.wholeLines = () => ta.showsWholeLines(ta.frame.h); // the box scrolls, not its options
			// TextArea.cpp:39 — option spans stretch horizontally with the selector.
			selOption.setAutoResizeFlags(AutoresizeFlags.ResizeHorizontal, BitOp.SET);
			if (numbered) {
				// PALETTE_SELECTED takes the PC color later from the dialog handler,
				// not here (:42–43).
				const ts = new TextSpan(prefix(i + 1), null, selectedCol, numFrame);
				ts.alignment = IE_FONT_ALIGN_RIGHT; // :46
				selOption.appendContent(ts);
			}
			selOption.appendContent(new TextSpan(opts[i], null, null, flexFrame)); // :50
			this.addSubviewInFrontOfView(selOption);
			this.spans.push(selOption);
			// EventMgr::TouchInputEnabled is a CLASS STATIC upstream (EventMgr.cpp:49), not a
			// property of a window's event manager; reading `ta.events` — assigned by nothing —
			// made the touch spacing unreachable (r2208, R20-TXT-01).
			if (EventMgr.TouchInputEnabled) {
				// keeping the options spaced out (for touch screens) (:53–56)
				r.y += ta.lineHeight();
			}
			r.y += selOption.frame.h; // Dimensions().h (:57)
		}
		// SetFrameSize(r.w, r.y) — r.y is where the NEXT option would have been (:59)
		this.setFrameSize(new Size(r.w, r.y));
		if (numbered) {
			const events = ta.window?.manager?.events ?? ta.events ?? null;
			this.events = events;
			if (events) {
				this.id = events.registerEventMonitor((event) => {
					// TextArea.cpp:102–115 reads the character code, not the physical key.
					return this.onKeyPress(String.fromCharCode(event.character ?? 0));
				}, KeyDownMask);
			} else {
				Log(
					LogLevel.ERROR,
					"TextArea",
					"SpanSelector: no EventMgr attached; digit keys cannot select dialog options",
				);
			}
		}
		// assert((Flags() & RESIZE_WIDTH) == 0) (:64) — mirrored as a logged guard
		if (this.autoResizeFlags & AutoresizeFlags.RESIZE_WIDTH) {
			Log(LogLevel.ERROR, "TextArea", "SpanSelector still has RESIZE_WIDTH (:TextArea.cpp:64)");
		}
	}

	/**
	 * CanLockFocus (TextArea.h:127) — **`false`**: the option rows are a click target, never the
	 * keyboard focus holder. Inheriting `ContentContainer`'s answer let a click on the dialog
	 * option margin move the focus to the selector, and the following typed character went nowhere:
	 * a TextInput is dispatched to `keyView` and the selector has no text target (KEY30-2, r2122).
	 */
	canLockFocus() {
		return false;
	}

	/** SpanSelector::SizeChanged (TextArea.cpp:78–100) — after a resize, re-lay the
	 * option rows inside the margins and grow the selector to cover them. The
	 * rows stack from the margin origin (`SetFrame(r)` with h=0 lets each OptSpan
	 * re-wrap to its content), exactly like the ctor (:26–57). */
	sizeChanged(_oldSize) {
		const { margin } = this;
		const r = new Region(margin.left, margin.top, this.frame.w, 0);
		r.w = Math.max(r.w - margin.left - margin.right, 0);
		r.h = Math.max(r.h - margin.top - margin.bottom, 0);
		// upstream iterates subViews.rbegin — with AddSubviewInFrontOfView that is
		// option order, which `spans` already preserves
		// rows may not exist yet: ContentContainer's ctor runs SizeChanged first
		for (const span of this.spans ?? []) {
			span.setFrame(r);
			// EventMgr::TouchInputEnabled, the class static (EventMgr.cpp:49, :88–91).
			if (EventMgr.TouchInputEnabled) r.y += this.ta.lineHeight();
			r.y += span.frame.h;
		}
		this.frame.h = Math.max(this.frame.h, r.y + margin.bottom);
	}

	numOpts() {
		return this.size;
	}

	/** OptionContext (TextArea.h:58–76) — selector identity + selected index. */
	context() {
		return { id: this.id, selected: this.selected };
	}

	/** TextAtIndex (TextArea.cpp:168–177) — upstream walks `subViews.rbegin()`, and the
	 * options go in with AddSubviewInFrontOfView (:50), so subViews is back-to-front and
	 * `spans` (option order) is the same list read the other way. Out of range is NULL. */
	textAtIndex(idx) {
		return idx >= 0 && idx < this.spans.length ? this.spans[idx] : null;
	}

	/** SetOptionTint (TextArea.cpp:154–160) */
	setOptionTint(idx, tint) {
		this.textAtIndex(idx)?.setTint(tint);
	}
	/** MakeSelection (TextArea.cpp:131–152). */
	makeSelection(idx) {
		const span = this.textAtIndex(idx);
		if (span === this.selectedSpan) return;
		if (this.selectedSpan && this.selectedSpan !== span) {
			this.selectedSpan.setColors(this.ta.colors.options, this.ta.colors.background);
		}
		this.selectedSpan = span;
		if (span) span.setColors(this.ta.colors.selected, this.ta.colors.background);
		this.selected = idx;
		this.ta.updateStateWithSelection(idx);
	}

	/** ClearHover (TextArea.cpp:118–129). */
	clearHover() {
		if (!this.hoverSpan) return;
		const color =
			this.hoverSpan === this.selectedSpan ? this.ta.colors.selected : this.ta.colors.options;
		this.hoverSpan.setColors(color, this.ta.colors.background);
		this.hoverSpan = null;
	}

	/** OnMouseOver (TextArea.cpp:179–193) — host projects the hovered span. */
	hover(span) {
		this.clearHover();
		if (span) {
			this.hoverSpan = span;
			span.setColors(this.ta.colors.hover, this.ta.colors.background);
		}
	}

	/** OnKeyPress (TextArea.cpp:107–116): digits 1–9 select the matching option. */
	onKeyPress(chr) {
		if (chr < "1" || chr > "9") return false;
		this.makeSelection(Number(chr) - 1);
		return true;
	}

	/** TextAtPoint (TextArea.cpp:162–166) — the span under a selector-local point. */
	textAtPoint(p) {
		return this.subviewAt(p, true, false);
	}

	/** OnMouseOver (TextArea.cpp:179–193) — hover recolors the span under the
	 * pointer; the selector-local point arrives already converted by the window. */
	onMouseOver(point) {
		const span = this.textAtPoint(point);
		if (this.hoverSpan || span) this.markDirty();
		this.clearHover();
		if (span) {
			this.hoverSpan = span;
			span.setColors(this.ta.colors.hover, this.ta.colors.background);
		}
		return true;
	}

	/** OnMouseUp (TextArea.cpp:195–210) — release over a span selects it. Upstream derives the
	 * index by walking `subViews.rbegin()` until it meets the span (:201–205), which is the
	 * same number as `spans.indexOf(span)`; a miss would run off the end upstream, so the port
	 * simply skips the selection. This is why the row reads SHALLOW: 16 upstream lines, 4 here. */
	onMouseUp(point) {
		const span = this.textAtPoint(point);
		if (span) this.makeSelection(this.spans.indexOf(span));
		return true;
	}

	/** OnMouseLeave (TextArea.cpp:212–216). */
	onMouseLeave() {
		this.clearHover();
		return super.onMouseLeave?.() ?? false;
	}
}

/** TextArea (TextArea.cpp) — a multi-line text Control with an optional scrollbar. */
export class TextArea extends Control {
	/** IsOpaque (TextArea.h:147) — a text area is *always* transparent for the
	 * dirty-region culling and HitTest laws, whatever its background color says. */
	isOpaque() {
		return false;
	}

	constructor(frame, font = null, capsFont = null, scrollbarTemplate = null) {
		super(frame);
		this.ControlType = ControlType.TEXTAREA;
		this.font = font;
		this.capsFont = capsFont ?? font; // TextArea.cpp:228–230
		// TextArea.cpp:225–227 — `colors[COLOR_OPTIONS/HOVER/SELECTED] = displaymsg->GetColor(
		// GUIColors::TA_LB_*)`, so the list-box palette is per game. The port hardcoded the
		// bg2ee values and said "the host may override", which nothing did — BG1's
		// `TA_LB_SELECTED` is 0xff6000ff against bg2ee's 0x376400ff, so a BG1 reply list used
		// the wrong selection colour (TXT-03, r2106). The vendored values stay only as the
		// pre-boot default a harness without a DisplayMessage sees.
		// TextArea.h:213 `colors[COLOR_TYPE_COUNT] = { ColorWhite }` — COLOR_NORMAL
		// starts white. INITIALS and BACKGROUND are zero Colors. Shaded fonts
		// pass both colors to the renderer (Font.cpp:151–161).
		const displaymsg = getDisplayMessage();
		const listColor = (name, fallback) => displaymsg?.getColor?.(GUIColors[name]) ?? fallback;
		this.colors = {
			normal: new Color(0xffffffff),
			initials: new Color(0),
			options: listColor("TA_LB_OPTIONS", new Color(0xd7d7d7ff)),
			hover: listColor("TA_LB_HOVER", new Color(0xffb400ff)),
			selected: listColor("TA_LB_SELECTED", new Color(0x376400ff)),
			background: new Color(0),
		};
		/** Port addition (owner directive 2026-12-23): how one area restyles its text without changing
		 * what is said — `{ markup(text), color(color, attr), optionPrefix(n) }`, each optional. The
		 * message window sets it; every other area keeps upstream's look.
		 * @type {{ markup?: (text: string) => string, color?: (color: Color, attr: number) => Color,
		 *   optionPrefix?: (number: number) => string,
		 *   middle?: { font: object, margin: number } } | null} */
		this.style = null;
		/**
		 * Whether a plain text starts with a large painted letter of the capitals font. Port deviation (owner request, rule 25;
		 * PLAINSTART-1): in no game. The font stays, for the signs in a record.
		 */
		this.capital = false;
		/** Port addition (WHOLELINES-1): whether a line that is not wholly in the box stays away. */
		this.wholeLines = false;
		this.values = [];
		this.selectOptions = null;
		// TextArea.h:202 — previous (id, idx) so handlers fire only on change.
		this.optionContext = { id: -1, idx: -1 };
		// TextArea.h:197 — the dialog node is the last text content present when
		// options are installed (:686); null means "no dialog" (:643).
		this.dialogBeginNode = null;
		// TextArea.cpp:214–220 — the markup parser carries the text attributes.
		this.parser = new GemMarkupParser();
		this.resetMarkupAttributes();
		// TextArea.h:219 historyTimer; the ctor's ClearHistoryTimer (:242) leaves
		// it null until AppendText arms the deferred trim (:459).
		this.historyTimer = null;
		this.scrollbar = null;
		this.selectable = false;
		// TextArea.cpp:253–273 — speaker portrait (PST dialogue scrolls).
		this.speakerPic = null;
		// TextArea.h:198 — dialog scroll target (-1 = derive from the dialog node).
		this.dialogScrollTarget = -1;
		// TextArea.cpp:222–243 installs its scroll view inside the control.
		this.scrollview = new ScrollView(new Region(new Point(), this.frame.size), scrollbarTemplate);
		this.scrollview.setScrollIncrement(this.font?.LineHeight ?? 1);
		this.scrollview.setAutoResizeFlags(AutoresizeFlags.ResizeAll, BitOp.SET);
		super.addSubviewInFrontOfView(this.scrollview); // TextArea.cpp:235 — the base attach, not the override
		this.margins = { top: 0, right: 0, bottom: 0, left: 0 };
		// TextArea.cpp:235–239 — the ctor body is ClearSelectOptions + ClearText.
		this.clearText();
		// TextArea.cpp:243 — the selection mirrors into the GUI dictionary.
		this.bindDictVariable("Selected", INVALID_VALUE);
	}

	get text() {
		return this.textContainer.text();
	}

	/** QueryText (TextArea.cpp:631–645) — with options installed the answer is the
	 * selected span's text (console history recall); no selection logs and yields "". */
	queryText() {
		if (this.selectOptions) {
			if (this.selectOptions.selectedSpan) return this.selectOptions.selectedSpan.text();
			Log(LogLevel.ERROR, "TextArea", "QueryText: No selection found!"); // TextArea.cpp:637
			return "";
		}
		return this.text;
	}

	/** SetText (TextArea.cpp:390–397) — clear, append, and park the caret at the
	 * end when editable. GUIScript.cpp:1343–1346 clears on SetText(None). */
	setText(text) {
		if (this.style?.middle && this.setTextInMiddle(String(text ?? ""))) return;
		this.clearText();
		this.appendText(String(text ?? ""));
		if (this.isEditable()) this.textContainer.cursorEnd();
	}

	/**
	 * Port addition (QUITBOX-1): the text in the middle of the area, in the larger font of `style.middle` if it fits and
	 * else in the area's own.
	 * @returns {boolean} false for a text with markup or too long for both, which is then set as ever
	 */
	setTextInMiddle(text) {
		if (!text.trim() || text.includes("[")) return false;
		const { font: larger, margin } = this.style.middle;
		for (const font of [larger, this.font]) {
			this.clearText();
			this.textContainer.setFont(font);
			this.textContainer.setAlignment(IE_FONT_ALIGN_CENTER);
			this.textContainer.setMargin(0, margin, 0, margin);
			// The layout gives a line the whole width only when another or a line break follows.
			this.textContainer.appendText(`${text.trim()}\n`);
			this.updateScrollview();
			const free = this.frame.h - this.contentHeight();
			if (free < 0) continue;
			this.textContainer.setMargin(Math.trunc(free / 2), margin, 0, margin);
			this.updateScrollview();
			this.markDirty();
			return true;
		}
		return false;
	}

	/** Editable flag (TextAreaFlags.Editable, set through SetFlags by GUIScript). */
	isEditable() {
		return (this.flags & TextAreaFlags.Editable) !== 0;
	}

	/** ClearText (TextArea.cpp:742–765) — drop the text container, reset the
	 * markup parser, rebuild the container and re-wire margins, colors, callback
	 * and event proxies, then scroll home. */
	clearText() {
		this.dialogScrollTarget = -1;
		this.textContainer?.removeFromSuperview();
		this.parser.reset(); // reset in case any tags were left open from before
		this.textContainer = new TextContainer(new Region(new Point(), this.frame.size), this.font);
		this.textContainer.setColors(this.colors.normal, this.colors.background);
		this.textContainer.setMargin(this.margins);
		this.textContainer.callback = () => this.textChanged();
		this.textContainer.wholeLines = (height) => this.showsWholeLines(height);
		if (this.isEditable()) {
			this.textContainer.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
			this.setEventProxy(this.textContainer);
		} else {
			this.textContainer.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
			this.textContainer.setEventProxy(this.scrollview);
			this.setEventProxy(this.scrollview);
		}
		this.scrollview.addSubviewInFrontOfView(this.textContainer);
		this.updateScrollview(); // :763
		this.scrollview.scrollTo(new Point());
	}

	/** TextChanged (TextArea.cpp:737–740) — a text edit fires Action::Change. */
	textChanged() {
		this.performAction(ControlAction.ValueChange);
	}

	/** Port addition (WHOLELINES-1): does a part of this height show no line that its edge cuts? */
	showsWholeLines(height) {
		return this.wholeLines && height >= FEW_LINES * (this.font?.LineHeight ?? 1);
	}

	/** GetMargins / SetMargins (TextArea.cpp:280–290). */
	getMargins() {
		return { ...this.margins };
	}

	setMargins(m) {
		this.margins = { ...m };
		this.textContainer?.setMargin(this.margins);
	}

	/** MarkDialogStart (TextArea.cpp:612–615) / ClearDialogStart (TextArea.h:183) —
	 * the dialog scroll target is the text container's height. */
	markDialogStart() {
		this.dialogScrollTarget = this.textContainer ? this.textContainer.frame.h : 0;
	}

	clearDialogStart() {
		this.dialogScrollTarget = -1;
	}

	/** SetFont (TextArea.cpp:416–425) — which != 0 swaps the cap font. Existing
	 * text keeps its font; only the markup parser follows the new one. */
	setFont(newFont, which = 0) {
		if (which) this.capsFont = newFont;
		else this.font = newFont;
		this.resetMarkupAttributes();
	}

	/** The parser shares both font/colour pairs (TextArea.cpp:403,424). */
	resetMarkupAttributes() {
		this.parser.resetAttributes(
			this.colors.normal,
			this.colors.initials,
			this.font,
			this.capsFont,
			this.colors.background,
		);
	}

	/** UpdateScrollview (TextArea.cpp:319–366) — the dialog scroll law. With
	 * AutoScroll and a dialog node, the options sit below the text, the node is
	 * scrolled to the top less a blank line, and on games with
	 * GFFlags::DIALOGUE_SCROLLS (`dialogueScrolls` seam — PST-only; BG2 leaves
	 * it false) the remembered `dialogScrollTarget` animates instead of the
	 * blank-height grow. Otherwise: plain update, then re-seat the options. */
	updateScrollview() {
		let textFrame = null;
		if (this.flags & TextAreaFlags.AutoScroll && this.dialogBeginNode) {
			if (!this.textContainer || !this.selectOptions) {
				// upstream asserts both (:321); log the refusal (rule 12)
				Log(
					LogLevel.ERROR,
					"TextArea",
					"UpdateScrollview without a text container or options (:TextArea.cpp:321)",
				);
				return;
			}
			textFrame = this.updateTextFrame();
			textFrame.y = textFrame.h;
			textFrame.h = this.selectOptions.frame.h;
			this.selectOptions.setFrame(textFrame);

			const nodeBounds = this.textContainer.boundingBoxForContent(this.dialogBeginNode);
			// Port deviation (rule 25; TALKTOP-1): the restyled log starts at the speaker's line. A blank
			// line above it is lower than a line of its text, so the tails of the last message showed.
			const above = this.style ? 0 : this.lineHeight();
			let optH = this.optionsHeight();
			let anim = 0;
			let y = 0;
			if (this.dialogueScrolls) {
				anim = 500;
				y = this.dialogScrollTarget >= 0 ? this.dialogScrollTarget : nodeBounds.y - above;
			} else {
				const blankH = this.frame.h - above - nodeBounds.h - optH;
				if (blankH > 0) {
					// the option stack absorbs the blank space (:339–344)
					optH += blankH;
					this.selectOptions.setFrameSize(new Size(this.selectOptions.frame.w, optH));
				}
				// now scroll dialogBeginNode to the top less a blank line (:349–350)
				y = nodeBounds.y - above;
			}
			this.scrollview.update();
			this.scrollview.scrollTo(new Point(0, -y), anim);
		} else if (!this.dialogueScrolls) {
			this.scrollview.update();
		}

		textFrame = this.updateTextFrame();
		if (this.selectOptions) {
			textFrame.y = textFrame.h;
			textFrame.h = this.selectOptions.frame.h;
			this.selectOptions.setFrame(textFrame);
		}
	}

	/** UpdateTextFrame (TextArea.cpp:296–317) — the container gets the scroll
	 * view's content width and h=0 (auto grow); a speaker picture shrinks it. */
	updateTextFrame() {
		// TextArea.cpp:298–313 — the content region is read at ENTRY and `Update()` runs ONCE,
		// after the container's new frame is in place. r1705: the port also updated the
		// scrollview before `setFrame`, which re-derived the scroll deltas from the OLD
		// container height and then again from the new one.
		const cr = this.scrollview.contentRegion();
		// TextArea.cpp:300–310 — a speaker picture shrinks and shifts the
		// container to make room for the image.
		let w = cr.w + cr.x;
		let x = 0;
		if (this.speakerPic) {
			x = this.speakerPic.Frame.w + 5;
			w -= x;
		}
		this.textContainer.setFrame(
			// :302 — r.h = 0: the container auto-grows with its content, which is
			// what makes AutoScroll's ContentHeight - frame.h overflow real.
			new Region(x, this.textContainer.frame.y, w, 0),
		);
		this.scrollview.update();
		// :306–309 — return a COPY of the container frame (upstream Region is by
		// value; UpdateScrollview mutates it to seat the options below the text).
		if (this.textContainer) {
			return new Region(
				this.textContainer.frame.x,
				this.textContainer.frame.y,
				this.textContainer.frame.w,
				this.textContainer.frame.h,
			);
		}
		return new Region(0, 0, cr.w + cr.x, 0);
	}

	/**
	 * `core->HasFeature(GFFlags::DIALOGUE_SCROLLS)` — upstream asks it at every use
	 * (TextArea.cpp:262, :334, :356, :655), so the port asks the canonical feature set rather
	 * than keeping a field. The field this replaced was never written by the game setup, so
	 * PST and PST:EE took BG2's arm at all four sites: a speaker portrait was installed and the
	 * text container shifted right by its width, and `UpdateScrollview` scrolled without the
	 * 500 ms animation instead of to `dialogScrollTarget`/`dialogBeginNode` (GS-1, r2116).
	 * @returns {boolean} true on a game whose profile sets `DialogueScrolls = 1` (pst/pstee)
	 */
	get dialogueScrolls() {
		return hasFeature(GFFlags.DIALOGUE_SCROLLS);
	}

	/** SetSpeakerPicture (TextArea.cpp:260–273) — PST's DIALOGUE_SCROLLS gate
	 * returns early; wired to the `dialogueScrolls` seam. */
	setSpeakerPicture(pic) {
		if (this.dialogueScrolls) return; // TextArea.cpp:262–266
		this.speakerPic = pic;
		this.updateTextFrame();
		this.markDirty();
	}

	/** TextArea::DrawSelf (TextArea.cpp:253–258) — the speaker portrait blit. */
	drawSelf(video, drawFrame, clip) {
		if (this.speakerPic) {
			video.blitSprite(this.speakerPic, drawFrame.origin);
		}
	}

	/** LineHeight (TextArea.cpp:528–531). */
	lineHeight() {
		return this.font?.LineHeight ?? 1;
	}

	/** TextHeight (TextArea.cpp:617–620) — `Dimensions().h` is frame.h. */
	textHeight() {
		return this.textContainer ? this.textContainer.frame.h : 0;
	}

	/** OptionsHeight (TextArea.cpp:621–624). */
	optionsHeight() {
		return this.selectOptions ? this.selectOptions.frame.h : 0;
	}

	/** ContentHeight (TextArea.cpp:626–629) — text + options. */
	contentHeight() {
		return this.textHeight() + this.optionsHeight();
	}

	/** TrimHistory (TextArea.cpp:435–452) — drop the top exclusion band. Dialog
	 * history is never trimmed (dialogBeginNode), so the whole conversation stays
	 * addressable while options are installed. :451 clears the pending timer. */
	trimHistory(lines) {
		if (this.dialogBeginNode) return;
		const height = this.lineHeight() * lines;
		this.scrollview.scrollDelta(new Point(0, height));
		// DeleteContentsInRect (TextContainer.cpp:626–649): every content whose
		// layout region intersects the top band is dropped, then everything
		// relayouts — the container shrinks back through RESIZE_* flags.
		this.textContainer.deleteContentsInRect(new Region(0, 0, this.frame.w, height));
		this.scrollview.update(); // TextArea.cpp:449 — no UpdateTextFrame here
		this.clearHistoryTimer(); // :451
	}

	/** ClearHistoryTimer (TextArea.cpp:427–433). */
	clearHistoryTimer() {
		if (this.historyTimer) {
			this.historyTimer.invalidate();
			this.historyTimer = null;
		}
	}

	/** AppendText (TextArea.cpp:454–518). Markup (`[color]`/`[cap]`/`[p]`) is
	 * parsed into colored spans; plain text appends as one run. The 100-line
	 * history trim is deferred through the canonical Interface::SetTimer at 500ms
	 * (:457–470) — it fires on the main-loop timer sweep. */
	appendText(line) {
		const text = this.style?.markup?.(line) ?? line;
		if (this.flags & TextAreaFlags.ClearHistory) {
			this.clearHistoryTimer(); // :456
			const heightLimit = this.lineHeight() * 100; // 100 lines of content
			const currHeight = this.contentHeight();
			if (currHeight > heightLimit) {
				const lines = Math.floor((currHeight - heightLimit) / this.lineHeight());
				// :463–467 — `core->SetTimer(TrimHistory, 500)` takes Interface.h:746's
				// `repeats = -1`, i.e. **every 500 ms until TrimHistory itself clears it** — the
				// repeat is the mechanism that survives a dialogue: TrimHistory returns at once
				// while `dialogBeginNode` is set (:431–437) *before* ClearHistoryTimer, so a
				// one-shot fired inside a conversation is spent and never trims (round-50 MW50-1).
				this.historyTimer = setTimer(() => this.trimHistory(lines), 500);
			}
		}
		if (text.length) {
			if (text.includes("[")) {
				// TextArea.cpp:472–475 — the markup branch
				this.parser.parseMarkupStringIntoContainer(text, this.textContainer);
			} else if (this.capsFont && this.capsFont !== this.font && this.capital) {
				// TextArea.cpp:478–510 — the first non-space glyph becomes a cap
				// span with the glyph's own dimensions. Tall initials reserve
				// three extra pixels so wrapped text clears the glyph.
				// Port deviation (rule 25; CAPLINE-1): upstream calls every glyph above the line height
				// tall. An outline font's G can be one pixel over it, and then the first letters of
				// the next lines were laid out beside it. Up to half a line over counts as a normal one.
				const textpos = text.search(/[^\n\t\r ]/u);
				if (textpos !== -1) {
					this.textContainer.appendText(text.slice(0, textpos));
					const glyph = this.capsFont.getGlyph(text.charCodeAt(textpos));
					const line = this.lineHeight();
					const tall = glyph.size.h > line * 1.5;
					this.textContainer.appendTextStyled(
						text.slice(textpos, textpos + 1),
						this.capsFont,
						{ fg: this.colors.initials, bg: this.colors.background },
						new Size(
							glyph.size.w + (tall ? 3 : 0),
							tall ? glyph.size.h : Math.min(glyph.size.h, line),
						),
					);
					this.textContainer.appendText(text.slice(textpos + 1));
				} else {
					this.textContainer.appendText(text);
				}
			} else {
				this.textContainer.appendText(text);
			}
		}
		this.updateScrollview(); // :509 — dialog scroll before the autoscroll
		if (this.flags & TextAreaFlags.AutoScroll && !this.selectOptions) {
			// scroll to the bottom (TextArea.cpp:515–519)
			const bottom = this.contentHeight() - this.frame.h;
			// Port deviation (rule 25; LOGSLIDE-1): the restyled message log shows a new line at once.
			// Upstream slides it in, so in a fight its lines are cut in half most of the time.
			if (bottom > 0) this.scrollToY(-bottom, this.style ? 0 : 500);
		}
		this.markDirty();
	}

	setFrame(frame) {
		// View::SetFrame (View.cpp:604–631) = origin + ResizeSubviews + SizeChanged, and
		// TextArea's SizeChanged override is what re-derives the content width — see
		// `sizeChanged` below (TXT-01, r2106).
		super.setFrame(frame);
	}

	/** SizeChanged (TextArea.h:222 — `void SizeChanged(const Size&) override
	 * { UpdateScrollview(); }`). `UpdateScrollview` → `UpdateTextFrame` (:288–309,
	 * `r.w = cr.w + cr.x`) is the only thing that gives the TextContainer its width, so a
	 * resized area re-wraps its text and a dialog re-seats its options only through this
	 * hook. Without it a resized area kept wrapping at the old width, and `SetScrollbar`
	 * (`:669` `SetFrame(combined)` → SizeChanged) was one such resize (TXT-01, r2106). */
	sizeChanged(_oldSize) {
		// `super(frame)` in the constructor fires the hook before the ScrollView exists
		if (!this.scrollview) return;
		this.updateScrollview();
	}

	/** SetColor (TextArea.cpp:407–413) — recolor one palette slot, then refresh
	 * the markup parser's base attributes and the text container's colors.
	 * `attr` is a COLOR_TYPE index (the GUIScript's TA_COLOR_* value). The C++
	 * asserts the index; the port logs and refuses instead (rule 12). */
	setColor(color, attr) {
		const key = COLOR_KEY[attr];
		if (!key) {
			Log(
				LogLevel.WARNING,
				"TextArea",
				"SetColor bad COLOR_TYPE %d (TextArea.cpp:401 asserts); colors untouched",
				attr,
			);
			return;
		}
		// TextArea.cpp:407–412 — the pointer overload substitutes
		// colors[COLOR_NORMAL] when null is passed.
		const chosen = color ?? this.colors.normal;
		this.colors[key] = this.style?.color?.(chosen, attr) ?? chosen;
		// TextArea.cpp:403 ResetAttributes(ftext, {normal,bg}, finit, {initials,bg});
		this.resetMarkupAttributes();
		// TextArea.cpp:404 textContainer->SetColors(normal, background)
		this.textContainer.setColors(this.colors.normal, this.colors.background);
	}

	/** LineCount (TextArea.cpp:287–294) — content height rounded up to line height. */
	lineCount() {
		const rowHeight = this.lineHeight();
		if (rowHeight > 0) return Math.ceil(this.contentHeight() / rowHeight);
		return 0;
	}

	/** SetSelectOptions (TextArea.cpp:688–728) — install selectable dialog/listbox
	 * options. The margin follows the content: below dialog text it is the dialog
	 * margin, an empty area (console/listbox) uses the list margin and keeps the
	 * current value as the initial selection. `opts` are {value, text} pairs;
	 * `numbered` prefixes "N. - ". */
	setSelectOptions(opts, numbered = false) {
		this.clearSelectOptions(); // deletes previous options
		// TextArea.cpp:698–700 — the last node before appending is the dialog end.
		// :694–697 — the LAST text content before anything is appended is the
		// dialog node; the scroll law tracks that content, not a boolean.
		this.dialogBeginNode = this.textContainer.contents.length
			? this.textContainer.contents[this.textContainer.contents.length - 1]
			: null;

		this.values = opts.map((o) => o.value);

		// TextArea.cpp:704–714
		let margin;
		let selectIdx = -1;
		if (this.dialogBeginNode) {
			margin = this.speakerPic
				? { top: 10, right: 20, bottom: 10, left: 20 }
				: { top: this.lineHeight(), right: 40, bottom: 10, left: 40 };
		} else if (this.lineCount() > 0) {
			margin = { top: 0, right: 3, bottom: 0, left: 3 };
			selectIdx = this.getValue();
		} else {
			margin = { ...this.margins };
		}

		this.selectOptions = new SpanSelector(
			this,
			opts.map((o) => o.text),
			numbered,
			margin,
		);
		// TextArea.cpp:718–724
		opts.forEach(({ tint }, i) => {
			if (tint && !ColorWhite.equals(tint)) this.selectOptions.setOptionTint(i, tint);
		});
		this.scrollview.addSubviewInFrontOfView(this.selectOptions);
		this.selectOptions.makeSelection(selectIdx);
		// :727 — UpdateScrollview seats the options below the dialog text (:325–328)
		this.updateScrollview();
		this.markDirty();
	}

	/** ClearSelectOptions (TextArea.cpp:647–658) — drop the option stack, its
	 * values and the selection context. */
	clearSelectOptions() {
		this.values = [];
		// TextArea.cpp:647–658 — the selector's EventMgr monitor is unregistered
		// before the view goes away (UnRegisterEventMonitor, EventMgr.cpp).
		if (this.selectOptions?.id >= 0) {
			this.selectOptions.events?.unRegisterEventMonitor(this.selectOptions.id);
		}
		this.selectOptions?.removeFromSuperview();
		this.selectOptions = null;
		this.dialogBeginNode = null;
		this.optionContext = { id: -1, idx: -1 };
		// TextArea.cpp:656 — UpdateScrollview only when DIALOGUE_SCROLLS is off
		if (!this.dialogueScrolls) this.updateScrollview();
	}

	/** SelectAvailableOption (TextArea.cpp:730–735) — -1 clears the selection. */
	selectAvailableOption(idx) {
		this.selectOptions?.makeSelection(idx);
	}

	/** UpdateState (TextArea.cpp:549–578) — a bound variable or a selection reports
	 * a value: recolor+select its option and fire the Select action. The previous
	 * (id, idx) is remembered first because handlers may reenter here. */
	updateState(opt) {
		if (!this.selectOptions) {
			// no selectable options present — set state to safe and return
			this.clearSelectOptions();
			return;
		}

		const optIdx = this.values.indexOf(opt);
		if (optIdx === -1) {
			this.setValue(INVALID_VALUE);
			this.selectOptions.makeSelection(-1);
			return;
		}

		// only run the handlers if the context has changed or the selection is
		// different; handlers can trigger reentrancy back here (TextArea.cpp:566–575)
		const ctx = this.selectOptions.context();
		if (
			this.optionContext.id !== ctx.id ||
			this.optionContext.idx !== ctx.selected ||
			optIdx !== this.selectOptions.selected
		) {
			this.optionContext = { id: ctx.id, idx: ctx.selected };

			this.selectOptions.makeSelection(optIdx);

			this.setValue(this.values[optIdx]);
			// Action::Select = ACTION_CUSTOM(0) (TextArea.h:236)
			this.performAction(ControlAction.CustomAction);
		}
	}

	/** UpdateStateWithSelection (TextArea.cpp:580–588) — span index → value. */
	updateStateWithSelection(idx) {
		if (!this.selectOptions) {
			Log(
				LogLevel.ERROR,
				"TextArea",
				"UpdateStateWithSelection without a selector (TextArea.cpp:583 assert)",
			);
			return;
		}
		if (idx >= 0 && idx < this.selectOptions.numOpts()) {
			this.updateState(this.values[idx]);
		} else {
			this.updateState(INVALID_VALUE);
		}
	}

	/** SetScrollbar (TextArea.cpp:660–686) expands the text frame and installs the bar.
	 * Upstream dereferences `sb` on its first line (:662 `sb->Frame()`), so a null bar is a caller
	 * bug there; the port refuses it with a log (rule 12) instead of throwing, and models no
	 * detach — upstream neither re-points a previous area's bar nor calls back into it. */
	setScrollbar(sb) {
		if (!sb) {
			Log(
				LogLevel.ERROR,
				"GUI",
				"SetScrollbar(null): upstream requires a scrollbar (TextArea.cpp:662)",
			);
			return;
		}
		this.scrollbar = sb;
		// upstream (TextArea.cpp:660–686) treats the scrollbar frame as window-space
		// (a sibling of the area on the window); an attached bar converts through its
		// superview chain, a detached one is already window-space.
		let barOrigin = new Point(sb.frame.x, sb.frame.y);
		if (sb.superView) barOrigin = sb.convertPointToWindow(new Point());
		const textFrame = this.frame;
		const combined = Region.regionEnclosingRegions(textFrame, new Region(barOrigin, sb.frame.size));
		this.margins.top += textFrame.y - combined.y;
		this.margins.left = Math.max(3, this.margins.left + textFrame.x - combined.x);
		this.margins.right = Math.max(
			3,
			this.margins.right + combined.x + combined.w - textFrame.x - textFrame.w,
		);
		this.margins.bottom += combined.y + combined.h - textFrame.y - textFrame.h;
		this.setFrame(combined);
		this.textContainer.setMargin(this.margins);
		sb.setFrameOrigin(barOrigin.sub(combined.origin));
		// The bar holds no back-reference to this area (ScrollBar.h:32–104 has no such
		// member): the CHU record's link is resolved at import (CHUImporter.cpp:274–288)
		// and the ScrollView parent (`setVScroll`, TextArea.cpp:686) is the live one.
		sb.stepIncrement = this.font?.LineHeight ?? 1;
		this.scrollview.setVScroll(sb); // TextArea.cpp:686 — end of SetScrollbar
	}

	/** ScrollDelta (TextArea.cpp:533–536). */
	scrollDelta(point) {
		this.scrollview.scrollDelta(point);
	}

	/** ScrollTo (TextArea.cpp:538–541). */
	scrollTo(point) {
		this.scrollview.scrollTo(point);
	}

	/** ScrollToY (TextArea.cpp:544–547) — vertical scroll over `duration` ms. */
	scrollToY(y, duration = 0) {
		this.scrollview.scrollTo(new Point(0, y), duration);
	}

	/** DidFocus (TextArea.cpp:590–595) / DidUnFocus (TextArea.cpp:597–602) — editable areas
	 * forward the focus to their text container (caret blink). Both ranges are written with the
	 * file name because the census's cite parser reads a bare `+ 589–594` as no cite at all. */
	didFocus() {
		if (this.isEditable()) this.textContainer?.didFocus();
	}

	didUnFocus() {
		if (this.isEditable()) this.textContainer?.didUnFocus();
	}

	/** AddSubviewInFrontOfView (TextArea.cpp:604–610) — a NULL `back` means the
	 * text area's scroll view, since callers cannot reach it. */
	addSubviewInFrontOfView(front, back = null) {
		super.addSubviewInFrontOfView(front, back ?? this.scrollview);
	}

	flagsChanged(oldFlags) {
		// TextArea::FlagsChanged (TextArea.cpp:368–393) — propagate IgnoreEvents
		// and switch the event proxy with the Editable flag.
		this.scrollview.setFlags(
			ViewFlags.IgnoreEvents,
			this.flags & ViewFlags.IgnoreEvents ? BitOp.OR : BitOp.NAND,
		);
		if (this.isEditable()) {
			this.textContainer?.setFlags(ViewFlags.IgnoreEvents, BitOp.NAND);
			this.textContainer?.setEventProxy(null);
			this.setEventProxy(this.textContainer);
		} else if (oldFlags & TextAreaFlags.Editable) {
			this.textContainer?.setFlags(ViewFlags.IgnoreEvents, BitOp.OR);
			this.textContainer?.setEventProxy(this.scrollview);
			this.setEventProxy(this.scrollview);
		}
	}
}
