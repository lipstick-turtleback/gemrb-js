// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port: GUIScripts/Console.py — the debug console window, its toggle and
// the command shorthands (gps/sps/mta/debug/cast/cc/ci/cv/ex/ev) plus Exec, the
// evaluation entry point GemRB::Console calls through the scripting engine.
//
// Port seam (decision r1044): the module's `GemRB.*` calls arrive through `svc`:
//   loadWindow(id, pack, pos)        GemRB.LoadWindow
//   getView(group, id?)              GemRB.GetView
//   gameGetFirstSelectedPC()         GemRB.GameGetFirstSelectedPC
//   getPlayerStat/setPlayerStat      GemRB.GetPlayerStat/SetPlayerStat
//   moveToArea, consoleWindowLog, spellCast, createCreature, createItem,
//   checkVar, executeString, evaluateString — the matching GemRB calls
//   gamePath                         core->config.GamePath (Console history file)
//   evalConsoleCommand(cmd, scope, write)
//                                    evaluates one console line: the JS analog of
//                                    upstream's `eval(cmd, globals(), locals0)`
//                                    with redirected sys.stdout; the evaluator
//                                    calls write() for output and throws on a bad
//                                    command. The sandbox should expose the
//                                    consoleScope() helpers. A missing seam logs
//                                    and drops the command (marked port addition,
//                                    upstream always has a live Python runtime).

import { BitOp } from "@gemrb-js/formats/core/globals.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { Color } from "@gemrb-js/formats/core/RGBAColor.js";
import { getScriptingView, viewAddAlias } from "../core/GUI/GUIScriptInterface.js";
import { TextAreaFlags } from "../core/GUI/TextArea.js";
import { ViewFlags } from "../core/GUI/View.js";
import { WindowAction, WindowFlags, WindowPosition } from "../core/GUI/Window.js";
import { createView, replaceSubview, ViewType } from "./GUIClasses.js";

/** GUIDefines.py:53/58 — WINDOW_TOP|WINDOW_HCENTER and IE_GUI_TEXTAREA_AUTOSCROLL. */
const CONSOLE_POS = WindowPosition.Top | WindowPosition.Hmid;

function getView(group, id = 0, svc = null) {
	return getScriptingView(group, id) ?? svc?.getView?.(group, id) ?? null;
}

/** The background Console.py uses for both the window and the output area. */
const consoleBackground = () => new Color(0, 0, 0, 200);

/** GemRB call shim: run `svc[name](...)` or log that the seam is missing. */
function callSeam(svc, name, ...args) {
	const fn = svc?.[name];
	if (typeof fn !== "function") {
		Log(LogLevel.ERROR, "Console", "{} seam missing; command dropped", name);
		return undefined;
	}
	return fn(...args);
}

/** The first selected PC (GameGetFirstSelectedPC); null when nothing is selected. */
function firstPC(svc) {
	return svc.gameGetFirstSelectedPC?.() ?? null;
}

/**
 * OnLoad (Console.py:12–31) — the console window: invisible borderless black
 * panel (`WIN_CON`), the history label plus area, the Console control replacing
 * control 0 (it takes the history TextArea) and the autoscrolling output area
 * aliased as `CONSOLE`, 1 (the target of Exec's appends).
 */
