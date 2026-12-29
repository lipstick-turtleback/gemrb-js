// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { Region } from "@gemrb-js/formats/core/Region.js";
import { Console } from "../src/core/GUI/Console.js";
import { Control } from "../src/core/GUI/Control.js";
import { getScriptingView, registerScriptableWindow } from "../src/core/GUI/GUIScriptInterface.js";
import { Label } from "../src/core/GUI/Label.js";
import { TextArea, TextAreaFlags } from "../src/core/GUI/TextArea.js";
import { ViewFlags } from "../src/core/GUI/View.js";
import { Window, WindowAction, WindowFlags, WindowPosition } from "../src/core/GUI/Window.js";
import { ScriptEngine } from "../src/core/ScriptEngine.js";
import {
	consoleScope,
	consoleServices,
	exec,
	onLoad,
	toggleConsole,
} from "../src/GUIScripts/Console.js";

/** Drop every scripting alias a previous test left behind. */
function resetScripting() {
	const refs = [];
	for (const defs of ScriptEngine.GUIDict.values()) refs.push(...defs.values());
	for (const ref of refs) ref.getObject?.()?.clearScriptingRefs?.();
	ScriptEngine.GUIDict.clear();
}

function addControl(win, control, id) {
	control.controlId = id;
	win.addSubview(control);
	return control;
}

/** The console.chu shape OnLoad mutates: 0 = the edit placeholder, 1 = output
 * TextArea, 2 = the history label, 3 = the history TextArea. */
function makeConsoleWindow() {
	const win = new Window(new Region(0, 0, 640, 480));
	registerScriptableWindow(win, "console", 0);
	const ctl0 = addControl(win, new Control(new Region(10, 10, 300, 20)), 0);
	const out = addControl(win, new TextArea(new Region(10, 40, 300, 200)), 1);
	const label = addControl(win, new Label(new Region(10, 240, 100, 12), null, ""), 2);
	const hist = addControl(win, new TextArea(new Region(10, 260, 300, 60)), 3);
	return { win, ctl0, out, label, hist };
}

function makeSvc(win, flags = {}) {
	const calls = {
		loads: [],
		spellCast: [],
		created: [],
		executed: [],
		evaluated: [],
		vars: [],
		moved: [],
		logged: [],
	};
	const svc = {
		calls,
		loadWindow: (id, pack, pos) => {
			calls.loads.push([id, pack, pos]);
			return win;
		},
		getView: () => null,
		gameGetFirstSelectedPC: () => ({ pc: true }),
		getPlayerStat: (pc, stat, base) => {
			calls.stats = [pc, stat, base];
			return 42;
		},
		setPlayerStat: (pc, stat, value, pcf) => (calls.setStat = [pc, stat, value, pcf]),
		moveToArea: (area) => calls.moved.push(area),
		consoleWindowLog: (level) => calls.logged.push(level),
		spellCast: (...args) => calls.spellCast.push(args),
		createCreature: (...args) => calls.created.push(["creature", ...args]),
		createItem: (...args) => calls.created.push(["item", ...args]),
		checkVar: (name, context) => calls.vars.push([name, context]),
		executeString: (...args) => calls.executed.push(args),
		evaluateString: (...args) => calls.evaluated.push(args),
		...flags,
	};
	return svc;
}

function makeManager() {
	const focus = [];
	let orderedBack = 0;
	return {
		focus,
		get orderedBack() {
			return orderedBack;
		},
		getFocusWindow: () => null,
		focusWindow: (w) => focus.push(w),
		orderBack: () => {
			orderedBack++;
		},
	};
}

test("OnLoad builds the invisible black console window and its aliases (Console.py:12–31)", () => {
	resetScripting();
	const { win, out, label, hist } = makeConsoleWindow();
	const svc = makeSvc(win);

	const loaded = onLoad(svc);
	assert.equal(loaded, win);
	assert.deepEqual(svc.calls.loads, [[0, "console", WindowPosition.Top | WindowPosition.Hmid]]);
	assert.ok(win.flags & ViewFlags.Invisible);
	assert.ok(win.flags & WindowFlags.Borderless);
	assert.ok(win.flags & WindowFlags.AlphaChannel);
	assert.equal(win.flags & WindowFlags.DestroyOnClose, 0, "DESTROY_ON_CLOSE is NANDed off");
	assert.equal(win.backgroundColor.a, 200);
	assert.equal(label.text, "History:");

	// control 0 became the Console control (the TextEdit over the history area)
	const consoleCtl = win.getControl(0);
	assert.ok(consoleCtl instanceof Console);
	assert.equal(consoleCtl.textArea, hist);
	assert.equal(getScriptingView("WIN_CON", 0), win);
	assert.equal(getScriptingView("CONSOLE_CTL", 1), consoleCtl);

	// output area: autoscroll + the same translucent black background
	assert.equal(getScriptingView("CONSOLE", 1), out);
	assert.ok(out.flags & TextAreaFlags.AutoScroll);
	assert.equal(out.backgroundColor.a, 200);

	// consoleWin.OnFocus(console.Focus)
	assert.ok(win.eventHandlers.get(WindowAction.GainedFocus));
	win.focusGained();
	assert.equal(win.focusedView(), consoleCtl);
});

test("OnLoad refuses a missing console pack (Console.py:13)", () => {
	resetScripting();
	const svc = makeSvc(null);
	svc.loadWindow = () => null;
	assert.equal(onLoad(svc), null);
});

