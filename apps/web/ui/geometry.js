// Shared floating-panel geometry law (docs/web/ui-overhaul.md §5): one
// clamp/persist/load implementation for WindowPanel, PlayerHud and the
// Debug Panel. Full-fit clamp: a panel is always wholly inside the viewport
// (user law 2026-11-10); corrupted storage falls back to defaults.
// SPDX-License-Identifier: GPL-2.0-or-later

export const LS_PREFIX = "grb-win-";
export const MIN_W = 160;
export const MIN_H = 96;

/** @param {string} id @param {{x:number,y:number,w:number,h:number}} def */
export function loadGeom(id, def) {
	try {
		const raw = localStorage.getItem(LS_PREFIX + id);
		if (raw) return { ...def, ...JSON.parse(raw) };
	} catch {
		/* corrupted entry → default */
	}
	return def;
}

/** @param {string} id @param {object} g */
export function persist(id, g) {
	try {
		localStorage.setItem(LS_PREFIX + id, JSON.stringify(g));
	} catch {
		/* private mode: session-only geometry is fine */
	}
}

/** @param {{x:number,y:number,w:number,h:number}} g */
export function clamp(g) {
	const W = window.innerWidth;
	const H = window.innerHeight;
	g.w = Math.max(MIN_W, Math.min(g.w, W));
	g.h = Math.max(MIN_H, Math.min(g.h, H));
	g.x = Math.max(0, Math.min(g.x, W - g.w));
	g.y = Math.max(0, Math.min(g.y, H - g.h));
	return g;
}

/**
 * Pointer drag/resize binder shared by non-Preact panels (Debug Panel).
 * Mirrors windows.jsx: 4px threshold for body/header drags so plain clicks
 * stay clicks; never arms over interactive controls.
 * @param {HTMLElement} el panel root (positioned via left/top/width/height)
 * @param {string} id persistence id
 * @param {{x:number,y:number,w:number,h:number}} initial
 * @param {(g:object)=>void} [onCommit]
 */
export function bindPanelGeometry(el, id, initial, onCommit) {
	let geom = clamp({ ...initial });
	const apply = () => {
		el.style.left = `${geom.x}px`;
		el.style.top = `${geom.y}px`;
		el.style.width = `${geom.w}px`;
		el.style.height = `${geom.h}px`;
	};
	apply();
	const commit = () => {
		persist(id, geom);
		onCommit?.(geom);
	};
	window.addEventListener("resize", () => {
		geom = clamp({ ...geom });
		apply();
		commit();
	});

	/** @param {PointerEvent} e @param {"move"|"size"} kind @param {string[]} edges */
	function begin(e, kind, edges) {
		if (e.button !== 0) return;
		if (
			kind === "move" &&
			e.target?.closest?.("button, a, input, textarea, select, [draggable], .grb-no-drag")
		)
			return;
		e.preventDefault();
		e.stopPropagation();
		const start = { x: e.clientX, y: e.clientY, g: { ...geom } };
		let dragging = false;
		const onMove = (ev) => {
			const dx = ev.clientX - start.x;
			const dy = ev.clientY - start.y;
			if (!dragging) {
				if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
				dragging = true;
			}
			const g = { ...start.g };
			if (kind === "move") {
				g.x += dx;
				g.y += dy;
			} else {
				if (edges.includes("e")) g.w = start.g.w + dx;
				if (edges.includes("s")) g.h = start.g.h + dy;
				if (edges.includes("w")) {
					g.x = start.g.x + dx;
					g.w = start.g.w - dx;
				}
				if (edges.includes("n")) {
					g.y = start.g.y + dy;
					g.h = start.g.h - dy;
				}
				if (g.w < MIN_W) {
					if (edges.includes("w")) g.x = start.g.x + start.g.w - MIN_W;
					g.w = MIN_W;
				}
				if (g.h < MIN_H) {
					if (edges.includes("n")) g.y = start.g.y + start.g.h - MIN_H;
					g.h = MIN_H;
				}
			}
			geom = clamp(g);
			apply();
		};
		const onUp = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			if (dragging) commit();
			el.dataset.dragged = dragging ? "1" : "";
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	}
	return { begin, get: () => geom };
}
