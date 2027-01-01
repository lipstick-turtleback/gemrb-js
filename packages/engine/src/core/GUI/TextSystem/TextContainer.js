// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/GUI/TextSystem/TextContainer.cpp core/GUI/TextSystem/TextContainer.h
// Purpose: TextContainer implementation for game controls and interface behavior.
// Readiness: seam
// Priority: wave 7
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful port of GemRB core/GUI/TextSystem/TextContainer.{h,cpp} (round 1208):
// the content model (Content / TextSpan / ImageSpan / ContentContainer /
// TextContainer), the exclusion-aware layout (LayoutContentsFrom,
// TextContainer.cpp:532–624), and the cursor/edit laws (:785–1030). Plain text
// is a TextSpan; markup appends colored spans through AppendContent (:211);
// drawing walks the layout and prints each span region (:346–384).

import { DebugMode, inDebugMode } from "@gemrb-js/formats/core/Debug.js";
import { IE_FONT_ALIGN_LEFT, PrintColors } from "@gemrb-js/formats/core/GUI/TextSystem/Font.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Point, Region, Size } from "@gemrb-js/formats/core/Region.js";
import {
	Color,
	ColorBlack,
	ColorGreen,
	ColorRed,
	ColorWhite,
	ColorYellow,
} from "@gemrb-js/formats/core/RGBAColor.js";
import { GEM_KEY } from "../EventMgr.js";
import { AutoresizeFlags, View } from "../View.js";

const SHRT_MAX = 32767; // LayoutContentsFrom layoutFrame clamp (:541–549)

/** LayoutRegion (TextContainer.h:26–31). */
class LayoutRegion {
	constructor(region) {
		this.region = region;
	}
}

/** Content (TextContainer.h:34–53) and its LayoutForPointInRegion (TextContainer.cpp:19–22) — the
 * default content is one region anchored at the point. */
export class Content {
	constructor(size) {
		// frame origin unused upstream (:42 TODO); 0x0 size means unlimited (:41)
		this.frame = new Size(size?.w ?? 0, size?.h ?? 0);
		this.parent = null; // ContentContainer* (:43)
	}

	/** ContentFrame (TextContainer.h:48). */
	contentFrame() {
		return new Size(this.frame.w, this.frame.h);
	}

	/** DrawContentsInRegions (TextContainer.h:52) — base draws nothing. */
	drawContentsInRegions(_regions, _offset, _video) {}

	/** LayoutForPointInRegion (TextContainer.h:53 and TextContainer.cpp:19–22). */
	layoutForPointInRegion(p, rgn) {
		return [new LayoutRegion(new Region(rgn.x + p.x, rgn.y + p.y, this.frame.w, this.frame.h))];
	}
}

/** TextSpan (TextContainer.h:58) — ctors at cpp:24–27 and :29–32. */
export class TextSpan extends Content {
	/** Text-span ctors (TextContainer.cpp:24–27 and TextContainer.cpp:29–37). */
	constructor(text, font, colors = null, frame = null) {
		super(frame ? new Size(frame.w, frame.h) : null);
		this.text = text;
		this.font = font ?? null; // Holder<Font> — null means the container's font
		this.colors = colors ? new PrintColors(colors.fg, colors.bg) : null;
		this.alignment = IE_FONT_ALIGN_LEFT; // :90
		// Port addition (DESCTEXT-1): where the first line and the lines after it begin, from the left margin
		this.indent = 0;
		this.hang = 0;
	}

	/** SetColors (TextContainer.cpp:39–42). */
	setColors(fg, bg) {
		this.colors = new PrintColors(fg, bg);
	}

	/** LayoutFont (TextContainer.cpp:44–53) — own font, else the container's. */
	layoutFont() {
		if (this.font) return this.font;
		return this.parent?.textFont?.() ?? null;
	}

	/** LayoutInFrameAtPoint (TextContainer.cpp:55–84). */
	layoutInFrameAtPoint(p, rgn) {
		const layoutFont = this.layoutFont();
		if (!layoutFont || typeof layoutFont.stringSize !== "function") {
			// Upstream dereferences the font LayoutFont() answers and asserts only the sizes it
			// computes from it (:65, :69, :76, :80) — with no font metrics it would crash, so the
			// port returns the untrimmed region and reports the missing art (rule 12).
			log(LogLevel.ERROR, "TextSpan", "layoutInFrameAtPoint without a usable font");
			return new Region(p.x + rgn.x, p.y + rgn.y, this.frame.w, this.frame.h);
		}
		let maxSizeW = this.frame.w;
		const maxSizeH = this.frame.h;
		const drawRegion = new Region(p.x + rgn.x, p.y + rgn.y, maxSizeW, maxSizeH);
		if (maxSizeW <= 0) {
			if (maxSizeW === -1) {
				// take the remainder of the parent width (:61–64)
				drawRegion.w = rgn.w - p.x;
				maxSizeW = drawRegion.w;
			} else {
				const metrics = {
					size: new Size(maxSizeW, maxSizeH),
					numChars: 0,
					numLines: 0,
					forceBreak: true,
				};
				drawRegion.w = layoutFont.stringSize(this.text, metrics).w;
			}
		}
		if (maxSizeH <= 0) {
			if (maxSizeH === -1) {
				// upstream takes rgn.w - p.y here (TextContainer.cpp:72) — the
				// copy-paste quirk is mirrored verbatim (GemRB wins, rule 11).
				drawRegion.h = rgn.w - p.y;
			} else {
				const metrics = {
					size: new Size(maxSizeW, maxSizeH),
					numChars: 0,
					numLines: 0,
					forceBreak: true,
				};
				drawRegion.h = layoutFont.stringSize(this.text, metrics).h;
			}
		}
		return drawRegion;
	}

