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
		<>
			<h1>Sound and music</h1>
			<p class="note">
				Plays raw game audio in isolation (engine audio proxy is a no-op seam for now).
			</p>
			<div class="line">
				<input
					value={ref}
					onInput={(e) => setRef(e.target.value)}
					onKeyDown={(e) => e.key === "Enter" && play(ref)}
					placeholder="sound resref"
				/>
				<button class="button" type="button" onClick={() => play(ref, "wav")} disabled={!scheduler}>
					Play WAV
				</button>
				<button class="button" type="button" onClick={() => play(ref, "ogg")} disabled={!scheduler}>
					Play OGG
				</button>
				<button class="button" type="button" onClick={() => audioRef.current?.pause()}>
					Stop
				</button>
			</div>
			<div class="line">
				{SAMPLE_SOUNDS.map((s) => (
					<button
						key={s}
						class="button"
						type="button"
						onClick={() => play(s)}
						disabled={!scheduler}
					>
						{s}
					</button>
				))}
			</div>
			{status && <p class="said">{status}</p>}
			{err && <p class="error">{err}</p>}
			<audio ref={audioRef} controls>
				<track kind="captions" />
			</audio>
		</>
	);
}

render(<App />, document.getElementById("app"));
