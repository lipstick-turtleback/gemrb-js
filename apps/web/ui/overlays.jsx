// Resident overlay windows over the drawn canvas (the DOM half of the
// pixels-vs-DOM law): message log, journal, world-space text popups.
// Everything here is a projection of engine state pushed into the stores by
// main.js — the DOM never owns state.
// SPDX-License-Identifier: GPL-2.0-or-later

import { JOURNAL_SECTION_SOLVED, JOURNAL_SECTION_UNSOLVED } from "@grb/sim";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

import { journal, messages, popups } from "./store.js";
import { WindowPanel } from "./windows.jsx";

/** Subscribe a component to a makeStore() store. Preact 11 hooks ship no
 * useSyncExternalStore, so this is the plain useState equivalent. */
function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

// GemRB DisplayMessage draws "Name:" in the palette16[4] sender color before
// the message body; the web host approximates it with a warm accent for now.
function MessageWindow() {
	const msgs = useStore(messages);
	return (
		<WindowPanel id="messages" title="messages" defaultGeom={{ x: 16, y: 200, w: 360, h: 184 }}>
			<div class="grb-msgs">
				{msgs.map((m) => (
					<p class="grb-msg">
						{m.name ? <b class="grb-msg-name">{m.name}: </b> : null}
						<span>{m.text}</span>
					</p>
				))}
				{msgs.length === 0 ? <p class="dim">no messages yet</p> : null}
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
			(e) => e.section !== JOURNAL_SECTION_UNSOLVED && e.section !== JOURNAL_SECTION_SOLVED,
		],
	];
	return (
		<WindowPanel
			id="journal"
			title="journal"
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

export function App() {
	return (
		<>
			<WorldPopups />
			<MessageWindow />
			<JournalWindow />
		</>
	);
}

/** @param {HTMLElement} container */
export function mountUI(container) {
	render(<App />, container);
}