	/** LayoutForPointInRegion (TextContainer.cpp:86–228) — the wrapping loop:
	 * one line at a time, shrinking/jumping around exclusion regions claimed by
	 * other content, emitting a TextLayoutRegion per enclosed line. */
	layoutForPointInRegion(layoutPoint, rgn) {
		const layoutRegions = [];
		const drawOrigin = new Point(rgn.x, rgn.y);
		const layoutFont = this.layoutFont();
		if (!layoutFont || typeof layoutFont.stringSize !== "function") {
			// upstream asserts a font (:83); the port logs the refusal (rule 12)
			log(LogLevel.ERROR, "TextSpan", "layout without a usable font");
			return layoutRegions;
		}

		if (this.frame.w === 0 && this.frame.h === 0) {
			// unlimited: wrap within the container (:85–146)
			const lineheight = layoutFont.LineHeight;
			if (!Number.isFinite(lineheight) || lineheight <= 0) {
				log(LogLevel.ERROR, "TextSpan", "Invalid line height {} — layout stops", lineheight);
				return layoutRegions;
			}
			let lineExclusions = [];
			const lineRgn = new Region(
				drawOrigin.x + layoutPoint.x,
				drawOrigin.y + layoutPoint.y - lineheight,
				rgn.w,
				lineheight,
			);
			let lineSegment = new Region();
			let inset = 0;
			const lineRemainder = () => lineRgn.w - lineSegment.x;

			let excluded = null;
			let numPrinted = 0;
			let emptyPrints = 0;
			let newline = true;

			do {
				const printedBefore = numPrinted;
				// TextContainer.cpp:119–120 — `size_t begin = 0, end = 0;` are
				// declared inside the outer do-loop, so a `goto newline` line
				// does not carry the previous line's values into cursor math.
				let begin = 0;
				let end = 0;
				if (newline || lineSegment.x + lineSegment.w >= lineRgn.x + lineRgn.w) {
					// start the next line (:95–103)
					newline = false;
					lineRgn.x = drawOrigin.x;
					lineRgn.y += lineheight;
					lineRgn.w = rgn.w;
					inset = numPrinted ? this.hang : this.indent;
					lineSegment = new Region(lineRgn.x + inset, lineRgn.y, lineRgn.w - inset, lineheight);
				}

				// trim against other content and our own earlier segments (:105–137)
				let jumped = false; // the w<=0 case jumps straight to `newline:` (:145–149)
				// bound: each pass trims lineSegment by the exclusion's own edge, so it strictly shrinks (:131–150).
				for (;;) {
					excluded = this.parent?.contentRegionForRect?.(lineSegment) ?? null;
					if (!excluded) {
						for (const lineEx of lineExclusions) {
							if (lineSegment.intersectsRegion(lineEx)) {
								excluded = lineEx;
								break;
							}
						}
					}
					if (!excluded) break;
					const intersect = excluded.intersect(lineSegment);
					if (!(intersect.w > 0 && intersect.h > 0)) {
						// Upstream has no such test (TextContainer.cpp:140–150): it would trim against
						// a degenerate intersection. Port addition (rule 21): report the bad provider
						// rectangle and lay the line out untrimmed — one unusable exclusion must not
						// cost the rest of the text its layout (S5-09).
						log(
							LogLevel.WARNING,
							"TextSpan",
							`Ignoring a degenerate exclusion rectangle (${intersect.w}x${intersect.h})`,
						);
						break;
					}
					if (intersect.x > lineSegment.x) {
						lineSegment.w = intersect.x - lineSegment.x; // shrink (:131)
					} else {
						const x = lineSegment.x;
						lineSegment.x = intersect.x + intersect.w; // jump right (:134)
						lineSegment.w -= lineSegment.x - x;
					}
					if (lineSegment.w <= 0) {
						lineSegment.x = intersect.x + intersect.w;
						lineSegment.w = lineRemainder();
						lineExclusions.push(
							new Region(lineSegment.x, lineSegment.y, lineSegment.w, lineSegment.h),
						);
						newline = true;
						jumped = true;
						// goto newline (:145–149) — upstream only starts the NEXT line there
						// (`lineRgn.y += lineheight` on the next pass); it never skips rows
						// covered by an exclusion. The port jumped past them, leaving blank
						// rows upstream fills (wave-13 S5-08). The empty-line bound below is
						// what keeps a never-progressing provider from spinning.
						break;
					}
				}

				if (!jumped) {
					// size what fits on this line (:152–189)
					let numOnLine = 0;
					const nextLine = this.text.indexOf("\n", numPrinted);
					if (nextLine === numPrinted) {
						// a new line: occupy the area and advance (:157–162)
						lineSegment.w = lineRemainder();
						numOnLine = 1;
						newline = true;
					} else {
						// nextLine === -1 means String::npos: the whole remainder,
						// not slice(0, -1) (TextContainer.cpp:166–169)
						const substr =
							nextLine === -1
								? this.text.slice(numPrinted)
								: this.text.slice(numPrinted, nextLine + 1);
						const metrics = {
							size: new Size(lineSegment.w, lineSegment.h),
							numChars: 0,
							numLines: 0,
							forceBreak: lineSegment.w === lineRgn.w,
						};
						const printSize = layoutFont.stringSize(substr, metrics);
						numOnLine = metrics.numChars;
						if (!numOnLine && lineSegment.w === lineRgn.w) {
							// TextContainer.cpp:170–186 retries a word that does not
							// fit a partial line via noFit below. StringSize overwrites
							// metrics.forceBreak, so check the original width here.
							// On a full line another attempt would repeat the failure.
							log(LogLevel.ERROR, "TextSpan", "StringSize fit 0 chars — layout stops");
							break;
						}
						begin = numPrinted;
						end = begin + numOnLine;

						const noFit = !metrics.forceBreak && numOnLine === 0;
						const lineFilled = lineSegment.x + lineSegment.w === lineRgn.w;
						const moreChars = numPrinted + numOnLine < this.text.length;
						if (nextLine !== -1 || noFit || (lineFilled && moreChars)) {
							// the segment is the whole line and more text follows:
							// reserve the remainder (:178–183)
							newline = true;
							lineSegment.w = lineRemainder();
							end--;
						} else {
							lineSegment.w = printSize.w;
						}
					}
					numPrinted += numOnLine;
					lineExclusions.push(
						new Region(lineSegment.x, lineSegment.y, lineSegment.w, lineSegment.h),
					);
				}

				if (newline || numPrinted === this.text.length) {
					// claim the line's exclusions as layout (:195–202)
					const lineLayout = Region.regionEnclosingRegions(lineExclusions);
					// An indented line takes its row from the left margin on, or the next text would begin there.
					lineLayout.x -= inset;
					lineLayout.w += inset;
					layoutRegions.push(new TextLayoutRegion(lineLayout, begin, end, inset));
					lineExclusions = [];
				}
				if (numPrinted === printedBefore) {
					emptyPrints++;
					// Extend TextContainer.cpp:204–207's empty-line limit to later lines too.
					if (emptyPrints === 2) {
						log(LogLevel.WARNING, "TextSpan", "No text progress across two lines — layout stops");
						break;
					}
				} else emptyPrints = 0;
			} while (numPrinted < this.text.length);
		} else {
			// limited to the content frame (:208–217)
			if (this.text.length) {
				// kachiko.dlg response 224 is completely void
				const drawRegion = this.layoutInFrameAtPoint(layoutPoint, rgn);
				layoutRegions.push(new TextLayoutRegion(drawRegion, 0, this.text.length));
			}
		}
		return layoutRegions;
	}

