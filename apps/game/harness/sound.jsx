// Sound/music test harness (Preact): load WAV/OGG resources from the game and play them
// via WebAudio in isolation (the engine audio proxy is a no-op seam for now). ?game=/game.
// SPDX-License-Identifier: GPL-2.0-or-later

import { extToType } from "@gemrb-js/engine";
import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { mountGame } from "./common.js";

const SAMPLE_SOUNDS = ["GAM_01", "WAL_01", "MISC01", "PICKUP01", "SWING01", "HIT_01"];

function App() {
	const [scheduler, setScheduler] = useState(null);
	const [err, setErr] = useState("");
	const [status, setStatus] = useState("");
	const [ref, setRef] = useState("GAM_01");
	const audioRef = useRef(null);
	useEffect(() => {
		mountGame()
			.then(({ scheduler }) => setScheduler(scheduler))
			.catch((e) => setErr(`mount failed: ${e.message}`));
	}, []);

	const play = async (resref, type = "wav") => {
		if (!scheduler) return;
		setErr("");
		setStatus(`loading ${resref}…`);
		const bytes = await scheduler.getBytes(resref.toUpperCase(), extToType(type)).catch(() => null);
		if (!bytes) {
			setErr(`sound not found: ${resref} (.${type})`);
			setStatus("");
			return;
		}
		const mime = type === "ogg" ? "audio/ogg" : "audio/wav";
		const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
		const audio = audioRef.current;
		audio.src = url;
		try {
			await audio.play();
			setStatus(`playing ${resref} (${bytes.length} bytes)`);
		} catch (e) {
			setErr(`playback failed: ${e.message}`);
		}
	};

	return (
		<div style={{ padding: 16, fontFamily: "system-ui", color: "#d8d8e0" }}>
			<h1 style={{ fontSize: 16 }}>Sound / music harness</h1>
			<p style={{ color: "#9a9ab0", fontSize: 13 }}>
				Plays raw game audio in isolation (engine audio proxy is a no-op seam for now).
			</p>
			<div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
				<input
					value={ref}
					onInput={(e) => setRef(e.target.value)}
					onKeyDown={(e) => e.key === "Enter" && play(ref)}
					placeholder="sound resref"
					style={{
						background: "#181820",
						color: "#e8e8f0",
						border: "1px solid #3a3a4a",
						padding: 6,
						borderRadius: 6,
					}}
				/>
				<button type="button" onClick={() => play(ref, "wav")} disabled={!scheduler}>
					Play WAV
				</button>
				<button type="button" onClick={() => play(ref, "ogg")} disabled={!scheduler}>
					Play OGG
				</button>
				<button type="button" onClick={() => audioRef.current?.pause()}>
					Stop
				</button>
			</div>
			<div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
				{SAMPLE_SOUNDS.map((s) => (
					<button key={s} type="button" onClick={() => play(s)} disabled={!scheduler}>
						{s}
					</button>
				))}
			</div>
			{status && <p style={{ color: "#8ab4ff" }}>{status}</p>}
			{err && <p style={{ color: "#ff8080" }}>{err}</p>}
			<audio ref={audioRef} controls style={{ marginTop: 12, width: 400 }}>
				<track kind="captions" />
			</audio>
		</div>
	);
}

render(<App />, document.getElementById("app"));
