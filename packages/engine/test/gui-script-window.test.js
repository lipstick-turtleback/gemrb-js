// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Button } from "../src/core/GUI/Button.js";
import { ControlAction } from "../src/core/GUI/Control.js";
import { getGuiDictionary } from "../src/core/GUI/GUIScriptInterface.js";
import { TextArea } from "../src/core/GUI/TextArea.js";
import { Font } from "../src/core/GUI/TextSystem/Font.js";
import { WindowManager } from "../src/core/GUI/WindowManager.js";
import { getResourceDirectory, RESOURCE_DIRECTORY } from "../src/core/Interface.js";
import { Region } from "../src/core/Region.js";
import { SCR } from "../src/core/Scriptable/Scriptable.js";
import { getPlatformFilesystem, setPlatformFilesystem } from "../src/core/System/VFS.js";
import { openCustomizeWindow, openScriptWindow } from "../src/GUIScripts/GUIRECCommon.js";

test("the script page builds the SCRPDESC list, preselects, and applies on Done (GUIRECCommon.py:220–304)", () => {
	const previous = getPlatformFilesystem();
	setPlatformFilesystem({
		listSync: (path) => (path === "scripts" ? ["ar0602.bs", "custom1.bs", "NONE.bs"] : []),
		isDirectorySync: (path) => path === "sounds" || path === "scripts",
		existsSync: (path) => path.startsWith("scripts/"),
	});
	try {
		const manager = new WindowManager();
		const win = manager.createWindow(11, new Region(0, 0, 320, 240));
		const scriptArea = new TextArea(new Font(null, 10, 8), new Region(10, 10, 200, 120));
		scriptArea.controlId = 2;
		win.addSubview(scriptArea);
		const selectedArea = new TextArea(new Font(null, 10, 8), new Region(10, 140, 200, 60));
		selectedArea.controlId = 4;
		win.addSubview(selectedArea);
		for (const id of [5, 6]) {
			const b = new Button(new Region(10, id * 20, 80, 18));
			b.controlId = id;
			win.addSubview(b);
		}
		const table = {
			getRowIndex: (name) => ["none", "ar0602"].indexOf(name.toLowerCase()),
			getRowName: (i) => ["none", "ar0602"][i],
			queryFieldAsStrRef: (row, col) =>
				row === 1 && col === 0 ? 2000 : row === 1 && col === 1 ? 2001 : -1,
		};
		const applied = [];
		const pc = {
			getScript: (_idx, empty = false) => (empty ? "AR0602" : "None"),
			setScript: (name, idx, ai) => applied.push([name, idx, ai]),
		};
		let token = null;
		const svc = {
			GameGetSelectedPCSingle: () => pc,
			getString: (ref) => (ref === 17167 ? "Custom script" : `str${ref}`),
			loadWindow: (id) => (id === 17 ? customize : win),
			SetToken: (name, value) => {
				token = [name, value];
			},
			gs: {
				// GUIRECCommon.py:63 loads exactly SCRPDESC (non-silent).
				gameData: {
					loadTable: (name, silent) => {
						tables.push([name, silent]);
						return name === "SCRPDESC" ? table : null;
					},
				},
				getVar: (name) => getGuiDictionary().get(String(name)),
				getResourceDirectory: (type, profile) =>
					getResourceDirectory(
						{
							config: { GamePath: "", GameScriptsPath: "scripts" },
							gameData: null,
							hasFeature: () => false,
						},
						type,
						profile,
					),
			},
		};
		const tables = [];
		const customize = manager.createWindow(17, new Region(0, 0, 320, 240));
		// OpenCustomizeWindow (:54–63) loads ScriptsTable before any sub-window.
		openCustomizeWindow({ getStat: () => 0 }, svc);
		assert.deepEqual(tables, [["SCRPDESC", undefined]]);
		openScriptWindow(svc);

		// options: manual "none" first, ar0602 with title+desc, custom row tokenised (:229–253)
		const texts = scriptArea.selectOptions.spans.map((s) => s.text());
		assert.equal(texts[0], "None\n");
		assert.equal(texts[1], "str2000 str2001\n\n");
		assert.equal(texts[2], "Custom script\n");
		assert.equal(texts.length, 3, "the loose NONE script does not add a duplicate option");
		assert.deepEqual(token, ["script", "custom1"]);
		assert.equal(scriptArea.getValue(), 1, "ar0602 preselected from the class slot");

		// selection preview follows the Select action (:274–277)
		scriptArea.selectAvailableOption(2);
		scriptArea.performAction(ControlAction.CustomAction);
		assert.equal(selectedArea.queryText(), "Custom script\n");

		// Done applies SetPlayerScript on the class slot (:299–304)
		win.getControl(5).performAction(ControlAction.Click);
		assert.deepEqual(applied, [["custom1", SCR.CLASS, true]]);
		assert.equal(RESOURCE_DIRECTORY.CHR_SCRIPTS, 3);
	} finally {
		setPlatformFilesystem(previous);
	}
});
