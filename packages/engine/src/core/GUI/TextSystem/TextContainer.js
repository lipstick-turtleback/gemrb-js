// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextSystem/TextContainer.cpp core/GUI/TextSystem/TextContainer.h
// Purpose: TextContainer implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

import { Point, Region, Size } from "../../Region.js";
import { ColorWhite } from "../../RGBAColor.js";
import { GEM_KEY } from "../EventMgr.js";
import { AutoresizeFlags, View } from "../View.js";
import {
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_LEFT,
	IE_FONT_ALIGN_MIDDLE,
	IE_FONT_ALIGN_TOP,
	PrintColors,
} from "./Font.js";

/** TextContainer.cpp:81–210,282–286,556–615,644–667. Plain text uses one
 * font and the full line width. Mixed spans and exclusion regions need the markup port.
 */
export class TextContainer extends View {
	constructor(frame, font) {
		super(frame);
		this.font = font;
		this.text = "";
		this.lines = [];
		// Colored runs over `text` (GemMarkup spans): {start, end, color, cap}.
		// color null → the control's text color. Layout stays single-font.
		this.segments = [];
		this.margin = { top: 0, right: 0, bottom: 0, left: 0 };
		// SetColors (TextContainer.cpp) palette; null fg falls back to white.
		this.fgColor = null;
		this.bgColor = null;
		// Editable cursor state (TextContainer.h:238–242).
		this.cursorPos = 0;
		this.printPos = 0;
		this.cursorPoint = new Point();
		this.focused = false;
		this.alignment = IE_FONT_ALIGN_LEFT | IE_FONT_ALIGN_TOP;
		// TextContainer.h callback → TextEdit::TextChanged (TextEdit.cpp:25).
		this.callback = null;
		// Port seam for core->GetCursorSprite() (TextContainer.cpp:714,755): the
		// engine has no cursor layer, so the owning TextEdit hands over the CHU
		// caret BAM frame (CHUImporter.cpp:243–253, TextEdit::SetCursor).
		this.cursorSprite = null;
	}

	/** TextContainer.h:255 — Editable() follows the view's event-taking state. */
	editable() {
		return this.isReceivingEvents();
	}

	/** TextContainer::Text (TextContainer.cpp:682–706) — the flat run model keeps
	 * one string in the `text` field (TextArea's host projection reads it too). */
	getText() {
		return this.text;
	}

	setFont(font) {
		this.font = font;
		this.layoutContents();
	}

	/** SetAlignment (TextContainer.h:…SetAlignment) — TextEdit passes
	 * IE_FONT_ALIGN_MIDDLE|LEFT|SINGLE_LINE (TextEdit.cpp:21). */
	setAlignment(align) {
		this.alignment = align;
		this.markDirty();
	}

	setText(text) {
		this.text = text;
		this.segments = text.length ? [{ start: 0, end: text.length, color: null, cap: false }] : [];
		this.cursorPos = Math.min(this.cursorPos, this.text.length);
		this.layoutContents();
	}

	/** AppendText (TextContainer.cpp:649–668) — append a plain run and relayout. */
	appendText(text) {
		if (!text.length) return;
		const start = this.text.length;
		this.text += text;
		this.segments.push({ start, end: this.text.length, color: null, cap: false });
		this.layoutContents();
	}

	/** AppendContent (TextContainer.cpp:600–647) for a GemMarkup TextSpan:
	 * a colored (and optionally cap-font) run. The seam keeps one font; `cap`
	 * is carried for the initials-font port. `paragraph` mirrors the markup
	 * `[p]` block (GemMarkup.cpp:148–152,172–177 → TextSpan frame.w=-1): the
	 * span takes the remainder of the current line (TextSpan::LayoutInFrameAtPoint,
	 * TextContainer.cpp:38–44) and everything after it starts on a new line. */
	appendSpan(text, color = null, cap = false, paragraph = false) {
		if (!text.length) return;
		const start = this.text.length;
		this.text += text;
		this.segments.push({ start, end: this.text.length, color, cap, paragraph });
		this.layoutContents();
	}

	/** DeleteContentsInRect (TextContainer.cpp:337–360) for the top exclusion
	 * band TextArea::TrimHistory uses: drop every line starting inside it. */
	deleteTopHeight(height) {
		let cut = 0;
		for (const line of this.lines) {
			if (line.y >= height) break;
			cut = line.end;
		}
		if (cut > 0) {
			this.text = this.text.slice(cut);
			this.segments = this.segments
				.filter((s) => s.end > cut)
				.map((s) => ({ ...s, start: Math.max(0, s.start - cut), end: s.end - cut }));
			this.cursorPos = Math.max(0, this.cursorPos - cut);
			this.layoutContents();
		}
		return cut;
	}

