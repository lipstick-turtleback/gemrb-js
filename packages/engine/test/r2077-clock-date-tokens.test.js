// r2077 pins: the clock dial refreshes its date tokens through the ported GUICommon law.
//
// `Clock.py:48–51`'s UpdateClock calls `GUICommon.SetGamedaysAndHourToken()` before refetching its
// tooltip, because the tokens live inside the TLK string (`GUICommon.py:117–131`, `GemRB.SetToken`).
// The port asked the *host* for a `setGamedaysAndHourToken()` seam instead, so a headless boot never
// refreshed the tokens and the host's version also ran an unrelated party-date write. The two
// helpers now take the facade (`GemRB`), write through `SetToken`, and read `GetGameTime()` — which
// is seconds (GUIScript.cpp:4775–4782), not ticks (W10-GUISC3-2).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression: nodeCompression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: quiet,
			error: quiet,
			message: quiet,
			debug: quiet,
			once: quiet,
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
}

test("CLOCKTOKENS-1: the dial's refresh writes all seven date tokens", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const ticksPerSec = eng.time?.defaultTicksPerSec ?? 15;
	const seconds = 3 * 7200 + 5 * 300 + 40; // 3 days, 5 hours, 40 seconds
	eng.game.gameTime = seconds * ticksPerSec;
	const { setGamedaysAndHourToken } = await import("../src/GUIScripts/GUICommon.js");
	setGamedaysAndHourToken(svc);
	const tokens = eng.getTokenDictionary();
	assert.equal(tokens.get("GAMEDAY"), "3");
	assert.equal(tokens.get("GAMEDAYS"), "3");
	assert.equal(tokens.get("HOUR"), "5", "seconds, not the raw tick counter");
	assert.equal(tokens.get("DAY"), "3");
	assert.equal(tokens.get("MINUTE"), String(Math.trunc(seconds / 60) % 60));
	assert.ok(tokens.get("DURATION")?.length > 0, "DURATION rendered through the TLK");
	assert.equal(typeof tokens.get("DURATIONNOAND"), "string");
});

test("CLOCKTOKENS-2: UpdateClock refreshes them on the act/opt pane dial", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	const { updateClock, createClockButton } = await import("../src/GUIScripts/Clock.js");
	// Clock.py:30–52 finds the dial on OPTWIN (control 9/10) or ACTWIN (control 62). Build the
	// action-pane arm on a real Button so the SetBAM path runs.
	const { Button } = await import("../src/core/GUI/Button.js");
	const { Region } = await import("../src/core/Region.js");
	const dial = new Button(new Region(0, 0, 40, 40));
	const gs = {
		...svc,
		getView: (name) =>
			name === "ACTWIN" ? { getControl: (id) => (id === 62 ? dial : null) } : null,
	};
	const seconds = 7200 + 2 * 300;
	eng.game.gameTime = seconds * (eng.time?.defaultTicksPerSec ?? 15);
	assert.equal(updateClock(gs), true, "the dial refresh found the action-bar clock");
	assert.equal(eng.getTokenDictionary().get("GAMEDAYS"), "1");
	assert.equal(eng.getTokenDictionary().get("HOUR"), "2");
	assert.equal(typeof createClockButton, "function");
});

test("CLOCKTOKENS-3: the helper asks the facade, and logs when it has no GetGameTime", async () => {
	const { setGamedaysAndHourToken, setCurrentDateTokens } = await import(
		"../src/GUIScripts/GUICommon.js"
	);
	assert.equal(setGamedaysAndHourToken({}), undefined, "no throw without the seam");
	assert.equal(setCurrentDateTokens({}, {}), "", "the label arm answers an empty string");
	assert.equal(setCurrentDateTokens({}, {}, true), undefined, "the plural arm answers nothing");
	// rule 12 — both refusals are logged, not swallowed
	const source = readFileSync(new URL("../src/GUIScripts/GUICommon.js", import.meta.url), "utf8");
	assert.ok(
		source.includes('"SetGamedaysAndHourToken: the facade has no GetGameTime/SetToken"'),
		"the dial helper names the missing seam",
	);
	assert.ok(
		source.includes('"SetCurrentDateTokens: the facade has no GetGameTime/SetToken"'),
		"the date-label helper names the missing seam",
	);
});

test("CLOCKTOKENS-4: Clock.js calls the module law, not a host seam", async () => {
	const { readFileSync } = await import("node:fs");
	const source = readFileSync(new URL("../src/GUIScripts/Clock.js", import.meta.url), "utf8");
	assert.ok(
		source.includes('from "./GUICommon.js"'),
		"Clock.py imports GUICommon; the port imports the module, not the host",
	);
	assert.ok(source.includes("setGamedaysAndHourToken(svc)"), "the dial calls the ported function");
	assert.equal(source.includes("svc.setGamedaysAndHourToken"), false, "the host seam is gone");
	// and no host bag declares it any more
	const host = readFileSync(new URL("../../../apps/game/gui-window.js", import.meta.url), "utf8");
	assert.equal(host.includes("setGamedaysAndHourToken"), false, "apps/game no longer stands in");
});

test("CLOCKTOKENS-5: no GUI script reads an invented `time` off the facade", async () => {
	const offenders = [];
	for (const dir of ["", "iwd2", "pst"]) {
		const path = new URL(`../src/GUIScripts/${dir ? `${dir}/` : ""}`, import.meta.url);
		for (const file of readdirSync(path)) {
			if (!file.endsWith(".js")) continue;
			const source = readFileSync(new URL(file, path), "utf8")
				.replaceAll(/\/\*[\s\S]*?\*\//g, "")
				.replaceAll(/\/\/.*$/gm, "");
			for (const m of source.matchAll(/svc\.time\b/g)) {
				offenders.push(
					`${dir ? `${dir}/` : ""}${file}:${source.slice(0, m.index).split("\n").length}`,
				);
			}
		}
	}
	assert.deepEqual(offenders, []);
});