export function onLoad(svc) {
	const consoleWin = svc.loadWindow(0, "console", CONSOLE_POS);
	if (!consoleWin) {
		Log(LogLevel.ERROR, "Console", "OnLoad: window 0 of pack console not found");
		return null;
	}
	consoleWin.setFlags(
		ViewFlags.Invisible | WindowFlags.Borderless | WindowFlags.AlphaChannel,
		BitOp.OR,
	);
	consoleWin.setFlags(WindowFlags.DestroyOnClose, BitOp.NAND);
	viewAddAlias(consoleWin, "WIN_CON", 0);
	consoleWin.setBackground(null, consoleBackground());

	const histLabel = consoleWin.getControl(2);
	if (histLabel) histLabel.setText("History:");
	else Log(LogLevel.ERROR, "Console", "OnLoad: no history label (control 2)");

	const hist = consoleWin.getControl(3);
	const console = replaceSubview(consoleWin, 0, (id, frame) =>
		createView(id, ViewType.CONSOLE, frame, svc, {
			textArea: hist,
			consoleServices: consoleServices(svc),
		}),
	);
	if (console) {
		viewAddAlias(console, "CONSOLE_CTL", 1);
		consoleWin.setEventHandler(WindowAction.GainedFocus, () => console.setFocus());
	} else {
		Log(LogLevel.ERROR, "Console", "OnLoad: the Console control was not created");
	}

	const consoleOut = consoleWin.getControl(1);
	if (consoleOut) {
		// Console.py:29 passes no second argument, and SetFlags' default op is SET
		// (GUIScript.cpp:2291–2298; the doc block at :2281 spells it out: "defaults to SET"): the authored CHU flag word is *replaced*, not
		// extended. RS-6 — the port OR-ed the bit in here and in MessageWindow.js, so a
		// console area whose CHU record already carried a bit kept it.
		consoleOut.setFlags(TextAreaFlags.AutoScroll, BitOp.SET);
		viewAddAlias(consoleOut, "CONSOLE", 1);
		consoleOut.setBackground(null, consoleBackground());
	} else {
		Log(LogLevel.ERROR, "Console", "OnLoad: no console output (control 1)");
	}
	return consoleWin;
}

/** ToggleConsole (Console.py:33–41) — close when visible, otherwise focus. */
export function toggleConsole(svc) {
	const consoleWin = getView("WIN_CON", 0, svc);
	if (!consoleWin) {
		// outside of a game
		Log(LogLevel.DEBUG, "Console", "ToggleConsole: no WIN_CON (outside a game)");
		return;
	}
	if (consoleWin.isVisible()) consoleWin.close();
	else consoleWin.focus();
}

/** GemRB.ConsoleWindowLog (GUIScript.cpp) — the debug() shorthand's call. */
function consoleWindowLog(svc, level) {
	callSeam(svc, "consoleWindowLog", level);
}

/** gps (Console.py:44–45) — print one player stat to the captured output. */
function gps(svc, write, stat, base = 0) {
	const value = callSeam(svc, "getPlayerStat", firstPC(svc), stat, base);
	if (value !== undefined) write(`${value}\n`);
}

/** sps (Console.py:47–48). */
function sps(svc, stat, value, pcf = 1) {
	callSeam(svc, "setPlayerStat", firstPC(svc), stat, value, pcf);
}

/** mta (Console.py:50–51). */
function mta(svc, area) {
	callSeam(svc, "moveToArea", area);
}

/** debug (Console.py:53–54). */
function debug(svc, level) {
	consoleWindowLog(svc, level);
}

/** cast (Console.py:56–59) — cast through the quick-spell slot, then reinit. */
function cast(svc, spellRes) {
	const pc = firstPC(svc);
	callSeam(svc, "spellCast", pc, -3, 0, spellRes);
	// reinit just in case; wall of moonlight needs it
	callSeam(svc, "spellCast", pc, -1, 0);
}

/** cc (Console.py:61–62). */
function cc(svc, cre, px = -1, py = -1) {
	callSeam(svc, "createCreature", firstPC(svc), cre, px, py);
}

/** ci (Console.py:64–65). */
function ci(svc, item, c0 = 1, c1 = 0, c2 = 0, slot = -1) {
	callSeam(svc, "createItem", firstPC(svc), item, slot, c0, c1, c2);
}

/** cv (Console.py:67–68). */
function cv(svc, varName, context = "GLOBAL") {
	callSeam(svc, "checkVar", varName, context);
}

/** ex (Console.py:70–71). */
function ex(svc, cmd, runner = 0) {
	callSeam(svc, "executeString", cmd, runner);
}

/** ev (Console.py:73–74). */
function ev(svc, trigger) {
	callSeam(svc, "evaluateString", trigger);
}

/**
 * consoleScope (Console.py:44–74) — the shorthands bound for one evaluation.
 * Upstream they are module globals of the evaluated code; the JS evaluator
 * receives them as its sandbox globals. `write` is Exec's output capture.
 */