	/** DrawContentsInRegions (TextContainer.cpp:230–266). */
	drawContentsInRegions(regions, offset, video) {
		let charsPrinted = 0;
		for (const lrgn of regions) {
			// Port deviation (owner directive, rule 25; SPANWRAP-1): a word that does not fit the rest
			// of a line leaves a region without characters there and continues on the next line.
			// Upstream prints into that region too, and Print breaks a word that fills a line of its
			// own, so "gem-baldur.ini" came out as "gem-bald" and "ur.ini".
			if (lrgn.endCharIdx < lrgn.beginCharIdx) continue;
			const drawRect = new Region(
				lrgn.region.x + offset.x + (lrgn.inset ?? 0),
				lrgn.region.y + offset.y,
				lrgn.region.w - (lrgn.inset ?? 0),
				lrgn.region.h,
			);
			const printFont = this.layoutFont();
			let pc = this.colors;
			if (!pc && this.parent?.textColors) pc = this.parent.textColors();
			// TextContainer.cpp:253–259 — preserve the background, including for styled spans.
			const tint = this.parent?.tint;
			if (pc && tint && !ColorWhite.equals(tint))
				pc = new PrintColors(tintColor(pc.fg, tint), pc.bg);
			if (!printFont || !video) return charsPrinted; // seam guard (rule 12)
			if (inDebugMode(DebugMode.TEXT)) {
				video.drawRect(drawRect, ColorRed, true); // :234
			}
			charsPrinted += printFont.print(
				drawRect,
				this.text.slice(charsPrinted),
				this.alignment,
				pc ?? undefined,
				video,
			);
			if (inDebugMode(DebugMode.TEXT)) {
				video.drawRect(drawRect, ColorWhite, false); // :248
			}
		}
		return charsPrinted;
	}
}

/** TextSpan::TextLayoutRegion (TextContainer.h:70–76). */
class TextLayoutRegion extends LayoutRegion {
	constructor(region, beginCharIdx, endCharIdx, inset = 0) {
		super(region);
		this.inset = inset; // what an indented line leaves free on its left
		this.beginCharIdx = beginCharIdx;
		this.endCharIdx = endCharIdx;
	}
}

/** ImageSpan (TextContainer.h:98–99, cpp:249–257). */
export class ImageSpan extends Content {
	constructor(image) {
		super(new Size(image.frame.w, image.frame.h));
		this.image = image;
	}

	drawContentsInRegions(regions, offset, video) {
		// only the first region matters (:253)
		const r = regions[0]?.region;
		if (!r || !video) return;
		video.blitSprite(this.image, new Point(r.x + offset.x, r.y + offset.y), r);
	}
}

/** A box lower than this shows what it can of its lines. */
const FEW_LINES = 3;
/** The space a font leaves above and below its letters may be cut. */
const LOOSE = 3;

/**
 * Port addition (owner request, rule 25; WHOLELINES-1): the part of a scrolled text that shows, without the lines that its edges cut
 * through the middle of their letters. Every line is still drawn, because a text counts its letters while it is drawn.
 * @param {Region} shown the visible part, on the screen
 * @param {{content: object, regions: {region: Region}[]}[]} layout
 * @param {Point} at where the layout begins on the screen
 */
export function wholeLinesIn(shown, layout, at) {
	let top = shown.y;
	let bottom = shown.y + shown.h;
	for (const { content, regions } of layout) {
		const height = content.layoutFont?.()?.LineHeight;
		if (!height) continue; // a picture
		for (const { region } of regions) {
			// one region may have many lines; only those at the two edges matter
			const y = region.y + at.y;
			const cut = (edge) => y + Math.floor((edge - y) / height) * height;
			const inside = (edge) => edge > y && edge < y + region.h;
			if (inside(shown.y)) {
				const line = cut(shown.y);
				if (shown.y - line > LOOSE) top = Math.max(top, line + height);
			}
			if (inside(shown.y + shown.h)) {
				const line = cut(shown.y + shown.h);
				if (line + height - shown.y - shown.h > LOOSE) bottom = Math.min(bottom, line);
			}
		}
	}
	return new Region(shown.x, top, shown.w, Math.max(0, bottom - top));
}

