// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/GUIClasses.py — the GView/GWindow scripting helpers the
// window scripts use (the shared scrollbar template, ReplaceSubview/CreateSubview
// and the CreateView control factory of GUIScript.cpp:1985–2117).

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { SClassID } from "@gemrb-js/formats/includes/SClassID.js";
import { Button } from "../core/GUI/Button.js";
import { Console } from "../core/GUI/Console.js";
import { registerScriptableControl } from "../core/GUI/GUIScriptInterface.js";
import { Label } from "../core/GUI/Label.js";
import { MapControl } from "../core/GUI/MapControl.js";
import { ScrollBar } from "../core/GUI/ScrollBar.js";
import { TextArea } from "../core/GUI/TextArea.js";
import { View } from "../core/GUI/View.js";
import { WorldMapControl } from "../core/GUI/WorldMapControl.js";
import { getFont } from "../core/Interface.js";
import { corrects, hasBG2Pages } from "../games/index.js";
import { isBG1 } from "./GameCheck.js";

/** GUIClasses.py:83–91 IE_GUI_* view types SelectView accepts. */
export const ViewType = Object.freeze({
	BUTTON: 0,
	PROGRESSBAR: 1,
	SLIDER: 2,
	EDIT: 3,
	TEXTAREA: 5,
	LABEL: 6,
	SCROLLBAR: 7,
	WORLDMAP: 8,
	MAP: 9,
	CONSOLE: 10,
	VIEW: 254,
});

/**
 * The SBGLOB scrollbar template (GUIClasses.py:15–41, Main.py:44–50): the game's own default
 * scrollbar BAM and its frame order, then the six indices from the factory's cycle zero
 * (GUIScript.cpp:2022–2043).
 *
 * `svc` selects the game through `DefaultScrollbars`; it used to be omitted and the BG2/EE pair
 * hardcoded, so every non-BG2 game drew BG2's `GUISCRCW` art while `createScrollbarArgs` below
 * held the correct table (r2208, R20-S6-02). A caller that passes no `svc` falls back to the
 * table's own unknown-game row (`scrlbar1`, GUIClasses.py's demo entry).
 * @param {(ref: string) => object|null} getAnimationFactory
 * @param {{gameType?: string}|null} [svc]
 */
export function createScrollbarTemplate(getAnimationFactory, svc = null) {
	// A caller that does not know the game (a bare resource cache, a unit fixture) keeps the
	// BG2/EE template this function used to hardcode; every real session knows its gameType and
	// gets its own row of the table.
	const game = svc?.gameType ? svc : { gameType: "bg2" };
	const { bam, frames: order } = createScrollbarArgs(game);
	const factory = getAnimationFactory(bam);
	if (!factory) {
		Log(
			LogLevel.WARNING,
			"GUIClasses",
			"CreateScrollbarTemplate: no BAM {} for {}",
			bam,
			game.gameType,
		);
		return null;
	}
	const frames = order.map((index) => factory.getFrame(index));
	return frames.every(Boolean) ? new ScrollBar(new Region(), frames) : null;
}

/**
 * GemRB.CreateView (GUIScript.cpp:1985–2004) — the control factory the window
 * scripts call through ReplaceSubview/CreateSubview. Only the view types the
 * ported GUIScripts need are implemented; services are the same seams the
 * concrete control takes (getFont/getAnimationFactory/getGame/getWorldMap/…).
 * `args` names the per-type constructor arguments:
 *   TEXTAREA  { font }
 *   LABEL     { font, text, alignment }
 *   MAP       { label }              — the linked note TextEdit
 *   WORLDMAP  { font, anim, normal, selected, notVisited }
 *   CONSOLE   { textArea, consoleServices } — the history area + Console services
 * @returns {import("../core/GUI/View.js").View}
 */
