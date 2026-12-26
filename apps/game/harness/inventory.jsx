// Inventory test harness (Preact): spawn a demo PC, add sample items, and render the
// 39-slot creature inventory with icons. Isolated mechanics check. ?game=/game.
// SPDX-License-Identifier: GPL-2.0-or-later

import { bootEngine, IE, parseBam, TYPE_BY_EXT } from "@gemrb-js/engine";
import { webCompression } from "@gemrb-js/platform-web/compression";
import { HttpFilesystem } from "@gemrb-js/platform-web/http-filesystem";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

const SAMPLE = [
	"SW1H01",
	"SW1H04",
	"AX1H01",
	"BLUN01",
	"DAGG05",
	"CHAN01",
	"LEAT01",
	"HELM08",
	"SHLD03",
	"BOW05",
	"AROW01",
	"POTN52",
	"POTN08",
	"SCRL66",
	"RING06",
	"AMUL05",
];

function Slot({ eng, item }) {
	const [url, setUrl] = useState(null);
	const ref = item?.ItemResRef;
	useEffect(() => {
		if (!ref) return;
		let alive = true;
		(async () => {
			const iconRef = `I${ref}`;
			const bytes = await eng.scheduler.getBytes(iconRef, TYPE_BY_EXT.bam).catch(() => null);
			if (!bytes || !alive) return;
			try {
				const bam = await parseBam(
					{ name: iconRef, bytes },
					{ compression: webCompression, scheduler: eng.scheduler },
				);
				const d = bam.decodeFrame(bam.cycles[0]?.firstFrame ?? 0, bam.palette);
				const rgba = new Uint8ClampedArray(d.rgba.buffer, d.rgba.byteOffset, d.rgba.length);
				const cv = document.createElement("canvas");
				cv.width = d.w;
				cv.height = d.h;
				cv.getContext("2d").putImageData(new ImageData(rgba, d.w, d.h), 0, 0);
				if (alive) setUrl(cv.toDataURL());
			} catch {
				/* unavailable icon */
			}
		})();
		return () => {
			alive = false;
		};
	}, [eng, ref]);
	return (
		<div style={{ width: 56, textAlign: "center" }}>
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
				{ref && url ? (
					<img
						src={url}
						alt={ref}
						style={{ imageRendering: "pixelated", maxWidth: 44, maxHeight: 44 }}
					/>
				) : (
					<span style={{ color: "#444" }}>·</span>
				)}
			</div>
			<div style={{ fontSize: 9, color: "#9a9ab0", marginTop: 2 }}>{ref ?? ""}</div>
		</div>
	);
}

function App() {
	const [eng, setEng] = useState(null);
	const [pc, setPc] = useState(null);
	const [err, setErr] = useState("");
	const [, force] = useState(0);
	useEffect(() => {
		(async () => {
			try {
				const url = new URLSearchParams(location.search).get("game") ?? "/game";
				const engine = await bootEngine({
					filesystem: new HttpFilesystem(url),
					compression: webCompression,
					config: {},
					logger: {
						warning() {},
						debug() {},
						message() {},
						error() {},
						once() {},
						getLevel: () => 0,
					},
				});
				const fighter = engine.createPartyMember({ classId: 2, level: 7, hp: 62, name: "FIGHTER" });
				for (let i = 0; i < SAMPLE.length; i++) {
					await engine.cache.prefetchItem(SAMPLE[i]);
					fighter.inventory.addSlotItemRes(SAMPLE[i], i);
				}
				setEng(engine);
				setPc(fighter);
			} catch (e) {
				setErr(e.message);
			}
		})();
	}, []);
	const slots = pc ? Array.from({ length: 39 }, (_, i) => pc.inventory.getSlotItem(i)) : [];
	return (
		<div style={{ padding: 16, fontFamily: "system-ui", color: "#d8d8e0" }}>
			<h1 style={{ fontSize: 16 }}>Inventory harness</h1>
			{err && <p style={{ color: "#ff8080" }}>{err}</p>}
			{pc && (
				<p style={{ color: "#9a9ab0", fontSize: 13 }}>
					{pc.scriptName} · {slots.filter(Boolean).length} items · weight {pc.inventory.Weight}
				</p>
			)}
			{eng && pc && (
				<div style={{ display: "flex", flexWrap: "wrap", gap: 8, maxWidth: 640 }}>
					{slots.map((item, i) => (
						<Slot key={i} eng={eng} item={item} />
					))}
				</div>
			)}
		</div>
	);
}

render(<App />, document.getElementById("app"));
