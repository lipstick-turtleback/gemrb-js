// Icon test harness (Preact): item and spell icons (BAM) in a grid, by the names of their picture files.
// Isolated asset check before the real game UI. ?game=/game.
// SPDX-License-Identifier: GPL-2.0-or-later

import { mainLogger, parseBam, TYPE_BY_EXT } from "@gemrb-js/engine";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { mountGame, webCompression } from "./common.js";

const SAMPLES = [
	"ISW1H01",
	"ISW1H04",
	"ISW2H01",
	"IAX1H01",
	"IAX1H04",
	"IBLUN01",
	"IBLUN02",
	"IDAGG05",
	"ICHAN01",
	"ICHAN04",
	"IPLAT01",
	"ILEAT01",
	"IHELM03",
	"ISHLD03",
	"ISHLD05",
	"IBOW05",
	"IAROW01",
	"IBOLT01",
	"IPOTN52",
	"IPOTN08",
	"ISCRL66",
	"IRING06",
	"IAMUL05",
	"IBELT01",
];

function Icon({ scheduler, resref }) {
	const [url, setUrl] = useState(null);
	useEffect(() => {
		let alive = true;
		(async () => {
			try {
				const bytes = await scheduler.getBytes(resref, TYPE_BY_EXT.bam);
				if (!bytes) throw new Error("no such file");
				if (!alive) return;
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
			} catch (error) {
				mainLogger.warning("Icons", "{} is not shown: {}", resref, error?.message ?? error);
			}
		})();
		return () => {
			alive = false;
		};
	}, [scheduler, resref]);
	return (
		<div class="thing">
			<div>{url ? <img src={url} alt={resref} /> : <span>·</span>}</div>
			{resref}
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
	const icons = [...SAMPLES, ...extra];
	return (
		<>
			<h1>Item and spell icons</h1>
			<div class="line">
				<input
					value={custom}
					onInput={(e) => setCustom(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === "Enter" && custom) {
							setExtra([...extra, custom.toUpperCase()]);
							setCustom("");
						}
					}}
					placeholder="Another, such as ISW1H02"
				/>
			</div>
			{err && <p class="error">{err}</p>}
			{scheduler && (
				<div class="things">
					{icons.map((r) => (
						<Icon key={r} scheduler={scheduler} resref={r} />
					))}
				</div>
			)}
		</>
	);
}

render(<App />, document.getElementById("app"));
