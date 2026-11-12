// Character windows (`c`/`e`, our take on BG2's CHARNCRE/CharGen.py
// "examine" screen): the pseudo-random PC made by packages/sim chargen.js
// plus live HP/gold/equipment, split into two windows per the user's request
// (2026-11-08): vitals in #char (fixed id kept, AGENTS.md rule 6), the
// equipped paperdoll in its own #equip window. The two toggles are
// independent (user request 2026-11-09): vitals open by default on `c`, the
// paperdoll closed by default on `e`. The snapshot is host-pushed by main.js
// from engine state (rule 5); these components only lay it out.
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useRef, useState } from "preact/hooks";
import { DOLL_ROWS, QUICK_ROWS, slotLabel } from "./slots.js";
import { char, getEquipActions, trade } from "./store.js";
import { WindowPanel } from "./windows.jsx";

/** Subscribe a component to a makeStore() store (same shim as the other UI files). */
function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

const ABILITIES = [
	["strength", "STR"],
	["dexterity", "DEX"],
	["constitution", "CON"],
	["intelligence", "INT"],
	["wisdom", "WIS"],
	["charisma", "CHR"],
];

const THIEVING = [
	["lockpicking", "Locks"],
	["traps", "Traps"],
	["pickpocket", "Pick"],
	["luck", "Luck"],
];

// SLOTTYPE row domain + doll layout live in ./slots.js (row-name law,
// Interface.cpp:2740–2743); the equip ctx (packages/sim/src/equip.js) only
// ever fills reachable rows, and the paperdoll renders those.

/** Vitals: combat numbers + abilities + thief skills (GemRB's character
 *  sheet left column), its own window so the paperdoll never hides them. */
export function VitalsWindow() {
	const st = useStore(char);
	const snap = st.snapshot;
	return (
		<WindowPanel
			id="char"
			title={snap ? `Vitals — ${snap.name}` : "Vitals"}
			class="grb-vitals"
			open={st.open}
			// Leave the party portraits reachable when Vitals opens by default.
			defaultGeom={{
				x: Math.max(8, window.innerWidth - 252 - 84),
				y: window.innerWidth <= 720 ? 76 : 56,
				w: 252,
				h: 300,
			}}
			onClose={() => char.set({ ...char.get(), open: false })}
		>
			{!snap ? (
				<p class="dim">no character yet — load an area.</p>
			) : (
				<div class="grb-vitals-body">
					<div class="grb-vit-head">
						{snap.portrait ? (
							<img class="grb-vit-portrait" src={snap.portrait} alt="" draggable="false" />
						) : null}
						<div class="grb-vit-id">
							<b class="grb-vit-name">{snap.name}</b>
							<span class="grb-vit-class">
								{snap.class} · lvl {snap.level}
							</span>
							<span class="grb-vit-xp">{snap.xp} XP</span>
						</div>
					</div>
					<h4 class="grb-vit-sec">Combat</h4>
					<div class="grb-vit">
						<span class="grb-vcell">
							<em>HP</em>
							{snap.hp}/{snap.hpMax}
						</span>
						<span class="grb-vcell">
							<em>AC</em>
							{snap.ac}
						</span>
						<span class="grb-vcell">
							<em>THAC0</em>
							{snap.thac0}
						</span>
						<span class="grb-vcell">
							<em>Atk</em>
							{snap.attacks}
						</span>
						<span class="grb-vcell">
							<em>Gold</em>
							{snap.gold}
						</span>
					</div>
					<h4 class="grb-vit-sec">Abilities</h4>
					<div class="grb-vit">
						{ABILITIES.map(([k, label]) => (
							<span key={k} class="grb-vcell">
								<em>{label}</em>
								{snap.stats?.[k] ?? "—"}
							</span>
						))}
					</div>
					{snap.thieving ? (
						<>
							<h4 class="grb-vit-sec">Thieving</h4>
							<div class="grb-vit">
								{THIEVING.map(([k, label]) => (
									<span key={k} class="grb-vcell">
										<em>{label}</em>
										{snap.thieving[k] ?? 0}%
									</span>
								))}
							</div>
						</>
					) : null}
				</div>
			)}
		</WindowPanel>
	);
}