/** ContentContainer (TextContainer.h:112, ctor at cpp:269–273). */
export class ContentContainer extends View {
	/** ContentContainer ctor (TextContainer.cpp:277–281). */
	constructor(frame) {
		super(frame);
		this.contents = []; // ContentList (std::list) (:121)
		this.layout = []; // ContentLayout: {content, regions} (:149)
		this.layoutPoint = new Point(); // :145
		this.margin = { top: 0, right: 0, bottom: 0, left: 0 }; // Margin (:110–119)
		this.sizeChanged(new Size()); // cpp:262–265
	}

	/** SetMargin (TextContainer.cpp:290–294 + TextContainer.cpp:296–299). Both overloads: a Margin-shaped
	 * object, or the numeric Margin ctors (:117–119): 1 arg = all `top`, 2 args
	 * bottom=top/left=right, 3 args left=right. */
	setMargin(top, right = null, bottom = null, left = null) {
		// TextContainer.h:104–114 — every Margin field is an `ieByte`, so a value (including the
		// running sum `TextArea::SetScrollbar` adds, TextArea.cpp:668–671) truncates mod 256
		// (TXT-04, r2106).
		const b = (v) => Number(v ?? 0) & 0xff;
		if (top && typeof top === "object") {
			this.margin = {
				top: b(top.top),
				right: b(top.right),
				bottom: b(top.bottom),
				left: b(top.left),
			};
		} else {
			this.margin = {
				top: b(top),
				right: b(right ?? top),
				bottom: b(bottom ?? top),
				left: b(left ?? right ?? top),
			};
		}
		this.layoutContentsFrom(0);
	}