	setFrame(frame) {
		const resized = frame.w !== this.frame.w || frame.h !== this.frame.h;
		super.setFrame(frame);
		if (resized) this.layoutContents();
	}

	/** SetMargin (TextContainer.h:200–204) — an object, or the C++ overloads:
	 * (top, right) also sets bottom=top, left=right; (top) mirrors all sides. */
	setMargin(top, right = null, bottom = null, left = null) {
		if (top && typeof top === "object") {
			this.margin = { ...top };
		} else {
			const r = right ?? top;
			this.margin = { top, right: r, bottom: bottom ?? top, left: left ?? r };
		}
		this.layoutContents();
	}

	/** SetColors (TextContainer.cpp) — the foreground/background palette used by
	 * selectable option spans (SpanSelector hover/selection) and plain runs. */
	setColors(fg, bg) {
		this.fgColor = fg ?? null;
		this.bgColor = bg ?? null;
		this.markDirty();
	}

	/** InsertText (TextContainer.cpp:971–990) — splice at the cursor, keep the run
	 * plain (the C++ model rebuilds the trailing span the same way), then report
	 * through the callback (TextEdit::TextChanged). */
	insertText(string) {
		const str = String(string);
		if (!str) return;
		const pos = Math.min(this.cursorPos, this.text.length);
		this.text = this.text.slice(0, pos) + str + this.text.slice(pos);
		this.#rebuildRun();
		this.advanceCursor(str.length);
		this.callback?.(this);
	}

	/** DeleteText (TextContainer.cpp:992–1008) — erase `len` characters before
	 * the cursor, then step back over the gap. */
	deleteText(len) {
		if (len <= 0 || this.cursorPos <= 0) return;
		const start = Math.max(0, this.cursorPos - len);
		this.text = this.text.slice(0, start) + this.text.slice(this.cursorPos);
		this.#rebuildRun();
		this.advanceCursor(-len);
		this.callback?.(this);
	}

	/** CursorHome / CursorEnd (TextContainer.cpp:928–941). */
	cursorHome() {
		this.cursorPos = 0;
		this.markDirty();
	}
	cursorEnd() {
		this.cursorPos = this.text.length;
		this.markDirty();
	}

	/** AdvanceCursor (TextContainer.cpp:943–953) — clamped at both ends. */
	advanceCursor(delta) {
		this.cursorPos += delta;
		if (this.cursorPos < 0) this.cursorHome();
		else if (this.cursorPos >= this.text.length) this.cursorEnd();
		else this.markDirty();
	}

	/** DidFocus / DidUnFocus (TextContainer.cpp:816–826). StartTextInput/
	 * StopTextInput are the video driver's IME switch; the web host owns native
	 * IME, so only the focused flag is tracked here. */
	didFocus() {
		this.focused = true;
		this.markDirty();
	}
	didUnFocus() {
		this.focused = false;
		this.markDirty();
	}

	/** OnMouseDown / OnMouseDrag (TextContainer.cpp:828–841) — caret placement.
	 * The point is already container-local (Window::#dispatchMouse converts once). */
	onMouseDown(point) {
		this.moveCursorToPoint(point);
		return true;
	}
	onMouseDrag(point) {
		this.moveCursorToPoint(point);
		return true;
	}

	/** MoveCursorToPoint (TextContainer.cpp:771–814) — the line under the point,
	 * then the character whose advance crosses its x; outside the layout the
	 * cursor falls to the end (upstream's FIXME: right for left alignment). */
	moveCursorToPoint(p) {
		if (!this.editable()) return;
		const lh = this.font?.LineHeight ?? 0;
		const line = lh > 0 ? this.lines.find((l) => p.y >= l.y && p.y < l.y + lh) : null;
		if (!line) {
			this.cursorEnd();
			return;
		}
		const target = p.x - this.margin.left;
		const run = this.text.slice(line.start, line.end);
		let numChars = 0;
		while (
			numChars < run.length &&
			this.font.stringSizeWidth(run.slice(0, numChars + 1)) <= target
		) {
			numChars++;
		}
		this.cursorPos = line.start + numChars;
		this.markDirty();
	}

