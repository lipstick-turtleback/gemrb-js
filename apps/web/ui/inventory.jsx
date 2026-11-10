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

/** @param {{ stacks: {idx?: number, resref: string, count: number, name: string, url: string | null, equipable?: boolean}[], onClick?: (index: number) => void, actionHint?: string, gold?: number | null }} props */
function StackGrid({ stacks, onClick, actionHint, gold = null }) {
	return (
		<div class="grb-stackgrid">
			{gold != null ? (
				// Gold is engine state (Inventory::gold, not a CREItem — no
				// upstream makes it a stack), but a player reads "backpack
				// money"; drawn as the first, deliberately inert tile
				// (div, never a button: nothing can act on gold).
				<div
					class="grb-tile grb-coin"
					title={`💰 ${gold} gold`}
					role="img"
					aria-label={`gold ${gold}`}
				>
					<span class="grb-coin-glyph">💰</span>
					<span class="grb-tile-count">{gold}</span>
				</div>
			) : null}
			{stacks.map((s, i) => (
				<button
					type="button"
					key={`${s.resref}-${i}`}
					class={`grb-tile${onClick && s.equipable ? " grb-tile-equipable" : ""}`}
					title={onClick ? `${s.name} — ${actionHint}` : s.name}
					// Backpack stacks carry `idx` (the raw inv.items index —
					// hidden worn entries renumber the view); container
					// stacks have none and stay 1:1 with their pane.
					onClick={onClick ? () => onClick(s.idx ?? i) : undefined}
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
	const equip = getEquipActions();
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
			// gold rides the header bar, not a body line — it is always-on
			// state, not one more stack in the list (BG2 put it by the
			// paperdoll, but every extra body row costs stack space here).
			headerExtra={
				<span class="grb-gold-head" title="gold">
					💰 {state.gold}
				</span>
			}
			onClose={() => trade.set({ ...trade.get(), invOpen: false })}
		>
			{trading ? <EquipStrip /> : null}
			<StackGrid
				stacks={state.invStacks}
				// With a container open the inventory is the left pane of the
				// trade view: a click moves the stack into the container.
				// Alone, it's the paperdoll's feed: a click autoequips what
				// fits (AUTOEQUIP law, Inventory.cpp AddSlotItem mode; the
				// hint in stats.jsx promises exactly this).
				onClick={
					trading
						? actions.put
							? (i) => actions.put(i)
							: undefined
						: equip.equip
							? (i) => equip.equip(i)
							: undefined
				}
				actionHint={trading ? "put into container" : "equip what fits"}
				gold={state.gold}
			/>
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