	/** WillDraw (TextContainer.cpp:301–321) — the margins shrink the clip. */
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
		sc.y += this.margin.top;
		sc.h -= this.margin.top + this.margin.bottom;
		// Port addition (WHOLELINES-1)
		if (this.wholeLines?.() && sc.h >= FEW_LINES * (this.font?.LineHeight ?? 1)) {
			const at = new Point(drawFrame.x + this.margin.left, drawFrame.y + this.margin.top);
			video.setScreenClip(wholeLinesIn(sc, this.layout, at));
		} else video.setScreenClip(sc); // :307
	}

	/** DidDraw (TextContainer.cpp:323–326). */
	didDraw(video, _drawFrame, clip) {
		video.setScreenClip(clip);
	}

	/** DrawSelf (TextContainer.cpp:328–353). */
	drawSelf(video, drawFrame, clip) {
		if (inDebugMode(DebugMode.TEXT)) {
			video.drawRect(new Region(clip.x, clip.y, clip.w, clip.h), ColorYellow, true); // :318
			const r = new Region(
				clip.x + this.margin.left,
				clip.y + this.margin.top,
				clip.w - this.margin.left - this.margin.right,
				clip.h - this.margin.bottom - this.margin.top,
			);
			video.drawRect(r, ColorGreen, true); // :317
		}
		if (!this.layout.length) return; // :320
		const dp = new Point(drawFrame.x + this.margin.left, drawFrame.y + this.margin.top); // :321
		for (const l of this.layout) this.drawContents(l, dp, video); // :323–327
	}

	/** DrawContents (TextContainer.cpp:355–358). */
	drawContents(contentLayout, point, video) {
		contentLayout.content.drawContentsInRegions(contentLayout.regions, point, video);
	}

	/** AppendContent (TextContainer.cpp:360–366). */
	appendContent(content) {
		if (!this.contents.length) this.insertContentAfter(content, null);
		else this.insertContentAfter(content, this.contents[this.contents.length - 1]);
	}

	/** InsertContentAfter (TextContainer.cpp:368–379). */
	insertContentAfter(newContent, existing) {
		newContent.parent = this;
		if (!existing) {
			this.contents.unshift(newContent); // insert at beginning (:354–356)
			this.layoutContentsFrom(0);
		} else {
			const i = this.contents.indexOf(existing);
			this.contents.splice(i + 1, 0, newContent); // :358–359
			this.layoutContentsFrom(i + 1); // LayoutContentsFrom(it) — `it` is the new content (:360)
		}
	}

	/** SizeChanged (TextContainer.cpp:381–390) — a zero dimension means the
	 * container grows with its content. */
	sizeChanged(_oldSize) {
		if (this.frame.w <= 0) this.autoResizeFlags |= AutoresizeFlags.RESIZE_WIDTH;
		if (this.frame.h <= 0) this.autoResizeFlags |= AutoresizeFlags.RESIZE_HEIGHT;
		this.layoutContentsFrom(0);
	}

	/** SubviewAdded (TextContainer.cpp:392–402). */
	subviewAdded(view, parent) {
		if (parent === this) {
			const f = view.frame;
			const s = new Size(Math.max(f.x + f.w, this.frame.w), Math.max(f.y + f.h, this.frame.h));
			this.setFrameSize(s);
		}
	}

	/** RemoveContent (TextContainer.cpp:409–412). */
	removeContent(span) {
		return this.removeContentInternal(span, true);
	}

	/** RemoveContent(span, doLayout) (TextContainer.cpp:409–427). */
	removeContentInternal(span, doLayout) {
		const i = this.contents.indexOf(span);
		if (i !== -1) {
			const content = this.contents[i];
			this.contents.splice(i, 1);
			content.parent = null;
			const li = this.layout.findIndex((l) => l.content === content);
			if (li !== -1) this.layout.splice(li, 1);
			this.layoutPoint.reset(); // :418
			if (doLayout) this.layoutContentsFrom(i); // relayout from the next slot (:419–421)
			this.contentRemoved(content);
			return content;
		}
		return null;
	}

	/** EraseContent (TextContainer.cpp:430–441) — removes and destroys. */
	eraseContentAt(i) {
		const content = this.contents[i];
		content.parent = null;
		const li = this.layout.findIndex((l) => l.content === content);
		if (li !== -1) this.layout.splice(li, 1);
		this.layoutPoint.reset();
		this.contentRemoved(content);
		this.contents.splice(i, 1);
	}

	/** EraseContent(beg, end) (TextContainer.cpp:442–449). */
	eraseContentRange(beg, end) {
		let stop = end;
		while (beg < stop) {
			this.eraseContentAt(beg);
			stop--; // EraseContent returns contents.erase(it) — the next index
		}
	}

	/** ContentAtPoint (TextContainer.cpp:451–460). */
	contentAtPoint(p) {
		const l = this.layoutAtPoint(p);
		return l ? l.content : null;
	}

	/** LayoutAtPoint (TextContainer.cpp:462–488) — binary search; layout is
	 * ordered left-to-right, top-to-bottom. */
	layoutAtPoint(p) {
		let i = 0;
		let count = this.layout.length;
		while (count > 0) {
			const step = Math.floor(count / 2);
			i += step;
			const l = this.layout[i];
			if (l.regions.some((lr) => lr.region.pointInside(p))) return l;
			const back = l.regions[l.regions.length - 1].region;
			if (back.y < p.y || (back.x < p.x && back.y === p.y)) {
				i += 1;
				count -= step + 1;
			} else {
				i -= step;
				count = step;
			}
		}
		return null;
	}

	/** BoundingBoxForContent (TextContainer.cpp:490–493). */
	boundingBoxForContent(c) {
		return this.boundingBoxForLayout(this.layoutForContent(c)?.regions ?? []);
	}

	/** BoundingBoxForLayout (TextContainer.cpp:495–507). */
	boundingBoxForLayout(regions) {
		if (!regions.length) return new Region();
		const r = new Region(regions[0].region);
		for (let i = 1; i < regions.length; i++) r.expandToRegion(regions[i].region);
		return r;
	}

	/** LayoutForContent (TextContainer.cpp:509–517) — null layout when absent. */
	layoutForContent(c) {
		return this.layout.find((l) => l.content === c) ?? null;
	}

	/** ContentRegionForRect (TextContainer.cpp:519–530) — first intersecting
	 * layout region, or null. */
	contentRegionForRect(rect) {
		for (const l of this.layout) {
			for (const lr of l.regions) {
				if (lr.region.intersectsRegion(rect)) return lr.region;
			}
		}
		return null;
	}

	/** LayoutContentsFrom (TextContainer.cpp:532–535 + 529–616) — relayout from
	 * `index` onward, juggling layoutPoint around occupied regions and growing
	 * the container when RESIZE_WIDTH/RESIZE_HEIGHT are set. */
	layoutContentsFrom(index) {
		if (index >= this.contents.length) return; // :521–524 must bail
		let i = index;

		let exContent = null;
		let excluded = null;
		if (i > 0) {
			// relaying content from the middle: the previous content is the
			// exclusion seed, `it` stays on the content being laid out (:528–532)
			exContent = this.contents[i - 1];
		}

		// clear the existing layout from `i` onward (:534–543)
		for (let c = i; c < this.contents.length; c++) {
			const li = this.layout.findIndex((l) => l.content === this.contents[c]);
			if (li !== -1) {
				this.layoutPoint.reset();
				this.layout.splice(li);
				break;
			}
		}

		const contentBounds = new Size(this.frame.w, this.frame.h); // Dimensions()
		const layoutFrame = new Region(0, 0, contentBounds.w, contentBounds.h);
		const flags = this.autoResizeFlags;
		if (flags & AutoresizeFlags.RESIZE_WIDTH) layoutFrame.w = SHRT_MAX;
		else layoutFrame.w -= this.margin.left + this.margin.right;
		if (flags & AutoresizeFlags.RESIZE_HEIGHT) layoutFrame.h = SHRT_MAX;
		else layoutFrame.h -= this.margin.top + this.margin.bottom;

		while (i < this.contents.length) {
			const content = this.contents[i++];
			// push layoutPoint out of everything already occupying it (:554–568)
			while (exContent) {
				const rgns = this.layoutForContent(exContent)?.regions ?? [];
				for (const lr of rgns) {
					if (lr.region.pointInside(this.layoutPoint)) {
						excluded = lr.region;
						break;
					}
				}
				if (excluded) {
					this.layoutPoint.x = excluded.x + excluded.w;
					if (this.frame.w > 0 && this.layoutPoint.x >= layoutFrame.w) {
						this.layoutPoint.x = 0;
						this.layoutPoint.y = excluded.y + excluded.h;
					}
				}
				exContent = this.contentAtPoint(this.layoutPoint);
				// TextContainer.cpp:600 `assert(exContent != content)` — the progress guard.
				// Without it a layoutPoint that cannot leave its own content spins forever on
				// data-dependent geometry (overlapping/zero-size exclusion regions); breaking
				// keeps the layout up to date with what could be placed (rule 21, w9-UI-9).
				if (exContent === content) {
					log(
						LogLevel.WARNING,
						"TextContainer",
						"layout exclusion could not make progress at ({}, {}); content placed anyway",
						this.layoutPoint.x,
						this.layoutPoint.y,
					);
					break;
				}
			}
			const rgns = content.layoutForPointInRegion(this.layoutPoint, layoutFrame);
			if (!rgns.length) return; // :578
			this.layout.push({ content, regions: rgns });
			exContent = content;

			if (flags & (AutoresizeFlags.RESIZE_HEIGHT | AutoresizeFlags.RESIZE_WIDTH)) {
				const bounds = this.boundingBoxForLayout(rgns);
				bounds.w += this.margin.left + this.margin.right;
				bounds.h += this.margin.top + this.margin.bottom;
				if (flags & AutoresizeFlags.RESIZE_HEIGHT) {
					contentBounds.h = Math.max(bounds.y + bounds.h, contentBounds.h);
				}
				if (flags & AutoresizeFlags.RESIZE_WIDTH) {
					contentBounds.w = Math.max(bounds.x + bounds.w, contentBounds.w);
				}
			}
		}

		// the container grows to its content (:588–593); setFrame would recurse,
		// so the frame is assigned directly and only subviews are resized.
		const oldSize = new Size(this.frame.w, this.frame.h);
		this.frame.w = contentBounds.w;
		this.frame.h = contentBounds.h;
		this.resizeSubviews(oldSize);
	}

	/** DeleteContentsInRect (TextContainer.cpp:626–649) — every content whose
	 * region intersects the exclusion is removed, then everything relayouts. */
	deleteContentsInRect(exclusion) {
		// Marked port addition (rule 12): when the container has contents but no
		// layout regions (unavailable font metrics — upstream asserts a real font
		// in LayoutContentsFrom), every content would intersect the exclusion
		// under any metrics, so the wipe erases them directly instead of leaving
		// stale text behind.
		if (this.contents.length && !this.layout.length) {
			log(
				LogLevel.WARNING,
				"ContentContainer",
				"DeleteContentsInRect without layout — erasing all contents (TextContainer.cpp:626 intent)",
			);
			this.eraseContentRange(0, this.contents.length);
			if (this.autoResizeFlags & AutoresizeFlags.RESIZE_HEIGHT) this.frame.h = 0;
			if (this.autoResizeFlags & AutoresizeFlags.RESIZE_WIDTH) this.frame.w = 0;
			this.layoutContentsFrom(0);
			return;
		}
		let top = exclusion.y;
		let bottom = exclusion.y;
		// bound: each pass removes one content, so the container drains (:637).
		for (;;) {
			const rgn = this.contentRegionForRect(exclusion);
			if (!rgn) break;
			const content = this.contentAtPoint(new Point(rgn.x, rgn.y));
			if (!content) {
				log(LogLevel.ERROR, "ContentContainer", "DeleteContentsInRect: region without content");
				break;
			}
			top = Math.min(rgn.y, top);
			bottom = Math.max(rgn.y + rgn.h, bottom);
			this.removeContentInternal(content, false); // must delete content last! (:637)
		}
		if (this.autoResizeFlags & AutoresizeFlags.RESIZE_HEIGHT) this.frame.h = 0;
		if (this.autoResizeFlags & AutoresizeFlags.RESIZE_WIDTH) this.frame.w = 0;
		this.layoutContentsFrom(0); // :648
	}

	/** ContentRemoved (TextContainer.h:223) — base does nothing. */
	contentRemoved(_content) {}
}

