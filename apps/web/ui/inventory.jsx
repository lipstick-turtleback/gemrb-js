// Inventory + trade (chest) windows — DOM chrome per the pixels-vs-DOM law.
// Item art rides in as <img> PNGs produced by apps/web/icons.js (real
// engine BAM sprites, frame 0 of the ITM inventoryIcon); every glyph,
// label and slot frame is CSS. Clicking a stack transfers the whole entry
// (GemRB's paperdoll drag moves the CREItem wholesale); the handlers are
// bound by main.js and mutate @grb/sim models only — this component never
// touches engine state.
//
// Deviation: BG2's paperdoll is a fixed 40-slot grid with equipment slots;
// we render a wrapped tile grid of stacks, since equipment/equipping is
// not ported yet and stacks are the engine-level truth (Inventory::AddItem
// appends entries — Inventory.cpp:130).
//
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useState } from "preact/hooks";

import { getTradeActions, trade } from "./store.js";
import { WindowPanel } from "./windows.jsx";

/** Subscribe a component to a makeStore() store (same shim as overlays.jsx;
 * duplicated here keeps this file import-light, biome-friendly). */
function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

/** @param {{ stacks: {resref: string, count: number, name: string, url: string | null}[], onClick?: (index: number) => void }} props */
function StackGrid({ stacks, onClick }) {
	return (
		<div class="grb-stackgrid">
			{stacks.map((s, i) => (
				<button
					type="button"
					key={`${s.resref}-${i}`}
					class="grb-tile"
					title={s.name}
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

export function InventoryWindow() {
	const state = useStore(trade);
	const actions = getTradeActions();
	return (
		<WindowPanel
			id="inventory"
			title="inventory"
			class="grb-inventory"
			open={state.invOpen}
			defaultGeom={{ x: 40, y: 56, w: 340, h: 300 }}
			onClose={() => trade.set({ ...trade.get(), invOpen: false })}
		>
			<StackGrid
				stacks={state.invStacks}
				// With a container open the inventory is the right pane of the
				// trade view: a click moves the stack into the container.
				onClick={state.container && actions.put ? (i) => actions.put(i) : undefined}
			/>
			<p class="grb-gold">gold: {state.gold}</p>
		</WindowPanel>
	);
}

export function ContainerWindow() {
	const state = useStore(trade);
	const actions = getTradeActions();
	return (
		<WindowPanel
			id="chest"
			title={state.container ? `container · ${state.container.name}` : "container"}
			class="grb-chest"
			open={state.container !== null}
			defaultGeom={{ x: 420, y: 56, w: 340, h: 300 }}
			onClose={() => actions.close?.()}
		>
			{state.container ? (
				<StackGrid
					stacks={state.container.stacks}
					onClick={actions.take ? (i) => actions.take(i) : undefined}
				/>
			) : null}
		</WindowPanel>
	);
}
