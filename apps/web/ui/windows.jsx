// Reusable floating-window chrome: title-bar OR body pointer drag, eight
// resize handles, viewport clamping, z-raise on focus, geometry persisted
// per id. This is our WindowManager's window frame — GemRB's IE windows were
// dragged by their titlebar and resized only where the original engine
// allowed; the web layer makes every window freely resizable and body-drag
// (user request 2026-11-10: "movable via body as well, not only via title
// bar"), documented deviation, decisions.md 2026-11-07 + today.
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useRef, useState } from "preact/hooks";

const LS_PREFIX = "grb-win-";
const MIN_W = 160;
const MIN_H = 96;
const Z = { top: 10 }; // shared z counter: last-focused window raises

const EDGES = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];

/** Shared focus-raise counter; non-Preact panels (Debug Panel) join the same
 * z-order so an untouched debug rectangle never sits above game windows. */
export function nextZ() {
	return ++Z.top;
}

function loadGeom(id, def) {
	try {
		const raw = localStorage.getItem(LS_PREFIX + id);
		if (raw) return { ...def, ...JSON.parse(raw) };
	} catch {
		/* corrupted entry → default */
	}
	return def;
}

function persist(id, g) {
	try {
		localStorage.setItem(LS_PREFIX + id, JSON.stringify(g));
	} catch {
		/* private mode: session-only geometry is fine */
	}
}

function clamp(g) {
	const W = window.innerWidth;
	const H = window.innerHeight;
	g.w = Math.max(MIN_W, Math.min(g.w, W));
	g.h = Math.max(MIN_H, Math.min(g.h, H));
	// Full-fit law (user request 2026-11-10): a panel must always be wholly
	// inside the viewport — when the browser is resized smaller, right/bottom
	// anchored panels slide toward the center instead of hanging outside.
	// (Replaces the old "grabbable sliver" law that allowed W-48/H-32.)
	g.x = Math.max(0, Math.min(g.x, W - g.w));
	g.y = Math.max(0, Math.min(g.y, H - g.h));
	return g;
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
	const [z, setZ] = useState(() => ++Z.top);
	const geomRef = useRef(geom);
	geomRef.current = geom;

	// Browser resizes re-clamp every open window (user request: panels must
	// never strand outside the viewport — the engine has no such law; this
	// is pure window-manager hygiene for a resizable web viewport).
	useEffect(() => {
		const onResize = () => {
			setGeom((g) => {
				const c = clamp({ ...g });
				if (c.x !== g.x || c.y !== g.y || c.w !== g.w || c.h !== g.h) persist(id, c);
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
			persist(id, c);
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
			persist(id, c);
			return c;
		});
	}, [centerSeq]);

	function begin(kind, edges, opts = {}) {
		return (e) => {
			if (e.button !== 0 || e.pointerType === "touch") return;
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
			const armed = !bodyDrag;
			let dragging = armed;
			const onMove = (ev) => {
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
			const onUp = () => {
				window.removeEventListener("pointermove", onMove);
				window.removeEventListener("pointerup", onUp);
				persist(id, geomRef.current);
			};
			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerup", onUp);
		};
	}

	if (!open) return null;
	return (
		<div
			id={id}
			class={`grb-win${cls ? ` ${cls}` : ""}`}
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
				<span class="grb-title-text">{title}</span>
				{headerExtra ? <span class="grb-head-extra">{headerExtra}</span> : null}
				{sideLabel ? (
					<span class={`grb-side grb-side-${sideLabel.toLowerCase()}`}>{sideLabel}</span>
				) : null}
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
