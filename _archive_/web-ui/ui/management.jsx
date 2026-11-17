// P7 management surfaces (docs/web/ui-overhaul.md §14/§16): spellbook and
// area map. Both are projections of engine state; the spellbook honestly
// disables casting until the sim ports a spellbook (spells.js), and the map
// draws the original area raster with live party markers.
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useRef, useState } from "preact/hooks";
import {
	getMerchantActions,
	getSpellActions,
	getWorldMapActions,
	mapUi,
	merchant,
	spells,
	worldmap,
} from "./store.js";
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
	const spent = new Set(st.spent ?? []);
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
							<span
								class={`grb-sp-mem${spent.has(s.resRef) ? " grb-sp-spent" : ""}`}
								title={spent.has(s.resRef) ? "spent (rest to re-memorize)" : "memorized"}
							>
								{spent.has(s.resRef) ? "○" : "●"}
							</span>
						) : null}
					</button>
				))}
			</div>
			{sel ? (
				<div class="grb-sp-detail">
					<b>{list.find((s) => s.resRef === sel)?.name ?? sel}</b>
					{st.castable ? (
						<div class="grb-sp-cast">
							<button type="button" onClick={() => getSpellActions()?.target(sel)}>
								{st.pending === sel ? "click a target…" : "choose target"}
							</button>
							<button type="button" onClick={() => getSpellActions()?.cast(sel, true)}>
								cast on self
							</button>
						</div>
					) : (
						<p class="dim">load an area to enable casting.</p>
					)}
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
			defaultGeom={{ x: 980, y: 16, w: 440, h: 360 }}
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
			<canvas
				ref={canvasRef}
				width={460}
				height={330}
				class="grb-map-canvas"
				title="click to move the party"
				onClick={(e) => {
					const cv = canvasRef.current;
					const bmp = window.__grbMap?.bitmap;
					if (!cv || !bmp) return;
					const r = cv.getBoundingClientRect();
					const W = cv.width;
					const H = cv.height;
					const scale = Math.min(W / bmp.width, H / bmp.height) * zoom;
					const ox = (W - bmp.width * scale) / 2;
					const oy = (H - bmp.height * scale) / 2;
					const px = ((e.clientX - r.left) / r.width) * W;
					const py = ((e.clientY - r.top) / r.height) * H;
					window.__grbMap?.walkTo?.((px - ox) / scale, (py - oy) / scale);
				}}
			/>
		</WindowPanel>
	);
}

/** Merchant window (store): buy from stock (left), sell from backpack (right).
 * Prices/stock are engine-authoritative; the host only dispatches buy/sell. */
export function MerchantWindow() {
	const st = useStore(merchant);
	const actions = getMerchantActions();
	return (
		<WindowPanel
			id="store"
			title={st.name ? `Store — ${st.name}` : "Store"}
			class="grb-store"
			open={st.open}
			defaultGeom={{ x: 240, y: 70, w: 640, h: 420 }}
			onClose={() => actions?.close()}
			headerExtra={
				<span class="grb-gold-head" title="party gold">
					💰 {st.gold}
				</span>
			}
		>
			<div class="grb-store-cols">
				<div class="grb-store-pane">
					<h3>for sale</h3>
					<div class="grb-store-list">
						{st.sale.map((it) => (
							<div key={it.index} class="grb-store-row">
								{it.url ? <img src={it.url} alt="" draggable="false" /> : null}
								<span class="grb-store-name" title={it.name}>
									{it.name}
								</span>
								<span class="grb-store-stock">{it.infinite ? "∞" : it.stock}</span>
								<span class="grb-store-price">{it.price} gp</span>
								<button
									type="button"
									disabled={!it.infinite && it.stock <= 0}
									onClick={() => actions?.buy(it.index)}
								>
									buy
								</button>
							</div>
						))}
						{st.sale.length === 0 ? <p class="dim">nothing for sale.</p> : null}
					</div>
				</div>
				<div class="grb-store-pane">
					<h3>your items (sell)</h3>
					<div class="grb-store-list">
						{st.sell.map((it) => (
							<div key={it.invIndex} class="grb-store-row">
								{it.url ? <img src={it.url} alt="" draggable="false" /> : null}
								<span class="grb-store-name" title={it.name}>
									{it.name}
									{it.count > 1 ? ` ×${it.count}` : ""}
								</span>
								<span class="grb-store-price">{it.price} gp</span>
								{st.canIdentify && !it.identified ? (
									<button
										type="button"
										title={`identify for ${st.idPrice} gp`}
										onClick={() => actions?.identify(it.invIndex)}
									>
										id
									</button>
								) : null}
								<button type="button" onClick={() => actions?.sell(it.invIndex)}>
									sell
								</button>
							</div>
						))}
						{st.sell.length === 0 ? <p class="dim">nothing to sell.</p> : null}
					</div>
				</div>
			</div>
			{st.drinks?.length ? (
				<div class="grb-store-drinks">
					<h3>drinks</h3>
					{st.drinks.map((d) => (
						<div key={d.index} class="grb-store-row">
							<span class="grb-store-name">{d.name}</span>
							<span class="grb-store-price">{d.price} gp</span>
							<button type="button" onClick={() => actions?.drink(d.index)}>
								buy
							</button>
						</div>
					))}
				</div>
			) : null}
			{st.cures?.length ? (
				<div class="grb-store-drinks">
					<h3>cures</h3>
					{st.cures.map((c) => (
						<div key={c.index} class="grb-store-row">
							<span class="grb-store-name">{c.name}</span>
							<span class="grb-store-price">{c.price} gp</span>
							<button type="button" onClick={() => actions?.cure(c.index)}>
								receive
							</button>
						</div>
					))}
				</div>
			) : null}
			{st.rooms?.length ? (
				<div class="grb-store-drinks">
					<h3>rooms (rest)</h3>
					{st.rooms.map((r) => (
						<div key={r.index} class="grb-store-row">
							<span class="grb-store-name">{r.tier}</span>
							<span class="grb-store-price">{r.price} gp</span>
							<button type="button" onClick={() => actions?.rest(r.index)}>
								rest
							</button>
						</div>
					))}
				</div>
			) : null}
			{st.canDonate ? (
				<div class="grb-store-drinks">
					<h3>donate</h3>
					<div class="grb-store-row">
						<span class="grb-store-name">temple donation</span>
						<span class="grb-store-price">100 gp</span>
						<button type="button" onClick={() => actions?.donate(100)}>
							donate
						</button>
					</div>
				</div>
			) : null}
		</WindowPanel>
	);
}

