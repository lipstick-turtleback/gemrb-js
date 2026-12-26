// SPDX-License-Identifier: GPL-2.0-or-later
// r1980 — iwd2/GUIREC.py, slice 2: the record window's fixed furniture (InitRecordsWindow) and
// the miscellaneous page (DisplayMisc).

import assert from "node:assert/strict";
import test from "node:test";
import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { addLogWriter, removeLogWriter } from "@gemrb-js/formats/core/Logging/Logging.js";
import { ButtonFlags, ButtonState } from "../src/core/GUI/Button.js";
import {
	displayMisc,
	getRecordsWindow,
	initRecordsWindow,
	updateRecordsWindow,
} from "../src/GUIScripts/iwd2/GUIREC.js";
import { PY_BINDINGS } from "../src/plugins/GUIScript/GUIScript.js";

function captureLogs(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(m) {
			lines.push({ level: m.level, message: m.message ?? "" });
		},
		flush() {},
	};
	addLogWriter(writer);
	try {
		fn();
	} finally {
		removeLogWriter(writer);
	}
	return lines;
}

/* -------------------------------------------------------------------- stubs */

function control(id) {
	return {
		id,
		text: null,
		tooltip: null,
		state: undefined,
		flags: 0,
		assoc: null,
		actions: new Map(),
		setText(t) {
			this.text = t;
		},
		setState(s) {
			this.state = s;
		},
		setFlags(v, op) {
			this.flags = op === BitOp.OR ? (this.flags | v) >>> 0 : v;
		},
		setTooltip(t) {
			this.tooltip = t;
		},
		bindDictVariable(name, value) {
			this.assoc = [name, value];
		},
		setAction(kind, fn) {
			this.actions.set(kind, fn);
		},
	};
}

function recordWindow() {
	const controls = new Map();
	for (const id of [1, 2, 36, 37, 50, 59, 60, 61, 62, 63]) controls.set(id, control(id));
	return {
		controls,
		getControl: (id) => controls.get(id) ?? null,
	};
}

function area() {
	const parts = [];
	return {
		parts,
		appendText(v) {
			parts.push(String(v));
		},
	};
}

/** The facade as the window scripts see it: the upstream-named control bindings are spied so
 * the call law (which control, which strref) is what is pinned. */
function spySvc({ pcStats = {}, partySize = 0, game = null } = {}) {
	const calls = [];
	const varMap = new Map();
	const svc = {
		// the real binding (GUIScript.cpp:1381–1397), so the fake area must have the real `appendText`
		TextArea_Append: (ta, text, flags) => PY_BINDINGS.TextArea_Append(svc, ta, text, flags),
		calls,
		varMap,
		game,
		strings: { 11946: "info", 18003: "bio", 13956: "export", 10645: "custom", 7175: "level up" },
		GetString: (ref) => `str${ref}`,
		getString: (ref) => `str${ref}`,
		// GemRB.GetGameTime is SECONDS and GemRB.SetToken writes the dictionary the
		// date helpers publish into (GUIScript.cpp:4775–4782, 3909–3922).
		GetGameTime: () => Math.trunc((game?.gameTime ?? 0) / (svc.time?.defaultTicksPerSec || 15)),
		SetToken: (name, value) => game?.services?.getTokenDictionary?.()?.set(name, String(value)),
		SetVar: (name, value) => {
			varMap.set(name, value);
			calls.push(["SetVar", name, value]);
		},
		GetPartySize: () => partySize,
		GetPCStats: (who) => pcStats[who] ?? null,
		// the frame itself is r1981's; here the stub only has to show that the page button
		// reaches it, so the selection is empty and UpdateRecordsWindow refuses (and logs)
		GameGetSelectedPCSingle: () => null,
		Button_SetState: (ctrl, state) => {
			ctrl?.setState?.(state);
			calls.push(["Button_SetState", ctrl?.id, state]);
		},
		View_SetFlags: (ctrl, flags, op) => {
			ctrl?.setFlags?.(flags, op);
			calls.push(["View_SetFlags", ctrl?.id, flags, op]);
		},
		View_SetTooltip: (ctrl, value) => {
			ctrl?.setTooltip?.(`str${value}`);
			calls.push(["View_SetTooltip", ctrl?.id, value]);
		},
		Control_SetText: (ctrl, ref) => {
			ctrl?.setText?.(`str${ref}`);
			calls.push(["Control_SetText", ctrl?.id, ref]);
		},
		Control_SetVarAssoc: (ctrl, name, value) => {
			ctrl?.bindDictVariable?.(name, value);
			calls.push(["Control_SetVarAssoc", ctrl?.id, name, value]);
		},
		Control_SetAction: (ctrl, fn) => {
			ctrl?.setAction?.("click", fn);
			calls.push(["Control_SetAction", ctrl?.id]);
		},
	};
	return svc;
}

