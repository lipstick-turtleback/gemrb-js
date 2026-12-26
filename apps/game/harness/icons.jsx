// Icon test harness (Preact): render item/spell inventory icons (BAM) in a grid, loaded
// from real ITM/SPL resources. Isolated asset check before the real game UI. ?game=/game.
// SPDX-License-Identifier: GPL-2.0-or-later

import { parseBam, TYPE_BY_EXT } from "@gemrb-js/engine";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { mountGame, webCompression } from "./common.js";

const SAMPLE_ITEMS = [
	"SW1H01",
	"SW1H04",
	"SW2H01",
	"AX1H01",
	"AX1H04",
	"BLUN01",
	"BLUN02",
	"DAGG05",
	"CHAN01",
	"CHAN04",
	"PLAT01",
	"LEAT01",
	"HELM08",
	"SHLD03",
	"SHLD05",
	"BOW05",
	"AROW01",
	"BOLT01",
	"POTN52",
	"POTN08",
	"SCRL66",
	"RING06",
	"AMUL05",
	"BELT01",
];

function Icon({ scheduler, resref }) {
	const [url, setUrl] = useState(null);
	useEffect(() => {
		let alive = true;
		(async () => {
			const bytes = await scheduler.getBytes(resref, TYPE_BY_EXT.bam).catch(() => null);
			if (!bytes || !alive) return;
			try {
				const bam = await parseBam(
					{ name: resref, bytes },
					{ compression: webCompression, scheduler },
				);
				const d = bam.decodeFrame(bam.cycles[0]?.firstFrame ?? 0, bam.palette);
				const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
				const cv = document.createElement("canvas");
				cv.width = d.w;
				cv.height = d.h;
				cv.getContext("2d").putImageData(new ImageData(rgba, d.w, d.h), 0, 0);
				if (alive) setUrl(cv.toDataURL());
			} catch {
				/* icon needs a palette it lacks */
			}
		})();
		return () => {
			alive = false;
		};
	}, [scheduler, resref]);
	return (
		<div style={{ textAlign: "center", width: 64 }}>
			<div
				style={{
					width: 48,
					height: 48,
					margin: "0 auto",
					background: "#181820",
					border: "1px solid #2a2a34",
					display: "grid",
					placeItems: "center",
				}}
			>
				{url ? (
					<img
						src={url}
						alt={resref}
						style={{ imageRendering: "pixelated", maxWidth: 44, maxHeight: 44 }}
					/>
				) : (
					<span style={{ color: "#555" }}>·</span>
				)}
			</div>
			<div style={{ fontSize: 10, color: "#9a9ab0", marginTop: 2 }}>{resref}</div>
		</div>
	);
}

function App() {
	const [scheduler, setScheduler] = useState(null);
	const [err, setErr] = useState("");
	const [custom, setCustom] = useState("");
	const [extra, setExtra] = useState([]);
	useEffect(() => {
		mountGame()
			.then(({ scheduler }) => setScheduler(scheduler))
			.catch((e) => setErr(`mount failed: ${e.message}`));
	}, []);
	const icons = [...SAMPLE_ITEMS, ...extra];
	return (
		<div style={{ padding: 16, fontFamily: "system-ui", color: "#d8d8e0" }}>
			<h1 style={{ fontSize: 16 }}>Icon harness</h1>
			<div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
				<input
					value={custom}
					onInput={(e) => setCustom(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter" && custom) {
							setExtra([...extra, custom.toUpperCase()]);
							setCustom("");
						}
					}}
					placeholder="add icon BAM resref (e.g. ISW1H01)"
					style={{
						background: "#181820",
						color: "#e8e8f0",
						border: "1px solid #3a3a4a",
						padding: 6,
						borderRadius: 6,
						width: 260,
					}}
				/>
			</div>
			{err && <p style={{ color: "#ff8080" }}>{err}</p>}
			{scheduler && (
				<div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
					{icons.map((r) => (
						<Icon key={r} scheduler={scheduler} resref={r} />
					))}
				</div>
			)}
		</div>
	);
}

render(<App />, document.getElementById("app"));
