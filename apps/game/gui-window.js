// SPDX-License-Identifier: GPL-2.0-or-later
// Host game-UI renderer: decode a CHU window (background MOS and controls)
// into a canvas using the ported CHUImporter/Font/BAM/MOS pipeline. This is
// the view projection of the engine's GUI model (rule 5); the engine owns the controls.

import {
	aiPress,
	BitOp,
	ButtonFlags,
	ButtonState,
	bindActionsWindow,
	bindContainer,
	bindLoadWindow,
	bindMenuWindow,
	bindMessageWindow,
	bindOptionsWindow,
	bindPortraitWindow,
	bindRecordsWindow,
	bindSaveWindow,
	bindStoreShoppingWindow,
	bindStoreStealWindow,
	CHUImporter,
	CONTAINER_WINDOW_ID,
	ControlAction,
	ControlType,
	closeContainerWindow,
	closeInventoryWindow,
	closeTopWindow,
	createWindowFromChu,
	EventMgr,
	EventType,
	extToType,
	GEM_KEY,
	GEM_MB,
	gameplayOptionDefaults,
	getDraggedItem,
	getScriptingView,
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
	initInventoryWindow,
	isBG1,
	isBG2,
	isBG2OrEE,
	isGemRBDemo,
	isIWD1,
	isIWD2,
	isPST,
	isTOB,
	LabelFlags,
	LOG_LEVEL,
	loadCommonTables,
	ModalShadow,
	mainLogger,
	onDropItemToPC,
	openInventoryWindow,
	openLoadWindow,
	openSaveWindow,
	openStoreWindow,
	Point,
	parseChu,
	Region,
	restPress,
	SClassID,
	ScrollView,
	SearchmapPoint,
	STRING_FLAGS,
	SV_HEIGHT,
	SV_WIDTH,
	selectionChanged,
	setCurrentDateTokens,
	TextContainer,
	TextEditFlags,
	toggleInventoryWindow,
	toggleJournalWindow,
	toggleMapWindow,
	toggleOptionsWindow,
	togglePriestWindow,
	toggleRecordsWindow,
	toggleSpellWindow,
	updateActorDescription,
	updateInventoryWindow,
	ViewFlags,
	viewAddAlias,
	WindowAction,
	WindowFlags,
	WindowManager,
	WindowPosition,
} from "@grb/engine";
import { createCanvasVideo } from "@grb/platform-web/canvas-video";
import { keyEventFromDom, modifiersFromDom } from "@grb/platform-web/input";

function glyphCanvas(glyph) {
	const { pixels, size } = glyph;
	if (!pixels || size.w <= 0 || size.h <= 0) return null;
	const canvas = document.createElement("canvas");
	canvas.width = size.w;
	canvas.height = size.h;
	const clamped = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.length);
	canvas.getContext("2d").putImageData(new ImageData(clamped, size.w, size.h), 0, 0);
	return canvas;
}

const labelFontCache = new WeakMap();
let nextLabelFont = 0;

/** Interface::LoadFonts (Interface.cpp:1246–1284). The browser rasterizes the preferred TTF. */
async function loadLabelFonts(eng, controls) {
	let cache = labelFontCache.get(eng);
	if (!cache) {
		cache = new Map();
		labelFontCache.set(eng, cache);
	}
	const refs = new Set(
		controls.filter((c) => c.type === ControlType.LABEL).map((c) => c.font.toUpperCase()),
	);
	const table = eng.gameData.loadTable("fonts", true);
	const fonts = new Map();
	if (!table) return fonts;
	const refColumn = table.getColumnIndex("RESREF");
	const nameColumn = table.getColumnIndex("FONT_NAME");
	const sizeColumn = table.getColumnIndex("PX_SIZE");
	const flagsColumn = table.getColumnIndex("FLAGS");
	await Promise.all(
		Array.from({ length: table.getRowCount() }, async (_, row) => {
			const ref = table.queryField(row, refColumn).toUpperCase();
			if (!refs.has(ref) || table.queryFieldSigned(row, flagsColumn) & 1) return;
			const name = table.queryField(row, nameColumn);
			if (!cache.has(name)) {
				cache.set(
					name,
					(async () => {
						try {
							const bytes = await eng.scheduler.getBytes(name, extToType("ttf"));
							if (!bytes) return null; // ResourceManager.cpp:194–213 falls back to BAM
							const face = await new FontFace(`grb-chu-${++nextLabelFont}`, bytes).load();
							document.fonts.add(face);
							return face.family;
						} catch (error) {
							mainLogger.warning("GUI", "Could not load CHU font {}: {}", name, error.message);
							return null;
						}
					})(),
				);
			}
			const family = await cache.get(name);
			const size = table.queryFieldSigned(row, sizeColumn);
			if (family && size > 0) fonts.set(ref, { family, size });
		}),
	);
	return fonts;
}

/** ScrollView.cpp:65–84 clips children of ContentView to each scroll viewport. */
function clipToContent(view, frame) {
	let visible = frame;
	let child = view;
	for (let parent = child.superView; parent; parent = parent.superView) {
		if (!parent.isVisible()) return new Region();
		if (parent instanceof ScrollView && child === parent.contentView) {
			const viewport = parent.contentRegion();
			visible = visible.intersect(
				new Region(parent.convertPointToWindow(viewport.origin), viewport.size),
			);
		}
		child = parent;
	}
	return visible;
}

/** Project the engine's wrapped lines and scroll offset into clipped DOM text. */
function mountTextArea(overlay, area, id) {
	const { scrollview, textContainer } = area;
	const { margin, font } = textContainer;
	const clip = document.createElement("div");
	clip.className = "chu-text-area";
	clip.id = id;
	clip.setAttribute("role", "region");
	clip.setAttribute("aria-label", "Text area");
	clip.dataset.controlId = area.controlId;
	clip.style.lineHeight = `${font.LineHeight}px`;
	clip.style.fontSize = `${Math.max(1, font.LineHeight - 1)}px`;
	if (area.textColor) {
		const { r, g, b } = area.textColor;
		clip.style.color = `rgb(${r}, ${g}, ${b})`;
	}
	const content = document.createElement("div");
	let lines;
	clip.appendChild(content);
	// SpanSelector projection: selectable dialog/listbox option rows below the text.
	const optionsEl = document.createElement("div");
	optionsEl.className = "chu-text-options";
	let selector;
	clip.appendChild(optionsEl);
	overlay.appendChild(clip);
	return () => {
		if (selector !== area.selectOptions) {
			selector = area.selectOptions;
			optionsEl.replaceChildren();
			if (selector) {
				selector.spans.forEach((span, idx) => {
					const row = document.createElement("button");
					row.type = "button";
					row.className = "chu-text-option";
					row.style.top = `${selector.frame.y + span.frame.y}px`;
					row.textContent = span.text;
					row.addEventListener("click", () => selector.makeSelection(idx));
					row.addEventListener("mouseenter", () => selector.hover(span));
					row.addEventListener("mouseleave", () => selector.clearHover());
					optionsEl.appendChild(row);
				});
			}
		}
		if (selector) {
			for (const [idx, row] of [...optionsEl.children].entries()) {
				const span = selector.spans[idx];
				const c = span?.fgColor;
				row.style.color = c ? `rgb(${c.r}, ${c.g}, ${c.b})` : "";
			}
		}
		if (lines !== textContainer.lines) {
			lines = textContainer.lines;
			content.replaceChildren(
				...lines.map(({ start, end, y }) => {
					const row = document.createElement("div");
					row.style.top = `${y}px`;
					// GemMarkup colored runs (TextContainer.segments) over the line.
					const segs = textContainer.segments;
					if (!segs.length) {
						row.textContent = textContainer.text.slice(start, end).replace(/[\r\n]/gu, "");
						return row;
					}
					for (const seg of segs) {
						if (seg.end <= start) continue;
						if (seg.start >= end) break;
						const s = Math.max(start, seg.start);
						const e = Math.min(end, seg.end);
						const piece = textContainer.text.slice(s, e).replace(/[\r\n]/gu, "");
						if (!piece) continue;
						if (seg.color) {
							const span = document.createElement("span");
							const { r, g, b } = seg.color;
							span.style.color = `rgb(${r}, ${g}, ${b})`;
							span.textContent = piece;
							row.appendChild(span);
						} else {
							row.appendChild(document.createTextNode(piece));
						}
					}
					return row;
				}),
			);
		}
		const region = scrollview.contentRegion();
		const origin = scrollview.convertPointToWindow(region.origin);
		const visible = clipToContent(
			area,
			new Region(origin.x, origin.y + margin.top, region.w, region.h - margin.top - margin.bottom),
		);
		clip.hidden = !area.isVisible() || visible.size.isInvalid();
		if (clip.hidden) return;
		clip.style.left = `${visible.x}px`;
		clip.style.top = `${visible.y}px`;
		clip.style.width = `${visible.w}px`;
		clip.style.height = `${visible.h}px`;
		const p = textContainer.convertPointToWindow(new Point());
		content.style.transform = `translate(${p.x + margin.left - visible.x}px, ${p.y - visible.y}px)`;
		optionsEl.style.transform = content.style.transform;
	};
}

/** Browser focus sits above the painted bar; values and movement stay in the engine. */
function mountScrollbar(overlay, win, bar, textId) {
	const target = document.createElement("div");
	target.className = "chu-scrollbar";
	if (bar.controlId != null) target.dataset.controlId = bar.controlId;
	target.tabIndex = 0;
	target.setAttribute("aria-label", "Scrollbar");
	if (textId) {
		target.setAttribute("role", "scrollbar");
		target.setAttribute("aria-controls", textId);
		target.setAttribute("aria-orientation", "vertical");
	} else {
		target.setAttribute("role", "group");
	}
	target.addEventListener("focus", () => win.setFocused(bar));
	overlay.appendChild(target);
	return () => {
		const origin = bar.convertPointToWindow(new Point());
		const visible = clipToContent(bar, new Region(origin, bar.frame.size));
		target.hidden = !bar.isVisible() || visible.size.isInvalid();
		if (target.hidden) return;
		target.tabIndex = bar.isDisabled() ? -1 : 0;
		target.style.left = `${visible.x}px`;
		target.style.top = `${visible.y}px`;
		target.style.width = `${visible.w}px`;
		target.style.height = `${visible.h}px`;
		if (textId) {
			target.setAttribute("aria-valuemin", bar.min);
			target.setAttribute("aria-valuemax", bar.max);
			target.setAttribute("aria-valuenow", bar.value);
		}
	};
}

