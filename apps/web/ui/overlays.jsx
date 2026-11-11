// Resident overlay windows over the drawn canvas (the DOM half of the
// pixels-vs-DOM law): game log, journal, world-space text popups,
// creature inspector, character sheet. Everything here is a projection of
// engine state pushed into the stores by main.js — the DOM never owns state.
//
// The message log is a *game-world* log per the user's law: entries carry a
// category (story/dialog/combat/world/trade/status), a wall-clock time and
// an emoji, chosen at push time in main.js (the log narrates the world, not
// the code — engine chatter stays in the debug console).
// SPDX-License-Identifier: GPL-2.0-or-later

import { JOURNAL_SECTION_SOLVED, JOURNAL_SECTION_UNSOLVED } from "@grb/sim";
import { render } from "preact";
import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { ActionDock, PartyDock } from "./docks.jsx";
import { ContainerWindow, InventoryWindow } from "./inventory.jsx";
import { shelf, shelfRestore } from "./shelf.js";
import { EquipWindow, PlayerHud, VitalsWindow } from "./stats.jsx";
import {
	char,
	dialog,
	getDialogActions,
	getUiActions,
	inspect,
	journal,
	messages,
	mirrorEngine,
	popups,
	trade,
	verbose,
} from "./store.js";
import { WindowPanel } from "./windows.jsx";

/** Subscribe a component to a makeStore() store. Preact 11 hooks ship no
 * useSyncExternalStore, so this is the plain useState equivalent. */
function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

/** Log categories: emoji + CSS class, one family per game-world event type. */
const CATS = {
	story: { emoji: "📜", label: "story" },
	dialog: { emoji: "💬", label: "dialog" },
	combat: { emoji: "⚔️", label: "combat" },
	world: { emoji: "🌍", label: "world" },
	trade: { emoji: "🎒", label: "trade" },
	status: { emoji: "📊", label: "status" },
	// Verbose tier (user law 2026-11-10: "status panel not needed … move to
	// x,y is only for very verbose level"): the host's routine read-outs —
	// walk targets + ticks, boot telemetry, hover hints — live here, OFF by
	// default, toggled by this chip or booted on with ?grbLog=verbose.
	debug: { emoji: "🔍", label: "verbose" },
	// Raw engine stream mirrored from mainLogger.sink (main.js) — every line
	// that passes the level threshold (hits/damage, script refusals, world
	// notices), tagged by its logger owner. Toggle it off to see only the
	// host's curated narrative lines.
	engine: { emoji: "🔧", label: "engine" },
};