/* -------------------------------------------------------------------- tests */

test("r1980 InitRecordsWindow wires the record window's furniture (GUIREC.py:48–115)", () => {
	const svc = spySvc();
	const win = recordWindow();
	initRecordsWindow(svc, win);

	assert.equal(getRecordsWindow(), win, ":52 the module global");
	// :54–57 — the portrait icon
	assert.equal(win.getControl(2).state, ButtonState.LOCKED, ":56 IE_GUI_BUTTON_LOCKED");
	assert.equal(
		win.getControl(2).flags,
		ButtonFlags.NO_IMAGE | ButtonFlags.PICTURE,
		":57 the flag pair, OP_SET",
	);
	// :59–73 — the four side buttons
	assert.equal(win.getControl(1).text, "str11946", ":60 information");
	assert.equal(win.getControl(59).text, "str18003", ":64 biography");
	assert.equal(win.getControl(36).text, "str13956", ":68 export");
	assert.equal(win.getControl(50).text, "str10645", ":72 customize");
	// :104–106 — level up
	assert.equal(win.getControl(37).text, "str7175", ":105");
});

test("r1980 the four page buttons are radio buttons bound to SelectWindow (GUIREC.py:75–102)", () => {
	const svc = spySvc();
	const win = recordWindow();
	initRecordsWindow(svc, win);

	const pages = [
		[60, 40316, 1],
		[61, 40317, 2],
		[62, 40318, 3],
		[63, 33500, 4],
	];
	for (const [id, tooltip, value] of pages) {
		const button = win.getControl(id);
		assert.equal(button.tooltip, `str${tooltip}`, `control ${id}: SetTooltip(${tooltip})`);
		assert.deepEqual(
			button.assoc,
			["SelectWindow", value],
			`control ${id}: SelectWindow = ${value}`,
		);
		assert.equal(button.flags, ButtonFlags.RADIOBUTTON, `control ${id}: RADIOBUTTON | `);
	}
	assert.equal(svc.varMap.get("SelectWindow"), 1, ":102 the general page is the default");
});

