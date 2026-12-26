// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB.GetSystemVariable (GUIScript.cpp:9657–9697) — the InterfaceConfig reads the
// GUI scripts make through their service object. Pinned at the binding and through
// boot's GUI-script service, since the host's own copy was retired (rule 13).
import assert from "node:assert/strict";
import test from "node:test";
import { MemoryFilesystem } from "@gemrb-js/formats/core/Resources/memory-fs.js";
import { bootEngine } from "../src/boot.js";
import { EventMgr } from "../src/core/GUI/EventMgr.js";
import { getSystemVariable, SV } from "../src/plugins/GUIScript/GUIScript.js";

const quiet = { warning() {}, debug() {}, message() {}, error() {}, getLevel: () => 0 };

const config = {
	Bpp: 32,
	Width: 800,
	Height: 600,
	GamePath: "C:/games/bg2",
	SavePath: "C:/games/bg2/save",
	GemRBUnhardcodedPath: "C:/gemrb/unhardcoded",
};
const services = {
	config,
	getINIConfig: () => "C:/users/me/gemrb/bg2.ini",
	touchInput: () => true,
};

test("GetSystemVariable reports the InterfaceConfig attributes by index", () => {
	// GUIScript.cpp:9662–9689 — value = core->config.<attr>, path = core-><attr>.
	assert.equal(getSystemVariable(SV.Bpp, services), 32, "SV_BPP");
	assert.equal(getSystemVariable(SV.Width, services), 800, "SV_WIDTH");
	assert.equal(getSystemVariable(SV.Height, services), 600, "SV_HEIGHT");
	assert.equal(getSystemVariable(SV.GamePath, services), "C:/games/bg2", "SV_GAMEPATH");
	assert.equal(getSystemVariable(SV.Touch, services), 1, "SV_TOUCH");
	assert.equal(getSystemVariable(SV.SavePath, services), "C:/games/bg2/save", "SV_SAVEPATH");
	assert.equal(getSystemVariable(SV.INIConfig, services), "C:/users/me/gemrb/bg2.ini");
	assert.equal(
		getSystemVariable(SV.UnhardcodedPath, services),
		"C:/gemrb/unhardcoded",
		"SV_UNHARDCODEDPATH",
	);
	// GUIScript.cpp:9691 — an index outside the list is -1, not a throw.
	assert.equal(getSystemVariable(8, services), -1);
	assert.equal(getSystemVariable(-1, services), -1);
	// TouchInputEnabled is the EventMgr static (interface read, not config).
	assert.equal(getSystemVariable(SV.Touch, { ...services, touchInput: () => false }), 0);
	// An InterfaceConfig that never loaded answers its own member initialisers (InterfaceConfig.h:
	// Bpp 32 :83, Width 640 :70, Height 480 :71, GamePath "." :38), and an unset PATH answers the
	// int 0 — `if (path.length()) PyString else PyLong(value)` (GUIScript.cpp:9690–9696), never "".
	assert.equal(getSystemVariable(SV.Bpp, { config: {} }), 32);
	assert.equal(getSystemVariable(SV.Width, { config: {} }), 640);
	assert.equal(getSystemVariable(SV.Height, { config: {} }), 480);
	assert.equal(getSystemVariable(SV.GamePath, { config: {} }), ".");
	assert.equal(getSystemVariable(SV.SavePath, { config: {} }), 0);
	assert.equal(getSystemVariable(SV.INIConfig, {}), 0);
	// A configured path is the string, and the numeric ids narrow to the C int.
	assert.equal(
		getSystemVariable(SV.GamePath, { config: { GamePath: "C:/games/bg2" } }),
		"C:/games/bg2",
	);
	assert.equal(getSystemVariable(SV.Width, { config: { Width: 0xffffffff } }), -1);
});

test("boot's GUI-script service exposes GetSystemVariable from engine state", async () => {
	const filesystem = new MemoryFilesystem().addFile(
		"override/fonts.2da",
		"2DA V1.0\n0\nRESREF FONT_NAME PX_SIZE STYLE BACKGRND FLAGS\n",
	);
	const eng = await bootEngine({ filesystem, logger: quiet });
	const svc = eng.guiScriptSvc();
	assert.equal(typeof svc.getSystemVariable, "function");
	// The same InterfaceConfig store boot created, not a second source of truth.
	assert.ok(eng.config.Width > 0);
	assert.equal(svc.getSystemVariable(SV.Width), eng.config.Width);
	assert.equal(svc.getSystemVariable(SV.Height), eng.config.Height);
	// InterfaceConfig's defaults (InterfaceConfig.h:83, :38) and the int-0 arm for an unset path
	// (GUIScript.cpp:9690–9696) — a host-less boot answers "." here, which is what makes
	// GameCheck.HasMod's `./weidu.log` probe resolvable at all (WP28-6, r2118).
	assert.equal(svc.getSystemVariable(SV.Bpp), eng.config.Bpp ?? 32);
	assert.equal(svc.getSystemVariable(SV.GamePath), eng.config.GamePath ?? ".");
	assert.equal(svc.getSystemVariable(SV.SavePath), eng.config.SavePath || 0);
	assert.equal(svc.getSystemVariable(SV.UnhardcodedPath), eng.config.GemRBUnhardcodedPath || 0);
	assert.equal(svc.getSystemVariable(SV.INIConfig), eng.getINIConfig() || 0);
	EventMgr.TouchInputEnabled = true;
	try {
		assert.equal(svc.getSystemVariable(SV.Touch), 1);
	} finally {
		EventMgr.TouchInputEnabled = false;
	}
	assert.equal(svc.getSystemVariable(99), -1);
});