/** TextContainer (TextContainer.h:230–299, ctor at cpp:644–647). Plain text is a
 * TextSpan chain; the cursor laws mirror the upstream edit model. */
export class TextContainer extends ContentContainer {
	/** TextContainer ctor (TextContainer.cpp:652–655). */
	constructor(frame, font) {
		super(frame);
		this.font = font; // default font/palette (:207–208)
		this.tint = ColorWhite;
		this.colors = null; // PrintColors | null
		this.alignment = IE_FONT_ALIGN_LEFT;
		this.textLen = 0;
		this.cursorPos = 0;
		this.printPos = 0;
		this.focused = false;
		this.cursorPoint = new Point();
		this.callback = null; // EditCallback → TextEdit::TextChanged (:281–282)
	}

	/** Editable (TextContainer.h:257). */
	editable() {
		return this.isReceivingEvents?.() ?? false;
	}

	textCursorSprite() {
		const services = this.services ?? this.window?.manager?.services;
		return typeof services?.getCursorSprite === "function"
			? (services.getCursorSprite() ?? null)
			: null;
	}

	/** TextFont (TextContainer.h:285). */
	textFont() {
		return this.font;
	}

	/** TextColors (TextContainer.h:281). */
	textColors() {
		return this.colors;
	}

	/** SetColors (TextContainer.cpp:684–688). */
	setColors(fg, bg) {
		this.colors = new PrintColors(fg, bg);
		this.markDirty();
	}

	/** SetTint (TextContainer.cpp:690–694) */
	setTint(tint) {
		this.tint = new Color(tint.r, tint.g, tint.b, tint.a);
		this.markDirty();
	}
	/** SetFont (TextContainer.h:284). */
	setFont(font) {
		this.font = font;
	}

	/** SetAlignment (TextContainer.h:286). */
	setAlignment(align) {
		this.alignment = align;
	}

	/** AppendText (TextContainer.cpp:662–665). */
	appendText(text) {
		this.appendTextStyled(text, null, this.colors);
	}

	/** AppendText(text, font, colors) (TextContainer.cpp:662–676). `countLen` is false for the
	 * markup path: upstream's `GemMarkupParser` builds its spans with `AppendContent`
	 * (`GemMarkup.cpp:206`) and never goes through `AppendText`, so its text never reaches
	 * `textLen` — only the plain runs the parser hands to `AppendText` (`:243`) do. `textLen`
	 * drives `CursorEnd`, the DELETE guard and `AdvanceCursor`, so counting markup made an
	 * editable area's caret land at the end instead of short (TXT-02, r2106). */
	appendTextStyled(text, font = null, cols = null, frame = null, countLen = true) {
		const len = text.length;
		if (!len) return;
		const span = new TextSpan(text, font, cols, frame);
		span.alignment = this.alignment;
		this.appendContent(span);
		if (countLen) this.textLen += len; // :664
		this.markDirty();
	}

	/** appendSpan — the markup entry point (GemMarkup.cpp:206): a colored
	 * TextSpan with an optional frame; `paragraph` maps to frame.w = -1
	 * (take the remainder of the parent width, GemMarkup.cpp:159). */
	appendSpan(
		text,
		color = null,
		_cap = false,
		paragraph = false,
		font = null,
		background = ColorBlack,
	) {
		const frame = paragraph ? new Size(-1, 0) : null;
		this.appendTextStyled(text, font, color ? { fg: color, bg: background } : null, frame, false);
	}