function mountCaption(
	overlay,
	win,
	control,
	activate,
	getString,
	iconButton = false,
	nativeFont,
	keepDisabled = false,
) {
	const button = control.ControlType === ControlType.BUTTON;
	const target = document.createElement(button ? "button" : "div");
	target.className = button ? "chu-button" : "chu-label";
	if (button) {
		target.type = "button";
		target.dataset.controlId = control.controlId;
		target.addEventListener("focus", () => win.setFocused(control));
		target.addEventListener("click", (event) => {
			// Native Space and assistive activation follow the engine's focused action.
			if (event.detail === 0) activate(control);
		});
	} else {
		const a = control.alignment;
		target.style.textAlign =
			a & IE_FONT_ALIGN_RIGHT ? "right" : a & IE_FONT_ALIGN_CENTER ? "center" : "left";
		target.style.alignContent =
			a & IE_FONT_ALIGN_TOP ? "start" : a & IE_FONT_ALIGN_BOTTOM ? "end" : "center";
		if (nativeFont) {
			target.style.fontFamily = nativeFont.family;
			target.style.fontSize = `${nativeFont.size}px`;
			if (control.flags & LabelFlags.UseColor && control.textColor) {
				const { r, g, b } = control.textColor;
				target.style.color = `rgb(${r}, ${g}, ${b})`;
			}
		} else if (control.font) {
			target.style.fontSize = `${Math.max(1, control.font.LineHeight - 1)}px`;
		}
	}
	overlay.appendChild(target);
	return () => {
		const p = control.convertPointToWindow(new Point());
		const frame = clipToContent(control, new Region(p, control.frame.size));
		const action =
			!iconButton ||
			control.supportsAction(ControlAction.Click) ||
			control.supportsAction(ControlAction.RightClick) ||
			control.supportsAction(ControlAction.DragDropDest);
		target.hidden =
			(!action && !(keepDisabled && control.tooltip)) ||
			!control.isVisible() ||
			frame.size.isInvalid();
		const caption = button ? control.buttonText() : control.text;
		target.textContent = iconButton ? "" : caption;
		const portrait = control.portrait;
		if (portrait) {
			target.dataset.partySlot = control.value;
			target.classList.add("chu-portrait");
			target.textContent = `${portrait.hp}/${portrait.maxHP}`;
			target.setAttribute("aria-pressed", String(portrait.selected));
		}
		if (iconButton) {
			const tip = control.tooltip;
			const name = (typeof tip === "number" ? getString(tip) : tip) || caption;
			// The authored hint is WindowManager::DrawMouse/DrawTooltip state drawn on
			// the GUI buffer (WindowManager.cpp:531–585); the native title= stand-in is
			// retired with hover routing (rule 13). aria-label stays as the host's own
			// accessibility API (rule 6), not a visual hint.
			if (name) target.setAttribute("aria-label", name);
			else target.removeAttribute("aria-label");
		}
		if (button) {
			target.disabled = control.isDisabled() || !action;
			if (control.flags & ButtonFlags.CHECKBOX) {
				target.setAttribute("aria-pressed", String(control.state === ButtonState.SELECTED));
			}
		}
		target.style.inset = `${frame.y}px auto auto ${frame.x}px`;
		target.style.width = `${frame.w}px`;
		target.style.height = `${frame.h}px`;
	};
}

/** The engine Slider owns the authored knob geometry and all input. */
function mountSlider(layer, win, control) {
	const target = document.createElement("div");
	target.className = "chu-slider";
	target.dataset.controlId = control.controlId;
	target.setAttribute("role", "slider");
	target.setAttribute("aria-label", control.tooltip || "Slider");
	target.setAttribute("aria-valuemin", 0);
	target.setAttribute("aria-valuemax", Math.max(0, control.knobStepsCount - 1));
	target.addEventListener("focus", () => win.setFocused(control));
	layer.appendChild(target);
	return () => {
		const origin = control.convertPointToWindow(new Point());
		const frame = clipToContent(control, new Region(origin, control.frame.size));
		target.hidden = !control.isVisible() || frame.size.isInvalid();
		target.tabIndex = control.isDisabled() ? -1 : 0;
		target.setAttribute("aria-disabled", String(control.isDisabled()));
		target.setAttribute("aria-valuenow", control.getPosition());
		target.style.inset = `${frame.y}px auto auto ${frame.x}px`;
		target.style.width = `${frame.w}px`;
		target.style.height = `${frame.h}px`;
	};
}

/** CHU geometry with native text entry, selection and IME. */
function mountTextEdit(layer, win, control, repaint, label) {
	const multiline = control.ControlType === ControlType.TEXTAREA;
	const input = document.createElement(multiline ? "textarea" : "input");
	if (!multiline) {
		input.type = "text";
		// The mock input mirrors the engine buffer (TextEdit.h:39,63–64).
		input.maxLength = control.max;
		if (control.flags & TextEditFlags.Numeric) input.inputMode = "numeric";
	}
	input.className = "chu-edit";
	input.dataset.controlId = control.controlId;
	input.setAttribute("aria-label", label);
	if (control.font) input.style.fontSize = `${Math.max(1, control.font.LineHeight - 1)}px`;
	if (control.textColor) {
		const { r, g, b } = control.textColor;
		input.style.color = `rgb(${r}, ${g}, ${b})`;
	}
	input.addEventListener("focus", () => win.setFocused(control));
	let composing = false;
	const edit = () => {
		if (composing) return;
		if (control.flags & TextEditFlags.Numeric) input.value = input.value.replace(/\D/gu, "");
		control.setText(input.value);
		repaint();
	};
	input.addEventListener("input", (event) => {
		if (!event.isComposing) edit();
	});
	input.addEventListener("compositionstart", () => {
		composing = true;
	});
	input.addEventListener("compositionend", () => {
		composing = false;
		edit();
	});
	layer.appendChild(input);
	return () => {
		const origin = control.convertPointToWindow(new Point());
		const frame = clipToContent(control, new Region(origin, control.frame.size));
		input.hidden = !control.isVisible() || frame.size.isInvalid();
		input.disabled = control.isDisabled();
		const text = control.queryText();
		const value = multiline ? text.replace(/\r\n?/gu, "\n") : text;
		if (!composing && input.value !== value) input.value = value;
		input.style.inset = `${frame.y}px auto auto ${frame.x}px`;
		input.style.width = `${frame.w}px`;
		input.style.height = `${frame.h}px`;
	};
}

function tabStops(layer) {
	return [
		...layer.querySelectorAll('[tabindex="0"], .chu-button:enabled, .chu-edit:enabled'),
	].filter((element) => !element.hidden);
}

/** Render a CHU window's background + controls to a canvas (engine GUI model → view). */
/**
 * openHudCanvas (r1019) — the engine-drawn HUD: OptionsWin (window 0) and
 * PortraitWin (window 1) live on ONE WindowManager + EventMgr and are drawn
 * straight onto the game canvas by WindowManager::DrawWindows (r1017) with the
 * ported Button/ScrollBar/Label DrawSelf chains (r1018). Placement is the
 * upstream LoadWindow anchor law: Window::SetPosition (Window.cpp:262–280) —
 * WINDOW_LEFT|WINDOW_VCENTER for OptionsWin (MessageWindow.py:52/54) and
 * WINDOW_RIGHT|WINDOW_VCENTER for PortraitWin (PortraitWindow.py:255); GemRB
 * never scales GUI, so the panes keep their authored CHU size.
 *
 * WindowManager composes the ported window buffers onto the game canvas
 * (r1022). The interim portrait overlay (dead tint, HP damage flash, status icon
 * rows) remains host-painted in paintPortraits until the engine owns it.
 */