export function createView(id, type, frame, services = {}, args = {}) {
	let view = null;
	switch (type) {
		case ViewType.BUTTON:
			view = new Button(frame); // GUIScript.cpp:2086–2087
			// Button ctor: SetFont(core->GetButtonFont()) (Button.cpp:23).
			view.font = services.getButtonFont?.() ?? null;
			if (!view.font) Log(LogLevel.WARNING, "GUIClasses", "CreateView: no button font for {}", id);
			break;
		case ViewType.TEXTAREA:
			// GUIScript.cpp:2006 → TextArea.cpp:232 → ScrollView.cpp:99,114–118 (SBGLOB).
			view = new TextArea(frame, args.font ?? null, null, services.getScrollbarTemplate?.());
			view.wholeLines = corrects(services, "WHOLELINES-1");
			break;
		case ViewType.LABEL: {
			// GUIScript.cpp:2012–2020 — Label(rgn, font, text) then SetAlignment.
			const lbl = new Label(frame, args.font ?? null, args.text ?? "");
			lbl.setAlignment(args.alignment ?? 0);
			view = lbl;
			break;
		}
		case ViewType.SCROLLBAR: {
			// GUIScript.cpp:2022–2045 — six frames of the named BAM, by index list.
			const af = services.getAnimationFactory?.(args.bam) ?? null;
			if (!af) {
				Log(LogLevel.ERROR, "GUIClasses", "CreateView: {} BAM not found!", args.bam);
				return null;
			}
			view = new ScrollBar(
				frame,
				(args.frames ?? []).map((index) => af.getFrame(index)),
			);
			break;
		}
		case ViewType.MAP: {
			// GUIScript.cpp:2054 — the note-flag BAM is always FLAG1.
			const flags = services.getAnimationFactory?.("FLAG1") ?? null;
			if (!flags)
				Log(LogLevel.WARNING, "GUIClasses", "CreateView: FLAG1.BAM not found for IE_GUI_MAP");
			const map = new MapControl(frame, flags, services);
			map.LinkedLabel = args.label ?? null;
			view = map;
			break;
		}
		case ViewType.WORLDMAP: {
			// GUIScript.cpp:2070–2076 — no colour args keeps the single-font ctor.
			view = args.normal
				? new WorldMapControl(
						frame,
						args.font ?? null,
						args.normal,
						args.selected,
						args.notVisited,
						services,
					)
				: new WorldMapControl(frame, args.font ?? null, undefined, undefined, undefined, services);
			// GUIScript.cpp:2078–2081 — areaIndicator = bam->GetFrame(0, 0).
			const bam = args.anim ? (services.getAnimationFactory?.(args.anim) ?? null) : null;
			if (bam) view.areaIndicator = bam.getFrame(0, 0);
			else if (args.anim) {
				Log(LogLevel.ERROR, "GUIClasses", "CreateView: {} BAM not found!", args.anim);
			}
			break;
		}
		case ViewType.CONSOLE:
			// GUIScript.cpp:2104–2112 — Console(rgn, GetView<TextArea>(pyta)).
			view = new Console(frame, args.textArea ?? null, args.consoleServices ?? services);
			break;
		default:
			// GUIScript.cpp:2101–2103 — every other type is a bare View.
			view = new View(frame);
			break;
	}
	view.controlId = id;
	return view;
}

/**
 * GView.CreateSubview (GUIClasses.py:154–158) — CreateView, then AddSubview, which
 * moves the scripting reference into the window's group.
 */
export function createSubview(window, newId, type, frame, services = {}, args = {}) {
	const view = createView(newId, type, frame, services, args);
	window.addSubview(view);
	registerScriptableControl(view, newId);
	return view;
}

/** GWindow.DeleteControl (GUIClasses.py:197–200) → RemoveView(view, True)
 * (GUIScript.cpp:1927–1950): the view dies, so its scripting refs clear
 * (View::~View, View.cpp:35–37) and it leaves its superview. */
export function deleteControl(window, id, caller = "GUIClasses") {
	const view = typeof id === "number" ? window.getControl(id) : id;
	if (!view) {
		// Upstream would pass None into RemoveView and trip its own assert.
		Log(LogLevel.WARNING, caller, "DeleteControl: window has no control {}", id);
		return;
	}
	view.clearScriptingRefs?.();
	view.removeFromSuperview();
}

/** GUIClasses.py:15–25 DefaultScrollbars. */
const DefaultScrollbars = Object.freeze({
	bg1: "GUIWSBR",
	bg2: "GUISCRCW",
	bgee: "GUISCRCW",
	bg2ee: "GUISCRCW",
	// r2275 port extension: IWD:EE's CHUs use GUISCRCW in BG2:EE's frame order
	// (0,1,2,3,5,4 on 86 of 108 controls, the same census as BG2:EE's).
	iwdee: "GUISCRCW",
	iwd: "GUISBR",
	how: "GUISBR",
	iwd2: "GBTNSCRL",
	pst: "CGSCRL1",
	// Port extension (GUIClasses.py has no EE PST row; "pstee" is the port's own game type):
	// PST:EE ships PST's CGSCRL1, a 6-frame BAM in pst's default frame order. Without the row
	// the lookup fell back to "scrlbar1", which PST:EE lacks, and no ScrollView got scrollbars.
	pstee: "CGSCRL1",
	demo: "scrlbar1",
});

