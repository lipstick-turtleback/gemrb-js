// Resident overlay windows over the drawn canvas (the DOM half of the
// pixels-vs-DOM law): game log, journal, world-space text popups,
// creature inspector, character sheet. Everything here is a projection of
// engine state pushed into the stores by main.js — the DOM never owns state.
//
// The message log is a *game-world* log per the user's law: entries carry a
// category (story/dialog/combat/world/trade/status). Engine chatter is
// available through the optional engine filter and the debug console.
// SPDX-License-Identifier: GPL-2.0-or-later

import { JOURNAL_SECTION_SOLVED, JOURNAL_SECTION_UNSOLVED } from "@grb/sim";
import { render } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ActionDock, PartyDock } from "./docks.jsx";
import { ContainerWindow, DragGhost, InventoryWindow, ItemDetail } from "./inventory.jsx";
import { LogPreview } from "./logpreview.jsx";
import { MapWindow, MerchantWindow, SpellbookWindow, WorldMapWindow } from "./management.jsx";
import { HelpOverlay, SettingsWindow } from "./settings.jsx";
import { shelf, shelfRestore } from "./shelf.js";
import { EquipWindow, PlayerHud, VitalsWindow } from "./stats.jsx";
import {
	char,
	dialog,
	getDialogActions,
	getUiActions,
	inspect,
	itemTip,
	journal,
	logIcons,
	logUi,
	mapUi,
	messages,
	mirrorEngine,
	popups,
	spells,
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

/** Original inventory BAMs repurposed as Game Log controls. */
export const LOG_CATEGORIES = {
	story: { bam: "ISCRL01", label: "story" },
	dialog: { bam: "IBOOK01", label: "dialog" },
	combat: { bam: "ISW1H01", label: "combat" },
	world: { bam: "IMISC2A", label: "world" },
	trade: { bam: "IMISC07", label: "trade" },
	status: { bam: "IPOTN08", label: "status" },
	// Verbose tier (user law 2026-11-10: "status panel not needed … move to
	// x,y is only for very verbose level"): the host's routine read-outs —
	// walk targets + ticks, boot telemetry, hover hints — live here, OFF by
	// default, toggled by this chip or booted on with ?grbLog=verbose.
	debug: { bam: "IKEY01", label: "verbose" },
	// Raw engine stream mirrored from mainLogger.sink (main.js) — every line
	// that passes the level threshold (hits/damage, script refusals, world
	// notices), tagged by its logger owner. Toggle it off to see only the
	// host's curated narrative lines.
	engine: { bam: "IHELM00", label: "engine" },
};

function LogIcon({ url }) {
	return url ? <img class="grb-log-icon" src={url} alt="" draggable="false" /> : null;
}

// Game log (GemRB DisplayMessage approximated): category art + "Name:"
// (the palette16[4] sender color law becomes a per-category CSS color) + the
// body. Category chips filter in place. No input line: BG2 single-player has
// no chat and the engine has no chat model (nothing upstream could consume
// typed text), so a typeable box in a read-only world feed was pure theater.
const logScroll = { el: /** @type {HTMLElement | null} */ (null) }; // one instance
// Re-pin on any size change (window resize, chrome reflow) so the newest
// line stays in view — the always-autoscroll law (user report 2026-11-11).
const logPin = { current: true };
const logRO =
	typeof ResizeObserver !== "undefined"
		? new ResizeObserver((entries) => {
				if (!logPin.current) return;
				for (const en of entries) en.target.scrollTop = en.target.scrollHeight;
			})
		: null;
const PRESETS = {
	balanced: { debug: true, engine: true },
	combat: {},
	story: { combat: true, trade: true, debug: true, engine: true },
	minimal: { story: true, dialog: true, combat: true, trade: true, debug: true, engine: true },
	everything: {},
};

function MessageWindow() {
	const msgs = useStore(messages);
	const ui = useStore(logUi);
	const categoryIcons = useStore(logIcons);
	const [off, setOff] = useState({ debug: verbose.on, engine: mirrorEngine.on });
	const [newCount, setNewCount] = useState(0);
	const atBottom = useRef(true);
	logPin.current = ui.pin;

	const q = ui.search.trim().toLowerCase();
	const filtered = msgs.filter(
		(m) => off[m.cat] !== false && (!q || `${m.name ?? ""} ${m.text}`.toLowerCase().includes(q)),
	);
	// Group consecutive identical lines (view-only; history keeps each event).
	const rows = [];
	for (const m of filtered) {
		const last = rows.at(-1);
		if (ui.group && last && last.cat === m.cat && last.name === m.name && last.text === m.text) {
			last.count++;
			last.key = m.key;
		} else {
			rows.push({ ...m, count: 1 });
		}
	}
	// autoscroll (user law 2026-11-10): newest line always in view while
	// pinned; with pin off, preserve a scrolled-up reader and offer a jump
	// chip (v1 smart behavior, P4). Keyed on the TAIL KEY, not the length.
	const tail = filtered.at(-1)?.key ?? 0;
	useLayoutEffect(() => {
		const el = logScroll.el;
		if (!el) return;
		if (logPin.current || atBottom.current) {
			el.scrollTop = el.scrollHeight;
			setNewCount(0);
		} else {
			setNewCount((c) => c + 1);
		}
	}, [tail]);

	const applyPreset = (p) => {
		const hidden = PRESETS[p] ?? {};
		const next = {};
		for (const c of Object.keys(LOG_CATEGORIES)) next[c] = !hidden[c];
		setOff(next);
		mirrorEngine.on = next.engine !== false;
		logUi.set({ ...logUi.get(), preset: p });
	};
	const visibleText = () =>
		rows
			.map((r) => `${r.name ? `${r.name}: ` : ""}${r.text}${r.count > 1 ? ` ×${r.count}` : ""}`)
			.join("\n");
	const clearVisible = () => {
		const keys = new Set(filtered.map((m) => m.key));
		messages.set(msgs.filter((m) => !keys.has(m.key)));
	};
	const copyVisible = () => {
		navigator.clipboard?.writeText(visibleText()).catch(() => {});
	};
	const exportVisible = () => {
		const url = URL.createObjectURL(new Blob([visibleText()], { type: "text/plain" }));
		const a = document.createElement("a");
		a.href = url;
		a.download = "grb-log.txt";
		a.click();
		URL.revokeObjectURL(url);
	};

	return (
		<WindowPanel
			id="messages"
			title="Game Log"
			class="grb-console"
			open={ui.open}
			defaultGeom={{ x: 880, y: 470, w: 380, h: 260 }}
			onClose={() => logUi.set({ ...logUi.get(), open: false })}
			headerExtra={Object.entries(LOG_CATEGORIES).map(([c, category]) => (
				<button
					type="button"
					key={c}
					data-cat={c}
					class={`grb-chip${off[c] === false ? " grb-chip-off" : ""}`}
					title={`${category.label} — ${off[c] === false ? "off" : "on"}`}
					aria-label={category.label}
					aria-pressed={off[c] !== false}
					onPointerDown={(e) => e.stopPropagation()} // header = drag zone; chips stay clicks
					onClick={() => {
						const next = off[c] === false; // next visible state
						if (c === "engine") mirrorEngine.on = next; // you mirror what you see
						setOff({ ...off, [c]: next });
					}}
				>
					{categoryIcons[c] ? <LogIcon url={categoryIcons[c]} /> : category.label[0].toUpperCase()}
				</button>
			))}
		>
			<div class="grb-log-tools grb-no-drag">
				<select
					id="loglevel"
					title="Engine log level (dev logs all; filter here)"
					ref={(n) => {
						if (n && window.grbLogger) n.value = String(window.grbLogger.getLevel());
					}}
				>
					<option value="-1">all</option>
					<option value="0">fatal</option>
					<option value="1">error</option>
					<option value="2">warning</option>
					<option value="3">message</option>
					<option value="4">combat</option>
					<option value="5">debug</option>
				</select>
				<input
					id="log-search"
					type="search"
					placeholder="search…"
					value={ui.search}
					onInput={(e) => logUi.set({ ...logUi.get(), search: e.currentTarget.value })}
				/>
				<select
					id="log-preset"
					value={ui.preset}
					title="log preset"
					onChange={(e) => applyPreset(e.currentTarget.value)}
				>
					{Object.keys(PRESETS).map((p) => (
						<option key={p} value={p}>
							{p}
						</option>
					))}
				</select>
				<button
					id="log-pin"
					type="button"
					aria-pressed={ui.pin}
					title="pin to newest"
					onClick={() => logUi.set({ ...logUi.get(), pin: !ui.pin })}
				>
					pin
				</button>
				<button
					id="log-group"
					type="button"
					aria-pressed={ui.group}
					title="group consecutive repeats"
					onClick={() => logUi.set({ ...logUi.get(), group: !ui.group })}
				>
					group
				</button>
				<button type="button" title="clear visible lines" onClick={clearVisible}>
					clear
				</button>
				<button type="button" title="copy visible lines" onClick={copyVisible}>
					copy
				</button>
				<button type="button" title="export visible lines" onClick={exportVisible}>
					export
				</button>
			</div>
			<div class="grb-logwrap">
				<div
					class="grb-logscroll"
					ref={(el) => {
						// Preact nulls inline refs on EVERY re-render: ignore the
						// null call and keep the last live element, so "fresh"
						// means a real (re)attach. Anchor only on fresh attach or
						// while pinned — never yank a scrolled-up reader (pin-off).
						if (!el) return;
						const fresh = el !== logScroll.el;
						logScroll.el = el;
						window.__grbLogScroll = el; // e2e hook: live scroller probe
						if (fresh || logPin.current) el.scrollTop = el.scrollHeight;
						logRO?.observe(el);
					}}
					onScroll={(e) => {
						const el = e.currentTarget;
						atBottom.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
						if (atBottom.current) setNewCount(0);
					}}
				>
					{rows.map((m) => (
						<p key={m.key} class={`grb-msg grb-msg-${m.cat}`}>
							<LogIcon url={categoryIcons[m.cat]} />
							<span>
								{m.name ? <b class="grb-msg-name">{m.name}: </b> : null}
								{m.text}
								{m.count > 1 ? <span class="grb-group-count">×{m.count}</span> : null}
							</span>
						</p>
					))}
					{rows.length === 0 ? <p class="dim">no world events yet</p> : null}
				</div>
				{newCount > 0 ? (
					<button
						id="log-new"
						type="button"
						onClick={() => {
							const el = logScroll.el;
							if (el) el.scrollTop = el.scrollHeight;
							setNewCount(0);
						}}
					>
						{newCount} new ↓
					</button>
				) : null}
			</div>
		</WindowPanel>
	);
}
function JournalWindow() {
	const state = useStore(journal);
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("all");
	const [sel, setSel] = useState(null);
	const sections = [
		["quests", "active", (e) => e.section === JOURNAL_SECTION_UNSOLVED],
		["completed quests", "done", (e) => e.section === JOURNAL_SECTION_SOLVED],
		[
			"personal",
			"personal",
			// everything that is neither a live nor a done quest (chronicle
			// MAIN + user notes). The second term used to repeat UNSOLVED —
			// solved entries leaked into "personal" (audit round 77).
			(e) => e.section !== JOURNAL_SECTION_UNSOLVED && e.section !== JOURNAL_SECTION_SOLVED,
		],
	];
	const q = query.trim().toLowerCase();
	const match = (e) => !q || e.text.toLowerCase().includes(q);
	const selected = sel != null ? state.entries[sel] : null;
	return (
		<WindowPanel
			id="journal"
			title="Journal — quests & chronicle"
			class="grb-journal"
			open={state.open}
			defaultGeom={{ x: 420, y: 48, w: 520, h: 360 }}
			onClose={() => journal.set({ ...journal.get(), open: false })}
		>
			<div class="grb-journal-tools grb-no-drag">
				<input
					type="search"
					placeholder="search journal…"
					value={query}
					onInput={(e) => setQuery(e.currentTarget.value)}
				/>
				{["all", "active", "done"].map((f) => (
					<button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
						{f}
					</button>
				))}
			</div>
			<div class="grb-journal-cols">
				<div class="grb-journal-list">
					{state.entries.length === 0 ? <p class="dim">the journal is empty</p> : null}
					{sections.map(([title, key, selFn]) => {
						if (filter !== "all" && filter !== key) return null;
						const entries = state.entries
							.map((e, i) => [e, i])
							.filter(([e]) => selFn(e) && match(e));
						if (entries.length === 0) return null;
						return (
							<div key={title}>
								<h3>{title}</h3>
								{entries.map(([e, i]) => (
									<button
										type="button"
										key={i}
										class={`grb-journal-entry${sel === i ? " grb-journal-sel" : ""}`}
										onClick={() => setSel(i)}
									>
										day {e.day}: {e.text}
									</button>
								))}
							</div>
						);
					})}
				</div>
				<div class="grb-journal-detail">
					{selected ? (
						<>
							<h3>day {selected.day}</h3>
							<p>{selected.text}</p>
						</>
					) : (
						<p class="dim">select an entry to read it.</p>
					)}
				</div>
			</div>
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
					class={
						p.kind === "dmg"
							? p.xp
								? "grb-dmg grb-xp"
								: p.heal
									? "grb-dmg grb-heal"
									: "grb-dmg"
							: "grb-bubble"
					}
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
	const [busy, setBusy] = useState(false);
	// Submit guard (spec §11): a reply disables the list until the engine
	// returns the next state (seq bump), so double-clicks never double-choose.
	useEffect(() => setBusy(false), [st.seq]);
	const choose = (slot) => {
		if (busy) return;
		setBusy(true);
		getDialogActions()?.act(slot);
	};
	const w = Math.min(680, window.innerWidth - 32);
	const h = Math.min(280, window.innerHeight - 32);
	return (
		<WindowPanel
			id="dlg"
			title="Conversation"
			class="grb-dialog"
			open={st.open}
			defaultGeom={{
				x: Math.round((window.innerWidth - w) / 2),
				y: Math.max(8, window.innerHeight - h - 48),
				w,
				h,
			}}
		>
			<div class="grb-dlg-current">
				{st.speaker?.url ? (
					<img class="grb-dlg-portrait" src={st.speaker.url} alt="" draggable="false" />
				) : null}
				<div class="grb-dlg-line">
					{st.speaker?.name ? <div class="grb-dlg-name">{st.speaker.name}</div> : null}
					<div id="dlg-text" aria-live="polite">
						{st.text}
					</div>
				</div>
			</div>
			<div id="dlg-opts">
				{st.options.map((o) => (
					<button
						type="button"
						class="grb-dlg-reply"
						key={o.slot}
						disabled={busy}
						onClick={() => choose(o.slot)}
					>
						<kbd class="grb-dlg-num">{(o.slot + 1) % 10} · </kbd>
						{o.text}
					</button>
				))}
				<div class="grb-dlg-footer">
					{st.auto?.kind !== "end" ? (
						<button type="button" class="grb-dlg-leave" onClick={() => getDialogActions()?.close()}>
							Leave <kbd>Esc</kbd>
						</button>
					) : null}
					{st.auto ? (
						<button
							type="button"
							class="grb-dlg-next"
							disabled={busy}
							onClick={() => choose(st.auto.slot)}
						>
							{st.auto.kind === "end" ? "Exit dialogue" : "Continue"} <kbd>Enter</kbd>
						</button>
					) : null}
				</div>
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
	{
		key: "spellbook",
		label: "Spellbook (B)",
		d: "M8 2l1.8 3.6L14 6.4l-3 2.9.7 4.1L8 11.5l-3.7 1.9.7-4.1-3-2.9 4.2-.8z",
		get: () => spells.get().open,
		act: (a) => a.toggleSpellbook(),
	},
	{
		key: "map",
		label: "Map (M)",
		d: "M2 4l4-1.5 4 1.5 4-1.5v9.5l-4 1.5-4-1.5-4 1.5z M6 2.5v9.5 M10 4v9.5",
		get: () => mapUi.get().open,
		act: (a) => a.toggleMap(),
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

/** Objective banner: the latest unsolved journal entry, so the player always
 * sees their current goal (clear objectives). Subtle, top-center, click→journal. */
function ObjectiveBanner() {
	const j = useStore(journal);
	const active = [...(j.entries ?? [])].reverse().find((e) => e.section === 1);
	if (!active) return null;
	return (
		<button
			type="button"
			id="objective"
			title="open journal (j)"
			onClick={() => journal.set({ ...journal.get(), open: true })}
		>
			<span class="obj-tag">objective</span>
			<span class="obj-text">{active.text}</span>
		</button>
	);
}

/** Item hover tooltip: a small chip near the cursor with name + key stats +
 * a description line. Complements the full right-click item detail. */
function ItemTip() {
	const t = useStore(itemTip);
	if (!t.show) return null;
	return (
		<div
			class="grb-item-tip"
			style={{ left: `${t.x + 14}px`, top: `${t.y + 12}px` }}
			role="tooltip"
		>
			<div class="tip-head">{t.name}</div>
			{t.lines.map((l, i) => (
				<div key={i} class="tip-sub">
					{l}
				</div>
			))}
		</div>
	);
}

export function App() {
	return (
		<>
			<svg class="grb-log-filters" width="0" height="0" aria-hidden="true">
				<defs>
					<filter id="grb-log-warm" color-interpolation-filters="sRGB">
						<feColorMatrix type="saturate" values="0" />
						<feComponentTransfer>
							<feFuncR type="table" tableValues=".20 .42 .67 .83 .86" />
							<feFuncG type="table" tableValues=".21 .36 .47 .60 .80" />
							<feFuncB type="table" tableValues=".23 .32 .31 .41 .75" />
						</feComponentTransfer>
					</filter>
				</defs>
			</svg>
			<NavRail />
			<Shelf />
			<ObjectiveBanner />
			<PartyDock />
			<ActionDock />
			<LogPreview />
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
			<SpellbookWindow />
			<MapWindow />
			<MerchantWindow />
			<WorldMapWindow />
			<SettingsWindow />
			<HelpOverlay />
			<DragGhost />
			<ItemDetail />
			<ItemTip />
		</>
	);
}

/** @param {HTMLElement} container */
export function mountUI(container) {
	render(<App />, container);
}
