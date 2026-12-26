// r2072 pins: FA-23 slice 6 — the font resolver the GUI scripts were calling into the void.
//
// `core->GetFont` is C++-internal (GUIScript.cpp:2005,2015,2069,2563): upstream's GUI scripts
// never ask for a Font, they hand a *name* to `Control_SetFont` or to the Python
// `CreateLabel` helper — and this oracle's `CreateLabel` is not implemented anywhere
// (`grep -ri createlabel` finds one docstring). The port builds labels through
// `createButtonLabel(control, id, font, text, flags)`, which needs the resolved Font, so
// `getFont` is declared a **port addition** on the GUI-script facade. Before r2072 the name
// was read 34 times and existed nowhere: every label/icon got `undefined`.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";
import { Button } from "../src/core/GUI/Button.js";
import { controlSetFont } from "../src/plugins/GUIScript/GUIScript.js";

const ENABLED = process.env.GRB_TEST_EE === "1";
const skip = ENABLED ? false : "set GRB_TEST_EE=1 to check against BG2:EE data";
const GAME = gameFolder("Baldur's Gate II Enhanced Edition/");

async function boot({ logger } = {}) {
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression: compression } = await import("@gemrb-js/platform-node/compression");
	const { bootEngine } = await import("../src/boot.js");
	const quiet = () => {};
	return bootEngine({
		filesystem: new NodeFilesystem(GAME),
		compression,
		config: { gamePath: GAME, gameType: "bg2ee" },
		logger: logger ?? {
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

test("FONT-1: the GUI-script facade resolves a fonts.2da name to a Font", { skip }, async () => {
	const eng = await boot();
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.getFont, "function", "port addition present (boot.js guiScriptSvc)");
	const font = svc.getFont("NUMBER");
	assert.ok(font, "fonts.2da carries NUMBER on BG2:EE");
	// GUIMG.UpdateSpellList passes the nested binding services, not the facade.
	const button = new Button(new Region(0, 0, 32, 32));
	assert.equal(controlSetFont(svc.gs, button, "NUMBER"), true);
	assert.equal(button.font, font);
	// A Font carries the metrics the label/button painters read
	// (core/GUI/TextSystem/Font.js: Font.stringSize/stringSizeWidth/findGlyph).
	assert.equal(typeof font.stringSizeWidth, "function");
	assert.equal(typeof font.findGlyph, "function");
	assert.ok(
		Number.isFinite(font.LineHeight),
		"the resolved font carries its line height (Font.cpp:178–180)",
	);
});

test("FONT-2: an unknown ResRef is a logged miss, not a throw", { skip }, async () => {
	const events = [];
	const eng = await boot({
		logger: {
			warning: () => {},
			error: () => {},
			message: () => {},
			debug: (msg, ctx, text) => events.push(text ?? msg),
			once: () => {},
			getLevel: () => 0,
		},
	});
	const svc = eng.guiScriptSvc();
	assert.equal(svc.getFont("NOSUCHFONT"), null);
	assert.ok(
		events.some((line) => String(line).includes("NOSUCHFONT")),
		"the miss is logged (Interface::GetFont, Interface.cpp:1665–1672 — a marked port addition)",
	);
});

test("FONT-3: the name is a port addition, not an upstream binding", { skip }, async () => {
	const { PY_BINDINGS } = await import("../src/plugins/GUIScript/GUIScript.js");
	assert.equal("GetFont" in PY_BINDINGS, false, "GemRBMethods[] has no GetFont");
	assert.equal("getFont" in PY_BINDINGS, false);
});
