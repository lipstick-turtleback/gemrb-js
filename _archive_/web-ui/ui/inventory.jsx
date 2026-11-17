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

import {
	dragItem,
	getEquipActions,
	getItemDescribe,
	getItemTipActions,
	getItemUseActions,
	getTradeActions,
	itemDetail,
	trade,
} from "./store.js";
import { WindowPanel } from "./windows.jsx";

// P6 drag/drop (spec §12): a pointer drag past 5px lifts a stack; the drop
// target (chest / backpack / paperdoll) dispatches the SAME transfer handlers
// as clicks, so the engine-ack law is unchanged. A plain click still transfers.
let suppressClick = false;
function beginTileDrag(e, from, index, s) {
	if (e.button !== 0) return;
	e.target.setPointerCapture?.(e.pointerId);
	const pointerId = e.pointerId;
	const start = { x: e.clientX, y: e.clientY };
	let dragging = false;
	const move = (ev) => {
		if (ev.pointerId !== pointerId) return;
		if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
		dragging = true;
		dragItem.set({ from, index, url: s.url, name: s.name, x: ev.clientX, y: ev.clientY });
	};
	const up = (ev) => {
		if (ev.pointerId !== pointerId) return;
		window.removeEventListener("pointermove", move);
		window.removeEventListener("pointerup", up);
		window.removeEventListener("pointercancel", up);
		if (!dragging) return;
		dragItem.set(null);
		if (ev.type === "pointercancel") return;
		suppressClick = true;
		setTimeout(() => {
			suppressClick = false;
		}, 0);
		const t = document.elementFromPoint(ev.clientX, ev.clientY);
		const tradeA = getTradeActions();
		const equipA = getEquipActions();
		if (from === "inv" && t?.closest("#chest")) tradeA.put?.(index);
		else if (from === "chest" && t?.closest("#inventory")) tradeA.take?.(index);
		else if (from === "inv" && t?.closest("#equip")) equipA.equip?.(index);
	};
	window.addEventListener("pointermove", move);
	window.addEventListener("pointerup", up);
	window.addEventListener("pointercancel", up);
}

async function openDetail(stack, x, y) {
	const describeItem = getItemDescribe();
	if (!describeItem) return;
	const item = await describeItem(stack.resref);
	itemDetail.set({ open: true, x, y, item: { ...item, count: stack.count } });
}

/** Floating drag ghost + valid-target highlight (P6). */
export function DragGhost() {
	const d = useStore(dragItem);
	useEffect(() => {
		const chest = document.getElementById("chest");
		const inv = document.getElementById("inventory");
		const equip = document.getElementById("equip");
		chest?.classList.toggle("grb-drop-ok", d?.from === "inv");
		inv?.classList.toggle("grb-drop-ok", d?.from === "chest");
		equip?.classList.toggle("grb-drop-ok", d?.from === "inv");
		return () => {
			chest?.classList.remove("grb-drop-ok");
			inv?.classList.remove("grb-drop-ok");
			equip?.classList.remove("grb-drop-ok");
		};
	}, [d]);
	if (!d) return null;
	return (
		<div class="grb-drag-ghost" style={{ left: `${d.x}px`, top: `${d.y}px` }}>
			{d.url ? <img src={d.url} alt="" draggable="false" /> : <span>{d.name}</span>}
		</div>
	);
}

/** Item detail popover (P6 §12.3): original icon + TLK name/description +
 * weight/price/count, anchored at the inspected tile, clamped to the viewport. */
