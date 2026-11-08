// Resident overlay windows over the drawn canvas (the DOM half of the
// pixels-vs-DOM law): game log + chat, journal, world-space text popups,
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
import { useEffect, useState } from "preact/hooks";
import { ContainerWindow, InventoryWindow } from "./inventory.jsx";
import { CharSheet } from "./stats.jsx";
import { chat, dialog, getDialogActions, inspect, journal, messages, popups } from "./store.js";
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
};

/** "15:22:07.314" — wall clock, matching the debug console's look. */
function fmtTime(t) {
	const d = new Date(t);
	const p = (n, w = 2) => String(n).padStart(w, "0");
	return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

// Game log (GemRB DisplayMessage approximated): ⏱ + category emoji + "Name:"
// (the palette16[4] sender color law becomes a per-category CSS color) + the
// body. Category chips filter in place; the chat strip below keeps the pair
// reading like the original's message window.
const logScroll = { el: /** @type {HTMLElement | null} */ (null) }; // one instance
function MessageWindow() {
	const msgs = useStore(messages);
	const chats = useStore(chat);
	const [off, setOff] = useState({});
	const [input, setInput] = useState("");
	const filtered = msgs.filter((m) => off[m.cat] !== false);
	// autoscroll: the newest line is the point of a log
	useEffect(() => {
		const el = logScroll.el;
		if (el) el.scrollTop = el.scrollHeight;
	}, [filtered.length]);
	return (
		<WindowPanel
			id="messages"
			title="Game Log — world events"
			class="grb-console"
			defaultGeom={{ x: 16, y: 200, w: 380, h: 240 }}
		>
			<section class="grb-msg-filters" aria-label="log filters">
				{Object.keys(CATS).map((c) => (
					<button
						type="button"
						key={c}
						class={`grb-chip${off[c] === false ? " grb-chip-off" : ""}`}
						aria-pressed={off[c] !== false}
						onClick={() => setOff({ ...off, [c]: off[c] === false })}
					>
						{CATS[c].emoji} {CATS[c].label}
					</button>
				))}
			</section>
			<div class="grb-logscroll" ref={(el) => (logScroll.el = el)}>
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
			<form
				class="grb-chatline"
				onSubmit={(e) => {
					e.preventDefault();
					const v = input.trim();
					if (!v) return;
					setInput("");
					chat.set([...chat.get().slice(-99), { name: "You", text: v, t: Date.now() }]);
				}}
			>
				<input
					class="grb-chat-input"
					placeholder="chat…"
					aria-label="chat input"
					value={input}
					onInput={(e) => setInput(e.currentTarget.value)}
				/>
				<button type="submit" class="grb-chat-send">
					⤴
				</button>
			</form>
			{chats.length ? (
				<div class="grb-chatfeed">
					{chats.slice(-5).map((c, i) => (
						// biome-ignore lint: feed order is the append order
						<p class="grb-msg grb-msg-chat" key={`${c.t}-${i}`}>
							<span class="grb-msg-time">{fmtTime(c.t)}</span> <span>🗨️</span>{" "}
							<b class="grb-msg-name">{c.name}: </b>
							<span>{c.text}</span>
						</p>
					))}
				</div>
			) : null}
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
			(e) => e.section !== JOURNAL_SECTION_UNSOLVED && e.section !== JOURNAL_SECTION_UNSOLVED,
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

// Creature inspector: a projection of one actor's parsed CRE + live sim
// state; rows are pushed by main.js (creature-info.js), this component only
// lays them out. Debug affordance, DOM-per-Glyphs law.
function InspectWindow() {
	const state = useStore(inspect);
	const snap = state.snapshot;
	return (
		<WindowPanel
			id="inspect"
			title={snap ? `Inspect — ${snap.title}` : "Inspect — creature"}
			class="grb-inspect"
			open={state.open}
			defaultGeom={{ x: 900, y: 72, w: 340, h: 430 }}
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
											<td class="grb-insp-v">{v}</td>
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

// The talk window (our take on GemRB's DIALOG window, DialogHandler.py): the
// panel stays at its fixed ids (#dlg #dlg-text #dlg-opts — AGENTS.md rule 6)
// but floats next to the speaker (anchor pushed by main.js) and shows the
// speaker's name/race/type, so "who is talking" is always visible; the body
// stays pointer-events-transparent around the buttons so map clicks through
// the panel keep walking the PC (user law: dialogs must never block travel).
function DialogWindow() {
	const st = useStore(dialog);
	if (!st.open) return null;
	const anchor = st.anchor;
	const style = anchor
		? {
				left: `${Math.max(8, Math.min(window.innerWidth - 360, anchor.x - 170))}px`,
				top: `${Math.max(8, Math.min(window.innerHeight - 180, anchor.y - 170))}px`,
				transform: "none",
			}
		: undefined;
	return (
		<div class="grb-dialog" style={style} role="dialog" aria-label="conversation">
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
		</div>
	);
}

export function App() {
	return (
		<>
			<WorldPopups />
			<MessageWindow />
			<JournalWindow />
			<InspectWindow />
			<InventoryWindow />
			<ContainerWindow />
			<CharSheet />
		</>
	);
}

/** @param {HTMLElement} container */
export function mountUI(container) {
	render(<App />, container);
	// The talk panel is one of the fixed DOM ids (rule 6) and lives at the
	// page root, not inside the layer — same mount, second root.
	const dlgEl = document.getElementById("dlg");
	if (dlgEl) render(<DialogWindow />, dlgEl);
}
