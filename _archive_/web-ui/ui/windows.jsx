// Reusable floating-window chrome (docs/web/ui-overhaul.md §5, P2):
// title-bar OR body pointer drag, eight resize handles, viewport clamping,
// z-raise on focus, geometry persisted per id (schema v2), minimize to the
// shared shelf, maximize/restore, touch header drag and keyboard geometry.
// GemRB's IE windows were dragged by their titlebar and resized only where
// the original engine allowed; the web layer makes every window freely
// resizable and body-drag (user request 2026-11-10), documented deviation,
// decisions.md 2026-11-07 + 2026-11-10.
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useRef, useState } from "preact/hooks";
import { clamp, loadGeom, MIN_H, MIN_W, persist } from "./geometry.js";
import { shelfAdd, shelfBind, shelfRemove } from "./shelf.js";

const EDGES = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];

const Z = { top: 10 }; // shared z counter: last-focused window raises

/** Shared focus-raise counter; non-Preact panels (Debug Panel) join the same
 * z-order so an untouched debug rectangle never sits above game windows. */
export function nextZ() {
	return ++Z.top;
}

/**
 * @param {{
 *   id: string, title: string, defaultGeom: {x:number,y:number,w:number,h:number},
 *   open?: boolean, onClose?: () => void, class?: string, children?: any,
 *   hint?: { x: number, y: number, seq: number } | null, // reposition on new seq
 *   centerSeq?: number, // center the window (titlebar button bumps it)
 *   sideLabel?: string, // e.g. "You" / "NPC" for trade panes (user request)
 * }} props
 */
