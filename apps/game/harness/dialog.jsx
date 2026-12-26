// Dialog test harness (Preact): load a DLG resource and inspect its states/transitions
// (the parsed tree the ported DialogHandler will walk). ?game=/game.
// SPDX-License-Identifier: GPL-2.0-or-later

import { createTlkStringCache, extToType, parseDlg, TLKImporter } from "@gemrb-js/engine";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { mountGame } from "./common.js";

function App() {
	const [scheduler, setScheduler] = useState(null);
	const [ref, setRef] = useState("IMOEN");
	const [dlg, setDlg] = useState(null);
	const [getString, setGetString] = useState(() => () => "");
	const [stateIndex, setStateIndex] = useState(0);
	const [err, setErr] = useState("");
	useEffect(() => {
		mountGame()
			.then(({ scheduler, filesystem }) => {
				const tlk = new TLKImporter({ getEntry: createTlkStringCache(filesystem).getEntry });
				setGetString(() => (strref) => tlk.getString(strref));
				setScheduler(scheduler);
			})
			.catch((e) => setErr(`mount failed: ${e.message}`));
	}, []);
	const load = async (resource = ref, index = 0) => {
		if (!scheduler) return;
		setErr("");
		const name = resource.toUpperCase();
		const bytes = await scheduler.getBytes(name, extToType("dlg")).catch(() => null);
		if (!bytes) {
			setErr(`DLG not found: ${name}`);
			return;
		}
		try {
			const next = parseDlg({ name, bytes });
			if (!next.states[index]) throw new Error(`No state ${index} in ${name}`);
			setDlg({ ...next, name });
			setRef(name);
			setStateIndex(index);
		} catch (e) {
			setErr(e.message);
		}
	};
	const state = dlg?.states[stateIndex];
	return (
		<div style={{ padding: 16, fontFamily: "system-ui", color: "#d8d8e0" }}>
			<h1 style={{ fontSize: 16 }}>Dialog harness</h1>
			<div style={{ display: "flex", gap: 8 }}>
				<input
					value={ref}
					onInput={(e) => setRef(e.target.value)}
					onKeyDown={(e) => e.key === "Enter" && load()}
					placeholder="DLG resref"
					style={{
						background: "#181820",
						color: "#e8e8f0",
						border: "1px solid #3a3a4a",
						padding: 6,
						borderRadius: 6,
					}}
				/>
				<button type="button" onClick={() => load()} disabled={!scheduler}>
					Load
				</button>
			</div>
			{err && <p style={{ color: "#ff8080" }}>{err}</p>}
			{state && (
				<div style={{ marginTop: 12, fontSize: 12 }}>
					<p style={{ color: "#9a9ab0" }}>
						{dlg.name}: {dlg.states.length} states, {dlg.transitions.length} transitions
					</p>
					<label>
						State{" "}
						<select value={stateIndex} onChange={(e) => setStateIndex(Number(e.target.value))}>
							{dlg.states.map((s, i) => (
								<option key={i} value={i}>
									{i} · strref {s.strRef}
								</option>
							))}
						</select>
					</label>
					<p>{getString(state.strRef) || `Strref ${state.strRef}`}</p>
					{state.triggerText && <pre>{state.triggerText}</pre>}
					{dlg.transitions
						.slice(state.firstTransition, state.firstTransition + state.transitionsCount)
						.map((t, j) => {
							const next = t.dialog || dlg.name;
							const ends = (t.flags & 8) !== 0 || t.stateIndex === 0xffffffff;
							return (
								<p key={j}>
									<button
										type="button"
										disabled={ends}
										onClick={() =>
											next.toUpperCase() === dlg.name
												? setStateIndex(t.stateIndex)
												: load(next, t.stateIndex)
										}
									>
										{getString(t.textStrRef) || (ends ? "End dialogue" : "Continue")}
									</button>
									{!ends && ` → ${next} state ${t.stateIndex}`}
									{t.conditionText && <code> · if {t.conditionText}</code>}
									{t.actionText && <code> · do {t.actionText}</code>}
								</p>
							);
						})}
				</div>
			)}
		</div>
	);
}

render(<App />, document.getElementById("app"));