/** Overland world map (WMP): area nodes on the map raster, click to select,
 * travel to the selected area. The host supplies the parsed WMP map. */
export function WorldMapWindow() {
	const st = useStore(worldmap);
	const canvasRef = useRef(null);
	const actions = getWorldMapActions();
	const map = st.map;
	useEffect(() => {
		if (!st.open || !map) return;
		const cv = canvasRef.current;
		if (!cv) return;
		const ctx = cv.getContext("2d");
		const W = cv.width;
		const H = cv.height;
		const scale = Math.min(W / (map.width || W), H / (map.height || H));
		const ox = (W - (map.width || W) * scale) / 2;
		const oy = (H - (map.height || H) * scale) / 2;
		ctx.clearRect(0, 0, W, H);
		ctx.fillStyle = "#14100c";
		ctx.fillRect(0, 0, W, H);
		// overland MOS raster under the nodes (original art, when present)
		const wm = window.__grbMap?.worldMapBitmap?.();
		if (wm) {
			ctx.imageSmoothingEnabled = true;
			ctx.drawImage(wm, ox, oy, (map.width || W) * scale, (map.height || H) * scale);
		}
		// links between areas
		ctx.strokeStyle = "rgba(201,162,39,.4)";
		ctx.lineWidth = 1;
		for (const a of map.areas) {
			for (const d of a.links ?? []) {
				for (let k = 0; k < d.count; k++) {
					const link = map.links[d.index + k];
					const b = map.areas[link?.areaIndex];
					if (!b) continue;
					ctx.beginPath();
					ctx.moveTo(ox + a.x * scale, oy + a.y * scale);
					ctx.lineTo(ox + b.x * scale, oy + b.y * scale);
					ctx.stroke();
				}
			}
		}
		// area nodes
		for (const a of map.areas) {
			const x = ox + a.x * scale;
			const y = oy + a.y * scale;
			const sel = st.selected === a.areaResRef;
			ctx.fillStyle = sel ? "#78ffaf" : "#c9a227";
			ctx.beginPath();
			ctx.arc(x, y, sel ? 5 : 3.5, 0, Math.PI * 2);
			ctx.fill();
			ctx.fillStyle = sel ? "#eafff3" : "#cfc6b4";
			ctx.font = "10px sans-serif";
			ctx.fillText(a.areaName || a.areaResRef, x + 6, y + 3);
		}
	}, [st.open, map, st.selected]);
	const onClick = (e) => {
		if (!map) return;
		const cv = canvasRef.current;
		const r = cv.getBoundingClientRect();
		const W = cv.width;
		const H = cv.height;
		const scale = Math.min(W / (map.width || W), H / (map.height || H));
		const ox = (W - (map.width || W) * scale) / 2;
		const oy = (H - (map.height || H) * scale) / 2;
		const px = ((e.clientX - r.left) / r.width) * W;
		const py = ((e.clientY - r.top) / r.height) * H;
		let best = null;
		let bestD = 12;
		for (const a of map.areas) {
			const d = Math.hypot(px - (ox + a.x * scale), py - (oy + a.y * scale));
			if (d < bestD) {
				bestD = d;
				best = a;
			}
		}
		worldmap.set({ ...worldmap.get(), selected: best?.areaResRef ?? null });
	};
	const selArea = map?.areas.find((a) => a.areaResRef === st.selected);
	return (
		<WindowPanel
			id="worldmap"
			title="World Map"
			class="grb-worldmap"
			open={st.open}
			defaultGeom={{ x: 280, y: 60, w: 560, h: 420 }}
			onClose={() => actions?.close()}
		>
			{map ? (
				<>
					<canvas
						ref={canvasRef}
						width={540}
						height={330}
						class="grb-map-canvas"
						onClick={onClick}
					/>
					<div class="grb-wm-foot">
						<span class="dim">
							{selArea ? selArea.areaName || selArea.areaResRef : "select an area"}
						</span>
						<button
							type="button"
							disabled={!selArea}
							onClick={() => selArea && actions?.travel(selArea.areaResRef)}
						>
							travel
						</button>
					</div>
				</>
			) : (
				<p class="dim">no world map loaded.</p>
			)}
		</WindowPanel>
	);
}