	/** ContentRemoved (TextContainer.cpp:678–682). */
	contentRemoved(content) {
		if (content instanceof TextSpan) this.textLen -= content.text.length;
	}

	/** Text (TextContainer.cpp:696–699). */
	text() {
		return this.textFromIndex(0);
	}

	/** TextFrom(const Content*) (TextContainer.cpp:701–704). */
	textFrom(content) {
		return this.textFromIndex(this.contents.indexOf(content));
	}

	/** TextFrom(iterator) (TextContainer.cpp:706–720) — concatenate TextSpans
	 * from `index`; nothing from the end. */
	textFromIndex(index) {
		if (index >= this.contents.length) return ""; // :672–675 must bail
		let out = "";
		for (let i = index; i < this.contents.length; i++) {
			const c = this.contents[i];
			if (c instanceof TextSpan) out += c.text;
		}
		return out;
	}

	/** DrawSelf (TextContainer.cpp:722–732) — caret at the top-left of an
	 * empty editable container. The caret is `core->GetCursorSprite()`
	 * (TextCursorBam), never a control-supplied sprite. */
	drawSelf(video, drawFrame, clip) {
		this.printPos = 0; // :686
		super.drawSelf(video, drawFrame, clip);
		if (!this.layout.length && this.editable() && this.focused) {
			const sprite = this.textCursorSprite(); // :728
			if (!sprite) {
				// Upstream dereferences the holder; rule 12 reports the missing art.
				log(LogLevel.ERROR, "TextContainer", "DrawSelf: no text cursor sprite (TextCursorBAM)");
				return;
			}
			const p = new Point(
				drawFrame.x + this.margin.left,
				drawFrame.y + this.margin.top + (sprite.Frame?.y ?? 0),
			);
			video.blitSprite(sprite, p); // :731
		}
	}

	/** FindCursorRegion (TextContainer.cpp:735–746). */
	findCursorRegion(layout) {
		for (const lr of layout.regions) {
			if (lr.beginCharIdx <= this.cursorPos && lr.endCharIdx >= this.cursorPos) return lr;
		}
		return null;
	}

	/** DrawContents (TextContainer.cpp:748–774) — print the caret inside the
	 * span that holds the cursor. */
	drawContents(layout, dp, video) {
		super.drawContents(layout, dp, video);
		const ts = layout.content;
		if (!(ts instanceof TextSpan)) return;
		const textLength = ts.text.length;
		if (
			this.editable() &&
			this.printPos <= this.cursorPos &&
			this.printPos + textLength >= this.cursorPos &&
			this.focused
		) {
			const printFont = ts.layoutFont();
			const cursorRegion = this.findCursorRegion(layout);
			if (cursorRegion && printFont) {
				const begin = cursorRegion.beginCharIdx;
				this.cursorPoint = new Point(cursorRegion.region.x, cursorRegion.region.y);
				this.cursorPoint.x += printFont.stringSizeWidth(
					ts.text.slice(begin, this.cursorPos - begin),
				);
			}
			const sprite = this.textCursorSprite(); // :769
			if (!sprite) {
				// Upstream dereferences the holder; rule 12 reports the missing art.
				log(LogLevel.ERROR, "TextContainer", "DrawContents: no text cursor sprite (TextCursorBAM)");
			} else {
				const point = new Point(
					this.cursorPoint.x + dp.x,
					this.cursorPoint.y + dp.y + (sprite.Frame?.y ?? 0),
				);
				video.blitSprite(sprite, point); // :770–771
			}
		}
		this.printPos += textLength; // :773
	}

	/** SizeChanged (TextContainer.cpp:776–783) — an editable field keeps one line. */
	sizeChanged(oldSize) {
		super.sizeChanged(oldSize);
		if (this.editable() && this.frame.h === 0 && this.font) {
			this.frame.h = this.font.LineHeight;
		}
	}

	/** MoveCursorToPoint (TextContainer.cpp:785–828). */
	moveCursorToPoint(p) {
		if (!this.editable()) return;
		const layout = this.layoutAtPoint(p);
		if (layout) {
			const ts = layout.content;
			const printFont = ts.layoutFont?.();
			if (!printFont) return;
			let numChars = 0;
			for (const lr of layout.regions) {
				const rect = lr.region;
				if (rect.pointInside(p)) {
					// find where inside (:765–771)
					const lines = Math.floor((p.y - rect.y) / printFont.LineHeight);
					if (lines) {
						const metrics = {
							size: new Size(rect.w, lines * printFont.LineHeight),
							numChars: 0,
							numLines: 0,
							forceBreak: true,
						};
						printFont.stringSize(ts.text.slice(numChars), metrics);
						numChars += metrics.numChars;
					}
					const out = { numChars: 0 };
					printFont.stringSizeWidth(ts.text.slice(numChars), p.x, out);
					this.cursorPos = numChars + out.numChars; // :771–772
					this.markDirty();
					break;
				} else {
					// not in this region: consume its text (:782–786)
					const metrics = {
						size: new Size(rect.w, rect.h),
						numChars: 0,
						numLines: 0,
						forceBreak: true,
					};
					printFont.stringSize(ts.text.slice(numChars), metrics);
					numChars += metrics.numChars;
				}
			}
		} else {
			this.cursorEnd(); // :788–790 (FIXME upstream: not always the end)
		}
	}

	/** TextContainer.cpp:830–837,865–866,945–946 */
	startTextInput() {
		const services = this.window?.manager?.services;
		services?.setTextInputRegion?.(
			this.convertRegionToScreen(new Region(0, 0, this.frame.w, this.frame.h)),
		);
		services?.startTextInput?.();
	}
	/** DidFocus / DidUnFocus (TextContainer.cpp:830–844) — focus starts/stops the
	 * host's native text input (VideoDriver->StartTextInput/StopTextInput) via the
	 * manager service seam (same one View.js:351 uses). */
	didFocus() {
		if (this.editable()) this.startTextInput();
		this.focused = true;
	}
	didUnFocus() {
		this.window?.manager?.services?.stopTextInput?.(); // :824
		this.focused = false;
	}

