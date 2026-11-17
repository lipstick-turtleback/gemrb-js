// Dialog test harness (Preact): load a DLG resource and inspect its states/transitions
// (the parsed tree the ported DialogHandler will walk). ?game=/game.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseDlg } from "@grb/core";
import { extToType } from "@grb/engine";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { mountGame } from "./common.js";

function App() {
	const [scheduler, setScheduler] = useState(null);
	const [ref, setRef] = useState("IMOEN");
	const [dlg, setDlg] = useState(null);
	const [err, setErr] = useState("");
	useEffect(() => {
		mountGame()
			.then(({ scheduler }) => setScheduler(scheduler))
			.catch((e) => setErr(`mount failed: ${e.message}`));
	}, []);
	const load = async () => {
		if (!scheduler) return;
		setErr("");
		const name = ref.toUpperCase();
		const bytes = await scheduler.getBytes(name, extToType("dlg")).catch(() => null);
		if (!bytes) {
			setErr(`DLG not found: ${name}`);
			setDlg(null);
			return;
		}
		try {
			setDlg(parseDlg({ name, bytes }));
		} catch (e) {
			setErr(e.message);
			setDlg(null);
		}
	};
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
				<button type="button" onClick={load} disabled={!scheduler}>
					Load
				</button>
			</div>
			{err && <p style={{ color: "#ff8080" }}>{err}</p>}
			{dlg && (
				<div style={{ marginTop: 12, fontSize: 12 }}>
					<p style={{ color: "#9a9ab0" }}>
						{dlg.name}: {dlg.states.length} states, {dlg.transitions.length} transitions
					</p>
					{dlg.states.slice(0, 40).map((s, i) => (
						<div
							key={i}
							style={{ border: "1px solid #2a2a34", borderRadius: 6, padding: 8, marginBottom: 6 }}
						>
							<div style={{ color: "#8ab4ff" }}>
								state {i} · strref {s.strRef} · {s.transitionsCount} transition(s)
								{s.triggerText ? ` · trigger: ${s.triggerText}` : ""}
							</div>
							{dlg.transitions
								.slice(s.firstTransition, s.firstTransition + s.transitionsCount)
								.map((t, j) => (
									<div key={j} style={{ color: "#b8b8c8", marginLeft: 12 }}>
										→ state {t.stateIndex}
										{t.dialog ? ` (${t.dialog})` : ""} · strref {t.textStrRef}
										{t.conditionText ? ` · if: ${t.conditionText}` : ""}
										{t.actionText ? ` · do: ${t.actionText}` : ""}
									</div>
								))}
						</div>
					))}
				</div>
			)}
		</div>
	);
}

render(<App />, document.getElementById("app"));
