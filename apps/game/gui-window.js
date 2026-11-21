// SPDX-License-Identifier: GPL-2.0-or-later
// Host game-UI renderer: decode a CHU window (background MOS and controls)
// into a canvas using the ported CHUImporter/Font/BAM/MOS pipeline. This is
// the view projection of the engine's GUI model (rule 5); the engine owns the controls.

import {
	bindLoadWindow,
	bindRecordsWindow,
	bindSaveWindow,
	ControlType,
	createWindowFromChu,
	EventMgr,
	EventType,
	extToType,
	GEM_KEY,
	GEM_MB,
	IE_FONT_ALIGN_BOTTOM,
	IE_FONT_ALIGN_CENTER,
	IE_FONT_ALIGN_RIGHT,
	IE_FONT_ALIGN_TOP,
	ModalShadow,
	Point,
	parseChu,
	Region,
	ScrollView,
	updateActorDescription,
	WindowAction,
	WindowManager,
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
function mountTextArea(overlay, win, area, id) {
	const { scrollview, textContainer } = area;
	const { margin, font } = textContainer;
	const clip = document.createElement("div");
	clip.className = "chu-text-area";
	clip.id = id;
	clip.tabIndex = 0;
	clip.setAttribute("role", "region");
	clip.setAttribute("aria-label", "Text area");
	clip.addEventListener("focus", () => win.setFocused(area));
	clip.dataset.controlId = area.controlId;
	clip.style.lineHeight = `${font.LineHeight}px`;
	clip.style.fontSize = `${Math.max(1, font.LineHeight - 1)}px`;
	if (area.textColor) {
		const { r, g, b } = area.textColor;
		clip.style.color = `rgb(${r}, ${g}, ${b})`;
	}
	const content = document.createElement("div");
	for (const { start, end, y } of textContainer.lines) {
		const row = document.createElement("div");
		row.style.top = `${y}px`;
		row.textContent = textContainer.text.slice(start, end).replace(/[\r\n]/gu, "");
		content.appendChild(row);
	}
	clip.appendChild(content);
	overlay.appendChild(clip);
	return () => {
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

function mountCaption(overlay, win, control, activate) {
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
		if (control.font) target.style.fontSize = `${Math.max(1, control.font.LineHeight - 1)}px`;
	}
	overlay.appendChild(target);
	return () => {
		const p = control.convertPointToWindow(new Point());
		const frame = clipToContent(control, new Region(p, control.frame.size));
		target.hidden = !control.isVisible() || frame.size.isInvalid();
		target.textContent = button ? control.buttonText() : control.text;
		if (button) target.disabled = control.isDisabled();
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
		input.maxLength = control.maxLength;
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
export async function renderGuiWindow(eng, chuName, winIndex, services = {}) {
	const chuBytes = await eng.scheduler.getBytes(chuName, extToType("chu"));
	if (!chuBytes) return null;
	const chu = parseChu(chuBytes, chuName);
	const w = chu.windows[winIndex];
	if (!w) return null;

	// The TLK string service may be asynchronous. BAM fonts are loaded on lookup.
	const controls = chu.controls.slice(w.firstControlIndex, w.firstControlIndex + w.controlCount);
	const stringRefs = controls.filter((c) => c.type === ControlType.LABEL).map((c) => c.textStrRef);
	const records = chuName === "GUIREC" && services.pc;
	const load = chuName === "GUILOAD" && services.onLoad;
	const save = chuName === "GUISAVE" && services.onSave;
	const slotMenu = load || save;
	const confirmationBytes = load ? await eng.scheduler.getBytes("GUIOPT", extToType("chu")) : null;
	if (load && !confirmationBytes) return null;
	const confirmation = confirmationBytes && parseChu(confirmationBytes, "GUIOPT");
	const confirmationIndex = confirmation?.windows.findIndex((win) => win.windowId === 4);
	if (confirmationIndex === -1) return null;
	await Promise.all(
		[...new Set(stringRefs)].map((ref) => eng.prefetchString?.(ref).catch(() => {})),
	);
	const hasFeature = eng.gameData.services.hasFeature;
	const manager = new WindowManager({ getMouseScrollSpeed: () => eng.getMouseScrollSpeed() });
	const createWindow = (index, pack = chu) =>
		createWindowFromChu(pack, index, {
			windowManager: manager,
			getString: (r) => eng.getString(r),
			getFont: eng.cache.peekBamFont,
			getBackgroundSprite: eng.cache.peekMosSprite,
			getAnimationFactory: eng.cache.peekBamFactory,
			scrollbarTemplate: eng.cache.peekScrollbarTemplate?.(),
			hasFeature,
		});
	const win = createWindow(winIndex);
	const getString = (ref) => eng.getString(ref);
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
	if (records) {
		fillRecordWindow(win, services.pc, services.IE);
		updateActorDescription(win, services.pc, (ref) => eng.getString(ref));
		bindRecordsWindow(win, services.pc, {
			loadWindow: (id) => createWindow(chu.windows.findIndex((win) => win.windowId === id)),
			game: eng.game,
			gameData: eng.gameData,
			time: eng.time,
			getString: (ref) => eng.getString(ref),
			createString: eng.createString,
		});
	}

	const canvas = document.createElement("canvas");
	canvas.className = "chu-art";
	canvas.width = w.width;
	canvas.height = w.height;
	const video = createCanvasVideo(canvas);
	const ctx = canvas.getContext("2d");

	const overlay = document.createElement("div");
	overlay.className = "chu-preview";
	if (slotMenu) overlay.classList.add("chu-slot-menu");
	overlay.tabIndex = 0;
	overlay.style.width = `${w.width}px`;
	overlay.style.height = `${w.height}px`;
	overlay.style.left = `max(0px, calc(50% - ${w.width / 2}px))`;
	overlay.style.top = `max(0px, calc(50% - ${w.height / 2}px))`;
	overlay.appendChild(canvas);
	let viewportObserver = null;
	const events = new EventMgr({
		windowManager: manager,
		getMilliseconds: () => eng.platform?.time?.now?.() ?? 0,
	});
	const layers = new Map();
	const mountWindow = (window, x, y) => {
		const layer = document.createElement("div");
		layer.className = "chu-window-content";
		layer.style.inset = `${y}px auto auto ${x}px`;
		layer.style.width = `${window.frame.w}px`;
		layer.style.height = `${window.frame.h}px`;
		if (slotMenu || window !== win) {
			layer.setAttribute("role", "dialog");
			layer.setAttribute("aria-modal", "true");
			layer.setAttribute(
				"aria-label",
				getString(
					load
						? 15590
						: save
							? 15588
							: ({ 12: 18003, 17: 10645, 23: 18003 }[window.windowId] ?? 11946),
				),
			);
		}
		const textIds = new Map();
		const updates = [];
		for (const ctrl of window.controls) {
			if (!ctrl.isVisible() || ctrl.editable || !ctrl.textContainer?.lines.length) continue;
			const id = `${chuName}-${window.windowId}-text-${ctrl.controlId}`;
			textIds.set(ctrl, id);
			updates.push(mountTextArea(layer, window, ctrl, id));
		}
		const activate = (control) => {
			if (window !== manager.getFocusWindow()) return;
			window.setFocused(control);
			events.dispatchEvent(EventMgr.createKeyEvent(GEM_KEY.RETURN, true));
			if (overlay.isConnected) repaint();
		};
		for (const ctrl of window.controls) {
			if (ctrl.ControlType === ControlType.SCROLLBAR) {
				updates.push(mountScrollbar(layer, window, ctrl, textIds.get(ctrl.textarea)));
			} else if (ctrl.ControlType === ControlType.EDIT || ctrl.editable) {
				const label = ctrl.editable
					? getString(18003)
					: window.getControl(0x10000000)?.text || "Save game name";
				updates.push(mountTextEdit(layer, window, ctrl, repaint, label));
			} else if (
				(ctrl.ControlType === ControlType.BUTTON && ctrl.text) ||
				(ctrl.ControlType === ControlType.LABEL && (slotMenu || window !== win))
			) {
				updates.push(mountCaption(layer, window, ctrl, activate));
			}
		}
		overlay.appendChild(layer);
		const projection = { layer, updates };
		layers.set(window, projection);
		return projection;
	};
	const glyphCache = new WeakMap();
	const drawView = (ctrl, x, y, drawLabels) => {
		if (!ctrl.isVisible()) return;
		const origin = ctrl.convertPointToWindow(new Point());
		const frame = new Region(origin.x + x, origin.y + y, ctrl.frame.w, ctrl.frame.h);
		ctrl.drawBackground(video, frame);
		if (drawLabels && ctrl.ControlType === ControlType.LABEL && ctrl.font) {
			let penX = frame.x;
			for (const ch of ctrl.text) {
				const glyph = ctrl.font.getGlyph(ch.charCodeAt(0));
				if (!glyphCache.has(glyph)) glyphCache.set(glyph, glyphCanvas(glyph));
				const bitmap = glyphCache.get(glyph);
				if (bitmap) ctx.drawImage(bitmap, penX, frame.y + glyph.pos.y);
				penX += glyph.size.w;
			}
		} else if (ctrl.ControlType === ControlType.BUTTON) {
			ctrl.drawImage(video, { frame, hasFeature });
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
		ctx.clearRect(0, 0, canvas.width, canvas.height);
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
			if (!window.isVisible()) continue;
			if (window === modal && window.modalShadow !== ModalShadow.None) {
				ctx.fillStyle = window.modalShadow === ModalShadow.Gray ? "#0008" : "#000";
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			const x = window.frame.x - win.frame.x;
			const y = window.frame.y - win.frame.y;
			const { layer, updates } = layers.get(window) ?? mountWindow(window, x, y);
			drawView(window, x, y, window === win && !slotMenu);
			layer.inert = modal !== null && window !== modal;
			// Parent text is above the composed canvas, so hide it under the modal.
			layer.style.visibility = layer.inert ? "hidden" : "";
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
			const target = element ?? (changedWindow ? ((modal ? stops[0] : null) ?? overlay) : null);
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
	bindPointer(overlay, win, events, repaint);
	const dispatchKey = (event) => {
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
		if (key && events.dispatchEvent(key)) {
			event.preventDefault();
			if (overlay.isConnected) repaint();
		}
	};
	overlay.addEventListener("keydown", dispatchKey);
	overlay.addEventListener("keyup", dispatchKey);
	win.setEventHandler(WindowAction.Closed, () => {
		manager.cancelPointerTracking();
		viewportObserver?.disconnect();
		overlay.remove();
		services.onClose?.(overlay);
	});
	repaint();
	return {
		overlay,
		attach(stage) {
			stage.appendChild(overlay);
			if (!slotMenu) return;
			// Keep the whole CHU visible on browser viewports smaller than the original UI.
			const fit = () => {
				const scale = Math.min(1, stage.clientWidth / w.width, stage.clientHeight / w.height);
				overlay.style.transform = `scale(${scale})`;
				overlay.style.left = `${(stage.clientWidth - w.width * scale) / 2}px`;
				overlay.style.top = `${(stage.clientHeight - w.height * scale) / 2}px`;
			};
			viewportObserver = new ResizeObserver(fit);
			viewportObserver.observe(stage);
			fit();
		},
		hasModal: () => Boolean(manager.modalWindow()),
		close() {
			for (const window of [...manager.windows]) window.close();
		},
	};
}

/** DOM pointer capture supplies drag events even outside the preview's bounds. */
function bindPointer(overlay, win, events, repaint) {
	let activePointer = null;
	const dispatch = (event, type, delta) => {
		const rect = overlay.getBoundingClientRect();
		if (!rect.width || !rect.height) return;
		const pos = new Point(
			win.frame.x + Math.floor(((event.clientX - rect.left) * win.frame.w) / rect.width),
			win.frame.y + Math.floor(((event.clientY - rect.top) * win.frame.h) / rect.height),
		);
		events.dispatchEvent({
			type,
			pos,
			delta,
			button: GEM_MB.ACTION,
			buttonStates: event.buttons,
			mod: modifiersFromDom(event),
		});
		if (overlay.isConnected) repaint();
	};
	overlay.addEventListener("pointerdown", (event) => {
		if (activePointer !== null || event.button !== 0 || event.target.closest(".chu-edit")) return;
		event.preventDefault();
		const target = event.target.closest(".chu-text-area, .chu-scrollbar, .chu-button") ?? overlay;
		target.focus({ preventScroll: true });
		activePointer = event.pointerId;
		overlay.setPointerCapture(activePointer);
		dispatch(event, EventType.MouseDown);
	});
	overlay.addEventListener("pointermove", (event) => {
		if (event.pointerId === activePointer) dispatch(event, EventType.MouseMove);
	});
	overlay.addEventListener("pointerup", (event) => {
		if (event.pointerId !== activePointer) return;
		activePointer = null;
		dispatch(event, EventType.MouseUp);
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
			if (event.target.closest("textarea.chu-edit")) return;
			event.preventDefault();
			// SDL convention, as in the world input adapter: each DOM event is one click,
			// scaled by the speed (SDL20Video.cpp:919–938). View.cpp:749–770 divides it back out.
			const speed = win.manager?.services.getMouseScrollSpeed?.() ?? 1;
			const delta = new Point(-Math.sign(event.deltaX) * speed, -Math.sign(event.deltaY) * speed);
			if (!delta.isZero()) dispatch(event, EventType.MouseWheel, delta);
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