export async function openHudCanvas(eng, chuName, services = {}) {
	const chuBytes = await eng.scheduler.getBytes(chuName, extToType("chu"));
	if (!chuBytes) {
		mainLogger.event(LOG_LEVEL.WARNING, "GUI", { chuName }, "CHU resource unavailable");
		return null;
	}
	const chu = parseChu(chuBytes, chuName);
	const winIndexFor = (id) => chu.windows.findIndex((window) => window.windowId === id);
	const menuIndex = winIndexFor(0);
	const partyIndex = winIndexFor(1);
	if (menuIndex < 0 || partyIndex < 0) {
		mainLogger.event(
			LOG_LEVEL.WARNING,
			"GUI",
			{ chuName },
			"authored HUD windows 0/1 missing from CHU",
		);
		return null;
	}

	// BAM fonts and TLK strings warm up through the same seams as the DOM path
	// (Interface::GetFont, Interface.cpp:1665–1672; ResourceManager lazy loads).
	const hudWindows = [chu.windows[menuIndex], chu.windows[partyIndex]];
	const labelControls = hudWindows
		.flatMap((win) =>
			chu.controls.slice(win.firstControlIndex, win.firstControlIndex + win.controlCount),
		)
		.filter((c) => c && c.type === ControlType.LABEL);
	await Promise.all([
		loadLabelFonts(eng, chu.controls.filter(Boolean)),
		Promise.all(
			[...new Set(labelControls.map((c) => c.textStrRef))].map((ref) =>
				eng.prefetchString?.(ref).catch(() => {}),
			),
		),
	]);

	const hasFeature = eng.gameData.services.hasFeature;
	// ONE window stack for the canvas panes: OptionsWin and PortraitWin sit in
	// the same stack exactly like upstream, where both live in the WindowManager
	// the game window shares. getScreenSize feeds WindowManager::ScreenSize
	// (WindowManager.h:141) → Window::SetPosition anchors (Window.cpp:266).
	const manager = new WindowManager({
		getMouseScrollSpeed: () => eng.getMouseScrollSpeed(),
		getDraggedItem: () => getDraggedItem(eng.gameData),
		// Window.cpp:580–592 hands the right-press that hit no live control to
		// Interface::ResetActionBar (Interface.h:723–727); boot owns the dictionary
		// and the event flag, so the reset arrives through the boot result.
		resetActionBar: () => eng.resetActionBar(),
		// DI seams for the ported Button/ScrollBar draw chain (GetMilliseconds /
		// HasFeature — Button.cpp:100, 113): the engine has no global core.
		getMilliseconds: () => Date.now(),
		hasFeature,
		// WindowManager.cpp:483–490 reads core->GetGameControl() for the PST overhead
		// hint lift — the DI seam for that core global (rule 14).
		getGameControl: () => services.gameControl ?? null,
		// WindowManager.cpp:796–799 loads the STON* frame edges through
		// gamedata->GetResourceHolder<ImageMgr>(ref)->GetSprite2D() — the seam for it.
		getImageMgr: (ref) => eng.cache.peekImageMgr?.(ref) ?? null,
		getScreenSize: services.getScreenSize,
		// The host already pushes its world raster below the GUI buffers. Keep the
		// real gameWin in the input/cursor chain without drawing an empty buffer over it.
		gameWindowDrawnExternally: true,
		// WindowManager.cpp:37 tooltip(core->CreateTooltip()) — Interface builds it
		// from the TooltipFont/TooltipBack config and the GUIColors (r1020).
		createTooltip: () => eng.createTooltip?.() ?? null,
	});
	const events = new EventMgr({
		windowManager: manager,
		getMilliseconds: () => Date.now(),
	});
	// WindowManager::eventMgr (WindowManager.h:76) — Button::SetHotKey(..., global)
	// and the manager's own hotkey dispatch reach the EventMgr the host feeds.
	manager.setEventMgr(events);
	// GlobalTimer::DoFadeStep mutates WindowManager::FadeColor; the host's HUD
	// manager is the one DrawWindows reads, not the temporary boot-time seam.
	if (eng.timer) eng.timer.services.windowManager = manager;
	// Interface.cpp:564,878–882 — alias the game window and attach the View-derived
	// GameControl before the CHU panes load. World events and cursors then use the
	// same WindowManager chain as every other view.
	viewAddAlias(manager.gameWin, "GAMEWIN", 0, true);
	const gameControl = services.gameControl;
	if (gameControl) {
		manager.gameWin.addSubviewInFrontOfView(gameControl);
		manager.gameWin.setDisabled(false);
		manager.gameWin.setVisible(true);
		// GameControl.cpp:116–118 — global mouse motion and TAB/ESCAPE taps observe
		// every event after WindowManager and cannot consume it (EventMgr.cpp:317–330).
		events.registerEventMonitor((e) => gameControl.onGlobalMouseMove(e), 1 << EventType.MouseMove);
		events.registerEventMonitor((e) => gameControl.dispatchEvent(e), 1 << EventType.KeyDown);
	}
	// Interface::GetFont seam + BAM-cache fallback, same as the DOM path.
	const getFont = (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null;
	// ONE service set for both CHU window builders: the host's direct panes below
	// and the CHUImporter the GUIScript LoadWindow seam uses (r1053).
	const windowCreateServices = {
		windowManager: manager,
		getString: (r) => eng.getString(r),
		getFont,
		// Button ctor's SetFont(core->GetButtonFont()) (Button.cpp:24).
		getButtonFont: () => eng.getButtonFont?.() ?? null,
		getBackgroundSprite: eng.cache.peekMosSprite,
		getAnimationFactory: eng.cache.peekBamFactory,
		scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
		hasFeature,
		// GUIFactory::LoadWindowPack (GUIFactory.cpp:14–22) needs the pack's bytes:
		// the synchronous GameData read mirrors ResourceManager::GetResourceStream
		// (ResourceManager.cpp:166), the same lazy read the GUIScript LoadWindow
		// binding goes through upstream (no prefetch, rule 11).
		getBytes: (ref, type) => eng.scheduler.getBytesSync?.(ref, type) ?? null,
	};
	const createWindow = (index) => createWindowFromChu(chu, index, windowCreateServices);
	// WindowManager::SetGUIFactory (WindowManager.h) hands the window stack its CHU
	// reader, so GUIScript LoadWindow (GUIScript.cpp:503–533 → WindowManager.cpp:87–100)
	// opens authored pack windows — GUICommon window 8 (Container.py) first — on this
	// same manager and the game's draw loop paints them (rule 11: one window stack).
	manager.setGUIFactory(new CHUImporter(windowCreateServices));
	const menuWin = createWindow(menuIndex);
	const partyWin = createWindow(partyIndex);
	// WindowManager::LoadWindow (WindowManager.cpp:87–100): after the CHU load
	// comes SetPosition(pos) — the authored x/y in the CHU are ignored.
	menuWin.setPosition(WindowPosition.Left | WindowPosition.Vmid);
	partyWin.setPosition(WindowPosition.Right | WindowPosition.Vmid);
	// All four HUD windows load borderless and event-ignoring in the GUIScripts
	// (OptionsWin — MessageWindow.py:55, PortraitWin — PortraitWindow.py:263);
	// the flag keeps them out of GetFocusWindow (WindowManager.cpp:341) while their
	// buttons still take clicks (Window.cpp:257 keeps a window itself receiving).
	const hudWindowFlags = WindowFlags.Borderless | ViewFlags.IgnoreEvents;
	menuWin.setFlags(hudWindowFlags, BitOp.OR);
	partyWin.setFlags(hudWindowFlags, BitOp.OR);

	// MessageWindow.py:22–47 — the medium message pane (12) sits on the action bar
	// (3); both load WINDOW_BOTTOM|WINDOW_HCENTER and the pane is lifted by the
	// bar's height so the two stack bottom-center. Created after the side panes so
	// they stay behind them in the window list (front = first created), and the
	// dialog continue button (9) is created later still, exactly like upstream's
	// "Dialog button shouldnt be in front" (GUIWORLD.py:41–47).
	const msgIndex = winIndexFor(12);
	const actIndex = winIndexFor(3);
	const dlgIndex = winIndexFor(9);
	const msgWin = msgIndex >= 0 ? createWindow(msgIndex) : null;
	const actWin = msgWin && actIndex >= 0 ? createWindow(actIndex) : null;
	if (msgWin && actWin) {
		// MessageWindow.py:27,43 — both panes are borderless and ignore events at
		// the window level; their controls still get the events (Window.cpp:257).
		msgWin.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
		actWin.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
		// MessageWindow.py:49 MessageWindow.SetPos(x, y - ActionsWin.height).
		msgWin.setFrameOrigin(new Point(msgWin.frame.x, msgWin.frame.y - actWin.frame.h));
		msgWin.setFlags(hudWindowFlags, BitOp.OR);
		actWin.setFlags(hudWindowFlags, BitOp.OR);
	}
	const bottomServices = services.bottom ?? null;
	const messageBinding =
		msgWin &&
		bindMessageWindow(msgWin, {
			game: eng.game,
			pack: chuName,
			getBackgroundSprite: eng.cache.peekMosSprite,
			// MWinBG probes HasResource(bg, RES_MOS) (MessageWindow.py:112).
			hasResource: (name) => Boolean(eng.gameData?.exists?.(name, SClassID.IE_MOS_CLASS_ID, true)),
			isAnyEE: eng.isEE,
			optionsWin: menuWin,
			portraitWin: partyWin,
			actionsWin: actWin,
			maxWidth: msgWin.frame.w,
			onPaneChange: () => bottomServices?.onPaneChange?.(),
		});
	const actionsBinding =
		actWin &&
		bindActionsWindow(actWin, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: eng.isEE,
			getFont,
			getString: (ref) => eng.getString(ref),
			gc: eng.control ?? services.gameControl,
			vars: eng.dictionary,
			pressQuickWeapon: (actor, slot) => eng.pressQuickWeapon(actor, slot),
			spellCast: (actor, type, spell) => eng.spellCast(actor, type, spell),
			useItem: (actor, slot, header, force) => eng.useItem(actor, slot, header, force),
			playSound: bottomServices?.playSound,
		});
	// DialogHandler.cpp:112,166 disables NOT_DLG windows outside a dialogue; the
	// host also blocks the bar while a top window owns the game.
	const syncActionInput = () =>
		Boolean(actWin) &&
		actWin.setFlags(
			ViewFlags.Disabled,
			(bottomServices?.canUseActions?.() ?? true) ? BitOp.NAND : BitOp.OR,
		);
	let dialogWin = null;
	/** GUIWORLD.py OpenDialogButton (GUIWORLD.py:25–47) — the continue/end button
	 * (GUIW 9) sits at the message window's bottom edge; demo builds shift it up
	 * by its own height. */
	const openDialogButton = () => {
		if (dialogWin) return dialogWin;
		if (!msgWin || dlgIndex < 0) return null;
		const win = createWindow(dlgIndex);
		win.setFlags(ViewFlags.IgnoreEvents, BitOp.OR); // GUIWORLD.py:27
		const mf = msgWin.frame;
		const offset = eng.gameType === "demo" ? win.frame.h : 0;
		win.setFrameOrigin(new Point(mf.x, mf.y + mf.h - offset));
		// The CHU button font field is empty; GemRB draws the label in the standard font.
		win.getControl(0).font = getFont("NORMAL");
		// GUIWORLD.py:40–47 — "Dialog button shouldnt be in front": raise the
		// options and portrait panes over the just-created continue button.
		manager.focusWindow(menuWin);
		manager.focusWindow(partyWin);
		dialogWin = win;
		return win;
	};
	const closeDialogButton = () => {
		if (!dialogWin) return;
		dialogWin.close();
		dialogWin = null;
	};
	syncActionInput();

	const hud = services.hud;
	// Interface::GetView (known windows the GUIScripts query). The host's DOM top
	// windows only need a truthy stand-in: the ported laws test truthiness
	// (PortraitWindow.py:389–392).
	const HOST_VIEW = Object.freeze({});
	const hudView = (name) => {
		switch (name) {
			case "GAMEWIN":
				return manager.gameWin;
			case "OPTWIN":
				return menuWin;
			case "PORTWIN":
				return partyWin;
			case "ACTWIN":
				return actWin;
			case "MSGWIN":
				return msgWin;
			default:
				break;
		}
		const active = hud?.getActive?.(); // GUICommonWindows guiActiveKey analogue
		if (name === "WIN_INV") return active === "inventory" || active === "store" ? HOST_VIEW : null;
		if (name === "WIN_STORE") return active === "store" ? HOST_VIEW : null;
		if (name === "WIN_RECORD") return active === "record" ? HOST_VIEW : null;
		// WINHEAL and the other authored windows have no host stand-in yet; the laws
		// treat that as closed (documented deviation, r1037).
		return null;
	};
	/** GamePause (GUIScript.cpp:10138–10160): 0 off, 1 on, 2 toggle, 3 query;
	 * bit 0 is quiet and bit 1 is forced. */
	const gamePause = (mode = 0, flags = 0) => {
		if (mode === 3) return eng.isPaused() ? 1 : 0;
		const on = mode === 2 ? !eng.isPaused() : mode === 1;
		eng.setPause(on, {
			quiet: Boolean(flags & 1),
			forced: Boolean(flags & 2),
		});
		return eng.isPaused() ? 1 : 0;
	};
	const getTopWindow = () => getScriptingView("WIN_TOP", 0) ?? null;
	const hasTopWindow = () => Boolean(getTopWindow() || manager.modalWindow());
	const getSingleSelection = () =>
		hasTopWindow() ? eng.game.getSelectedPCSingle() : (hud?.getSingleSelection?.() ?? null);
	/** GetSystemVariable (GUIScript.cpp:7481–7494) — the screen dimensions the GUI
	 * scripts ask for; anything else is reported and answered with 0 (rule 12). */
	const getSystemVariable = (id) => {
		const size = services.getScreenSize?.() ?? { w: 0, h: 0 };
		if (id === SV_WIDTH) return size.w ?? 0;
		if (id === SV_HEIGHT) return size.h ?? 0;
		mainLogger.warning("GUI", "GetSystemVariable({}) unsupported by the host", id);
		return 0;
	};
	// GameCheck.py:13–63 probes. The ported scripts read them two ways — the
	// GameCheck functions over svc.gameType (Container.js) and plain fields
	// (svc.isIWD2 in Clock.js) — so both are derived from the same GameCheck law
	// here and can never disagree.
	const gameProbe = { gameType: eng.gameType };
	/** The ported GUIScripts' GemRB-module seam (see GUIScripts/Container.js's
	 * header): upstream the scripts call the C++ facade directly; the host injects
	 * the same functions, and loadWindow goes through the CHUImporter above so a
	 * script-opened window lands on THIS manager (WindowManager.cpp:87–100). */
	const windowServices = {
		gs: eng.guiScript,
		game: eng.game,
		// GameCheck reads GemRB.GameType directly.
		gameType: eng.gameType,
		isEE: eng.isEE,
		isBG1: isBG1(gameProbe),
		isBG2: isBG2(gameProbe),
		isBG2OrEE: isBG2OrEE(gameProbe),
		isGemRBDemo: isGemRBDemo(gameProbe),
		isIWD1: isIWD1(gameProbe),
		isIWD2: isIWD2(gameProbe),
		isPST: isPST(gameProbe),
		// GUICommon.GetWindowPack (GUICommon.py:21–71), resolved once at HUD boot.
		getWindowPack: () => chuName,
		loadWindow: (id, pack, pos) => manager.loadWindow(id, pack ?? chuName, pos),
		getView: hudView,
		getFont,
		getString: (ref) => eng.getString(ref),
		getSystemVariable,
		// Container.py:128 ContainerWindow.SetEventProxy(GUICommon.GameControl) —
		// GUICommon.py:770's GC view IS the core GameControl, which here is the same
		// View-derived instance the host feeds the EventMgr taps.
		gameControl: eng.control ?? services.gameControl ?? null,
		gamePause,
		gameData: eng.gameData,
		// GemRB.GetSpell / ApplySpell / PlaySound (GUIScript.cpp:8349–8377) — the
		// temple cure pane needs these on the svc seam.
		getSpell: (ref) => eng.gameData?.getSpell?.(ref, true) ?? null,
		applySpell: (ref, target, caster, level) =>
			eng.scriptRuntime?.applySpell?.(ref, target, caster, level),
		getActorById: (id) => eng.game?.getActorByGlobalID?.(id) ?? null,
		// GemRB.GetRumour (GUIScript.cpp:7815–7831) behind Interface::GetRumour
		// (Interface.cpp:3551–3569) — tavern/donate rumour generation.
		getRumour: (percent, ref) => eng.getRumour?.(percent, ref) ?? -1,
		// GemRB.RestParty (GUIScript.cpp:11597–11635) — the inn RentConfirm path.
		restParty: (flags, dream, hp) => eng.syncRestParty?.(flags, dream, hp) ?? null,
		// GemRB.RevealArea (GUIScript.cpp:10042–10054) — ExploreMapChunk on the
		// current area's searchmap; the farsight reveal behind GUIMA.py:RevealMap.
		revealArea: (x, y, radius, flags) => {
			const map = eng.game.getCurrentArea();
			if (!map) {
				mainLogger.warning("GUI", "RevealArea: no current area to explore");
				return false;
			}
			map.exploreMapChunk(new SearchmapPoint(new Point(x, y)), radius, Boolean(flags));
			return true;
		},
		// GemRB.SetMapnote (GUIScript.cpp:9845–9862) — add or clear a map note.
		setMapnote: (x, y, color, text) => {
			const map = eng.game.getCurrentArea();
			if (!map) {
				mainLogger.warning("GUI", "SetMapnote: no current area for the note");
				return false;
			}
			if (text) map.addMapNote(new Point(x, y), color, text, false);
			else map.removeMapNote(new Point(x, y));
			return true;
		},
		// GUIOPT.py:32–75 binds Load/Save/Quit buttons; the config save fires on pane
		// close (GUIOPT.py:286–292). Browser storage and page reload are platform
		// boundaries, so these arrive as thin host seams.
		onLoad: () => services.onLoad?.(),
		onSave: () => services.onSave?.(),
		onQuit: () => services.onQuit?.(),
		saveConfig: () => services.saveConfig?.(),
		// GUIOPTControls.js reads/writes the gameplay dictionary variables; boot
		// already restored persisted values into eng.dictionary.
		getOption: (name) => eng.dictionary.get(name) ?? gameplayOptionDefaults[name],
		setOption: (name, value) => eng.setGameplayOption(name, value),
		// GUIINV/InventoryCommon seams: the top window is the inventory window here.
		getPC: () => eng.game.getSelectedPCSingle(),
		vars: eng.dictionary,
		combatDetails: (pc, hand) => eng.combatDetails(pc, hand),
		canDualClass: (pc) => eng.canDualClass(pc)?.can ?? false,
		canLevelUp: (pc) => eng.canLevelUp(pc)?.can ?? false,
		getWindow: () => getScriptingView("WIN_INV", 0),
		refresh: () => {
			const win = getScriptingView("WIN_INV", 0);
			if (win) updateInventoryWindow(win, windowServices);
		},
		inCombat: () => eng.evaluateString?.("ActuallyInCombat()") ?? false,
		useItem: (pc, slot) => eng.useItem(pc, slot, 0, 5),
		setGlobal: (name, _area, value) => eng.game.locals.set(name, value),
		openBag: (ref, pc) => {
			if (!services.onOpenBag) {
				mainLogger.warning(
					"GUI",
					"InventoryCommon.openBag: host store seam is unavailable for {}",
					ref,
				);
				return false;
			}
			return services.onOpenBag(ref, pc);
		},
		// GUISAVE.py seams: the save slot list, delete, and save through the host overlay.
		getSaveGames: () => eng.getSaveGames(),
		deleteSaveGame: (slot) => eng.deleteSaveGame(slot),
		saveGame: (slot, name, preview) =>
			eng.saveGame(name, slot ?? null, preview, { displaySuccess: false }),
		// GUILOAD.py:135–150 — the chosen slot reaches the host reload boundary.
		loadGame: (slot) => {
			if (!services.onLoadGame) {
				mainLogger.warning(
					"GUI",
					"GUILOAD.LoadGamePress: host load seam is unavailable for {}",
					slot?.getName?.() ?? slot,
				);
				return false;
			}
			return services.onLoadGame(slot);
		},
		// GemRB.GetWorldMap / CreateMovement / ExecuteString (GUIScript.cpp:2773–2789)
		// — the GUIWMAP travel pane's kernel seams.
		getWorldMap: (area) => eng.getWorldMap(area),
		createMovement: (area, entrance, direction) => eng.createMovement(area, entrance, direction),
		executeString: (text) => eng.evaluateString?.(null, text) ?? 0,
		getVar: (name) => eng.guiScript.getVar(name),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		setToken: (name, value) => eng.guiScript.setToken(name, value),
		// GameCheck.IsTOB (GameCheck.py:65–66) and GUIJRNL.py's chapter law.
		hasResource: (ref, type) => eng.gameData.exists(ref, type, true),
		getGameVar: (name) => eng.guiScript.getGameVar(name),
		isTOB: isTOB(gameProbe),
		// The journal bindings (GUIScript.cpp:4985–5121) GUIJRNL.js reads and writes.
		getJournalSize: (chapter, section) => eng.guiScript.getJournalSize(chapter, section),
		getJournalEntry: (chapter, index, section) =>
			eng.guiScript.getJournalEntry(chapter, index, section),
		setJournalEntry: (refOrText, section, chapter, feedback) =>
			eng.guiScript.setJournalEntry(refOrText, section, chapter, feedback),
		gameGetSelectedPCSingle: () => eng.game.getSelectedPCSingle(),
		gameGetFirstSelectedPC: () => eng.game.getFirstSelectedPC(),
		gameSelectPCSingle(selection) {
			const slot = Number.isInteger(selection) ? selection : selection?.InParty;
			if (!Number.isInteger(slot) || slot < 1) {
				mainLogger.warning("GUI", "GameSelectPCSingle received invalid party slot {}", slot);
				return false;
			}
			return eng.game.selectPCSingle(slot);
		},
		getSingleSelection,
		getGameTime: () => eng.game.gameTime,
		setGamedaysAndHourToken() {
			const pc = eng.game.getSelectedPCSingle();
			if (!pc?.PCStats) {
				mainLogger.event(LOG_LEVEL.DEBUG, "GUI", {}, "Date tokens have no selected character");
				return false;
			}
			setCurrentDateTokens(pc.PCStats, eng.game, eng.time, (ref) => eng.getString(ref));
			return true;
		},
		updatePortraitWindow: () => portraitBinding?.refresh() ?? false,
		closeContainerWindow: () => closeContainerWindow(windowServices),
		// Sound is the host's no-op seam (boot-plan); the call still reaches it.
		playSound: (path, ...rest) => bottomServices?.playSound?.(path, ...rest) ?? false,
	};
	// RunFunction (Interface.cpp:754) calls a GUIScript's functions with no
	// arguments, so the host binds the facade once per HUD (r1053 bind site).
	bindContainer(windowServices);
	const hudServices = hud && {
		...hud,
		// GameControlLocateActor (GameControl.cpp:1211–1220) → the host's locate seam.
		locateActor: (pcID) => hud.locatePortrait?.(pcID),
		gs: eng.guiScript,
		game: eng.game,
		isEE: eng.isEE,
		// GameCheck (GameCheck.py). The EE installation is "BG2OrEE": gears on, no
		// HOW, no IWD/PST-specific rows.
		isBG1: false,
		isIWD1: false,
		isIWD2: false,
		isPST: false,
		isBG2OrEE: true,
		hasHOW: false,
		gears: true,
		maxPartySize: 6,
		getFont,
		getAnimation: eng.cache.peekBamFactory,
		getHours: () => eng.time.getHour(eng.game.gameTime),
		isPaused: () => eng.isPaused(),
		getView: hudView,
		getPartySize: () => eng.game.getPartySize?.(false) ?? 0,
		// GameSetScreenFlags/GetGUIFlags (GS_* — Game::SetControlStatus, Game.cpp:1405)
		// are the saved pane flags; GameControlSetScreenFlags (SF_*) is the view's.
		setGUIFlags: (value, mode) => eng.game.setControlStatus(value, mode),
		getGUIFlags: () => eng.game.controlStatus,
		gameControlSetScreenFlags: (flag, mode) => eng.control.setScreenFlags(flag, mode),
		setVar: (name, value) => eng.guiScript.setVar(name, value),
		getSingleSelection,
		setGamedaysAndHourToken: () => windowServices.setGamedaysAndHourToken(),
		closeTopWindow: () => hud.closeTop?.(),
		// Game::SetTimedEvent (Game.cpp:1673–1690) — RestPress's RealRestPress delay.
		setTimedEvent: (handler, count) => eng.game.setTimedEvent(handler, count),
		gamePause,
		getGameTime: () => eng.game.gameTime,
		// GemRB.RestParty (GUIScript.cpp:11597–11635): the { Error, ErrorMsg, Cutscene } dict.
		restParty: ({ checks, dream, hp }) => eng.guiScript.restParty(checks, dream, hp),
		// RunRestScripts: the area rest scripts are not ported yet (boot-plan), so the
		// RestPress law falls back to the 2-frame RealRestPress timer.
		runRestScripts: () => {
			mainLogger.event(LOG_LEVEL.DEBUG, "GUI", {}, "RunRestScripts has no port consumer yet");
			return false;
		},
		displayString: (ref, color) => eng.guiScript.displayString(ref, color),
	};
	// GUIScript ports keep the action wiring (MenuWindow.js/PortraitWindow.js);
	// the portrait face itself is a Button picture, drawn by Button::DrawSelf.
	const hudBinding = bindMenuWindow(menuWin, hudServices);
	const portraitBinding = bindPortraitWindow(partyWin, hudServices);
	eng.guiHooks.selectionChanged = () => selectionChanged(windowServices);
	// Interface::RunFunction (the keymap/SetHotKey seam): ported GUIScripts run
	// against hudServices; windows the host still mirrors go through its action
	// dispatch (hud.invoke). Unmapped rows fall through and boot logs them.
	const keymapHandlers = hudServices && {
		"MenuWindow.RestPress": () => restPress(hudServices),
		"MenuWindow.AIPress": () => aiPress(1, hudServices),
		"GUICommonWindows.CloseTopWindow": () => hudServices.closeTopWindow(),
		// GUIMA.py:170 — the authored farsight map page (GUIMAP:2) on the HUD.
		"GUIMA.ToggleMapWindow": (btn) => toggleMapWindow(windowServices, btn ?? null),
		// GUIJRNL.py:253 — the authored journal page pauses behind the top-window law.
		"GUIJRNL.ToggleJournalWindow": (btn) => toggleJournalWindow(windowServices, btn ?? null),
		// bg2/GUIINV.py:124 — the authored inventory page pauses behind the top-window law.
		"GUIINV.ToggleInventoryWindow": (btn) => toggleInventoryWindow(windowServices, btn ?? null),
		// GUIREC.py:218 — the authored records page pauses behind the top-window law.
		"GUIREC.ToggleRecordsWindow": (btn) => toggleRecordsWindow(windowServices, btn ?? null),
		// GUIOPT.py:104 — the authored options page (GUIOPT:2) pauses behind the top-window law.
		"GUIOPT.ToggleOptionsWindow": (btn) => toggleOptionsWindow(windowServices, btn ?? null),
		"GUIMG.ToggleSpellWindow": (btn) => {
			loadCommonTables({
				gameType: eng.gameType,
				loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
				hasResource: (name, type) => eng.gameData.exists(name, type, true),
			});
			return toggleSpellWindow(btn ?? menuWin.getControl(5), windowServices);
		},
		"GUIPR.TogglePriestWindow": (btn) => {
			loadCommonTables({
				gameType: eng.gameType,
				loadTable: (name, silent) => eng.gameData.loadTable(name, silent),
				hasResource: (name, type) => eng.gameData.exists(name, type, true),
			});
			return togglePriestWindow(btn ?? menuWin.getControl(6), windowServices);
		},
	};
	if (keymapHandlers) {
		eng.guiHooks.runKeymapFunction = (moduleName, functionName, button = null) => {
			const handler = keymapHandlers[`${moduleName}.${functionName}`];
			if (!handler) return false; // boot logs the unhandled row (rule 12)
			handler(button);
			return true;
		};
	}

	// Interim host overlay (retires when the engine draws these): the dead
	// tint, the red HP damage flash and the status-icon rows that the DOM
	// mirror painted per portrait (PortraitWindow.py:27–81, 239–250).
	const glyphCache = new WeakMap();
	const paintGlyphs = (ctx, font, text, x, y) => {
		let penX = x;
		for (const ch of text) {
			const glyph = font.getGlyph(ch.charCodeAt(0));
			if (!glyphCache.has(glyph)) glyphCache.set(glyph, glyphCanvas(glyph));
			const bitmap = glyphCache.get(glyph);
			if (bitmap) ctx.drawImage(bitmap, penX, y + glyph.pos.y);
			penX += glyph.size.w;
		}
	};
	const paintPortraits = (ctx) => {
		if (!partyWin.isVisible()) return;
		for (const ctrl of partyWin.controls) {
			if (!ctrl.isVisible() || !ctrl.portrait) continue;
			const origin = ctrl.convertPointToWindow(new Point());
			const x = partyWin.frame.x + origin.x;
			const y = partyWin.frame.y + origin.y;
			// PortraitWindow.py:27–48 paints inside a 3px inset of the button.
			const body = new Region(x + 3, y + 3, ctrl.frame.w - 6, ctrl.frame.h - 6);
			if (ctrl.portrait.dead) {
				ctx.fillStyle = "#252525b0";
				ctx.fillRect(body.x, body.y, body.w, body.h);
			} else {
				const ratio = Math.min(1, ctrl.portrait.hp / Math.max(1, ctrl.portrait.maxHP));
				ctx.fillStyle = "#a0000099";
				ctx.fillRect(body.x, body.y + body.h * ratio, body.w, body.h * (1 - ratio));
			}
			// Status icon rows stack bottom-up (PortraitWindow.py:239–250).
			if (ctrl.font) {
				const lineHeight = ctrl.font.LineHeight;
				const top = body.y + body.h - lineHeight * ctrl.portrait.icons.length;
				ctrl.portrait.icons.forEach((icons, row) => {
					paintGlyphs(ctx, ctrl.font, icons, body.x + 2, top + row * lineHeight);
				});
			}
		}
	};

	return {
		manager,
		events,
		setGameWindowDisabled(disabled) {
			manager.gameWin.setDisabled(Boolean(disabled) || hasTopWindow());
		},
		toggleSpellbook(btn = menuWin.getControl(5)) {
			return keymapHandlers["GUIMG.ToggleSpellWindow"](btn);
		},
		togglePriestSpellbook(btn = menuWin.getControl(6)) {
			return keymapHandlers["GUIPR.TogglePriestWindow"](btn);
		},
		toggleJournal(btn = menuWin.getControl(2)) {
			return keymapHandlers["GUIJRNL.ToggleJournalWindow"](btn);
		},
		// GUIMA.py menu control 1 — the authored map page.
		toggleMap(btn = menuWin.getControl(1)) {
			return keymapHandlers["GUIMA.ToggleMapWindow"](btn);
		},
		// GUIOPT.py menu control 7 — the authored options page.
		toggleOptions(btn = menuWin.getControl(7)) {
			return keymapHandlers["GUIOPT.ToggleOptionsWindow"](btn);
		},
		// bg2/GUIINV.py:124 — the authored inventory page (no menu button; the
		// hotkey and portrait-button paths reach it with no pressed button).
		toggleInventory(btn = null) {
			return keymapHandlers["GUIINV.ToggleInventoryWindow"](btn);
		},
		// GUIREC.py:218 menu control 4 (Stats) — the authored records page.
		toggleRecords(btn = menuWin.getControl(4)) {
			return keymapHandlers["GUIREC.ToggleRecordsWindow"](btn);
		},
		/** GUISAVE.py:31–151 — the authored save screen on the HUD manager. The
		 * screenshot seam reads the live video right before the screen opens
		 * (GetGamePreview, GUIScript.cpp:4537–4548). */
		openSaveWindow(video) {
			windowServices.gamePreview = () => manager.getScreenshotPreview(video);
			return openSaveWindow(windowServices);
		},
		/** GUILOAD.py:22–67 — the authored load screen on the HUD manager. */
		openLoadWindow() {
			return openLoadWindow(windowServices);
		},
		/** GUISTORE.py:166–260 — the authored store pane on the HUD manager: the
		 * service bar (GUISTORE:3) snaps below the shopping/steal top window. */
		async openStore(ref, actor = null, fromInventory = false, tab = "buy") {
			const session = await eng.openStoreSession(ref);
			if (!session) {
				mainLogger.warning("GUI", "OpenStoreWindow: store '{}' is unavailable", ref);
				return null;
			}
			const svc = {
				...windowServices,
				session,
				tab,
				storeRef: ref,
				getBackpack: () => eng.slotLayout().backpack,
				leaveStore: () => eng.leaveStore(ref),
				reopenInventory: () => openInventoryWindow(windowServices),
				playDefaultSound: (sound) => eng.scriptRuntime?.playDefaultSound?.(sound),
			};
			if (actor) svc.getPC = () => actor;
			return openStoreWindow(svc);
		},
		getTopWindow,
		hasTopWindow,
		closeTop() {
			return closeTopWindow(windowServices);
		},
		menuWin,
		partyWin,
		msgWin,
		actWin,
		refresh() {
			hudBinding?.refresh();
			portraitBinding?.refresh();
			syncActionInput();
			messageBinding?.refresh();
			// Button.cpp:460–505 keeps the pressed frame through pointer tracking.
			if (actWin && manager.trackingWin !== actWin) actionsBinding?.refresh();
		},
		/** DisplayMarkupString's host seam: one message line into the authored pane. */
		appendMessage(text) {
			if (!messageBinding) return false;
			messageBinding.append(text);
			return true;
		},
		get messageArea() {
			return messageBinding?.area ?? null;
		},
		/** F1–F12 quick keys (keymap.ini) press the action bar's visible buttons. */
		pressActionButton(index) {
			if (!actionsBinding || !actWin?.isVisible() || !bottomServices?.canUseActions?.()) {
				return false;
			}
			if (!actionsBinding.pressButton(index)) return false;
			return true;
		},
		openDialogButton,
		closeDialogButton,
		/** Whether the authored pack carries GUICommon window 8, i.e. Container.py
		 * can open the loot window on the canvas (Container.py:23–50; the host keeps
		 * its interim DOM LootWin only for packs without it). */
		hasContainerWindow: () => winIndexFor(CONTAINER_WINDOW_ID) >= 0,
		// Upstream only re-anchors windows on a video-mode change through a
		// GUIScript window reload (the WindowManager.cpp:66 TODO: "changing
		// screen size should adjust window positions too" — no live
		// repositioning); a canvas resize gets the same effect via a fresh
		// SetPosition pass (Window.cpp:262–280) after the manager's screen
		// Region (WindowManager.h:141) takes the new size.
		resize() {
			const size = services.getScreenSize?.();
			if (!size) return;
			manager.screen = new Region(0, 0, size.w ?? 0, size.h ?? 0);
			manager.gameWin.setFrame(manager.screen);
			menuWin.setPosition(WindowPosition.Left | WindowPosition.Vmid);
			partyWin.setPosition(WindowPosition.Right | WindowPosition.Vmid);
			if (msgWin && actWin) {
				msgWin.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
				actWin.setPosition(WindowPosition.Bottom | WindowPosition.Hmid);
				msgWin.setFrameOrigin(new Point(msgWin.frame.x, msgWin.frame.y - actWin.frame.h));
			}
		},
		paintPortraits,
	};
}

