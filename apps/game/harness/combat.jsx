// Combat test harness (Preact): an isolated arena — spawn a party member + random
// creatures on a real area's searchmap, equip weapons, and drive attack rounds WITHOUT
// the real game's background scripts/ticks. For debugging the hit chain in isolation.
// ?game=/game. SPDX-License-Identifier: GPL-2.0-or-later

import { composeAreaView } from "@grb/core";
import { bootEngine } from "@grb/engine";
import { webCompression } from "@grb/platform-web/compression";
import { HttpFilesystem } from "@grb/platform-web/http-filesystem";
import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

const RANDOM_CREATURES = ["IGOLEM01", "IDRYAD01", "MEPAIR01", "MEPFIR01", "MSPID01", "MDRG01"];

function App() {
	const [eng, setEng] = useState(null);
	const [map, setMap] = useState(null);
	const [err, setErr] = useState("");
	const [log, setLog] = useState([]);
	const [, force] = useState(0);
	const [running, setRunning] = useState(false);
	const canvasRef = useRef(null);
	const fightersRef = useRef([]);

	const say = (m) => setLog((l) => [...l.slice(-40), m]);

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
				setEng(engine);
			} catch (e) {
				setErr(e.message);
			}
		})();
	}, []);

	const spawn = async () => {
		if (!eng) return;
		const area = await composeAreaView({ scheduler: eng.scheduler, name: "AR0602" });
		eng.cache.setSearchmap("AR0602", area.searchmap);
		await eng.cache.prefetchArea("AR0602");
		const m = eng.game.getMap("AR0602", true);
		m.actors.length = 0; // clear native actors for an isolated arena
		const pc = eng.createPartyMember({
			classId: 2,
			level: 7,
			animId: 0x6000,
			hp: 60,
			name: "FIGHTER",
		});
		pc.setPos({ x: 3600, y: 2878 }, true);
		m.addActor(pc, true);
		pc.InParty = true;
		pc.inventory.Equipped = 0;
		await eng.cache.prefetchItem("SW1H01");
		pc.inventory.setSlotItemRes("SW1H01", 35);
		pc.inventory.cacheAllWeaponInfo();
		const foes = [];
		for (let i = 0; i < 3; i++) {
			const ref = RANDOM_CREATURES[Math.floor(Math.random() * RANDOM_CREATURES.length)];
			await eng.cache.prefetchCreature(ref);
			const foe = eng.gameData.getCreature(ref);
			if (!foe) continue;
			foe.setPos({ x: 3700 + i * 40, y: 2878 }, true);
			m.addActor(foe, true);
			foes.push(foe);
		}
		fightersRef.current = [pc, ...foes];
		setMap(m);
		say(`spawned FIGHTER + ${foes.length} creatures`);
		force((n) => n + 1);
	};

	const tick = () => {
		if (!map) return;
		const [pc, ...foes] = fightersRef.current;
		const target = foes.find((f) => f.getStat(0) > 0);
		if (pc && target) {
			pc.objects.LastTarget = target.getGlobalID();
			pc.area = map;
			const before = target.getStat(0);
			pc.performAttack(eng.game.gameTime);
			const after = target.getStat(0);
			if (after !== before) say(`FIGHTER hit ${target.creResRef}: ${before} -> ${after} HP`);
		}
		eng.game.advanceTime(1);
		force((n) => n + 1);
	};

	useEffect(() => {
		if (!running) return;
		const id = setInterval(tick, 200);
		return () => clearInterval(id);
	}, [running, map]);

	// draw HP bars
	useEffect(() => {
		const cv = canvasRef.current;
		if (!cv) return;
		const ctx = cv.getContext("2d");
		ctx.fillStyle = "#101014";
		ctx.fillRect(0, 0, cv.width, cv.height);
		fightersRef.current.forEach((a, i) => {
			const x = 30 + i * 110;
			const hp = a.getStat(0);
			const max = a.getStat(1) || 1;
			ctx.fillStyle = a.InParty ? "#40ff40" : "#ff5050";
			ctx.fillRect(x, 60, 80 * Math.max(0, hp / max), 12);
			ctx.strokeStyle = "#3a3a4a";
			ctx.strokeRect(x, 60, 80, 12);
			ctx.fillStyle = "#d8d8e0";
			ctx.font = "11px system-ui";
			ctx.fillText(`${a.scriptName || a.creResRef}`, x, 50);
			ctx.fillText(`${hp}/${max}`, x, 90);
		});
	}, [map, running, log]);

	return (
		<div style={{ padding: 16, fontFamily: "system-ui", color: "#d8d8e0" }}>
			<h1 style={{ fontSize: 16 }}>Combat arena harness (isolated)</h1>
			<div style={{ display: "flex", gap: 8 }}>
				<button type="button" onClick={spawn} disabled={!eng}>
					Spawn arena
				</button>
				<button type="button" onClick={tick} disabled={!map}>
					Step round
				</button>
				<button type="button" onClick={() => setRunning(!running)} disabled={!map}>
					{running ? "Pause" : "Auto-fight"}
				</button>
			</div>
			{err && <p style={{ color: "#ff8080" }}>{err}</p>}
			<canvas
				ref={canvasRef}
				width={560}
				height={120}
				style={{ background: "#101014", border: "1px solid #2a2a34", marginTop: 12 }}
			/>
			<div
				style={{ marginTop: 12, maxHeight: 200, overflow: "auto", fontSize: 12, color: "#9a9ab0" }}
			>
				{log.map((l, i) => (
					<div key={i}>{l}</div>
				))}
			</div>
		</div>
	);
}

render(<App />, document.getElementById("app"));