export function ItemDetail() {
	const st = useStore(itemDetail);
	// Dismissal (Esc / outside click) lives in the main.js input law so the
	// popover unwinds through the same proven path as every other window.
	if (!st.open || !st.item) return null;
	const it = st.item;
	const x = Math.max(8, Math.min(st.x, window.innerWidth - 280));
	const y = Math.max(8, Math.min(st.y, window.innerHeight - 220));
	return (
		<div
			class="grb-item-detail"
			style={{ left: `${x}px`, top: `${y}px` }}
			role="dialog"
			aria-label={it.name}
		>
			<div class="grb-item-head">
				{it.url ? <img src={it.url} alt="" draggable="false" /> : null}
				<b>{it.name}</b>
			</div>
			{it.desc ? <p class="grb-item-desc">{it.desc}</p> : null}
			<p class="grb-item-stats">
				weight {it.weight} · price {it.price}
				{it.count > 1 ? ` · ×${it.count}` : ""}
			</p>
			{it.usable ? (
				<button
					type="button"
					class="grb-item-use"
					onClick={() => getItemUseActions()?.use(it.resref)}
				>
					use
				</button>
			) : null}
		</div>
	);
}

/** Subscribe a component to a makeStore() store (same shim as overlays.jsx;
 * duplicated here keeps this file import-light, biome-friendly). */
function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

/** @param {{ stacks: {idx?: number, resref: string, count: number, name: string, url: string | null, equipable?: boolean}[], onClick?: (index: number) => void, actionHint?: string, gold?: number | null, from?: "inv"|"chest" }} props */
function StackGrid({ stacks, onClick, actionHint, gold = null, from = null }) {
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
					aria-label={s.name}
					onPointerEnter={(e) => getItemTipActions()?.show(s.resref, e.clientX, e.clientY)}
					onPointerLeave={() => getItemTipActions()?.hide()}
					// Backpack stacks carry `idx` (the raw inv.items index —
					// hidden worn entries renumber the view); container
					// stacks have none and stay 1:1 with their pane.
					onClick={
						onClick
							? (e) => {
									if (suppressClick || e.detail > 1) return;
									onClick(s.idx ?? i);
								}
							: undefined
					}
					onContextMenu={(e) => {
						e.preventDefault();
						void openDetail(s, e.clientX, e.clientY);
					}}
					onKeyDown={(e) => {
						if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
						e.preventDefault();
						const { left, bottom } = e.currentTarget.getBoundingClientRect();
						void openDetail(s, left, bottom);
					}}
					onPointerDown={from ? (e) => beginTileDrag(e, from, s.idx ?? i, s) : undefined}
					onDragStart={(e) => e.preventDefault()}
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
	const equip = getEquipActions();
	const trading = state.container !== null;
	return (
		<WindowPanel
			id="inventory"
			title="Your Backpack"
			sideLabel={trading ? "You" : null}
			class="grb-inventory"
			open={state.invOpen}
			defaultGeom={{ x: 16, y: 470, w: 340, h: 300 }}
			hint={state.invHint}
			// gold rides the header bar, not a body line — it is always-on
			// state, not one more stack in the list (BG2 put it by the
			// paperdoll, but every extra body row costs stack space here).
			headerExtra={
				<>
					<span class="grb-weight-head" title="carried weight">
						{state.weight ?? 0} lb
					</span>
					<span class="grb-gold-head" title="gold">
						💰 {state.gold}
					</span>
				</>
			}
			onClose={() => trade.set({ ...trade.get(), invOpen: false })}
		>
			<StackGrid
				from="inv"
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
			{state.equipped?.length ? (
				<section class="grb-inv-gear" aria-label="Worn and quick slots">
					<span class="grb-inv-gear-title">worn / quick</span>
					{state.equipped.map((e) => (
						<button
							type="button"
							key={e.slot}
							class="grb-inv-gear-slot"
							title={`${e.name} — ${e.label} (click to unequip)`}
							onClick={() => equip.unequip?.(e.slot)}
						>
							{e.url ? <img src={e.url} alt="" draggable="false" /> : <span>{e.label}</span>}
						</button>
					))}
				</section>
			) : null}
			<p class="grb-trade-hint">
				click: equip / transfer · right-click or Shift+F10: details · drag to a chest
			</p>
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
						from="chest"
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