/** "15:22:07.314" — wall clock, matching the debug console's look. */
function fmtTime(t) {
	const d = new Date(t);
	const p = (n, w = 2) => String(n).padStart(w, "0");
	return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

// Game log (GemRB DisplayMessage approximated): ⏱ + category emoji + "Name:"
// (the palette16[4] sender color law becomes a per-category CSS color) + the
// body. Category chips filter in place. No input line: BG2 single-player has
// no chat and the engine has no chat model (nothing upstream could consume
// typed text), so a typeable box in a read-only world feed was pure theater.
const logScroll = { el: /** @type {HTMLElement | null} */ (null) }; // one instance
// Re-pin on any size change (window resize, chrome reflow) so the newest
// line stays in view — the always-autoscroll law (user report 2026-11-11).
const logRO =
	typeof ResizeObserver !== "undefined"
		? new ResizeObserver((entries) => {
				for (const en of entries) en.target.scrollTop = en.target.scrollHeight;
			})
		: null;
function MessageWindow() {
	const msgs = useStore(messages);
	// Verbose host status and raw engine logs are separate opt-ins.
	const [off, setOff] = useState({ debug: verbose.on, engine: mirrorEngine.on });
	const filtered = msgs.filter((m) => off[m.cat] !== false);
	// autoscroll (user law 2026-11-10: "always scrolled to bottom to the
	// latest/newest item"): the newest line is always in view — no
	// unpin-on-scroll-up. The anchor is re-applied on every new entry AND on
	// every (re)mount: a close→reopen leaves no stale scroll offset behind
	// (the old effect ran only on length change and missed the reopen).
	// Keyed on the TAIL KEY, not the length: pushMessage caps the scrollback
	// at 120 (store.js:162), and once the cap is reached every append drops
	// one old entry — the length never changes again, so a length-keyed
	// effect is dead for the rest of the session. (The ref below re-anchors
	// on every render today because Preact re-attaches inline refs, but the
	// anchor must not depend on that accident: keying the effect on the tail
	// keeps "newest line in view" true if the ref is ever hoisted or removed.)
	const tail = filtered.at(-1)?.key ?? 0;
	useLayoutEffect(() => {
		if (logScroll.el) logScroll.el.scrollTop = logScroll.el.scrollHeight;
	}, [tail]);
	return (
		<WindowPanel
			id="messages"
			title="Game Log"
			class="grb-console"
			defaultGeom={{ x: 16, y: 200, w: 380, h: 240 }}
			headerExtra={Object.keys(CATS).map((c) => (
				<button
					type="button"
					key={c}
					data-cat={c} // stable hook for e2e (chips are emoji-only)
					class={`grb-chip${off[c] === false ? " grb-chip-off" : ""}`}
					title={`${CATS[c].label} — ${off[c] === false ? "off" : "on"}`}
					aria-pressed={off[c] !== false}
					onPointerDown={(e) => e.stopPropagation()} // header = drag zone; chips stay clicks
					onClick={() => {
						const next = off[c] === false; // next visible state
						if (c === "engine") mirrorEngine.on = next; // you mirror what you see
						setOff({ ...off, [c]: next });
					}}
				>
					{CATS[c].emoji}
				</button>
			))}
		>
			<div
				class="grb-logscroll"
				ref={(el) => {
					logScroll.el = el;
					// (re)attached (window reopen, filter flip): anchor to the
					// newest line immediately, not on the next message.
					if (el) {
						el.scrollTop = el.scrollHeight;
						logRO?.observe(el);
					}
				}}
			>
				{filtered.map((m) => (
					<p key={m.key} class={`grb-msg grb-msg-${m.cat}`}>
						<span class="grb-msg-time">{fmtTime(m.t)}</span>{" "}
						<span>{CATS[m.cat]?.emoji ?? "·"}</span>{" "}
						{m.name ? <b class="grb-msg-name">{m.name}: </b> : null}
						<span>{m.text}</span>
					</p>
				))}
				{filtered.length === 0 ? <p class="dim">no world events yet</p> : null}
			</div>
		</WindowPanel>
	);
}

function JournalWindow() {
	const state = useStore(journal);
	const sections = [
		["quests", (e) => e.section === JOURNAL_SECTION_UNSOLVED],
		["completed quests", (e) => e.section === JOURNAL_SECTION_SOLVED],
		[
			"personal",
			// everything that is neither a live nor a done quest (chronicle
			// MAIN + user notes). The second term used to repeat UNSOLVED —
			// solved entries leaked into "personal" (audit round 77).
			(e) => e.section !== JOURNAL_SECTION_UNSOLVED && e.section !== JOURNAL_SECTION_SOLVED,
		],
	];
	return (
		<WindowPanel
			id="journal"
			title="Journal — quests & chronicle"
			class="grb-journal"
			open={state.open}
			defaultGeom={{ x: 420, y: 48, w: 420, h: 340 }}
			onClose={() => journal.set({ ...journal.get(), open: false })}
		>
			{state.entries.length === 0 ? <p class="dim">the journal is empty</p> : null}
			{sections.map(([title, sel]) => {
				const entries = state.entries.filter(sel);
				if (entries.length === 0) return null;
				return (
					<div key={title}>
						<h3>{title}</h3>
						{entries.map((e, i) => (
							<p key={i}>
								day {e.day}: {e.text}
							</p>
						))}
					</div>
				);
			})}
		</WindowPanel>
	);
}

// Overhead speech bubbles: Scriptable.overHead projected through the camera
// (main.js does the world→screen transform and the OverHeadText.cpp:134–159
// fade math; here we only place and paint). pointer-events:none keeps the
// canvas under them clickable.
function WorldPopups() {
	const items = useStore(popups);
	return (
		<div class="grb-popups">
			{items.map((p) => (
				<div
					key={p.key}
					class="grb-bubble"
					style={{
						left: `${p.sx}px`,
						top: `${p.sy}px`,
						opacity: p.alpha,
					}}
				>
					{p.text}
				</div>
			))}
		</div>
	);
}

/** "56/56" → a mini bar before the number: ratios are the values an
 *  inspector exists for, and a bar reads at a glance while scanning live
 *  updates (pure presentation — the value text stays). */
function ratioBar(v) {
	const m = /^(\d+)\/(\d+)$/.exec(String(v));
	if (!m) return null;
	const total = Number(m[2]);
	if (!total) return null;
	const r = Math.max(0, Math.min(1, Number(m[1]) / total));
	const color = r > 0.5 ? "#6fbf6f" : r > 0.25 ? "#c9a24b" : "#c05f55";
	return (
		<span class="grb-insp-bar" aria-hidden="true">
			<i style={{ width: `${r * 100}%`, background: color }} />
		</span>
	);
}

// Creature inspector: a projection of one actor's parsed CRE + live sim
// state; rows are pushed by main.js (creature-info.js), this component only
// lays them out. Debug affordance, DOM-per-Glyphs law. Layout: sections
// flow into as many columns as the (resizable) window offers — CSS grid
// auto-fit; wide window = dense two/three-column scan, narrow = one column.
function InspectWindow() {
	const state = useStore(inspect);
	const snap = state.snapshot;
	return (
		<WindowPanel
			id="inspect"
			title={snap ? `Inspect — ${snap.title}` : "Inspect — creature"}
			class="grb-inspect"
			open={state.open}
			defaultGeom={{ x: 880, y: 64, w: 400, h: 420 }}
			onClose={() => inspect.set({ open: false, snapshot: null })}
		>
			{!snap ? (
				<p class="dim">
					hover a creature, then <kbd>i</kbd> · shift-click · right-click
				</p>
			) : (
				<div class="grb-insp">
					{snap.subtitle ? <p class="grb-insp-sub">{snap.subtitle}</p> : null}
					{snap.sections.map((sec) => (
						<div key={sec.heading} class="grb-insp-sec">
							<h4>{sec.heading}</h4>
							<table>
								<tbody>
									{sec.rows.map(([k, v]) => (
										<tr key={k}>
											<td class="grb-insp-k">{k}</td>
											<td class="grb-insp-v">
												{ratioBar(v)}
												{v}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					))}
				</div>
			)}
		</WindowPanel>
	);
}

// The talk window (our take on GemRB's DIALOG window, DialogHandler.py): a
// regular window on the window layer — fixed ids #dlg #dlg-text #dlg-opts
// (AGENTS.md rule 6) survive, #dlg is now the .grb-win root itself. Default
// spot is wide and bottom-centred, and the user can drag/resize it freely
// (user request 2026-11-08, replaces the earlier "float next to the speaker"
// pin; main.js still pushes the speaker anchor into the store for hosts
// that want it). The body stays a projection: TLK strings and host actions
// only (rule 5).
function DialogWindow() {
	const st = useStore(dialog);
	const w = Math.min(880, Math.max(420, window.innerWidth - 48));
	const h = 230;
	return (
		<WindowPanel
			id="dlg"
			title={st.speaker ? `Conversation — ${st.speaker.name ?? "someone"}` : "Conversation"}
			class="grb-dialog"
			open={st.open}
			defaultGeom={{
				x: Math.round((window.innerWidth - w) / 2),
				y: Math.max(8, window.innerHeight - h - 48),
				w,
				h,
			}}
		>
			{st.speaker ? (
				<div class="grb-dlg-head">
					<span class="grb-dlg-name">💬 {st.speaker.name ?? "someone"}</span>
					<span class="grb-dlg-meta">
						{st.speaker.race ?? "?"} · {st.speaker.type ?? "?"}
					</span>
				</div>
			) : null}
			<div id="dlg-text">{st.text}</div>
			<div id="dlg-opts">
				{st.options.map((o) => (
					<button type="button" key={o.slot} onClick={() => getDialogActions()?.act(o.slot)}>
						{(o.slot + 1) % 10} · {o.text}
					</button>
				))}
				{st.auto ? (
					<button type="button" onClick={() => getDialogActions()?.act(st.auto.slot)}>
						{st.auto.kind === "end" ? "↵ exit dialogue" : "↵ continue"}
					</button>
				) : null}
				<button type="button" class="grb-dlg-leave" onClick={() => getDialogActions()?.close()}>
					leave · Esc
				</button>
			</div>
		</WindowPanel>
	);
}

/** Left nav rail (P1 skeleton, spec §4): inline-SVG chrome glyphs, store-
 * driven pressed states, and the same toggles the hotkeys use (uiActions
 * seam). Entries for surfaces that do not exist yet arrive with them. */
function RailIcon({ d }) {
	return (
		<svg viewBox="0 0 16 16" aria-hidden="true">
			<path d={d} />
		</svg>
	);
}
const RAIL = [
	{
		key: "inv",
		label: "Inventory (G)",
		d: "M4 6h8v7H4z M6 6V4h4v2 M4 9h8",
		get: () => trade.get().invOpen,
		act: (a) => a.toggleInventory(),
	},
	{
		key: "char",
		label: "Character record (C)",
		d: "M8 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M3.5 13.5c.5-3 2.5-4.5 4.5-4.5s4 1.5 4.5 4.5",
		get: () => char.get().open,
		act: (a) => a.toggleChar(),
	},
	{
		key: "equip",
		label: "Equipment (E)",
		d: "M8 1.5l5 2v4.5c0 3-2 5-5 6.5-3-1.5-5-3.5-5-6.5V3.5z",
		get: () => char.get().equipOpen,
		act: (a) => a.toggleEquip(),
	},
	{
		key: "journal",
		label: "Journal (J)",
		d: "M4 2.5h8v11H4z M6 5.5h4 M6 8h4",
		get: () => journal.get().open,
		act: (a) => a.toggleJournal(),
	},
];
function NavRail() {
	useStore(trade);
	useStore(char);
	useStore(journal);
	const actions = getUiActions();
	if (!actions) return null;
	return (
		<div id="nav-rail" role="toolbar" aria-label="window shortcuts">
			{RAIL.map((r) => (
				<button
					key={r.key}
					type="button"
					title={r.label}
					aria-label={r.label}
					aria-pressed={r.get()}
					onClick={() => r.act(actions)}
				>
					<RailIcon d={r.d} />
				</button>
			))}
		</div>
	);
}

/** Minimized-window shelf (P2, spec §5.1): bottom-right chips, one per
 * minimized window; clicking restores its persisted geometry. */
function Shelf() {
	const items = useStore(shelf);
	if (!items.length) return null;
	return (
		<div id="shelf" role="toolbar" aria-label="minimized windows">
			{items.map((s) => (
				<button
					key={s.id}
					type="button"
					class="grb-shelf-chip"
					title={`restore ${s.title}`}
					onClick={() => shelfRestore(s.id)}
				>
					{s.title}
				</button>
			))}
		</div>
	);
}

export function App() {
	return (
		<>
			<NavRail />
			<Shelf />
			<PartyDock />
			<ActionDock />
			<WorldPopups />
			<MessageWindow />
			<JournalWindow />
			<InspectWindow />
			<InventoryWindow />
			<ContainerWindow />
			<VitalsWindow />
			<EquipWindow />
			<PlayerHud />
			{/* The talk window lives on the layer too (its id #dlg is the
			    .grb-win root, rule 6 — the old second render root into a
			    page-level #dlg host is gone, user request 2026-11-08). */}
			<DialogWindow />
		</>
	);
}

/** @param {HTMLElement} container */
export function mountUI(container) {
	render(<App />, container);
}
