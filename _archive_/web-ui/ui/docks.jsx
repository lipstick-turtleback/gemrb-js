// Party + action docks (P3, docs/web/ui-overhaul.md §8/§9). Pure projections:
// Party members are projected by main.js. Quick equipment opens inventory.
// Portraits are original CRE BMP bytes via apps/web/portraits.js; chrome
// glyphs are inline SVG in the palette (no emoji, no new art).
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useState } from "preact/hooks";
import { QUICK_ROWS } from "./slots.js";
import { getDockActions, getItemUseActions, getUiActions, party, trade } from "./store.js";

function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

function Glyph({ d, label }) {
	return (
		<svg viewBox="0 0 16 16" aria-label={label} role="img">
			<title>{label}</title>
			<path d={d} />
		</svg>
	);
}

const BADGES = [
	[
		"dead",
		"dead",
		"M8 2a4 4 0 0 1 4 4v3l-1.5 2h-5L4 9V6a4 4 0 0 1 4-4z M6.5 7h.01 M9.5 7h.01 M6 13h4",
	],
	["sleep", "unconscious", "M3 8h4l-4 5h4 M9 3h4l-4 4h4"],
	["held", "held", "M5 7V5a3 3 0 0 1 6 0v2 M4 7h8v6H4z"],
	["poison", "poisoned", "M8 2c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z"],
];

/** Right-edge party dock: portraits, HP, status badges, selection sync. */
export function PartyDock() {
	const { members } = useStore(party);
	const [menuFor, setMenuFor] = useState(null);
	const actions = getDockActions();
	const ui = getUiActions();

	useEffect(() => {
		if (menuFor === null) return;
		const close = (e) => {
			if (!e.target.closest?.("#party-menu")) setMenuFor(null);
		};
		document.addEventListener("pointerdown", close);
		return () => document.removeEventListener("pointerdown", close);
	}, [menuFor]);

	if (!members.length) return null;
	return (
		<div id="party-dock" role="toolbar" aria-label="party">
			{members.map((m) => (
				<button
					key={m.id}
					type="button"
					class="grb-party-slot"
					aria-pressed={m.selected}
					title={`${m.name} — HP ${m.hp}/${m.hpMax} · click select · ctrl-click group · double-click center · right-click actions`}
					onClick={(e) => actions?.select(m.id, e.ctrlKey || e.metaKey || e.shiftKey)}
					// Preact lowercases event props: onDblClick → "dblclick"
					// (onDoubleClick would listen to a nonexistent event).
					onDblClick={() => actions?.center(m.id)}
					onContextMenu={(e) => {
						e.preventDefault();
						setMenuFor(menuFor === m.id ? null : m.id);
					}}
				>
					{m.url ? (
						<img src={m.url} alt="" draggable="false" />
					) : (
						<span class="grb-party-initials" aria-hidden="true">
							{(m.name ?? "?").slice(0, 2)}
						</span>
					)}
					<span class="grb-party-hp" aria-hidden="true">
						<i
							style={{
								width: `${m.hpMax ? Math.max(0, Math.min(1, m.hp / m.hpMax)) * 100 : 0}%`,
								background:
									m.hp / (m.hpMax || 1) > 0.5
										? "var(--ok, #9ecf9e)"
										: m.hp / (m.hpMax || 1) > 0.25
											? "var(--warn, #d9a441)"
											: "var(--bad, #c05f55)",
							}}
						/>
					</span>
					<span class="grb-party-name">{m.name}</span>
					<span class="grb-party-badges">
						{BADGES.filter(([k]) => m[k]).map(([k, label, d]) => (
							<Glyph key={k} d={d} label={label} />
						))}
					</span>
				</button>
			))}
			{menuFor !== null ? (
				<div id="party-menu" role="menu">
					<button
						type="button"
						onClick={() => {
							ui?.toggleChar(true);
							setMenuFor(null);
						}}
					>
						Character record
					</button>
					<button
						type="button"
						onClick={() => {
							ui?.toggleEquip(true);
							setMenuFor(null);
						}}
					>
						Equipment
					</button>
					<button
						type="button"
						onClick={() => {
							actions?.center(menuFor);
							setMenuFor(null);
						}}
					>
						Center camera
					</button>
				</div>
			) : null}
		</div>
	);
}

/** Bottom-center party commands and quick slots with original BAM icons. */
export function ActionDock() {
	const { members } = useStore(party);
	const { equipped, invStacks } = useStore(trade);
	const actions = getDockActions();
	const ui = getUiActions();
	const selected = members.filter((m) => m.selected);
	// ActionsWindow.py:413–444 switches between individual and group commands.
	// The web quick-slot projection is still limited to the protagonist.
	const showQuick = selected.length === 1 && selected[0].protagonist;
	const quick = showQuick ? (equipped ?? []).filter((e) => QUICK_ROWS.includes(e.slot)) : [];
	// Quick consumables (potions/scrolls): one click uses the item in place.
	const consumables = showQuick
		? (invStacks ?? []).filter((s) => /^(POTN|SCRL)/i.test(s.resref)).slice(0, 3)
		: [];
	if (!members.length) return null;
	return (
		<div id="action-dock" role="toolbar" aria-label="Party commands and quick slots">
			{members.length > 1 ? (
				<button
					type="button"
					class="grb-dock-command"
					disabled={selected.length === members.length}
					onClick={() => actions?.selectAll()}
				>
					Select all
				</button>
			) : null}
			<button
				type="button"
				class="grb-dock-command"
				disabled={!selected.length}
				onClick={() => actions?.stop()}
			>
				Stop
			</button>
			{quick.map((e) => (
				<button
					key={e.slot}
					type="button"
					class="grb-tile grb-dock-quick"
					title={`${e.name} — ${e.label} (open inventory)`}
					onClick={() => ui?.toggleInventory(true)}
				>
					{e.url ? (
						<img src={e.url} alt="" draggable="false" />
					) : (
						<span class="grb-tile-ghost">{e.resref.slice(0, 3)}</span>
					)}
				</button>
			))}
			{consumables.map((s) => (
				<button
					key={s.resref}
					type="button"
					class="grb-tile grb-dock-quick grb-dock-use"
					title={`Use ${s.name}${s.count > 1 ? ` ×${s.count}` : ""}`}
					onClick={() => getItemUseActions()?.use(s.resref)}
				>
					{s.url ? (
						<img src={s.url} alt="" draggable="false" />
					) : (
						<span class="grb-tile-ghost">{s.resref.slice(0, 3)}</span>
					)}
					{s.count > 1 ? <span class="grb-tile-count">{s.count}</span> : null}
				</button>
			))}
		</div>
	);
}
