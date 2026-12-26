// r2069 pins: the journal trio, map notes, area reveal and the two GUIOPT setters under their
// upstream names, on a real boot.
//
// GUIScript.cpp:4985–5121 (GetJournalSize / GetJournalEntry / SetJournalEntry), :2773–2789 /
// :9120–9140 (SetMapnote), :7900–7920 (RevealArea), :11559–11569 (SetMouseScrollSpeed) and
// :1309 (UpdateTooltipDelay). Four of these had no camelCase seam on the port's facade at all, so the
// GUI scripts' `svc.setMapnote?.()` / `svc.revealArea?.()` calls were silent no-ops (FA-23 slice 3).
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = decodeURIComponent(
	new URL("../../../_blobs_/Baldur's Gate II Enhanced Edition/", import.meta.url).pathname,
);

const UPSTREAM = [
	"GetJournalSize",
	"GetJournalEntry",
	"SetJournalEntry",
	"SetMapnote",
	"RevealArea",
	"SetMouseScrollSpeed",
	"UpdateTooltipDelay",
];
const CAMEL = [
	"getJournalSize",
	"getJournalEntry",
	"setJournalEntry",
	"setMapnote",
	"revealArea",
	"setMouseScrollSpeed",
	"updateTooltipDelay",
];

async function boot() {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const lines = [];
	const record =
		(level) =>
		(...args) =>
			lines.push(`${level} ${args.join(" ")}`);
	const eng = await bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: {
			warning: record("warning"),
			error: record("error"),
			message: record("message"),
			debug() {},
			once() {},
			getLevel: () => 0,
		},
		getMilliseconds: () => 0,
	});
	return { eng, svc: eng.guiScriptSvc(), lines };
}

test("the seven upstream bindings are facade members, the camel seams are not", {
	skip,
}, async () => {
	const { svc } = await boot();
	for (const name of UPSTREAM) assert.equal(typeof svc[name], "function", name);
	for (const name of CAMEL) assert.equal(svc[name], undefined, name);
});

test("a bare boot has no game area: the map bindings refuse by name, not by TypeError", {
	skip,
}, async () => {
	const { eng, svc, lines } = await boot();
	// bootEngine stops at the menu; Interface::StartGame is what loads an area. Until then the
	// bindings must answer null and *say so* (rule 12), never throw.
	assert.equal(eng.game.getCurrentArea(), null);
	assert.equal(svc.SetMapnote(11, 22, 3, "r2069 map note"), null);
	assert.equal(svc.RevealArea(8, 8, 4, 1), null);
	const refused = lines.filter((l) => /SetMapnote: no map|RevealArea: no map/.test(l));
	assert.equal(refused.length, 2, refused.join("\n"));
});

test("the journal bindings read an empty journal as zero, not as an error", { skip }, async () => {
	const { svc } = await boot();
	// GUIScript.cpp:4985–5017 pages by chapter; an absent chapter answers 0 entries.
	assert.equal(svc.GetJournalSize(0), 0);
	assert.equal(svc.GetJournalSize(1), 0);
	assert.equal(svc.GetJournalEntry(1, 0), null);
});

test("the two GUIOPT setters are callable on a bare boot", { skip }, async () => {
	const { svc } = await boot();
	assert.equal(svc.SetMouseScrollSpeed(4), null);
	assert.equal(svc.UpdateTooltipDelay(), null);
});