export async function renderGuiWindow(eng, chuName, winIndex, services = {}) {
	const draggedItem = () => getDraggedItem(eng.gameData);
	const chuBytes = await eng.scheduler.getBytes(chuName, extToType("chu"));
	if (!chuBytes) {
		mainLogger.event(LOG_LEVEL.WARNING, "GUI", { chuName }, "CHU resource unavailable");
		return null;
	}
	const chu = parseChu(chuBytes, chuName);
	const winIndexFor = (id, pack = chu) =>
		pack.windows.findIndex((window) => window.windowId === id);
	const rootIndex = winIndexFor(winIndex);
	const w = chu.windows[rootIndex];
	if (!w) {
		mainLogger.event(
			LOG_LEVEL.WARNING,
			"GUI",
			{ chuName, window: winIndex },
			"CHU window unavailable",
		);
		return null;
	}

	// The TLK string service may be asynchronous. BAM fonts are loaded on lookup.
	const controls = chu.controls.slice(w.firstControlIndex, w.firstControlIndex + w.controlCount);
	const stringRefs = controls.filter((c) => c.type === ControlType.LABEL).map((c) => c.textStrRef);
	const records = chuName === "GUIREC" && services.pc;
	const options = chuName === "GUIOPT" && services.options;
	const hud = services.hud;
	const bottom = winIndex === 12 ? services.bottom : null;
	const dialogButton = winIndex === 9 ? services.dialogButton : null;
	const store = chuName === "GUISTORE" && services.store;
	const load = chuName === "GUILOAD" && services.onLoad;
	const save = chuName === "GUISAVE" && services.onSave;
	const slotMenu = load || save;
	const confirmationBytes = load ? await eng.scheduler.getBytes("GUIOPT", extToType("chu")) : null;
	if (load && !confirmationBytes) return null;
	const confirmation = confirmationBytes && parseChu(confirmationBytes, "GUIOPT");
	const confirmationIndex = confirmation?.windows.findIndex((win) => win.windowId === 4);
	if (confirmationIndex === -1) return null;
	const [labelFonts] = await Promise.all([
		loadLabelFonts(eng, chu.controls.filter(Boolean)),
		Promise.all([...new Set(stringRefs)].map((ref) => eng.prefetchString?.(ref).catch(() => {}))),
	]);
	const hasFeature = eng.gameData.services.hasFeature;
	const manager = new WindowManager({
		getMouseScrollSpeed: () => eng.getMouseScrollSpeed(),
		getDraggedItem: draggedItem,
		// Window.cpp:580–592 — see the main stack's bag above.
		resetActionBar: () => eng.resetActionBar(),
		// DI seams for the ported Button draw chain (GetMilliseconds / HasFeature —
		// Button.cpp:100, 113): the engine has no global core, so the clock and the
		// feature probe arrive through manager.services (decision r1018).
		getMilliseconds: () => Date.now(),
		hasFeature,
		// WindowManager.cpp:796–799 — the STON* frame-edge load seam (see the main stack).
		getImageMgr: (ref) => eng.cache.peekImageMgr?.(ref) ?? null,
	});
	// CHU font refs resolve through the engine's fonts.2da map (Interface::GetFont,
	// Interface.cpp:1665–1672; the map is built by LoadFonts, Interface.cpp:1245–1285,
	// called from boot). The BAM-cache fallback covers a ResRef fonts.2da lacks in this
	// install; it goes away once the engine draws its own text (Font::Print port).
	const getFont = (ref) => eng.getFont?.(ref) ?? eng.cache.peekBamFont?.(ref) ?? null;
	const createWindow = (index, pack = chu) =>
		createWindowFromChu(pack, index, {
			windowManager: manager,
			getString: (r) => eng.getString(r),
			getFont,
			// Button ctor's SetFont(core->GetButtonFont()) (Button.cpp:24) — CHU carries
			// no button font (CHUImporter.cpp:250/278 set fonts only for TEXTEDIT and
			// TEXTAREA), so the engine's fonts.2da button font is injected here.
			getButtonFont: () => eng.getButtonFont?.() ?? null,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
			hasFeature,
		});
	const win = createWindow(rootIndex);
	const hudServices = hud && {
		...hud,
		gs: eng.guiScript,
		game: eng.game,
		isEE: eng.isEE,
		getFont,
		getAnimation: eng.cache.peekBamFactory,
		getHours: () => eng.time.getHour(eng.game.gameTime),
		isPaused: () => eng.isPaused(),
	};
	const hudBinding =
		hud &&
		(winIndex === 0 ? bindMenuWindow(win, hudServices) : bindPortraitWindow(win, hudServices));
	hudBinding?.refresh();
	const footer = store || bottom ? createWindow(winIndexFor(3)) : null;
	const actionLayout = chu.windows[winIndexFor(3)];
	const messageLayout = chu.windows[winIndexFor(12)];
	// MessageWindow.py loads the pack's authored windows; GemRB never rescales
	// them (GUICommon.GetWindowPack picked the pack for the screen size), so
	// the pane keeps its authored CHU width.
	const messageWidth = messageLayout?.width ?? w.width;
	const hudWidth =
		Math.max(messageWidth, actionLayout?.width ?? 0) +
		(chu.windows[winIndexFor(0)]?.width ?? 0) +
		(chu.windows[winIndexFor(1)]?.width ?? 0);
	// GUISTORE.py:144–165 joins the shopping window and its toolbar along their edges.
	// MessageWindow.py:43–47 stacks the action bar under the message pane; both load
	// WINDOW_HCENTER, so the bar centers under the pane.
	if (footer && bottom) {
		footer.setFrameOrigin(
			new Point(
				win.frame.x + Math.trunc((messageWidth - footer.frame.w) / 2),
				win.frame.y + win.frame.h,
			),
		);
	} else {
		footer?.setFrameOrigin(new Point(win.frame.x, win.frame.y + win.frame.h));
	}
	const width = bottom ? messageWidth : Math.max(w.width, footer?.frame.w ?? 0);
	const height = w.height + (store ? (footer?.frame.h ?? 0) : 0);
	let messageBinding = null;
	let actionsBinding = null;
	if (bottom) {
		messageBinding = bindMessageWindow(win, {
			game: eng.game,
			pack: chuName,
			getBackgroundSprite: eng.cache.peekMosSprite,
			hasResource: (name) => Boolean(eng.gameData?.exists?.(name, SClassID.IE_MOS_CLASS_ID, true)),
			isAnyEE: eng.isEE,
			optionsWin: bottom.optionsWin,
			portraitWin: bottom.portraitWin,
			actionsWin: footer,
			maxWidth: messageWidth,
			onPaneChange: bottom.onPaneChange,
		});
		actionsBinding = bindActionsWindow(footer, {
			gs: eng.guiScript,
			game: eng.game,
			isEE: eng.isEE,
			getFont,
			getString: (ref) => eng.getString(ref),
			gc: eng.control,
			vars: eng.dictionary,
			pressQuickWeapon: (actor, slot) => eng.pressQuickWeapon(actor, slot),
			spellCast: (actor, type, spell) => eng.spellCast(actor, type, spell),
			useItem: (actor, slot, header, force) => eng.useItem(actor, slot, header, force),
			playSound: bottom.playSound,
		});
	}
	const getString = (ref) => eng.getString(ref);
	const centeredWindow = (id) => {
		const dialog = createWindow(winIndexFor(id));
		dialog.setFrameOrigin(
			new Point(
				win.frame.x + Math.trunc((width - dialog.frame.w) / 2),
				win.frame.y + Math.trunc((height - dialog.frame.h) / 2),
			),
		);
		return dialog;
	};
	if (load) {
		bindLoadWindow(win, {
			saves: eng.getSaveGames(),
			getString: (ref) => eng.getString(ref),
			loadConfirmation() {
				const dialog = createWindow(confirmationIndex, confirmation);
				dialog.setFrameOrigin(
					new Point(
						win.frame.x + Math.trunc((win.frame.w - dialog.frame.w) / 2),
						win.frame.y + Math.trunc((win.frame.h - dialog.frame.h) / 2),
					),
				);
				return dialog;
			},
			onLoad: services.onLoad,
		});
		// The browser opens the load screen over the running game viewport.
		win.displayModal();
	}
	const updateRecords = (pc) => {
		fillRecordWindow(win, pc, services.IE);
		updateActorDescription(win, pc, getString);
		bindRecordsWindow(win, pc, {
			loadWindow: centeredWindow,
			game: eng.game,
			gameData: eng.gameData,
			time: eng.time,
			getString: (ref) => eng.getString(ref),
			createString: eng.createString,
			canLevelUp: (a) => eng.canLevelUp(a)?.can ?? false,
			levelUp: (a) => eng.levelUp(a),
			repaint: () => repaint(),
			onLevelUp: services.onLevelUp,
			onExport: services.onExport,
			saveCharacter: services.saveCharacter,
			listCharacters: services.listCharacters,
		});
	};
	if (records) updateRecords(services.pc);
	if (options) {
		bindOptionsWindow(win, {
			...options,
			loadWindow: centeredWindow,
			getString,
			gs: eng.guiScript,
			isEE: eng.isEE,
		});
	}
	const storeBinding =
		store &&
		(winIndex === 6 ? bindStoreStealWindow : bindStoreShoppingWindow)(win, footer, {
			...store,
			gs: eng.guiScript,
			isEE: eng.isEE,
			getPC: () => eng.game.getSelectedPCSingle(),
			getBackpack: () => eng.slotLayout().backpack,
			getFont,
			getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
			playDefaultSound: eng.scriptRuntime?.playDefaultSound,
			loadWindow: centeredWindow,
		});
	footer?.setEventHandler(WindowAction.Closed, () => win.close());

	// GUIINV.py (InitInventoryWindow + UpdateInventoryWindow) on the selected PC. The
	// engine's EF_SELECTION → UpdateInventoryWindow refresh is the `refresh` hook here.
	let inventory = null;
	if (chuName === "GUIINV" && eng.guiScript) {
		inventory = {
			gs: eng.guiScript,
			isEE: eng.isEE,
			getPC: () => eng.game.getSelectedPCSingle(),
			getFont,
			getString: (ref) => eng.getString(ref, STRING_FLAGS.RESOLVE_TAGS),
			getWindow: () => win,
			loadWindow: centeredWindow,
			vars: new Map(),
			inCombat: () => eng.evaluateString?.("ActuallyInCombat()") ?? false,
			setGlobal: (name, _area, value) => eng.game.locals.set(name, value),
			useItem: (pc, slot) => eng.useItem(pc, slot, 0, 5),
			openBag: (ref, pc) => {
				for (const window of [...manager.windows]) window.close();
				services.onOpenBag(ref, pc);
			},
			refresh: () => updateInventoryWindow(win, inventory),
		};
		initInventoryWindow(win, inventory);
		updateInventoryWindow(win, inventory);
	}

	const canvas = document.createElement("canvas");
	canvas.className = "chu-art";
	canvas.width = width;
	canvas.height = height;
	const mainVideo = createCanvasVideo(canvas);
	const mainContext = canvas.getContext("2d");
	const actionOverlay = bottom ? document.createElement("div") : null;
	const actionCanvas = bottom ? document.createElement("canvas") : null;
	let actionVideo = null;
	let actionContext = null;
	if (actionOverlay) {
		actionOverlay.className = "chu-preview chu-bottom chu-action-bar";
		actionOverlay.setAttribute("role", "toolbar");
		actionOverlay.setAttribute("aria-label", "Character actions");
		actionOverlay.style.width = `${footer.frame.w}px`;
		actionOverlay.style.height = `${footer.frame.h}px`;
		actionOverlay.style.bottom = "0";
		actionCanvas.className = "chu-art";
		actionCanvas.width = footer.frame.w;
		actionCanvas.height = footer.frame.h;
		actionOverlay.appendChild(actionCanvas);
		actionVideo = createCanvasVideo(actionCanvas);
		actionContext = actionCanvas.getContext("2d");
	}
	let video = mainVideo;
	let ctx = mainContext;

	const overlay = document.createElement("div");
	overlay.className = "chu-preview";
	if (hud) {
		overlay.classList.add("chu-hud", winIndex === 0 ? "chu-hud-menu" : "chu-hud-party");
		overlay.setAttribute("role", winIndex === 0 ? "navigation" : "complementary");
		overlay.setAttribute("aria-label", winIndex === 0 ? "Game windows" : "Party");
	}
	if (bottom) {
		overlay.classList.add("chu-bottom");
		overlay.setAttribute("role", "region");
		overlay.setAttribute("aria-label", "Message log");
	}
	if (slotMenu) overlay.classList.add("chu-slot-menu");
	const topWindow = inventory || records || options || store;
	if (topWindow) {
		overlay.classList.add("chu-top-window");
		overlay.setAttribute("role", "dialog");
		overlay.setAttribute(
			"aria-label",
			inventory
				? "Inventory"
				: options
					? "Options"
					: store
						? store.session.store.isBag()
							? "Container"
							: "Store"
						: "Character record",
		);
	}
	if (!bottom && !dialogButton) overlay.tabIndex = 0;
	overlay.style.width = `${width}px`;
	overlay.style.height = `${height}px`;
	overlay.style.left = `max(0px, calc(50% - ${width / 2}px))`;
	overlay.style.top = `max(0px, calc(50% - ${height / 2}px))`;
	overlay.appendChild(canvas);
	let viewportObserver = null;
	const events = new EventMgr({
		windowManager: manager,
		getMilliseconds: () => eng.platform?.time?.now?.() ?? 0,
	});
	const syncActionInput = () => {
		if (!bottom) return false;
		// DialogHandler.cpp:112,166 disables NOT_DLG windows. The host also
		// blocks the game controls while a separate CHU top window has focus.
		return footer.setFlags(ViewFlags.Disabled, bottom.canUseActions() ? BitOp.NAND : BitOp.OR);
	};
	const layers = new Map();
	const mountWindow = (window, x, y) => {
		const layer = document.createElement("div");
		layer.className = "chu-window-content";
		layer.dataset.windowId = window.windowId;
		layer.style.inset = `${y}px auto auto ${x}px`;
		layer.style.width = `${window.frame.w}px`;
		layer.style.height = `${window.frame.h}px`;
		if (slotMenu || (window !== win && window !== footer)) {
			layer.setAttribute("role", "dialog");
			layer.setAttribute("aria-modal", "true");
			layer.setAttribute(
				"aria-label",
				getString(
					load
						? 15590
						: save
							? 15588
							: options
								? ({ 8: 17165, 10: 17166 }[window.windowId] ?? 13696)
								: ({ 12: 18003, 17: 10645, 23: 18003 }[window.windowId] ?? 11946),
				),
			);
		}
		const textIds = new Map();
		const updates = [];
		for (const ctrl of window.controls) {
			if (!ctrl.isVisible() || ctrl.editable || !ctrl.textContainer) continue;
			const id = `${chuName}-${window.windowId}-text-${ctrl.controlId}`;
			textIds.set(ctrl, id);
			updates.push(mountTextArea(layer, ctrl, id));
		}
		const activate = (control) => {
			if (!window.isReceivingEvents() || window.isDisabled()) return;
			if (manager.modalWindow() && window !== manager.getFocusWindow()) return;
			manager.focusWindow(window);
			window.setFocused(control);
			events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
			if (overlay.isConnected) repaint();
		};
		for (const ctrl of window.controls) {
			const nativeFont = labelFonts.get(ctrl.fontResRef);
			if (ctrl.ControlType === ControlType.SCROLLBAR) {
				updates.push(mountScrollbar(layer, window, ctrl, textIds.get(ctrl.textarea)));
			} else if (options && ctrl.ControlType === ControlType.SLIDER) {
				updates.push(mountSlider(layer, window, ctrl));
			} else if (ctrl.ControlType === ControlType.EDIT || ctrl.editable) {
				const label = ctrl.numeric
					? "Stack amount"
					: ctrl.editable
						? getString(18003)
						: window.getControl(0x10000000)?.text || "Save game name";
				updates.push(mountTextEdit(layer, window, ctrl, repaint, label));
			} else if (
				(ctrl.ControlType === ControlType.BUTTON && ctrl.text && !ctrl.font) ||
				(ctrl.ControlType === ControlType.LABEL && (slotMenu || window !== win || nativeFont))
			) {
				updates.push(mountCaption(layer, window, ctrl, activate, getString, false, nativeFont));
			} else if (
				(inventory || options || store || hud || bottom || dialogButton || records) &&
				ctrl.ControlType === ControlType.BUTTON &&
				((inventory && window === win) ||
					ctrl.supportsAction(ControlAction.Click) ||
					(store && ctrl.font) ||
					((hud || bottom) && ctrl.tooltip) ||
					// Mount every bottom-pane button once: the action row changes with the
					// selected PC/sub-row, so an empty slot now may gain an action later.
					bottom ||
					dialogButton ||
					records)
			) {
				updates.push(
					mountCaption(
						layer,
						window,
						ctrl,
						activate,
						getString,
						true,
						null,
						Boolean(hud || bottom || dialogButton),
					),
				);
			}
		}
		const surface = bottom && window === footer ? actionOverlay : overlay;
		surface.appendChild(layer);
		const projection = { layer, updates };
		layers.set(window, projection);
		return projection;
	};
	const glyphCache = new WeakMap();
	/** One line of BAM-font text placed by IE_FONT_ALIGN_* in `frame`. */
	const drawText = (font, text, frame, align = 0, wrap = false) => {
		if (!text) return;
		// Other windows keep their earlier top-left label placement until re-verified.
		const aligned = inventory !== null || store || hud || bottom || dialogButton;
		let top = frame.y;
		let lines = [{ text, y: 0 }];
		const lineHeight = font.LineHeight;
		// Label::DrawSelf (Label.cpp:25–32) bounds the font layout to the label region.
		if (wrap && frame.h >= lineHeight * 2 && font.stringSizeWidth(text) > frame.w) {
			const layout = new TextContainer(new Region(0, 0, frame.w, frame.h), font);
			layout.setText(text);
			lines = layout.lines
				.slice(0, Math.floor(frame.h / lineHeight))
				.map(({ start, end, y }) => ({ text: text.slice(start, end).trim(), y }));
		}
		if (aligned) {
			const textHeight = lines.length * lineHeight;
			if (align & IE_FONT_ALIGN_BOTTOM) top = frame.y + frame.h - textHeight;
			else if (!(align & IE_FONT_ALIGN_TOP)) top = frame.y + Math.trunc((frame.h - textHeight) / 2);
		}
		if (wrap) {
			ctx.save();
			ctx.beginPath();
			ctx.rect(frame.x, frame.y, frame.w, frame.h);
			ctx.clip();
		}
		for (const line of lines) {
			let penX = frame.x;
			if (aligned) {
				const width = font.stringSizeWidth(line.text);
				if (align & IE_FONT_ALIGN_RIGHT) penX += frame.w - width;
				else if (align & IE_FONT_ALIGN_CENTER) penX += Math.trunc((frame.w - width) / 2);
			}
			for (const ch of line.text) {
				const glyph = font.getGlyph(ch.charCodeAt(0));
				if (!glyphCache.has(glyph)) glyphCache.set(glyph, glyphCanvas(glyph));
				const bitmap = glyphCache.get(glyph);
				if (bitmap) ctx.drawImage(bitmap, penX, top + line.y + glyph.pos.y);
				penX += glyph.size.w;
			}
		}
		if (wrap) ctx.restore();
	};
	const drawView = (ctrl, x, y, drawLabels) => {
		if (!ctrl.isVisible()) return;
		const origin = ctrl.convertPointToWindow(new Point());
		const frame = new Region(origin.x + x, origin.y + y, ctrl.frame.w, ctrl.frame.h);
		// View::DrawBackground (View.cpp:204–237): solid fill, then the MOS at its
		// authored position — no crop, no stretch (MOSImporter carries no offsets).
		ctrl.drawBackground(video, frame);
		if (
			drawLabels &&
			ctrl.ControlType === ControlType.LABEL &&
			ctrl.font &&
			!labelFonts.has(ctrl.fontResRef)
		) {
			drawText(ctrl.font, ctrl.text, frame, ctrl.alignment, Boolean(store));
		} else if (ctrl.ControlType === ControlType.BUTTON) {
			const portrait = ctrl.portrait;
			if (portrait) {
				// PortraitWindow.py:27–81,239–250 draws damage and selection against the
				// portrait. Interim host layer — retires when the engine Picture path
				// supplies the portrait (r1019). Drawn before the engine pass so
				// Button::DrawSelf's border overlays (Button.cpp:227–238) stay on top.
				const body = new Region(frame.x + 3, frame.y + 3, frame.w - 6, frame.h - 6);
				if (portrait.dead) {
					ctx.fillStyle = "#252525b0";
					ctx.fillRect(body.x, body.y, body.w, body.h);
				} else {
					const ratio = Math.min(1, portrait.hp / Math.max(1, portrait.maxHP));
					ctx.fillStyle = "#a0000099";
					ctx.fillRect(body.x, body.y + body.h * ratio, body.w, body.h * (1 - ratio));
				}
				if (ctrl.font) {
					const lineHeight = ctrl.font.LineHeight;
					const top = body.y + body.h - lineHeight * portrait.icons.length;
					for (const [row, icons] of portrait.icons.entries()) {
						drawText(
							ctrl.font,
							icons,
							new Region(body.x + 2, top + row * lineHeight, body.w - 2, lineHeight),
						);
					}
				}
			}
			// Engine Button::DrawSelf (Button.cpp:107–240) is one faithful pass:
			// state image, centered picture + stack, label (DrawLabel :243–312) and
			// border overlays (:227–238). The raw mirror label + border loops retired
			// with the r1018 port (engine is the single source of button chrome).
			ctrl.drawImage(video, { frame });
		} else if (
			ctrl.ControlType === ControlType.SLIDER ||
			ctrl.ControlType === ControlType.SCROLLBAR
		) {
			ctrl.drawImage(video, { frame });
		}

		for (const child of ctrl.subViews) {
			if (ctrl instanceof ScrollView && child === ctrl.contentView) {
				// ScrollView.cpp:65–84 clips the content separately from its scrollbar.
				const clip = ctrl.contentRegion();
				if (clip.size.isInvalid()) continue;
				ctx.save();
				ctx.beginPath();
				ctx.rect(frame.x + clip.x, frame.y + clip.y, clip.w, clip.h);
				ctx.clip();
				drawView(child, x, y, drawLabels);
				ctx.restore();
			} else {
				drawView(child, x, y, drawLabels);
			}
		}
	};
	let focusedWindow = win;
	const repaint = () => {
		syncActionInput();
		hudBinding?.refresh();
		messageBinding?.refresh();
		if (bottom) {
			// SetMWSize keeps the bottom edge fixed (MessageWindow.py:154–164).
			const paneWidth = win.frame.w;
			const paneHeight = win.frame.h;
			if (canvas.width !== paneWidth || canvas.height !== paneHeight) {
				canvas.width = paneWidth;
				canvas.height = paneHeight;
				overlay.style.width = `${paneWidth}px`;
				overlay.style.height = `${paneHeight}px`;
				// This canvas IS the pane's Video display: follow the growth so
				// screenClip covers the whole pane. Our seam for upstream's
				// ResizeSDLViewport (Interface.cpp:1094) after a GUI resize.
				mainVideo.resize(paneWidth, paneHeight);
			}
		}
		overlay.dispatchEvent(new Event("chu-repaint"));
		mainContext.clearRect(0, 0, canvas.width, canvas.height);
		if (actionCanvas) actionContext.clearRect(0, 0, actionCanvas.width, actionCanvas.height);
		const modal = manager.modalWindow();
		const focus = manager.getFocusWindow();
		const previous = layers.get(focusedWindow);
		if (focusedWindow !== focus && previous?.layer.contains(document.activeElement)) {
			previous.lastFocused = document.activeElement;
		}
		for (const [window, { layer }] of layers) {
			if (manager.isOpenWindow(window)) continue;
			layer.remove();
			layers.delete(window);
		}
		for (const window of manager.windows.toReversed()) {
			const visible = window.isVisible();
			const mounted = layers.get(window);
			if (mounted) mounted.layer.hidden = !visible;
			if (!visible) continue;
			const inActionBar = bottom && window === footer;
			ctx = inActionBar ? actionContext : mainContext;
			video = inActionBar ? actionVideo : mainVideo;
			if (window === modal && window.modalShadow !== ModalShadow.None) {
				ctx.fillStyle = window.modalShadow === ModalShadow.Gray ? "#0008" : "#000";
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			const x = inActionBar ? 0 : window.frame.x - win.frame.x;
			const y = inActionBar ? 0 : window.frame.y - win.frame.y;
			const { layer, updates } = layers.get(window) ?? mountWindow(window, x, y);
			if (bottom) {
				layer.style.inset = `${y}px auto auto ${x}px`;
				layer.style.width = `${window.frame.w}px`;
				layer.style.height = `${window.frame.h}px`;
			}
			drawView(window, x, y, window === win && !slotMenu);
			const coveredByModal = modal !== null && window !== modal;
			layer.inert = coveredByModal || window.isDisabled();
			// Parent text is above the composed canvas, so hide it under the modal.
			layer.style.visibility = coveredByModal ? "hidden" : "";
			for (const update of updates) update();
		}
		const changedWindow = focusedWindow !== focus;
		const control = focus?.focusedView();
		if (changedWindow || control?.editable) {
			focusedWindow = focus;
			const current = layers.get(focus);
			const stops = current ? tabStops(current.layer) : [];
			const id = control?.controlId;
			const element =
				changedWindow && stops.includes(current?.lastFocused)
					? current.lastFocused
					: stops.find((stop) => id != null && Number(stop.dataset.controlId) === id);
			const target =
				element ?? (changedWindow && !bottom ? ((modal ? stops[0] : null) ?? overlay) : null);
			if (target && target !== document.activeElement) target.focus({ preventScroll: true });
		}
	};
	if (save) {
		bindSaveWindow(win, {
			saves: eng.getSaveGames(),
			getString,
			loadWindow: (id) => createWindow(chu.windows.findIndex((window) => window.windowId === id)),
			preview: services.preview,
			chapter: eng.game.getGlobal("CHAPTER", 0),
			onSave: services.onSave,
			onDelete: services.onDelete,
			onSlotsChanged: () => {
				if (overlay.isConnected) repaint();
			},
		});
		win.displayModal();
	}
	const giveItem = (pc) => {
		if (!inventory || manager.modalWindow() || !draggedItem()) return false;
		onDropItemToPC(inventory, pc);
		repaint();
		return true;
	};
	bindPointer(overlay, win, events, repaint, (event) => {
		if (!draggedItem() || event.button !== 0) return;
		const portrait = document
			.elementFromPoint(event.clientX, event.clientY)
			?.closest("[data-party-slot]");
		const pc = portrait && eng.game.findPC(Number(portrait.dataset.partySlot));
		if (pc) giveItem(pc);
	});
	if (actionOverlay) bindPointer(actionOverlay, footer, events, repaint, () => {});
	if (hud?.swapPortraits && winIndex === 1) {
		let source;
		// PortraitWindow.py:204–205 locates the corresponding actor while hovered.
		overlay.addEventListener("pointerover", (event) => {
			const slot = Number(event.target.closest("[data-party-slot]")?.dataset.partySlot);
			if (slot) hud.locatePortrait?.(eng.game.findPC(slot));
		});
		overlay.addEventListener("pointerout", (event) => {
			if (event.target.closest("[data-party-slot]")) hud.locatePortrait?.(null);
		});
		overlay.addEventListener("pointerdown", (event) => {
			source =
				event.button === 0 && Number(event.target.closest("[data-party-slot]")?.dataset.partySlot);
		});
		overlay.addEventListener("pointerup", (event) => {
			const target = Number(
				document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-party-slot]")
					?.dataset.partySlot,
			);
			if (source && target && source !== target && !draggedItem()) {
				hud.swapPortraits(source, target);
				repaint();
			}
			source = null;
		});
	}
	const dispatchKey = (event) => {
		if (
			event.target.closest(".chu-preview") !== event.currentTarget ||
			event.target.closest(".chu-text-option")
		)
			return;
		if ((bottom || dialogButton) && event.key === "Escape") return; // GameControl owns HUD Escape.
		if (event.key === "Tab") {
			const modal = manager.modalWindow();
			if (modal && event.type === "keydown") {
				const stops = tabStops(layers.get(modal).layer);
				const index = stops.indexOf(document.activeElement);
				const offset = event.shiftKey ? -1 : 1;
				const next =
					index < 0 || !stops.length
						? event.shiftKey
							? stops.length - 1
							: 0
						: (index + offset + stops.length) % stops.length;
				(stops[next] ?? overlay).focus({ preventScroll: true });
				event.preventDefault();
			}
			return;
		}
		if (event.metaKey) return;
		if (event.target.matches?.(".chu-edit")) {
			if (event.isComposing) return;
			if (event.key !== "Escape" && !(event.target.tagName === "INPUT" && event.key === "Enter"))
				return;
		}
		const key = keyEventFromDom(event);
		if (key && bottom) {
			const layer = event.target.closest(".chu-window-content");
			if (layer === layers.get(footer)?.layer) manager.focusWindow(footer);
			else if (layer === layers.get(win)?.layer) manager.focusWindow(win);
		}
		if (key && events.dispatchEvent(key)) {
			event.preventDefault();
			if (overlay.isConnected) repaint();
		}
	};
	overlay.addEventListener("keydown", dispatchKey);
	overlay.addEventListener("keyup", dispatchKey);
	actionOverlay?.addEventListener("keydown", dispatchKey);
	actionOverlay?.addEventListener("keyup", dispatchKey);
	win.setEventHandler(WindowAction.Closed, () => {
		// InventoryClosed: an item still on the cursor goes to the backpack, else the ground
		if (inventory) closeInventoryWindow(inventory);
		if (footer?.manager) {
			footer.setEventHandler(WindowAction.Closed, null);
			footer.close();
		}
		manager.cancelPointerTracking();
		viewportObserver?.disconnect();
		overlay.remove();
		actionOverlay?.remove();
		services.onClose?.(overlay);
	});
	repaint();
	return {
		overlay,
		actionOverlay,
		window: win,
		messageArea: messageBinding?.area ?? null,
		pressActionButton(index) {
			if (!bottom || actionOverlay.hidden || !bottom.canUseActions()) return false;
			if (!actionsBinding.pressButton(index)) return false;
			repaint();
			return true;
		},
		repaint,
		refresh() {
			if (hudBinding?.refresh()) repaint();
			if (bottom) {
				const inputChanged = syncActionInput();
				const messageChanged = messageBinding.refresh();
				// Button.cpp:460–505 keeps the pressed frame through pointer tracking.
				const actionChanged = manager.trackingWin !== footer && actionsBinding.refresh();
				if (inputChanged || messageChanged || actionChanged) repaint();
			}
		},
		/** DisplayMarkupString's host seam: one message line into the authored pane. */
		appendMessage(text) {
			if (!messageBinding || !overlay.isConnected) return;
			messageBinding.append(text);
			repaint();
		},
		attach(stage) {
			stage.appendChild(overlay);
			if (bottom) {
				// Scale with the side panes (authored screen height) and anchor bottom-center.
				overlay.style.top = "auto";
				stage.appendChild(actionOverlay);
				const fit = () => {
					const scale = Math.min(
						stage.clientHeight / bottom.screenHeight,
						stage.clientWidth / hudWidth,
					);
					overlay.style.transform = `scale(${scale})`;
					overlay.style.left = `${(stage.clientWidth - width * scale) / 2}px`;
					overlay.style.bottom = `${footer.frame.h * scale}px`;
					actionOverlay.style.transform = `scale(${scale})`;
					actionOverlay.style.left = `${(stage.clientWidth - footer.frame.w * scale) / 2}px`;
				};
				viewportObserver = new ResizeObserver(fit);
				viewportObserver.observe(stage);
				fit();
				return;
			}
			if (hud) {
				const fit = () => {
					const scale = Math.min(stage.clientHeight / height, stage.clientWidth / hudWidth);
					overlay.style.left = winIndex === 0 ? "0" : "auto";
					overlay.style.right = winIndex === 1 ? "0" : "auto";
					overlay.style.top = "0";
					overlay.style.transform = `scale(${scale})`;
				};
				viewportObserver = new ResizeObserver(fit);
				viewportObserver.observe(stage);
				fit();
				return;
			}
			if (!slotMenu && !topWindow) return;
			// Keep the whole CHU visible on browser viewports smaller than the original UI.
			const fit = () => {
				const marginX = topWindow ? 184 : 0;
				const marginY = topWindow ? 76 : 0;
				const scale = Math.min(
					1,
					(stage.clientWidth - marginX) / width,
					(stage.clientHeight - marginY) / height,
				);
				overlay.style.transform = `scale(${scale})`;
				overlay.style.left = `${(stage.clientWidth - width * scale) / 2}px`;
				overlay.style.top = `${(stage.clientHeight - height * scale) / 2}px`;
			};
			viewportObserver = new ResizeObserver(fit);
			viewportObserver.observe(stage);
			fit();
		},
		hasModal: () => Boolean(manager.modalWindow()),
		giveItem,
		showFeedback(text) {
			if (!inventory || !overlay.isConnected) return;
			win.msgSys?.setText(text);
			repaint();
		},
		selectPC(pc) {
			if ((!inventory && !records && !store) || manager.modalWindow()) return;
			eng.game.selectPCSingle(pc.InParty);
			if (inventory) {
				win.getControl(66)?.setValue(0);
				inventory.refresh();
			}
			if (records) updateRecords(pc);
			if (storeBinding) storeBinding.selectPC();
			repaint();
		},
		close() {
			for (const window of [...manager.windows]) if (window.manager) window.close();
		},
	};
}