	/** OnKeyPress (TextContainer.cpp:843–919) — deletion and navigation only;
	 * typed characters arrive through OnTextInput (TextContainer.cpp:921–925). */
	onKeyPress(key) {
		if (!this.editable()) return false;
		switch (key.keycode) {
			case GEM_KEY.HOME:
				this.cursorHome();
				return true;
			case GEM_KEY.END:
				this.cursorEnd();
				return true;
			case GEM_KEY.LEFT:
				this.advanceCursor(-1);
				return true;
			case GEM_KEY.RIGHT:
				this.advanceCursor(1);
				return true;
			case GEM_KEY.UP:
			case GEM_KEY.DOWN: {
				// Line-to-line move with the same column offset (TextContainer.cpp:863–901).
				const lh = this.font?.LineHeight ?? 0;
				if (!this.lines.length || lh <= 0) return true;
				const idx = this.lines.findIndex(
					(l) => this.cursorPos >= l.start && this.cursorPos <= l.end,
				);
				if (idx < 0) return true;
				const line = this.lines[idx];
				const offset = this.cursorPos - line.start;
				const next = key.keycode === GEM_KEY.UP ? this.lines[idx - 1] : this.lines[idx + 1];
				if (!next) return true;
				this.cursorPos = next.start + Math.min(offset, next.end - next.start);
				this.markDirty();
				return true;
			}
			case GEM_KEY.DELETE:
				if (this.cursorPos < this.text.length) {
					this.advanceCursor(1);
					this.deleteText(1);
				}
				return true;
			case GEM_KEY.BACKSPACE:
				if (this.cursorPos > 0) this.deleteText(1);
				return true;
			case GEM_KEY.RETURN:
				this.insertText("\n");
				return true;
			default:
				return false;
		}
	}

	/** OnTextInput (TextContainer.cpp:921–925). */
	onTextInput(te) {
		this.insertText(te.text);
	}

	/** ContentContainer::WillDraw (TextContainer.cpp:293–313) — narrow the clip
	 * by the content margins (kept in screen coordinates; the vertical margins
	 * just shift/shorten it). */
	willDraw(video, drawFrame, clip) {
		const sc = new Region(clip.x, clip.y, clip.w, clip.h);

		let diff = clip.x - drawFrame.x;
		if (diff < this.margin.left) {
			sc.x += this.margin.left - diff;
			sc.w -= this.margin.left - diff;
		}

		diff = drawFrame.x + drawFrame.w - (clip.x + clip.w);
		if (diff < this.margin.right) {
			sc.w += this.margin.right - diff;
		}

		// TODO: if we ever support horizontal scrollbars these will need to be fixed (upstream comment)
		sc.y += this.margin.top;
		sc.h -= this.margin.top + this.margin.bottom;

		video.setScreenClip(sc);
	}

	/** ContentContainer::DidDraw (TextContainer.cpp:315–318) — restore the saved clip. */
	didDraw(video, drawFrame, clip) {
		video.setScreenClip(clip);
	}

	/** ContentContainer::DrawSelf (TextContainer.cpp:320–341) + TextSpan::
	 * DrawContentsInRegions (TextContainer.cpp:135–190) + the caret blit
	 * (TextContainer.cpp:708–718,734–760). Deviation: this port keeps the layout
	 * as `lines[]` + `segments[]` (single font) instead of the upstream
	 * LayoutRegions canvas, so each laid-out line is printed directly through the
	 * font at its band with the container alignment; colored segment runs advance
	 * a pen and take their own fg (null → container fg → white). The debug
	 * TEXT-mode margin outlines are omitted. */
	drawSelf(video, drawFrame, clip) {
		if (!this.font) return;
		const lh = this.font.LineHeight;
		const width = this.frame.w - this.margin.left - this.margin.right;
		const vertical =
			this.alignment & (IE_FONT_ALIGN_TOP | IE_FONT_ALIGN_MIDDLE | IE_FONT_ALIGN_BOTTOM) ||
			IE_FONT_ALIGN_TOP;
		const align = vertical | IE_FONT_ALIGN_LEFT;

		for (const line of this.lines) {
			// The layout point carries the line's x offset: inline spans continue
			// after the previous run, paragraph rows start at 0 (TextSpan layout).
			const pen = new Point(drawFrame.x + this.margin.left + (line.x ?? 0), drawFrame.y + line.y);
			let pos = line.start;
			while (pos < line.end) {
				const seg = this.segments.find((s) => s.start <= pos && s.end > pos);
				const end = seg ? Math.min(seg.end, line.end) : line.end;
				const run = this.text.slice(pos, end);
				const fg = seg?.color ?? this.fgColor;
				const colors = fg || this.bgColor ? new PrintColors(fg ?? ColorWhite, this.bgColor) : null;
				// TextSpan::DrawContentsInRegions (TextContainer.cpp:93–251): the print
				// region is absolute (layoutPoint + drawOrigin) and Print takes no point,
				// so Font::RenderText's dp stays at zero — passing the pen as `point`
				// would double the offset and push glyphs outside the narrowed clip.
				const band = new Region(pen.x, pen.y, width - (pen.x - drawFrame.x - this.margin.left), lh);
				this.font.print(band, run, align, colors, video);
				pen.x += this.font.stringSizeWidth(run);
				pos = end;
			}
		}

		// Caret (TextContainer.cpp:708–760): only an editable, focused container
		// draws it; the sprite is the host-provided cursor (GetCursorSprite seam).
		if (!this.focused || !this.editable() || !this.cursorSprite) return;
		let caret = new Point(drawFrame.x + this.margin.left, drawFrame.y + this.margin.top);
		if (this.lines.length) {
			const line =
				this.lines.find((l) => this.cursorPos >= l.start && this.cursorPos <= l.end) ??
				this.lines[this.lines.length - 1];
			caret = new Point(
				drawFrame.x +
					this.margin.left +
					this.font.stringSizeWidth(this.text.slice(line.start, this.cursorPos)),
				drawFrame.y + line.y,
			);
		}
		video.blitSprite(
			this.cursorSprite,
			new Point(caret.x, caret.y + (this.cursorSprite.Frame?.y ?? 0)),
		);
	}