/** Equipment paperdoll (GemRB's inventory screen right side): wearing and
 *  unequipping happen here; stacks live in the backpack (`g`). */
/** One paperdoll box: the SLOTTYPE row `slot`, its item (icon + worn class)
 * or the label ghost; clicking a worn box unequips (trade actions seam). */
function SlotTile({ slot, e, equip }) {
	const label = slotLabel(slot);
	return (
		<button
			type="button"
			key={slot}
			class={`grb-tile grb-char-slot${e ? " grb-tile-worn" : ""}`}
			title={e ? `${e.name} → ${label} (click to unequip)` : label}
			onClick={e && equip.unequip ? () => equip.unequip(slot) : undefined}
		>
			{e?.url ? (
				<img src={e.url} alt="" draggable="false" />
			) : (
				<span class="grb-tile-ghost">{label}</span>
			)}
		</button>
	);
}

/** Quick Item + Quick Weapon bands (SLOTTYPE rows 15–17/35–38). AUTOEQUIP
 * parks potions here, so they are shown even though BG2 drew them on the
 * main toolbar (web-native placement, decisions.md 2026-11-10). */
function QuickStrip({ equipped, equip }) {
	return (
		<div class="grb-char-quick">
			{QUICK_ROWS.map((slot) => (
				<SlotTile key={slot} slot={slot} e={equipped[slot]} equip={equip} />
			))}
		</div>
	);
}

/** Equipped paperdoll: BG2 doll rows + quick bands (row domain in ./slots.js,
 * the equip ctx only ever fills rows the AUTOEQUIP law can reach —
 * Interface.cpp:2740–2743, Inventory.cpp:610–652). */
export function EquipWindow() {
	const st = useStore(char);
	const snap = st.snapshot;
	const equip = getEquipActions();
	const equipped = {};
	for (const e of useStore(trade).equipped ?? []) equipped[e.slot] = e;
	return (
		<WindowPanel
			id="equip"
			title={snap ? `Equipped — ${snap.name}` : "Equipped"}
			class="grb-equip"
			open={st.equipOpen}
			defaultGeom={{ x: 704, y: 56, w: 288, h: 470 }}
			onClose={() => char.set({ ...char.get(), equipOpen: false })}
		>
			{!snap ? (
				<p class="dim">no character yet — load an area.</p>
			) : (
				<div class="grb-char-col">
					<div class="grb-char-slots">
						{DOLL_ROWS.map((slot) => (
							<SlotTile key={slot} slot={slot} e={equipped[slot]} equip={equip} />
						))}
					</div>
					<div class="grb-char-sep">quick slots</div>
					<QuickStrip equipped={equipped} equip={equip} />
					<p class="dim">
						click a filled slot to unequip · open the backpack (<kbd>g</kbd>) and click a stack to
						wear what fits
					</p>
				</div>
			)}
		</WindowPanel>
	);
}

/**
 * Always-on minimal hero strip (user request 2026-11-10): the char store
 * snapshot in three tight lines — name · class lvl, an HP bar, and the
 * combat/gold line. Pure projection of pushChar (rule 5); click toggles the
 * full Vitals window (`c`).
 *
 * Position law (user request 2026-11-10): it sits top-center by default and
 * is draggable anywhere inside the viewport like every other panel ("why
 * this panel is not moveable?"). Geometry persists in `grb-hud`; a 4px
 * threshold keeps plain clicks = open-vitals. Window-viewport clamp keeps it
 * fully on screen (full-fit law, same as WindowPanel).
 */