	/** OnMouseDown (TextContainer.cpp:845–850). Upstream converts the SCREEN
	 * point inside the handler; the engine dispatch already hands handlers a
	 * window-local point (Window.js #dispatchMouse → convertPointFromWindow,
	 * matching View::ConvertPointFromScreen for a screen-positioned window), so
	 * the point arrives pre-converted — the caret law itself is unchanged. */
	onMouseDown(point) {
		// Port addition: a click below the laid-out text hits the enclosing
		// ScrollView first. Restore editor focus when the press reaches this
		// proxy, including when EventMgr stopped text input for the press.
		if (this.editable()) {
			const window = this.getWindow();
			if (window?.focusedView() === this) this.didFocus();
			else window?.setFocused(this);
		}
		this.moveCursorToPoint(point);
		return true;
	}

	/** OnMouseDrag (TextContainer.cpp:852–858). */
	onMouseDrag(point) {
		this.moveCursorToPoint(point);
		return true;
	}

	/** OnKeyPress (TextContainer.cpp:860–937). */
	onKeyPress(key) {
		if (!this.editable()) return false;
		this.startTextInput();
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
				let offset = 0;
				let layout = this.layoutAtPoint(this.cursorPoint);
				if (!layout && key.keycode === GEM_KEY.UP) {
					// end-of-text workaround (:849–852)
					layout = this.layoutAtPoint(new Point(this.cursorPoint.x - 1, this.cursorPoint.y));
				}
				const cursorRegion = layout ? this.findCursorRegion(layout) : null;
				if (!cursorRegion) return true; // cursor is at end of text (:858–860)
				offset = this.cursorPos - cursorRegion.beginCharIdx;

				const regions = layout.regions;
				const idx = regions.indexOf(cursorRegion);
				if (key.keycode === GEM_KEY.UP) {
					if (idx === 0) return true; // :863–866
					const prev = regions[idx - 1];
					this.cursorPos =
						prev.beginCharIdx + Math.min(offset, prev.endCharIdx - prev.beginCharIdx);
					this.markDirty();
				} else {
					if (idx === regions.length - 1) return true; // :868–870
					const next = regions[idx + 1];
					if (next) {
						this.cursorPos =
							next.beginCharIdx + Math.min(offset, next.endCharIdx - next.beginCharIdx);
						this.markDirty();
					}
				}
				return true;
			}
			case GEM_KEY.DELETE:
				if (this.cursorPos < this.textLen) {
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

	/** OnTextInput (TextContainer.cpp:939–947). */
	onTextInput(te) {
		this.insertText(te.text);
		this.startTextInput();
	}

	/** CursorHome (TextContainer.cpp:950–955) — verified, unit-tested (r1611-textcontainer-cursor.test.js). */
	cursorHome() {
		this.cursorPos = 0;
		this.markDirty();
	}

	/** CursorEnd (TextContainer.cpp:958–963). */
	cursorEnd() {
		this.cursorPos = this.textLen;
		this.markDirty();
	}

	/** AdvanceCursor (TextContainer.cpp:965–975). */
	/** AdvanceCursor (TextContainer.cpp:965–975) — verified, unit-tested (r1611-textcontainer-cursor.test.js). */
	advanceCursor(delta) {
		this.cursorPos += delta;
		if (this.cursorPos < 0) this.cursorHome();
		else if (this.cursorPos >= this.textLen) this.cursorEnd();
		else this.markDirty();
	}

	/** FindContentForChar (TextContainer.cpp:977–991) — the span holding char idx plus the
	 * char count at its start (verified, pinned by r1611-textcontainer-cursor.test.js). */
	findContentForChar(idx) {
		let charCount = 0;
		let i = 0;
		while (i < this.contents.length) {
			const ts = this.contents[i];
			const len = ts instanceof TextSpan ? ts.text.length : 0;
			if (charCount + len >= idx) break;
			charCount += len;
			i++;
		}
		return { charCount, index: i };
	}

	/** InsertText (TextContainer.cpp:993–1012) — splice at the cursor, rewrite the tail. */
	insertText(text) {
		const idx = this.findContentForChar(this.cursorPos);
		let newtext = this.textFromIndex(idx.index);
		if (this.cursorPos < this.textLen) {
			const pos = this.cursorPos - idx.charCount;
			newtext = newtext.slice(0, pos) + text + newtext.slice(pos);
		} else {
			newtext += text;
		}
		this.eraseContentRange(idx.index, this.contents.length); // :1005
		this.appendTextStyled(newtext);
		this.advanceCursor(text.length); // :1007
		if (this.callback) this.callback(this); // :1009–1011
	}

	/** DeleteText (TextContainer.cpp:1014–1030) — erase `len` before the cursor. */
	deleteText(len) {
		const idx = this.findContentForChar(this.cursorPos);
		let newtext = this.textFromIndex(idx.index);
		if (newtext.length) {
			const pos = this.cursorPos - idx.charCount - 1;
			newtext = newtext.slice(0, pos) + newtext.slice(pos + len);
		}
		this.eraseContentRange(idx.index, this.contents.length); // :1023
		this.appendTextStyled(newtext);
		this.advanceCursor(-len); // :1025
		if (this.callback) this.callback(this); // :1027–1029
	}
}

/** TintColor (TextContainer.cpp:34–37) */
function tintColor(color, tint) {
	return new Color(
		Math.trunc((color.r * tint.r) / 255),
		Math.trunc((color.g * tint.g) / 255),
		Math.trunc((color.b * tint.b) / 255),
		Math.trunc((color.a * tint.a) / 255),
	);
}