	/** Flat-run rebuild after an edit: the C++ InsertText/DeleteText erase the
	 * trailing spans and append the merged text (TextContainer.cpp:983–984). */
	#rebuildRun() {
		this.segments = this.text.length
			? [{ start: 0, end: this.text.length, color: null, cap: false }]
			: [];
		this.layoutContents();
	}

	layoutContents() {
		const { font, text, margin } = this;
		// ContentContainer::LayoutContentsFrom (TextContainer.cpp:558–566): with
		// RESIZE_WIDTH the layout frame is unbounded (the container grows to the
		// content); otherwise the frame minus the margins bounds the wrap.
		const width =
			this.flags & AutoresizeFlags.RESIZE_WIDTH ? 32767 : this.frame.w - margin.left - margin.right;
		this.lines = [];
		this.frame.h = 0;
		this.markDirty();
		if (!text.length || !font?.stringSize || font.LineHeight <= 0 || width <= 0) return;

		// Segment walk mirroring ContentContainer::LayoutContentsFrom with
		// TextSpan::LayoutForPointInRegion (TextContainer.cpp:81–210, 556–615):
		// inline spans flow at the current layout point, a paragraph span
		// (frame.w == -1) claims the remainder of the current line and wraps
		// inside it; once a block occupies the line remainder the following
		// content drops below it with x reset (the exclusion advance at
		// TextContainer.cpp:572–587).
		let x = 0;
		let y = margin.top;
		// The container's height is the bottom of the last laid-out row (the layout
		// point itself may already sit below a hard break).
		let lastBottom = 0;
		for (const seg of this.segments) {
			const run = text.slice(seg.start, seg.end);
			if (!run.length) continue;
			let pos = 0;
			let avail = width - x;
			let endedOnNewline = false;
			while (pos < run.length) {
				const newline = run.indexOf("\n", pos);
				const boundary = newline === -1 ? run.length : newline + 1;
				let end = boundary;
				if (newline !== pos) {
					const metrics = { size: new Size(avail, font.LineHeight), forceBreak: true };
					font.stringSize(run.slice(pos, boundary), metrics);
					end = pos + metrics.numChars;
				}
				// An unfit glyph cannot advance the span. Keep the two-row no-fit guard
				// from TextSpan::LayoutForPointInRegion even after earlier rows fit.
				if (end === pos) {
					y += 2 * font.LineHeight;
					this.frame.h = y + margin.bottom;
					return;
				}
				this.lines.push({ start: seg.start + pos, end: seg.start + end, y, x });
				lastBottom = y + font.LineHeight;
				const consumed = run.slice(pos, end);
				if (newline === pos) {
					// an explicit newline ends the row
					x = 0;
					y += font.LineHeight;
					avail = width;
					pos = boundary;
					endedOnNewline = true;
					continue;
				}
				if (end < boundary) {
					// word wrap inside the span: the next row starts fresh
					x = 0;
					y += font.LineHeight;
					avail = width;
					pos = end;
					endedOnNewline = false;
					continue;
				}
				pos = end;
				if (newline !== -1) {
					// the chunk fit whole up to its newline: the row ends here
					x = 0;
					y += font.LineHeight;
					avail = width;
					endedOnNewline = true;
				} else {
					x += font.stringSizeWidth(consumed);
					endedOnNewline = false;
				}
			}
			// A [p] block fills the line it ends on (frame.w == -1 spans the
			// remainder), so the next content begins below it.
			if (seg.paragraph && !endedOnNewline) {
				x = 0;
				y += font.LineHeight;
			}
		}
		this.frame.h = lastBottom + margin.bottom;
	}
}
