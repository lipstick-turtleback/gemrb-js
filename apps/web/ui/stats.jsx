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
import { SLOT_LABELS } from "./slots.js";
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

const SLOTS = SLOT_LABELS;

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
						{SLOTS.map(([slot, label]) => {
							const e = equipped[slot];
							return (
								<button
									type="button"
									key={slot}
									class={`grb-tile grb-char-slot${e ? " grb-tile-worn" : ""}`}
									title={e ? `${e.name} (click to unequip)` : label}
									onClick={e && equip.unequip ? () => equip.unequip(slot) : undefined}
								>
									{e?.url ? (
										<img src={e.url} alt="" draggable="false" />
									) : (
										<span class="grb-tile-ghost">{label}</span>
									)}
								</button>
							);
						})}
					</div>
					<p class="dim">
						click a filled slot to unequip · open the backpack (<kbd>g</kbd>) and click a stack to
						wear what fits
					</p>
				</div>
			)}
		</WindowPanel>
	);
}