export function consoleScope(svc, write = () => {}) {
	return {
		// `print` is what upstream's redirected sys.stdout captures (Console.py:94–105).
		print: (...args) => write(`${args.map((value) => String(value)).join(" ")}\n`),
		gps: (stat, base) => gps(svc, write, stat, base),
		sps: (stat, value, pcf) => sps(svc, stat, value, pcf),
		mta: (area) => mta(svc, area),
		debug: (level) => debug(svc, level),
		cast: (spellRes) => cast(svc, spellRes),
		cc: (cre, px, py) => cc(svc, cre, px, py),
		ci: (item, c0, c1, c2, slot) => ci(svc, item, c0, c1, c2, slot),
		cv: (varName, context) => cv(svc, varName, context),
		ex: (cmd, runner) => ex(svc, cmd, runner),
		ev: (trigger) => ev(svc, trigger),
	};
}

/** Console services for createView: the history path and Console::Exec. */
export function consoleServices(svc) {
	return {
		gamePath: svc.gamePath,
		runFunction: (moduleName, functionName, params) => {
			if (moduleName !== "Console" || functionName !== "Exec") {
				Log(LogLevel.WARNING, "Console", "runFunction: unknown {}.{}", moduleName, functionName);
				return null;
			}
			return exec(svc, String(params?.[0] ?? ""));
		},
	};
}

/**
 * The console's evaluator — the JS analogue of `eval(cmd, globals(), locals0)`
 * (Console.py:106). Upstream that line is Python's own `eval`: the command is an
 * expression evaluated against the module globals (the shorthand functions) and a
 * `locals0` bag for `module.attr` forms, and `print` writes into the redirected
 * `sys.stdout` the window captures. The port's `scope` is `consoleScope(svc, write)`:
 * each shorthand becomes a parameter, `print` writes through, and the expression's
 * value is returned so `Exec` can hand it back to the console control.
 *
 * Port addition, and the one place the port evaluates source text: a JS engine has no
 * Python `eval`, so the console builds a function from the line. A host with a stricter
 * policy (one that refuses `new Function` outright) can install its own evaluator as
 * `svc.evalConsoleCommand` — the same signature — and `exec` prefers it.
 *
 * @param {string} cmd one console line (an expression)
 * @param {Record<string, unknown>} scope the console's shorthand functions
 * @param {(message: string) => void} write the output capture
 * @returns {unknown} the expression's value
 */
export function evaluateConsoleCommand(cmd, scope = {}, write = () => {}) {
	const names = Object.keys(scope);
	const body = `"use strict";\nreturn (${cmd}\n);`;
	// `new Function`, not eval: the debug console evaluates the typed line exactly as
	// Console.py:106 does with Python's eval. (The old `biome-ignore lint/security/noGlobalEval`
	// here was unused — no rule flags a Function constructor — and biome's
	// `suppressions/unused` turned that into a check error, r2202.)
	const evaluate = new Function(...names, body);
	return evaluate(...names.map((name) => scope[name]));
}

/**
 * Exec (Console.py:85–126) — evaluate one console line, capturing its output
 * into the `CONSOLE`, 1 TextArea as `[color=ffffff]cmd: [/color][color=00ff00]
 * out[/color]` lines; a failed evaluation appends the same header in red and
 * logs the error (upstream writes it to sys.stderr).
 */
export function exec(svc, cmd) {
	const con = getView("CONSOLE", 1, svc);
	// The module's own evaluator is the default; a host may install its own under the
	// same name (the signature is `(cmd, scope, write)`).
	const evaluate = svc.evalConsoleCommand ?? evaluateConsoleCommand;

	let buffer = "";
	const write = (message) => {
		const text = String(message);
		buffer += text;
		if (!buffer.endsWith("\n")) return;
		const out = buffer;
		buffer = "";
		if (out) {
			con?.appendText?.(`[color=ffffff]${cmd}: [/color][color=00ff00]${out}[/color]\n`);
		}
	};

	try {
		return evaluate(cmd, consoleScope(svc, write), write);
	} catch (error) {
		con?.appendText?.(`[color=ffffff]${cmd}: [/color][color=ff0000]${error}[/color]\n`);
		Log(LogLevel.ERROR, "Console", "Exec {}: {}", cmd, error?.message ?? error);
		return undefined;
	}
}