/** CreateScrollbarARGs (GUIClasses.py:26–39) — the BAM and its frame order. */
export function createScrollbarArgs(svc, bam = null) {
	let frames = [0, 1, 2, 3, 4, 5];
	// iwdee (r2275): same BAM and order as bg2ee — see DefaultScrollbars above.
	if (hasBG2Pages(svc)) frames = [0, 1, 2, 3, 5, 4];
	else if (isBG1(svc)) frames = [0, 1, 2, 3, 6, 7];
	return { bam: bam || (DefaultScrollbars[svc?.gameType] ?? "scrlbar1"), frames };
}

/** GView.CreateScrollBar (GUIClasses.py:179–181) — `(id, frame, bam)`. */
export function createScrollBar(window, control, frame, bam, svc) {
	const view = createView(
		control,
		ViewType.SCROLLBAR,
		new Region(frame.x, frame.y, frame.w, frame.h),
		svc,
		createScrollbarArgs(svc, bam),
	);
	if (!view) return null;
	window.addSubview(view);
	registerScriptableControl(view, control);
	return view;
}

/**
 * The scroll bar a spell or ability page adds for its grid of icons (LUSpellSelection.py:121,155,
 * LUHLASelection.py:79), as control 1000. Port deviation (rule 25; GRIDBAR-1): upstream's place for
 * it is that of the classic window, which in the Enhanced Editions' lies across the third column.
 * There it stands right of the last column. Their control 40 is the bar of the description.
 */
export function addGridScrollBar(window, buttons, classicFrame, svc) {
	const bar = createScrollbarTemplate(
		(ref) => svc.gameData.getFactoryResource(ref, SClassID.IE_BAM_CLASS_ID, true),
		svc,
	);
	if (!bar) {
		Log(LogLevel.WARNING, "GUIClasses", "AddGridScrollBar: scrollbar sprites unavailable");
		return null;
	}
	const frames = buttons.filter(Boolean).map(({ frame }) => frame);
	bar.setFrame(
		corrects(svc, "GRIDBAR-1") && frames.length
			? besideGrid(frames, classicFrame.w)
			: new Region(classicFrame),
	);
	bar.controlId = 1000;
	window.addSubview(bar);
	registerScriptableControl(bar, 1000);
	return bar;
}

/** The strip right of the last column, as high as the grid. */
export function besideGrid(frames, width) {
	const top = Math.min(...frames.map(({ y }) => y));
	const right = Math.max(...frames.map(({ x, w }) => x + w));
	const bottom = Math.max(...frames.map(({ y, h }) => y + h));
	return new Region(right + 6, top, width, bottom - top);
}

/** GView.CreateButton (GUIClasses.py:175–177) — `(id, x, y, w, h)`. */
export function createButton(window, control, x, y, w, h, services = {}) {
	return createSubview(window, control, ViewType.BUTTON, new Region(x, y, w, h), services);
}

/** GView.SetSize (GUIClasses.py:112–116) — resize the view, keep its position. */
export function setSize(view, w, h) {
	const f = view.frame;
	view.setFrame(new Region(f.x, f.y, w, h));
	return view;
}

/**
 * Port addition — put a 2DA cell on a control. Upstream hands the cell straight to
 * `SetText`, which takes a **strref** and resolves it while drawing; the port draws text
 * that is already resolved, so a numeric cell is looked up in the TLK here and a textual
 * one (a `LOWER`/`NAME` label, or the `*` default marker) is used as it is. Every chargen
 * page that fills buttons from a table goes through this one helper.
 *
 * @param {object} view the control to label
 * @param {string|number|null|undefined} value the table cell
 * @param {(ref: number) => string} getString the facade's TLK lookup
 * @returns {object|null} the view
 */
export function setCellText(view, value, getString) {
	const text = typeof value === "number" ? (getString?.(value) ?? "") : String(value ?? "");
	view?.setText?.(text);
	return view;
}

/** GView.SetPos (GUIClasses.py:118–122) — move the view, keep its size. */
export function setPos(view, x, y) {
	const f = view.frame;
	view.setFrame(new Region(x, y, f.w, f.h));
	return view;
}