const HUD_LS = "grb-hud";
export function PlayerHud() {
	const st = useStore(char);
	const [pos, setPos] = useState(() => {
		try {
			const raw = localStorage.getItem(HUD_LS);
			if (raw) return JSON.parse(raw);
		} catch {
			/* corrupted → CSS default (top-center) */
		}
		return null;
	});
	const btnRef = useRef(null);
	const dragged = useRef(false);
	// Browser resize pulls the strip back fully into view (full-fit law).
	useEffect(() => {
		const onResize = () => {
			const el = btnRef.current;
			if (!el || !pos) return;
			setPos((p) => {
				if (!p) return p;
				const x = Math.max(0, Math.min(p.left, window.innerWidth - el.offsetWidth));
				const y = Math.max(0, Math.min(p.top, window.innerHeight - el.offsetHeight));
				if (x === p.left && y === p.top) return p;
				try {
					localStorage.setItem(HUD_LS, JSON.stringify({ left: x, top: y }));
				} catch {}
				return { left: x, top: y };
			});
		};
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, [pos]);

	function beginDrag(e) {
		if (e.button !== 0 || e.pointerType === "touch") return;
		const el = btnRef.current;
		if (!el) return;
		const r = el.getBoundingClientRect();
		const start = { x: e.clientX, y: e.clientY };
		let out = null;
		const onMove = (ev) => {
			const dx = ev.clientX - start.x;
			const dy = ev.clientY - start.y;
			if (!out && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
			dragged.current = true;
			const left = Math.max(0, Math.min(r.left + dx, window.innerWidth - r.width));
			const top = Math.max(0, Math.min(r.top + dy, window.innerHeight - r.height));
			out = { left, top };
			setPos(out);
		};
		const onUp = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			if (out) {
				try {
					localStorage.setItem(HUD_LS, JSON.stringify(out));
				} catch {}
			}
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	}

	const s = st.snapshot;
	const equipped = useStore(trade).equipped ?? [];
	// Damage flash: a brief red pulse when HP drops, so hits read on the HUD.
	const prevHp = useRef(null);
	const [hit, setHit] = useState(false);
	useEffect(() => {
		const hp = s?.hp;
		if (hp == null) return;
		if (prevHp.current != null && hp < prevHp.current) {
			setHit(true);
			const t = setTimeout(() => setHit(false), 650);
			prevHp.current = hp;
			return () => clearTimeout(t);
		}
		prevHp.current = hp;
	}, [s?.hp]);
	if (!s) return null;
	const worn = equipped.filter((e) => e.url);
	const hpFrac = s.hpMax ? s.hp / s.hpMax : 0;
	return (
		<button
			ref={btnRef}
			type="button"
			id="player-hud"
			class={hit ? "ph-hit" : undefined}
			title="click: vitals (c) · drag: move"
			style={pos ? { left: `${pos.left}px`, top: `${pos.top}px`, transform: "none" } : undefined}
			onPointerDown={beginDrag}
			onClick={() => {
				if (dragged.current) {
					dragged.current = false; // a drag ends in a synthetic click too
					return;
				}
				char.set({ ...char.get(), open: !st.open });
			}}
		>
			<span class="ph-top">
				<span class="ph-name">{s.name}</span>
				<span class="ph-dim">
					{s.class} {s.level}
				</span>
				<span class="ph-gold" title="party gold">
					💰{s.gold}
				</span>
			</span>
			<span class="ph-mid">
				<progress
					class={`ph-bar${hpFrac <= 0.25 ? " ph-low" : hpFrac <= 0.5 ? " ph-midhp" : ""}`}
					value={s.hp}
					max={s.hpMax}
					title={`HP ${s.hp}/${s.hpMax}`}
				/>
				<span class="ph-hp">
					{s.hp}/{s.hpMax}
				</span>
			</span>
			<span class="ph-stats">
				<span class="ph-chip" title="Armor Class">
					AC {s.ac}
				</span>
				<span class="ph-chip" title="THAC0 (to hit)">
					TH {s.thac0}
				</span>
				<span class="ph-chip" title="Attacks per round">
					APR {s.attacks}
				</span>
			</span>
			{worn.length ? (
				<span class="ph-gear">
					{worn.map((e) => (
						<img
							key={e.slot}
							src={e.url}
							title={`${e.name} — ${e.label}`}
							alt=""
							draggable="false"
						/>
					))}
				</span>
			) : null}
		</button>
	);
}