/** DOM pointer capture supplies drag events even outside the preview's bounds. */
function bindPointer(overlay, win, events, repaint, afterRelease) {
	let activePointer = null;
	let repeats = 1;
	const dispatch = (event, type, delta) => {
		const rect = overlay.getBoundingClientRect();
		if (!rect.width || !rect.height) return;
		const pos = new Point(
			win.frame.x + Math.floor(((event.clientX - rect.left) * overlay.offsetWidth) / rect.width),
			win.frame.y + Math.floor(((event.clientY - rect.top) * overlay.offsetHeight) / rect.height),
		);
		events.dispatchEvent({
			type,
			pos,
			delta,
			button: [GEM_MB.ACTION, GEM_MB.MIDDLE, GEM_MB.MENU][event.button] ?? 0,
			buttonStates:
				(event.buttons & 1 ? GEM_MB.ACTION : 0) |
				(event.buttons & 2 ? GEM_MB.MENU : 0) |
				(event.buttons & 4 ? GEM_MB.MIDDLE : 0),
			mod: modifiersFromDom(event),
			repeats,
		});
		if (overlay.isConnected) repaint();
	};
	overlay.addEventListener("pointerdown", (event) => {
		if (
			activePointer !== null ||
			(event.button !== 0 && event.button !== 2) ||
			event.target.closest(".chu-preview") !== overlay ||
			event.target.closest(".chu-edit, .chu-text-option")
		)
			return;
		const target =
			event.target.closest(".chu-text-area, .chu-scrollbar, .chu-slider, .chu-button") ?? overlay;
		target.focus({ preventScroll: true });
		activePointer = event.pointerId;
		repeats = 1;
		overlay.setPointerCapture(activePointer);
		dispatch(event, EventType.MouseDown);
	});
	// SDL supplies a native repeat count (Control.cpp:271–282). In the browser the
	// compatibility MouseEvent carries it, in between pointerdown and pointerup.
	overlay.addEventListener("mousedown", (event) => {
		if (activePointer === null) return;
		event.preventDefault();
		repeats = event.detail || 1;
	});
	overlay.addEventListener("pointermove", (event) => {
		// Hover motion is already routed engine-wide by the window-level mousemove
		// tap (WindowManager::NextEventWindow sets hoverWin; DrawMouse/DrawTooltip
		// raise the authored tooltip and hide the cursor, WindowManager.cpp:476–497).
		// Only the captured drag needs dispatching here, one event per frame.
		if (event.pointerId === activePointer) dispatch(event, EventType.MouseMove);
	});
	overlay.addEventListener("pointerup", (event) => {
		if (event.pointerId !== activePointer) return;
		activePointer = null;
		dispatch(event, EventType.MouseUp);
		afterRelease(event);
	});
	const cancel = (event) => {
		if (event.pointerId !== activePointer) return;
		activePointer = null;
		win.manager?.cancelPointerTracking();
		repaint();
	};
	overlay.addEventListener("pointercancel", cancel);
	overlay.addEventListener("lostpointercapture", cancel);
	overlay.addEventListener(
		"wheel",
		(event) => {
			if (
				event.target.closest(".chu-preview") !== overlay ||
				event.target.closest("textarea.chu-edit")
			)
				return;
			event.preventDefault();
			// SDL convention, as in the world input adapter: each DOM event is one click,
			// scaled by the speed (SDL20Video.cpp:919–938). View.cpp:749–770 divides it back out.
			const speed = win.manager?.services.getMouseScrollSpeed?.() ?? 1;
			const delta = new Point(-Math.sign(event.deltaX) * speed, -Math.sign(event.deltaY) * speed);
			if (!delta.isZero()) dispatch(event, EventType.MouseScroll, delta);
		},
		{ passive: false },
	);
	overlay.addEventListener("contextmenu", (event) => {
		if (!event.target.closest(".chu-edit")) event.preventDefault();
	});
}

