// Char-builder test harness (Preact): createPartyMember with class/level/abilities and
// inspect the derived stats the engine computes (the interim stand-in for full char-gen).
// ?game=/game. SPDX-License-Identifier: GPL-2.0-or-later

import { bootEngine, IE } from "@gemrb-js/engine";
import { webCompression } from "@gemrb-js/platform-web/compression";
import { HttpFilesystem } from "@gemrb-js/platform-web/http-filesystem";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";

const CLASSES = [
	["MAGE", 1],
	["FIGHTER", 2],
	["CLERIC", 3],
	["THIEF", 4],
	["BARD", 5],
	["PALADIN", 6],
	["RANGER", 12],
];
const ABILITIES = ["str", "dex", "con", "int", "wis", "chr"];

function App() {
	const [eng, setEng] = useState(null);
	const [err, setErr] = useState("");
	const [classId, setClassId] = useState(2);
	const [level, setLevel] = useState(7);
	const [abilities, setAbilities] = useState({
		str: 16,
		dex: 14,
		con: 15,
		int: 10,
		wis: 10,
		chr: 10,
	});
	const [pc, setPc] = useState(null);
	useEffect(() => {
		(async () => {
			try {
				const url = new URLSearchParams(location.search).get("game") ?? "/game";
				setEng(
					await bootEngine({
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
					}),
				);
			} catch (e) {
				setErr(e.message);
			}
		})();
	}, []);
	const build = () => {
		if (!eng) return;
		const member = eng.createPartyMember({ classId, level, abilities, hp: 40, name: "TEST" });
		member.refreshEffectsNow();
		setPc(member);
	};
	const stat = (k) => pc?.getStat(k) ?? 0;
	return (
		<>
			<h1>Character builder</h1>
			<div class="line">
				<select value={classId} onChange={(e) => setClassId(Number(e.target.value))}>
					{CLASSES.map(([name, id]) => (
						<option key={id} value={id}>
							{name}
						</option>
					))}
				</select>
				<label>
					level{" "}
					<input
						type="number"
						min={1}
						max={20}
						value={level}
						onInput={(e) => setLevel(Number(e.target.value))}
					/>
				</label>
				{ABILITIES.map((a) => (
					<label key={a}>
						{a}{" "}
						<input
							type="number"
							min={3}
							max={25}
							value={abilities[a]}
							onInput={(e) => setAbilities({ ...abilities, [a]: Number(e.target.value) })}
						/>
					</label>
				))}
				<button class="button" type="button" onClick={build} disabled={!eng}>
					Build
				</button>
			</div>
			{err && <p class="error">{err}</p>}
			{pc && (
				<table>
					<tbody>
						{[
							["HP", stat(IE.IE_HITPOINTS)],
							["Max HP", stat(IE.IE_MAXHITPOINTS)],
							["THAC0", stat(IE.IE_TOHIT)],
							["AC", stat(IE.IE_ARMORCLASS)],
							["APR (×2)", stat(IE.IE_NUMBEROFATTACKS)],
							["Movement rate", stat(IE.IE_MOVEMENTRATE)],
							["Level", stat(IE.IE_LEVEL)],
							["XP", stat(IE.IE_XP)],
						].map(([name, v]) => (
							<tr key={name}>
								<td>{name}</td>
								<td>{v}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</>
	);
}

render(<App />, document.getElementById("app"));