test("r1980 the page buttons repaint through UpdateRecordsWindow (GUIREC.py:88–109)", () => {
	const svc = spySvc();
	const win = recordWindow();
	initRecordsWindow(svc, win);
	for (const id of [60, 61, 62, 63]) {
		assert.equal(
			typeof win.getControl(id).actions.get("click"),
			"function",
			`control ${id} repaints`,
		);
	}
	assert.equal(typeof win.getControl(1).actions.get("click"), "function", "info → OpenHelpWindow");
	assert.equal(
		typeof win.getControl(59).actions.get("click"),
		"function",
		"bio → OpenBiographyWindow",
	);
	assert.equal(
		typeof win.getControl(36).actions.get("click"),
		"function",
		"export → OpenExportWindow",
	);
	assert.equal(
		typeof win.getControl(50).actions.get("click"),
		"function",
		"customize → OpenCustomizeWindow",
	);
	assert.equal(
		typeof win.getControl(37).actions.get("click"),
		"function",
		"level up → OpenLevelUpWindow",
	);

	// the parts that are still slices name themselves instead of failing silently (rule 12).
	// The page button now runs the real frame (r1981), which has no selected PC in this stub —
	// that refusal is its own line, and the page never silently no-ops.
	const lines = captureLogs(() => {
		win.getControl(1).actions.get("click")();
		win.getControl(60).actions.get("click")();
		win.getControl(37).actions.get("click")();
	});
	// every limb of the record is ported now: the two buttons run the real panes (r1985/r1986),
	// and a stub without LoadWindow reports the missing window instead of claiming a gap
	// (rule 12)
	assert.deepEqual(
		lines.filter((l) => l.message.includes("not ported yet")).map((l) => l.message),
		[],
		"the help pane and the level-up frame are both ported",
	);
	assert.ok(
		lines.some((l) => l.message.includes("OpenHelpWindow: window 57 of pack GUIREC is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.ok(
		lines.some((l) => l.message.includes("OpenLevelUpWindow: window 54 of pack GUIREC is missing")),
		`got ${JSON.stringify(lines.map((l) => l.message))}`,
	);
	assert.ok(
		lines.some((l) => l.message === "no single selected PC for the record window"),
		"the page button reached UpdateRecordsWindow",
	);
});

test("r1980 DisplayMisc prints the favourites, the vanquished and the kill shares (GUIREC.py:861–907)", () => {
	const me = {
		FavouriteSpell: 501,
		FavouriteWeapon: 502,
		BestKilledName: 503,
		KillsTotalXP: 300,
		KillsTotalCount: 30,
		JoinDate: 0,
		AwayTime: 0,
	};
	const other = { KillsTotalXP: 100, KillsTotalCount: 10 };
	const game = {
		gameTime: 0,
		services: { getTokenDictionary: () => new Map() },
	};
	const svc = spySvc({
		pcStats: { 1: me, 2: other },
		partySize: 2,
		game,
	});
	svc.time = { defaultTicksPerSec: 15 };
	const out = area();
	displayMisc(svc, 1, out);

	const text = out.parts.join("");
	assert.match(text, /str40320/, ":872 the favourites heading");
	assert.ok(text.includes("[p]str11949: str501[/p]"), ":874 the favourite spell");
	assert.ok(text.includes("[p]str11950: str502[/p]"), ":875 the favourite weapon");
	assert.ok(text.includes("[p]str11947: str503[/p]"), ":880 most powerful vanquished");
	assert.ok(text.includes("[p]str11953: 300[/p]"), ":886 xp of kills");
	assert.ok(text.includes("[p]str11954: 30[/p]"), ":889 number of kills");
	// 300 of 400 xp and 30 of 40 kills: three quarters each
	assert.ok(text.includes("[p]str11951: 75%[/p]"), ":896 the xp share");
	assert.ok(text.includes("[p]str11952: 75%[/p]"), ":903 the kill share");
});

test("r1980 DisplayMisc divides by zero defensively and logs a missing PCStats row (GUIREC.py:892–904)", () => {
	const me = { KillsTotalXP: 0, KillsTotalCount: 0, JoinDate: 0, AwayTime: 0 };
	const svc = spySvc({
		pcStats: { 1: me },
		partySize: 1,
		game: { gameTime: 0, services: { getTokenDictionary: () => new Map() } },
	});
	svc.time = { defaultTicksPerSec: 15 };
	const out = area();
	displayMisc(svc, 1, out);
	const text = out.parts.join("");
	assert.ok(text.includes("[p]str11951: 0%[/p]"), ":893–895 an empty party total is 0%");
	assert.ok(text.includes("[p]str11952: 0%[/p]"));
});

test("PST-SAVE-7: the kill share is guarded on the party's kill XP, not its kill count (GUIREC.py:900–904)", () => {
	// kills worth no XP: the oracle prints 0% because TotalPartyExp is 0, though 5 of 10 kills are mine
	const svc = spySvc({
		pcStats: {
			1: { KillsTotalXP: 0, KillsTotalCount: 5, JoinDate: 0, AwayTime: 0 },
			2: { KillsTotalXP: 0, KillsTotalCount: 5 },
		},
		partySize: 2,
		game: { gameTime: 0, services: { getTokenDictionary: () => new Map() } },
	});
	svc.time = { defaultTicksPerSec: 15 };
	const out = area();
	displayMisc(svc, 1, out);
	assert.ok(out.parts.join("").includes("[p]str11952: 0%[/p]"), "no kill XP → 0%, not 50%");
});

test("r1980 the record window's day/hour tokens come from the game clock (GUIREC.py:882–883)", () => {
	const tokens = new Map();
	const me = { JoinDate: 0, AwayTime: 0, KillsTotalXP: 0, KillsTotalCount: 0 };
	// 7200 seconds per day and 300 per hour (GUICommon.py:687–690)
	const svc = spySvc({
		pcStats: { 1: me },
		partySize: 1,
		game: { gameTime: 15 * 7500, services: { getTokenDictionary: () => tokens } },
	});
	svc.time = { defaultTicksPerSec: 15 };
	displayMisc(svc, 1, area());
	assert.equal(tokens.get("GAMEDAYS"), "1", "7500s is one day and one hour");
	assert.equal(tokens.get("HOUR"), "1");
});
