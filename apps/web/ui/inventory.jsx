// Inventory + trade (chest) windows — DOM chrome per the pixels-vs-DOM law.
// Item art rides in as <img> PNGs produced by apps/web/icons.js (real
// engine BAM sprites, frame 0 of the ITM inventoryIcon); every glyph,
// label and slot frame is CSS. Clicking a stack transfers the whole entry
// (GemRB's paperdoll drag moves the CREItem wholesale); the handlers are
// bound by main.js and mutate @grb/sim models only — this component never
// touches engine state.
//
// Deviation: BG2's paperdoll is a fixed 40-slot grid with equipment slots;
// we render a wrapped tile grid of stacks + an equipment strip; stacks are
// the engine-level truth (Inventory::AddItem appends entries —
// Inventory.cpp:130). Equipment slots follow SLOTTYPE.2DA, rendered from
// the host-pushed equipped snapshot (equip.js does the mutation).
//
// Trade placement law (user request): while trading, the pair sits left
// (You) / right (Container) — the chest opens where the map click landed,
// and the "center pair" button snaps the two panes to the view center.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useState } from "preact/hooks";

import { getEquipActions, getTradeActions, trade } from "./store.js";
import { WindowPanel } from "./windows.jsx";

/** Subscribe a component to a makeStore() store (same shim as overlays.jsx;
 * duplicated here keeps this file import-light, biome-friendly). */
function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

/** @param {{ stacks: {resref: string, count: number, name: string, url: string | null, equipable?: boolean}[], onClick?: (index: number) => void, actionHint?: string }} props */
function StackGrid({ stacks, onClick, actionHint }) {
	return (
		<div class="grb-stackgrid">
			{stacks.map((s, i) => (
				<button
					type="button"
					key={`${s.resref}-${i}`}
					class={`grb-tile${onClick && s.equipable ? " grb-tile-equipable" : ""}`}
					title={onClick ? `${s.name} — ${actionHint}` : s.name}
					onClick={onClick ? () => onClick(i) : undefined}
				>
					{s.url ? (
						<img src={s.url} alt="" draggable="false" />
					) : (
						<span class="grb-tile-ghost">{s.resref.slice(0, 3)}</span>
					)}
					{s.count > 1 ? <span class="grb-tile-count">{s.count}</span> : null}
				</button>
			))}
			{stacks.length === 0 ? <p class="dim grb-stackgrid-empty">empty</p> : null}
		</div>
	);
}

/** Equipment strip: one chip per real SLOTTYPE slot with an item on it
 * (main.js resolves the names/icons; clicking sends the unequip action). */
function EquipStrip() {
	const state = useStore(trade);
	const actions = getEquipActions();
	if (!state.equipped.length) return null;
	return (
		<section class="grb-equipped" aria-label="equipped">
			{state.equipped.map((e) => (
				<button
					type="button"
					key={e.slot}
					class="grb-tile grb-tile-worn"
					title={`${e.name} — ${e.label} (unequip)`}
					onClick={() => actions.unequip?.(e.slot)}
				>
					{e.url ? (
						<img src={e.url} alt="" draggable="false" />
					) : (
						<span class="grb-tile-ghost">{e.resref.slice(0, 3)}</span>
					)}
					<span class="grb-tile-slot">{e.label}</span>
				</button>
			))}
		</section>
	);
}

export function InventoryWindow() {
	const state = useStore(trade);
	const actions = getTradeActions();
	const trading = state.container !== null;
	return (
		<WindowPanel
			id="inventory"
			title="Your Backpack"
			sideLabel={trading ? "You" : null}
			class="grb-inventory"
			open={state.invOpen}
			defaultGeom={{ x: 40, y: 56, w: 340, h: 300 }}
			hint={state.invHint}
			onClose={() => trade.set({ ...trade.get(), invOpen: false })}
		>
			{trading ? <EquipStrip /> : null}
			<StackGrid
				stacks={state.invStacks}
				// With a container open the inventory is the left pane of the
				// trade view: a click moves the stack into the container.
				onClick={trading && actions.put ? (i) => actions.put(i) : undefined}
				actionHint="put into container"
			/>
			<p class="grb-gold">💰 gold: {state.gold}</p>
		</WindowPanel>
	);
}

export function ContainerWindow() {
	const state = useStore(trade);
	const actions = getTradeActions();
	const equip = getEquipActions();
	return (
		<WindowPanel
			id="chest"
			title={state.container ? `Chest — ${state.container.name}` : "Container"}
			sideLabel={state.container ? "Container" : null}
			class="grb-chest"
			open={state.container !== null}
			defaultGeom={{ x: 420, y: 56, w: 340, h: 300 }}
			hint={state.chestHint}
			centerSeq={state.centerSeq}
			onClose={() => actions.close?.()}
		>
			{state.container ? (
				<>
					<StackGrid
						stacks={state.container.stacks}
						onClick={actions.take ? (i) => actions.take(i) : undefined}
						actionHint="take into backpack"
					/>
					<p class="grb-trade-hint">
						click a tile to move it ·{" "}
						<button type="button" class="grb-center-btn" onClick={() => equip.center?.()}>
							⌖ center pair
						</button>
					</p>
				</>
			) : null}
		</WindowPanel>
	);
}
