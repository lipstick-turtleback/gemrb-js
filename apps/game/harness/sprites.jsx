// Sprite/animation test harness (Preact): load any BAM, inspect its cycles/frames, and
// animate a selected cycle. View-side dev tool for checking BAM decode + the stance/cycle
// law before the real game UI. Open with ?game=/game and type a resref (e.g. MIMPG1).
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseBam } from "@grb/core";
import { TYPE_BY_EXT } from "@grb/engine";
import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { mountGame, webCompression } from "./common.js";

function App() {
	const [scheduler, setScheduler] = useState(null);
	const [resref, setResref] = useState("MIMPG1");
	const [bam, setBam] = useState(null);
	const [cycle, setCycle] = useState(0);
	const [frame, setFrame] = useState(0);
	const [playing, setPlaying] = useState(true);
	const [scale, setScale] = useState(3);
	const [err, setErr] = useState("");
	const canvasRef = useRef(null);

	useEffect(() => {
		mountGame()
			.then(({ scheduler }) => setScheduler(scheduler))
			.catch((e) => setErr(`mount failed: ${e.message}`));
	}, []);

	const load = async () => {
		if (!scheduler) return;
		setErr("");
		const ref = resref.toUpperCase();
		const bytes = await scheduler.getBytes(ref, TYPE_BY_EXT.bam).catch(() => null);
		if (!bytes) {
			setErr(`BAM not found: ${ref}`);
			setBam(null);
			return;
		}
		try {
			const b = await parseBam({ name: ref, bytes }, { compression: webCompression });
			setBam(b);
			setCycle(0);
			setFrame(b.cycles[0]?.firstFrame ?? 0);
		} catch (e) {
			setErr(e.message);
			setBam(null);
		}
	};

	// animation clock (~10 fps preview)
	useEffect(() => {
		if (!bam || !playing) return;
		const c = bam.cycles[cycle];
		if (!c || c.framesCount <= 0) return;
		let i = 0;
		let last = 0;
		let raf;
		const step = (t) => {
			raf = requestAnimationFrame(step);
			if (t - last < 100) return;
			last = t;
			i = (i + 1) % c.framesCount;
			setFrame(c.firstFrame + i);
		};
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	}, [bam, cycle, playing]);

	// draw the current frame
	useEffect(() => {
		const cv = canvasRef.current;
		if (!cv || !bam) return;
		const ctx = cv.getContext("2d");
		ctx.imageSmoothingEnabled = false;
		ctx.fillStyle = "#101014";
		ctx.fillRect(0, 0, cv.width, cv.height);
		try {
			const d = bam.decodeFrame(frame, bam.palette);
			const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
			const tmp = document.createElement("canvas");
			tmp.width = d.w;
			tmp.height = d.h;
			tmp.getContext("2d").putImageData(new ImageData(rgba, d.w, d.h), 0, 0);
			ctx.drawImage(tmp, 20, 20, d.w * scale, d.h * scale);
		} catch {
			/* frame needs a palette the BAM lacks — leave blank */
		}
	}, [bam, frame, scale]);

	const c = bam?.cycles[cycle];
	return (
		<div style={{ padding: 16, fontFamily: "system-ui", color: "#d8d8e0" }}>
			<h1 style={{ fontSize: 16 }}>Sprite / animation harness</h1>
			<div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
				<input
					value={resref}
					onInput={(e) => setResref(e.target.value)}
					onKeyDown={(e) => e.key === "Enter" && load()}
					placeholder="BAM resref"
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
				{bam && (
					<>
						<select
							value={cycle}
							onChange={(e) => {
								setCycle(Number(e.target.value));
								setFrame(bam.cycles[Number(e.target.value)]?.firstFrame ?? 0);
							}}
						>
							{bam.cycles.map((cy, i) => (
								<option key={i} value={i}>
									cycle {i} ({cy.framesCount}f)
								</option>
							))}
						</select>
						<button type="button" onClick={() => setPlaying(!playing)}>
							{playing ? "Pause" : "Play"}
						</button>
						<label>
							scale{" "}
							<select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
								{[1, 2, 3, 4, 6].map((s) => (
									<option key={s} value={s}>
										{s}×
									</option>
								))}
							</select>
						</label>
					</>
				)}
			</div>
			{err && <p style={{ color: "#ff8080" }}>{err}</p>}
			{bam && (
				<p style={{ color: "#9a9ab0", fontSize: 13 }}>
					{bam.name}: {bam.cycles.length} cycles, {bam.logicalFrameCount ?? bam.frames.length}{" "}
					frames
					{c ? ` · cycle ${cycle}: ${c.framesCount} frames, frame ${frame}` : ""}
					{bam.palette ? "" : " · (no embedded palette)"}
				</p>
			)}
			<canvas
				ref={canvasRef}
				width={480}
				height={360}
				style={{ background: "#101014", border: "1px solid #2a2a34", imageRendering: "pixelated" }}
			/>
		</div>
	);
}

render(<App />, document.getElementById("app"));
