// SPDX-License-Identifier: GPL-2.0-or-later
// The host bags must not shadow the engine facade's bindings.
//
// `windowServices` and `hudServices` are `{ ...eng.guiScriptSvc(), ...host }`: the engine's
// GUI-script bindings come first and the host's own members are spread over them. A host member
// whose name a binding already carries therefore *replaces* the engine's law for every script bound
// with that bag — the defect shape r2097 found (`executeString` fed the trigger evaluator) and the
// r2109 round removed four of. This test keeps the shape from coming back: it parses the two bags
// and the facade's member names straight out of the sources and fails on any new overlap beyond the
// shrink-only `SHADOWED` list below.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const ROOT = new URL("../../", import.meta.url);

const read = (path) => readFileSync(new URL(path, ROOT), "utf8");

/** Drop `//` and `/* *\/` comments, keeping strings (and their braces) intact. */
function stripComments(source) {
	let out = "";
	let quote = null;
	for (let i = 0; i < source.length; i++) {
		const ch = source[i];
		if (quote) {
			out += ch;
			if (ch === "\\") {
				out += source[i + 1] ?? "";
				i++;
			} else if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") {
			quote = ch;
			out += ch;
			continue;
		}
		if (ch === "/" && source[i + 1] === "/") {
			while (i < source.length && source[i] !== "\n") i++;
			out += "\n";
			continue;
		}
		if (ch === "/" && source[i + 1] === "*") {
			i += 2;
			while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) i++;
			i++;
			out += " ";
			continue;
		}
		out += ch;
	}
	return out;
}

/** The text between the `{` that opens an object literal and its matching `}`. */
function objectBody(source, marker) {
	const at = source.indexOf(marker);
	assert.ok(at >= 0, `the source still contains ${marker}`);
	const start = source.indexOf("{", at);
	let depth = 0;
	let quote = null;
	for (let i = start; i < source.length; i++) {
		const ch = source[i];
		if (quote) {
			if (ch === "\\") i++;
			else if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") quote = ch;
		else if (ch === "{") depth++;
		else if (ch === "}") {
			depth--;
			if (depth === 0) return source.slice(start + 1, i);
		}
	}
	assert.fail(`unterminated object literal after ${marker}`);
}

/** The member names of an object literal's body: entries at brace depth 0. */
function memberNames(body) {
	const names = new Set();
	let depth = 0;
	let quote = null;
	for (let i = 0; i < body.length; i++) {
		const ch = body[i];
		if (quote) {
			if (ch === "\\") i++;
			else if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'" || ch === "`") quote = ch;
		else if (ch === "{" || ch === "[" || ch === "(") depth++;
		else if (ch === "}" || ch === "]" || ch === ")") depth--;
		else if (ch === "\n" && depth === 0) {
			const rest = body.slice(i);
			// `name: …`, `name (…)` and the accessor forms `get name ()` / `set name (v)`
			// / `async name (…)` — the facade's `game` is a getter, so a plain
			// `name` match alone would report it missing (r2110).
			const m =
				/^\n[ \t]*([A-Za-z_$][\w$]*)[ \t]*(?=[:(,])/.exec(rest) ??
				/^\n[ \t]*(?:get|set|async|static)[ \t]+([A-Za-z_$][\w$]*)[ \t]*(?=[:(])/.exec(rest);
			if (m) names.add(m[1]);
		}
	}
	return names;
}

/**
 * The overlaps that exist on purpose today — a shrink-only list, like the `svc.*` census's
 * allowlist. Two groups:
 *
 * - the injection hooks the facade itself looks up (`guiHooks.windowServices?.<name>`):
 *   `loadWindow`, `gs`, `playSound`, `saveConfig` — the host *is* the implementation there, and
 *   the facade's own member is the fallback for a headless boot;
 * - members written against a service the engine cannot own (filesystem reload, screen mode,
 *   logging, EE-only magnifier, the journal editor's window refresh): `game` (the same Game
 *   instance), `gs` (the GUIScript module facade), `getFont`/`getScrollbarTemplate`/`getSpell`/
 *   `getSystemVariable`/`getOption`/`setOption`/`setFullScreen`/`setTimedEvent`/`loadGame`/
 *   `canLevelUp`/`gameSwapPCs`/`getGUIFlags`/`gamePause`/`createString`/`RevealArea`/`SetMapnote`/
 *   `displayString`/`toggleRevealDetails`/`getVar`/`setVar`/`setToken`, plus the journal six
 *   (`GetJournalSize`/`GetJournalEntry`/`SetJournalEntry`/`updateJournalNote`, and `GetGameVar`/
 *   `SetGlobal` beside them) which are *not* plain forwards: they read through `eng.guiScript` and
 *   keep the journal window refreshed (FA-77 — deleting them emptied the entry the editor stores).
 *   Every one still needs a read against its facade counterpart before it stays here — r2109
 *   removed the four that merely forwarded to the engine, and the rest are the queue.
 *
 * A name that leaves the host must leave this list in the same round.
 */
const SHADOWED = [
	"canLevelUp",
	"createString",
	"displayString",
	"game",
	"gamePause",
	"gameSwapPCs",
	"getFont",
	"getGUIFlags",
	"getOption",
	"getScrollbarTemplate",
	"getSpell",
	"getSystemVariable",
	"getVar",
	"gs",
	"loadGame",
	"loadWindow",
	"playSound",
	"saveConfig",
	"setFullScreen",
	"setOption",
	"setTimedEvent",
	"setToken",
	"setVar",
	"toggleRevealDetails",
];

test("the host bags carry no member that shadows an engine GUI-script binding", () => {
	const boot = stripComments(read("packages/engine/src/boot.js"));
	const host = stripComments(read("apps/game/gui-window.js"));
	const bindings = stripComments(read("packages/engine/src/plugins/GUIScript/GUIScript.js"));

	const facade = memberNames(objectBody(boot, "const svc = {"));
	const pyBindings = memberNames(objectBody(bindings, "const PY_BINDINGS = Object.freeze({"));
	// A parser that silently stops matching would make the test vacuous.
	assert.ok(facade.size > 80, `the facade parser found its members (${facade.size})`);
	assert.ok(pyBindings.size > 200, `the binding parser found its names (${pyBindings.size})`);

	const engineNames = new Set([...facade, ...pyBindings]);
	const hostMembers = new Set();
	for (const marker of ["const hostWindowServices = {", "const hudServices = hud && {"]) {
		for (const name of memberNames(objectBody(host, marker))) hostMembers.add(name);
	}

	const shadows = [...hostMembers].filter((name) => engineNames.has(name)).sort();
	assert.deepEqual(shadows, SHADOWED);
});