test("ToggleConsole closes a visible window and focuses a hidden one (Console.py:33–41)", () => {
	resetScripting();
	const { win } = makeConsoleWindow();
	const svc = makeSvc(win);
	onLoad(svc);
	const manager = makeManager();
	win.manager = manager;

	win.setVisible(true);
	toggleConsole(svc);
	assert.equal(win.isVisible(), false);
	assert.equal(manager.orderedBack, 1);

	toggleConsole(svc);
	assert.deepEqual(manager.focus, [win]);
});

test("ToggleConsole outside a game does nothing (Console.py:35–37)", () => {
	resetScripting();
	const svc = makeSvc(null);
	assert.doesNotThrow(() => toggleConsole(svc));
});

test("Exec appends captured output in green and the command header in white (Console.py:85–126)", () => {
	resetScripting();
	const { win, out } = makeConsoleWindow();
	const svc = makeSvc(win);
	onLoad(svc);

	svc.evalConsoleCommand = (cmd, scope, write) => {
		write("hello");
		write(" world\n");
		return 7;
	};
	assert.equal(exec(svc, "gps(IE_AC)"), 7);
	const text = out.queryText();
	assert.ok(text.includes("gps(IE_AC): "), "white command header");
	assert.ok(text.includes("hello world\n"), "the captured line");
});

test("Exec logs a failed evaluation in red text (Console.py:120–124)", () => {
	resetScripting();
	const { win, out } = makeConsoleWindow();
	const svc = makeSvc(win);
	onLoad(svc);

	svc.evalConsoleCommand = () => {
		throw new Error("bogus command");
	};
	assert.equal(exec(svc, "bogus"), undefined);
	assert.ok(out.queryText().includes("bogus command"));
});

test("Exec evaluates with the engine's own evaluator when the bag has none (Console.py:106)", () => {
	resetScripting();
	const { win, out } = makeConsoleWindow();
	const svc = makeSvc(win);
	onLoad(svc);
	// `eval(cmd, globals(), locals0)`: the expression's value comes back to the console
	// control, and `print` writes into the captured stream.
	assert.equal(exec(svc, "1 + 1"), 2);
	assert.equal(exec(svc, "print('hi')"), undefined);
	assert.ok(out.queryText().includes("hi\n"), out.queryText());
	// A bad line takes upstream's except branch: red text, and the error logged.
	assert.equal(exec(svc, "1 +"), undefined);
	assert.ok(out.queryText().includes("SyntaxError"), "the failure reaches the window");
});

test("consoleServices routes Console.Exec through the module and rejects other names", () => {
	resetScripting();
	const { win, out } = makeConsoleWindow();
	const svc = makeSvc(win);
	onLoad(svc);
	svc.evalConsoleCommand = (cmd, scope, write) => {
		write(`ran ${cmd}\n`);
		return true;
	};

	const services = consoleServices(svc);
	assert.equal(services.runFunction("Console", "Exec", ["gps(IE_AC)"]), true);
	assert.ok(out.queryText().includes("ran gps(IE_AC)"));
	assert.equal(services.runFunction("Other", "Exec", ["x"]), null);
});

test("consoleScope mirrors the Console.py shorthands onto the GemRB seams", () => {
	const svc = makeSvc(null);
	const writes = [];
	const scope = consoleScope(svc, (text) => writes.push(text));

	scope.gps(0, 0);
	assert.deepEqual(svc.calls.stats, [{ pc: true }, 0, 0]);
	assert.deepEqual(writes, ["42\n"]);

	scope.sps(1, 25, 2);
	assert.deepEqual(svc.calls.setStat, [{ pc: true }, 1, 25, 2]);

	scope.mta("AR0601");
	assert.deepEqual(svc.calls.moved, ["AR0601"]);

	scope.debug(2);
	assert.deepEqual(svc.calls.logged, [2]);

	// cast uses the quick-spell slot (-3) and then reinits (-1)
	scope.cast("SPWI304");
	assert.deepEqual(svc.calls.spellCast, [
		[{ pc: true }, -3, 0, "SPWI304"],
		[{ pc: true }, -1, 0],
	]);

	scope.cc("WOLF01", 100, 200);
	scope.ci("SW1H01", 1, 0, 0, -1);
	assert.deepEqual(svc.calls.created, [
		["creature", { pc: true }, "WOLF01", 100, 200],
		["item", { pc: true }, "SW1H01", -1, 1, 0, 0],
	]);

	scope.cv("CHAPTER", "GLOBAL");
	assert.deepEqual(svc.calls.vars, [["CHAPTER", "GLOBAL"]]);

	scope.ex("AdvanceTime(600)", 1);
	assert.deepEqual(svc.calls.executed, [["AdvanceTime(600)", 1]]);

	scope.ev('Global("X","Y")');
	assert.deepEqual(svc.calls.evaluated, [['Global("X","Y")']]);
});

test("consoleScope shorthands survive missing seams with a log (rule 12)", () => {
	const scope = consoleScope({}, () => {});
	assert.doesNotThrow(() => scope.gps(0));
	assert.doesNotThrow(() => scope.sps(0, 1));
	assert.doesNotThrow(() => scope.mta("AR0601"));
	assert.doesNotThrow(() => scope.debug(1));
	assert.doesNotThrow(() => scope.cast("SPWI304"));
	assert.doesNotThrow(() => scope.cc("WOLF01"));
	assert.doesNotThrow(() => scope.ci("SW1H01"));
	assert.doesNotThrow(() => scope.cv("CHAPTER"));
	assert.doesNotThrow(() => scope.ex("Nop()"));
	assert.doesNotThrow(() => scope.ev("True()"));
});
