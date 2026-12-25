// SPDX-License-Identifier: GPL-2.0-or-later
// Pins docs/engine/mechanics/interface/guiscript-bindings.md § "What the port's table holds":
// the *runtime* half of the binding table, as distinct from the name set its sibling test
// compares. `installPythonBindings` is one pass over `PY_BINDINGS` at install time
// (GUIScript.js:4829–4836) and it decides the call shape per entry — a function entry is
// called with the facade first (the port's `(gs, …)` convention), a string entry is resolved
// by `callAlias` at *call* time (GUIScript.js:4796–4809), which is what lets a seam appear on
// the facade after the install. A missing seam is logged, never a silent no-op: upstream
// `Log(ERROR, "GUIScript", "Missing function: {} from {}", …)` (GUIScript.cpp:13420–13424) and
// the port's `"<name>: the facade has no '<seam>' seam; the call does nothing"`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { LogLevel } from "../../../packages/engine/src/core/Logging/Logger.js";
import {
	addLogWriter,
	getMainLogLevel,
	removeLogWriter,
	setMainLogLevel,
	toggleLogging,
} from "../../../packages/engine/src/core/Logging/Logging.js";
import {
	installPythonBindings,
	PY_BINDINGS,
} from "../../../packages/engine/src/plugins/GUIScript/GUIScript.js";

/**
 * Collect the engine's own log lines while `fn` runs. The main gate is `msg.level >= LL`
 * (Logging.cpp:80), so the level is opened to INTERNAL for the duration and restored after.
 * @param {() => void} fn the code under test
 */
function captureLog(fn) {
	const lines = [];
	const writer = {
		writeLogMessage(message) {
			lines.push(message);
		},
		flush() {},
	};
	toggleLogging(true);
	addLogWriter(writer);
	const previous = getMainLogLevel();
	setMainLogLevel(LogLevel.INTERNAL);
	try {
		fn();
		return lines;
	} finally {
		setMainLogLevel(previous);
		removeLogWriter(writer);
	}
}

test("installPythonBindings is one pass over the table and returns the same facade", () => {
	const svc = {};
	const installed = installPythonBindings(svc);
	assert.equal(installed, svc, "the same object comes back, so a caller can chain");
	assert.deepEqual(Object.keys(svc).sort(), Object.keys(PY_BINDINGS).sort());
	assert.equal(typeof svc.GetSelectedSize, "function");
});

test("a function entry is called with the facade first — the port's `(gs, …)` convention", () => {
	const svc = installPythonBindings({});
	// `GetSelectedSize: (gs) => gs.game?.selected?.length ?? 0` reads the facade, not an argument.
	svc.game = { selected: ["a", "b", "c"] };
	assert.equal(svc.GetSelectedSize(), 3, "three selected actors, read off the facade");
	svc.game.selected = [];
	assert.equal(svc.GetSelectedSize(), 0, "and the same binding follows the facade");
	delete svc.game;
	assert.equal(svc.GetSelectedSize(), 0, "no game yet: the `?? 0` default");
});

test("a string entry resolves its seam at call time, so a seam added after install works", () => {
	const svc = installPythonBindings({});
	assert.equal(typeof svc.SetToken, "function", "the alias exists before its seam does");

	const calls = [];
	svc.setToken = function (...args) {
		calls.push({ self: this, args });
		return "resolved";
	};
	assert.equal(svc.SetToken("TOKEN_GOLD", 7), "resolved");
	assert.deepEqual(
		calls,
		[{ self: svc, args: ["TOKEN_GOLD", 7] }],
		"arguments and `this` pass through",
	);

	// The lookup is per call, not cached at install: replacing the seam is seen at once.
	svc.setToken = () => "replaced";
	assert.equal(svc.SetToken("TOKEN_GOLD", 7), "replaced");
});

test("a facade without the seam logs the refusal by name and returns undefined (rule 12)", () => {
	const svc = installPythonBindings({});
	let returned = "not called";
	const lines = captureLog(() => {
		returned = svc.SetToken("TOKEN_GOLD", 7);
	});
	assert.equal(returned, undefined, "the call does nothing");
	assert.equal(lines.length, 1, "and says so exactly once");
	assert.equal(lines[0].level, LogLevel.ERROR);
	assert.equal(lines[0].owner, "GUIScript");
	assert.match(
		String(lines[0].message),
		/SetToken: the facade has no 'setToken' seam; the call does nothing/u,
	);
});

const ORACLE = new URL(
	"../../../_refs_/gemrb-master/gemrb/plugins/GUIScript/GUIScript.cpp",
	import.meta.url,
);
const absent = !existsSync(ORACLE) && "GemRB checkout absent";

test("every METH_NOARGS row takes no script argument — the flag and the port agree", {
	skip: absent,
}, () => {
	// The oracle's flag column, read from the rows themselves (GUIScript.cpp:12810–13097).
	const noArgs = [
		...readFileSync(ORACLE, "utf8").matchAll(/^\tMETHOD\(([A-Za-z0-9_]+), METH_NOARGS\),/gmu),
	].map((match) => match[1]);
	assert.equal(noArgs.length, 26, "26 of the 279 rows are METH_NOARGS");

	const portSource = readFileSync(
		new URL("../../../packages/engine/src/plugins/GUIScript/GUIScript.js", import.meta.url),
		"utf8",
	);
	const shape = new Map();
	for (const name of noArgs) {
		const impl = PY_BINDINGS[name];
		assert.ok(impl !== undefined, `${name} is a key of the port's table`);
		if (typeof impl === "string") {
			shape.set(name, "alias");
			continue;
		}
		// `(gs) => …` is arity 1 and `() => …` arity 0; anything above that would demand an
		// argument from a script that upstream gives none.
		assert.ok(impl.length <= 1, `${name} declares no script argument`);
		shape.set(name, portSource.includes(`\t${name}: (`) ? "inline" : "bare");
	}
	const tally = (kind) => [...shape.values()].filter((value) => value === kind).length;
	assert.deepEqual(
		[tally("inline"), tally("bare"), tally("alias")],
		[10, 3, 13],
		"10 inline arrows, 3 bare references and 13 facade aliases",
	);
	// Of the ten arrows, one declares no parameter at all and nine name the facade; both
	// shapes are arity 0 for the script, and the page quotes the split. Round 38 moved
	// CloseRighthandStore from `() =>` to `(gs) =>`: upstream's row is METH_NOARGS
	// (GUIScript.cpp:12825), but its body saves the open bag through `gamedata->SaveStore`
	// (:6707), and the port's `gs` is how that store is reached (STORE17-F10).
	const declared = [...shape]
		.filter(([, kind]) => kind === "inline")
		.map(([name]) => PY_BINDINGS[name].length);
	assert.deepEqual(
		[declared.filter((n) => n === 0).length, declared.filter((n) => n === 1).length],
		[1, 9],
		"one `() => …` and nine `(gs) => …`",
	);
});