/** GUIREC.py UpdateRecordsWindow control IDs (0x10000000 + offset). */
const REC_IDS = {
	name: 0x1000000e,
	hp: 0x10000029,
	maxhp: 0x1000002a,
	str: 0x1000002f,
	dex: 0x10000009,
	con: 0x1000000a,
	int: 0x1000000b,
	wis: 0x1000000c,
	chr: 0x1000000d,
	class: 0x10000030,
	race: 0x1000000f,
	align: 0x10000010,
	sex: 0x10000011,
};

/** Fill the record window's dynamic labels from the engine actor (GUIREC.py projection). */
export function fillRecordWindow(win, pc, IE) {
	const set = (id, txt) => {
		const c = win.getControl(id);
		if (c?.setText) c.setText(String(txt));
	};
	const stat = (i) => pc.getStat(i);
	set(REC_IDS.name, pc.getName?.() || pc.getScriptName?.() || "");
	set(REC_IDS.hp, stat(IE.IE_HITPOINTS));
	set(REC_IDS.maxhp, stat(IE.IE_MAXHITPOINTS));
	const str = stat(IE.IE_STR);
	const strx = stat(IE.IE_STREXTRA);
	set(REC_IDS.str, strx > 0 && str === 18 ? `${str}/${String(strx % 100).padStart(2, "0")}` : str);
	set(REC_IDS.dex, stat(IE.IE_DEX));
	set(REC_IDS.con, stat(IE.IE_CON));
	set(REC_IDS.int, stat(IE.IE_INT));
	set(REC_IDS.wis, stat(IE.IE_WIS));
	set(REC_IDS.chr, stat(IE.IE_CHR));
	set(REC_IDS.sex, stat(IE.IE_SEX) === 1 ? "Male" : "Female");
}