/** GView.CreateTextArea (GUIClasses.py:183–185) — `(id, x, y, w, h, font)`. */
export function createTextArea(window, control, x, y, w, h, font = null, services = {}) {
	return createSubview(window, control, ViewType.TEXTAREA, new Region(x, y, w, h), services, {
		font,
	});
}

/**
 * GWindow.ReparentSubview (GUIClasses.py:221–231). Reparenting assumes the same
 * window: the view leaves its superview, its frame shifts into the new parent's
 * coordinate space, then it rejoins under the same control id. Upstream calls
 * `newparent.AddSubview(view, None, newID)`, so the scripting ref is the id the
 * view already carried (`view.ID & 0xffffffff`) — the port re-registers it the
 * same way CreateSubview does.
 * @returns {import("../core/GUI/View.js").View} the reparented view
 */
export function reparentSubview(window, view, newParent) {
	if (!view || !newParent) {
		Log(LogLevel.WARNING, "GUIClasses", "ReparentSubview: missing view or new parent");
		return null;
	}
	const newId = view.controlId & 0xffffffff;
	// RemoveSubview(view) → GemRB.RemoveView(view, False) (GUIScript.cpp:1951–1958): the
	// view's own ref moves to the "__DEL__" group before it leaves its superview, so the
	// AddSubview below can register the same id again. Skipping it left the old ref in
	// place and the re-registration was refused (CHU-5).
	const ref = view.firstScriptingRef?.() ?? null;
	if (ref) view.removeScriptingRef(ref);
	else Log(LogLevel.WARNING, "GUIClasses", "ReparentSubview: view {} has no scripting ref", newId);
	view.removeFromSuperview();
	const parentFrame = newParent.frame;
	const frame = view.frame;
	view.setFrame(new Region(frame.x - parentFrame.x, frame.y - parentFrame.y, frame.w, frame.h));
	newParent.addSubview(view);
	registerScriptableControl(view, newId);
	return view;
}

/**
 * GWindow.CreateLabel (GUIClasses.py:171–173): a label child at an explicit
 * frame, `(id, x, y, w, h, font, text, alignment)`.
 *
 * `font` is what the GUIScripts pass — a fonts.2da **resref** like `"REALMS"`/`"FONTDLG"`, which the
 * C binding resolves itself (`Case IE_GUI_LABEL: … new Label(rgn, core->GetFont(ResRefFromPy(font)), …)`,
 * GUIScript.cpp:2009–2020). An already-resolved Font is accepted too, so callers that thunk one are not
 * forced to change; a resref that is not in the map is logged and leaves the label font-less rather than
 * throwing (rule 12).
 */
export function createWindowLabel(window, labelId, x, y, w, h, font, text, align) {
	const resolved = typeof font === "string" ? resolveFont(font) : (font ?? null);
	const label = new Label(new Region(x, y, w, h), resolved, text);
	label.controlId = labelId;
	label.setAlignment(align);
	window.addSubview(label);
	return label;
}

/** Interface::GetFont (Interface.cpp:1670–1677) with a named miss (rule 12). */
function resolveFont(resref) {
	const font = getFont(resref);
	if (!font)
		Log(LogLevel.WARNING, "GUIClasses", "CreateLabel: font {} is not in fonts.2da", resref);
	return font;
}

/**
 * GUIClasses.py:145–158 GWindow.ReplaceSubview + CreateSubview — remove the old
 * view (clearing its refs), build the replacement at the same id and frame, then
 * alias it back under the window's group. `makeView(id, frame)` builds the view.
 */
export function replaceSubview(window, id, makeView) {
	const subview = window?.getControl?.(id) ?? null;
	if (!subview) {
		Log(LogLevel.ERROR, "GUIClasses", "ReplaceSubview: window has no control {}", id);
		return null;
	}
	const newId = subview.controlId & 0xffffffff;
	const f = subview.frame;
	const frame = new Region(f.x, f.y, f.w, f.h);
	const parent = subview.superView;
	const view = makeView(newId, frame);
	// GUIClasses.py:150–152 — RemoveView(subview, True) FIRST, then CreateSubview →
	// AddSubview with no sibling = back of subViews (the replacement loses the old
	// view's z-index)
	subview.removeFromSuperview();
	subview.clearScriptingRefs?.();
	parent.addSubview(view);
	registerScriptableControl(view, newId);
	return view;
}