export function WindowPanel({
	id,
	title,
	defaultGeom,
	open = true,
	onClose,
	class: cls,
	children,
	hint = null,
	centerSeq = 0,
	sideLabel = null,
	headerExtra = null,
}) {
	const [geom, setGeom] = useState(() => clamp(loadGeom(id, defaultGeom)));
	const [min, setMin] = useState(() => Boolean(loadGeom(id, defaultGeom).min));
	const [max, setMax] = useState(false);
	const [z, setZ] = useState(() => ++Z.top);
	const geomRef = useRef(geom);
	geomRef.current = geom;
	const minRef = useRef(min);
	minRef.current = min;
	const preMax = useRef(null);

	const commit = (g) => persist(id, { ...g, v: 2, min: minRef.current });

	// Shelf registration follows (open, min): a minimized window lives as a
	// chip; closing or restoring it removes the chip. Unmount cleans up.
	useEffect(() => {
		if (open && min) {
			shelfAdd(id, title);
			shelfBind(id, () => setMin(false));
		} else {
			shelfRemove(id);
		}
		return () => shelfRemove(id);
	}, [open, min, id, title]);

	// Browser resizes re-clamp every open window (user request: panels must
	// never strand outside the viewport — the engine has no such law; this
	// is pure window-manager hygiene for a resizable web viewport).
	useEffect(() => {
		const onResize = () => {
			setGeom((g) => {
				const c = clamp({ ...g });
				if (c.x !== g.x || c.y !== g.y || c.w !== g.w || c.h !== g.h) commit(c);
				return c.x === g.x && c.y === g.y && c.w === g.w && c.h === g.h ? g : c;
			});
		};
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, [id]);

	// Placement hint: a NEW seq moves the window's top-left to (x, y)
	// (chest opens at the map click, pairs snap together on open).
	const hintSeq = hint?.seq ?? 0;
	useEffect(() => {
		if (!hintSeq) return;
		setGeom((g) => {
			const c = clamp({ ...g, x: hint.x, y: hint.y });
			commit(c);
			return c;
		});
	}, [hintSeq]);

	// Center-on-request (host bumps centerSeq, e.g. the pair-center button).
	useEffect(() => {
		if (!centerSeq) return;
		setGeom((g) => {
			const c = clamp({
				...g,
				x: (window.innerWidth - g.w) / 2,
				y: Math.max(0, (window.innerHeight - g.h) / 3),
			});
			commit(c);
			return c;
		});
	}, [centerSeq]);

	function toggleMin() {
		setMin((m) => {
			const next = !m;
			minRef.current = next;
			commit(geomRef.current);
			return next;
		});
	}

	function toggleMax() {
		setMax((m) => {
			if (!m) {
				preMax.current = { ...geomRef.current };
				const g = clamp({ x: 8, y: 8, w: window.innerWidth - 16, h: window.innerHeight - 16 });
				setGeom(g);
				commit(preMax.current); // reload restores the pre-max geometry
				return true;
			}
			const g = clamp(preMax.current ?? geomRef.current);
			setGeom(g);
			commit(g);
			return false;
		});
	}

	// Keyboard geometry (spec §5.3): arrows move (shift = 1px), Alt+arrows
	// resize, Enter toggles maximize. Stops propagation so world hotkeys
	// never fire from a focused window header.
	function onKey(e) {
		const step = e.shiftKey ? 1 : 8;
		const g = { ...geomRef.current };
		let handled = true;
		if (e.key === "Enter") {
			toggleMax();
		} else if (e.altKey) {
			if (e.key === "ArrowRight") g.w += step;
			else if (e.key === "ArrowLeft") g.w -= step;
			else if (e.key === "ArrowDown") g.h += step;
			else if (e.key === "ArrowUp") g.h -= step;
			else handled = false;
		} else {
			if (e.key === "ArrowRight") g.x += step;
			else if (e.key === "ArrowLeft") g.x -= step;
			else if (e.key === "ArrowDown") g.y += step;
			else if (e.key === "ArrowUp") g.y -= step;
			else handled = false;
		}
		if (!handled) return;
		e.preventDefault();
		e.stopPropagation();
		if (e.key !== "Enter") {
			const c = clamp(g);
			setGeom(c);
			commit(c);
		}
	}

	function begin(kind, edges, opts = {}) {
		return (e) => {
			// P2: touch drags the header (body drag stays mouse-only to protect
			// scrolling); mouse keeps both.
			if (!e.isPrimary || (e.button !== 0 && e.pointerType !== "touch")) return;
			if (e.pointerType === "touch" && (kind !== "move" || opts.body)) return;
			// Body drag: never steal presses on interactive controls (slot
			// tiles, dialog options, scrollbars' buttons …), and only arm the
			// move after a 4px threshold so plain body clicks stay clicks.
			const bodyDrag = kind === "move" && opts.body;
			if (
				bodyDrag &&
				e.target?.closest?.("button, a, input, textarea, select, [draggable], .grb-no-drag")
			)
				return;
			if (!bodyDrag) {
				e.preventDefault();
				e.stopPropagation();
			}
			setZ(++Z.top);
			const start = { x: e.clientX, y: e.clientY, g: { ...geomRef.current } };
			const pointerId = e.pointerId;
			const armed = !bodyDrag;
			let dragging = armed;
			const onMove = (ev) => {
				if (ev.pointerId !== pointerId) return;
				const dx = ev.clientX - start.x;
				const dy = ev.clientY - start.y;
				if (!dragging) {
					if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
					dragging = true;
					e.preventDefault(); // stop any text selection the click began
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
				setGeom(clamp(g));
			};
			const onUp = (ev) => {
				if (ev.pointerId !== pointerId) return;
				window.removeEventListener("pointermove", onMove);
				window.removeEventListener("pointerup", onUp);
				window.removeEventListener("pointercancel", onUp);
				commit(geomRef.current);
			};
			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerup", onUp);
			window.addEventListener("pointercancel", onUp);
		};
	}

	if (!open || min) return null;
	return (
		<div
			id={id}
			class={`grb-win${cls ? ` ${cls}` : ""}`}
			role="dialog"
			aria-label={title}
			style={{
				left: `${geom.x}px`,
				top: `${geom.y}px`,
				width: `${geom.w}px`,
				height: `${geom.h}px`,
				zIndex: z,
			}}
			onPointerDown={() => setZ(++Z.top)}
		>
			<div class="grb-title" onPointerDown={begin("move")}>
				<button
					type="button"
					class="grb-title-text"
					aria-label={`${title} — drag or use arrow keys to move, Alt+arrows to resize, Enter to maximize or restore`}
					onKeyDown={onKey}
				>
					{title}
				</button>
				{headerExtra ? <span class="grb-head-extra">{headerExtra}</span> : null}
				{sideLabel ? (
					<span class={`grb-side grb-side-${sideLabel.toLowerCase()}`}>{sideLabel}</span>
				) : null}
				<button
					type="button"
					class="grb-winbtn grb-winbtn-min"
					title="minimize"
					aria-label="minimize"
					onPointerDown={(e) => e.stopPropagation()}
					onClick={toggleMin}
				>
					—
				</button>
				<button
					type="button"
					class="grb-winbtn grb-winbtn-max"
					title={max ? "restore" : "maximize"}
					aria-label={max ? "restore" : "maximize"}
					onPointerDown={(e) => e.stopPropagation()}
					onClick={toggleMax}
				>
					{max ? "❐" : "□"}
				</button>
				{onClose ? (
					<button
						type="button"
						class="grb-close"
						title="close"
						aria-label="close"
						onPointerDown={(e) => e.stopPropagation()}
						onClick={onClose}
					>
						✕
					</button>
				) : null}
			</div>
			<div class="grb-body" onPointerDown={begin("move", null, { body: true })}>
				{children}
			</div>
			{EDGES.map((edge) => (
				<div
					key={edge}
					class={`grb-rz grb-rz-${edge}`}
					onPointerDown={begin("size", edge.split(""))}
				/>
			))}
		</div>
	);
}
