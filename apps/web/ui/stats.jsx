// Character windows (`c`/`e`, our take on BG2's CHARNCRE/CharGen.py
// "examine" screen): the pseudo-random PC made by packages/sim chargen.js
// plus live HP/gold/equipment, split into two windows per the user's request
// (2026-11-08): vitals in #char (fixed id kept, AGENTS.md rule 6), the
// equipped paperdoll in its own #equip window. The two toggles are
// independent (user request 2026-11-09): vitals open by default on `c`, the
// paperdoll closed by default on `e`. The snapshot is host-pushed by main.js
// from engine state (rule 5); these components only lay it out.
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useState } from "preact/hooks";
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
	["lockpicking", "Open Locks"],
	["traps", "Find Traps"],
	["pickpocket", "Pickpocket"],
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
			defaultGeom={{ x: 1004, y: 56, w: 252, h: 470 }}
			onClose={() => char.set({ ...char.get(), open: false })}
		>
			{!snap ? (
				<p class="dim">no character yet — load an area.</p>
			) : (
				<div class="grb-vitals-body">
					<p class="grb-char-name">🛡️ {snap.name}</p>
					<p class="dim">
						{snap.class} · level {snap.level} · {snap.xp} XP
					</p>
					<table class="grb-char-table">
						<tbody>
							<tr>
								<td>❤️ HP</td>
								<td>
									{snap.hp}/{snap.hpMax}
								</td>
							</tr>
							<tr>
								<td>🛡️ AC</td>
								<td>{snap.ac}</td>
							</tr>
							<tr>
								<td>🎯 THAC0</td>
								<td>{snap.thac0}</td>
							</tr>
							<tr>
								<td>⚔️ attacks</td>
								<td>{snap.attacks}</td>
							</tr>
							<tr>
								<td>💰 gold</td>
								<td>{snap.gold}</td>
							</tr>
						</tbody>
					</table>
					<table class="grb-char-table">
						<tbody>
							{ABILITIES.map(([k, label]) => (
								<tr key={k}>
									<td>{label}</td>
									<td>{snap.stats?.[k] ?? "—"}</td>
								</tr>
							))}
						</tbody>
					</table>
					<table class="grb-char-table">
						<tbody>
							{THIEVING.map(([k, label]) => (
								<tr key={k}>
									<td>{label}</td>
									<td>{snap.thieving?.[k] ?? 0}%</td>
								</tr>
							))}
						</tbody>
					</table>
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
 */
export function PlayerHud() {
	const st = useStore(char);
	const s = st.snapshot;
	if (!s) return null;
	return (
		<button
			type="button"
			id="player-hud"
			title="click: vitals (c)"
			onClick={() => char.set({ ...char.get(), open: !st.open })}
		>
			<span class="ph-line">
				<span class="ph-name">{s.name}</span>{" "}
				<span class="ph-dim">
					{s.class} lvl {s.level}
				</span>
			</span>
			<progress class="ph-bar" value={s.hp} max={s.hpMax} title={`HP ${s.hp}/${s.hpMax}`} />
			<span class="ph-line ph-dim">
				HP {s.hp}/{s.hpMax} · THAC0 {s.thac0} · AC {s.ac} · atk {s.attacks} · 💰{s.gold}
			</span>
		</button>
	);
}
