// Compact log preview (P4, docs/web/ui-overhaul.md §10.B): bottom-left
// glass-thin strip with the latest meaningful lines; clicking opens the full
// Game Log. Idle-fades to one line after 6 s; new messages never steal focus.
// Pure projection of the messages store.
// SPDX-License-Identifier: GPL-2.0-or-later

import { useEffect, useState } from "preact/hooks";
import { logUi, messages } from "./store.js";

function useStore(store) {
	const [value, setValue] = useState(store.get);
	useEffect(() => store.subscribe(() => setValue(store.get())), []);
	return value;
}

const PREVIEW_CATS = new Set(["story", "dialog", "combat", "world", "trade", "status"]);

export function LogPreview() {
	const msgs = useStore(messages);
	const ui = useStore(logUi);
	const [idle, setIdle] = useState(false);
	const tail = msgs.at(-1)?.key ?? 0;

	useEffect(() => {
		setIdle(false);
		const t = setTimeout(() => setIdle(true), 6000);
		return () => clearTimeout(t);
	}, [tail]);

	const lines = msgs.filter((m) => PREVIEW_CATS.has(m.cat)).slice(idle ? -1 : -3);
	if (!lines.length || ui.open) return null;
	return (
		<button
			type="button"
			id="log-preview"
			class={idle ? "grb-idle" : ""}
			title="open the Game Log"
			onClick={() => logUi.set({ ...logUi.get(), open: true })}
		>
			{lines.map((m) => (
				<span key={m.key} class={`grb-prev-line grb-msg-${m.cat}`}>
					{m.name ? <b>{m.name}: </b> : null}
					{m.text}
				</span>
			))}
		</button>
	);
}
