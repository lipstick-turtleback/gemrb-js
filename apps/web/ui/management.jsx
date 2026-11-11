// P7 management surfaces (docs/web/ui-overhaul.md §14/§16): spellbook and
// area map. Both are projections of engine state; the spellbook honestly
// disables casting until the sim ports a spellbook (spells.js), and the map
// draws the original area raster with live party markers.
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useRef, useState } from "preact/hooks";
import { mapUi, spells } from "./store.js";
import { WindowPanel } from "./windows.jsx";

function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

/** Spellbook: known spells grouped by level with original SPL icons. */
export function SpellbookWindow() {
	const st = useStore(spells);
	const [level, setLevel] = useState(0); // 0 = all
	const [sel, setSel] = useState(null);
	const levels = [...new Set(st.known.map((s) => s.level))].sort((a, b) => a - b);
	const list = level === 0 ? st.known : st.known.filter((s) => s.level === level);
	const memorized = new Set(st.memorized);
	return (
		<WindowPanel
			id="spellbook"
			title="Spellbook"
			class="grb-spellbook"
			open={st.open}
			defaultGeom={{ x: 620, y: 60, w: 380, h: 420 }}
			onClose={() => spells.set({ ...spells.get(), open: false })}
		>
			<div class="grb-sp-levels grb-no-drag">
				<button type="button" aria-pressed={level === 0} onClick={() => setLevel(0)}>
					all
				</button>
				{levels.map((l) => (
					<button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)}>
						{l}
					</button>
				))}
			</div>
			{list.length === 0 ? <p class="dim">no known spells.</p> : null}
			<div class="grb-sp-list">
				{list.map((s) => (
					<button
						type="button"
						key={s.resRef}
						class={`grb-sp-row${sel === s.resRef ? " grb-sp-sel" : ""}`}
						onClick={() => setSel(s.resRef)}
					>
						{s.url ? (
							<img src={s.url} alt="" draggable="false" />
						) : (
							<span class="grb-sp-glyph">✦</span>
						)}
						<span class="grb-sp-name">{s.name}</span>
						<span class="grb-sp-lvl">L{s.level}</span>
						{memorized.has(s.resRef) ? (
							<span class="grb-sp-mem" title="memorized">
								●
							</span>
						) : null}
					</button>
				))}
			</div>
			{sel ? (
				<div class="grb-sp-detail">
					<b>{list.find((s) => s.resRef === sel)?.name ?? sel}</b>
					<p class="dim">
						{st.castable
							? "select a target to cast."
							: "casting from the spellbook is not yet ported to the sim; spells still fire via scripts."}
					</p>
				</div>
			) : null}
		</WindowPanel>
	);
}

/** Area map: the original area raster scaled to fit, with party markers. */
export function MapWindow() {
	const st = useStore(mapUi);
	const canvasRef = useRef(null);
	const [zoom, setZoom] = useState(1);
	useEffect(() => {
		if (!st.open) return;
		let raf = 0;
		const draw = () => {
			const cv = canvasRef.current;
			const src = window.__grbMap;
			if (!cv || !src?.bitmap) return;
			const bmp = src.bitmap;
			const ctx = cv.getContext("2d");
			const W = cv.width;
			const H = cv.height;
			ctx.clearRect(0, 0, W, H);
			const scale = Math.min(W / bmp.width, H / bmp.height) * zoom;
			const ox = (W - bmp.width * scale) / 2;
			const oy = (H - bmp.height * scale) / 2;
			ctx.imageSmoothingEnabled = false;
			ctx.drawImage(bmp, ox, oy, bmp.width * scale, bmp.height * scale);
			// terrain fog overlay (same law as the world canvas)
			const fog = src.fog?.();
			if (fog) ctx.drawImage(fog, ox, oy, bmp.width * scale, bmp.height * scale);
			// party markers (non-party hidden outside sight when fog is on)
			const pc = src.pc();
			const map = window.__grbSim?.map;
			for (const a of src.actors()) {
				if (!a.pos) continue;
				const isPc = a === pc;
				if (!isPc && map?.fogEnabled && !map.isVisible(a.pos)) continue;
				ctx.fillStyle = isPc ? "#78ffaf" : "#c9a227";
				ctx.beginPath();
				ctx.arc(ox + a.pos.x * scale, oy + a.pos.y * scale, isPc ? 4 : 2.5, 0, Math.PI * 2);
				ctx.fill();
			}
		};
		const loop = () => {
			draw();
			raf = requestAnimationFrame(loop);
		};
		loop();
		return () => cancelAnimationFrame(raf);
	}, [st.open, zoom]);
	return (
		<WindowPanel
			id="map"
			title="Area Map"
			class="grb-map"
			open={st.open}
			defaultGeom={{ x: 300, y: 80, w: 480, h: 380 }}
			onClose={() => mapUi.set({ ...mapUi.get(), open: false })}
			headerExtra={
				<span class="grb-head-extra">
					<button
						type="button"
						class="grb-winbtn"
						title="zoom out"
						onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
					>
						−
					</button>
					<button
						type="button"
						class="grb-winbtn"
						title="zoom in"
						onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
					>
						+
					</button>
				</span>
			}
		>
			<canvas ref={canvasRef} width={460} height={330} class="grb-map-canvas" />
		</WindowPanel>
	);
}
