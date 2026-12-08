// r2062 — every seam the effect plugins read must exist on the boot's effect context.
//
// The class (lessons-learned r1708 / rule 12): a handler calls `ctx.something?.(…)`, the boot never
// supplies `something`, and the law is dead — silently, because the optional call is the only trace.
// r2060 fixed one instance (`useAsLibrary` as a value); this round found two more by scanning the
// three opcode plugins against what boot supplies: `playMovie` (FXOpcodes.cpp:4983, so opcode 0x98
// did nothing in every game) and `setMoveViewPort` (PSTOpcodes' fx_move_view). The scan is the pin.
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { FX_RESULT } from "../src/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const PLUGINS = [
	"plugins/FXOpcodes/handlers.js",
	"plugins/IWDOpcodes/IWDOpcodes.js",
	"plugins/PSTOpcodes/PSTOpcodes.js",
];

/** Strip `//` line comments and `/* … *&#47;` blocks so a comment cannot supply or demand a seam. */
function stripComments(src) {
	return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** The keys of the object literal that starts at `src.indexOf(header)`. */
function literalKeys(src, header) {
	const start = src.indexOf(header);
	if (start === -1) return [];
	const open = src.indexOf("{", start);
	let depth = 0;
	let end = open;
	for (let i = open; i < src.length; i++) {
		if (src[i] === "{") depth++;
		else if (src[i] === "}") {
			depth--;
			if (depth === 0) {
				end = i;
				break;
			}
		}
	}
	const body = src.slice(open + 1, end);
	const keys = new Set();
	// top-level `name:` entries only (nested objects belong to their own key)
	let level = 0;
	for (const line of body.split("\n")) {
		const trimmed = line.trim();
		const atTop = level === 0;
		if (atTop) {
			const m = trimmed.match(/^([A-Za-z_$][\w$]*)\s*:/);
			if (m) keys.add(m[1]);
		}
		for (const ch of line) {
			if (ch === "{" || ch === "[" || ch === "(") level++;
			else if (ch === "}" || ch === "]" || ch === ")") level--;
		}
	}
	return [...keys];
}

test("every ctx seam the opcode plugins read is supplied by boot (or by the plugin default)", () => {
	const boot = stripComments(readFileSync(`${SRC}boot.js`, "utf8"));
	const supplied = new Set();
	// `fxctx.NAME = …` assignments
	for (const m of boot.matchAll(/fxctx\.([A-Za-z_$][\w$]*)\s*=/g)) supplied.add(m[1]);
	// the key list the boot copies out of fxServices (`for (const key of ["createEffect", …])`)
	for (const m of boot.matchAll(/^\s*"([A-Za-z_$][\w$]*)",\s*(?:\/\/.*)?$/gm)) supplied.add(m[1]);
	// the effect context's own literal (`const fxctx = { … }`) and the fxServices literal that
	// the key list above copies from
	for (const key of literalKeys(boot, "const fxctx = {")) supplied.add(key);
	for (const key of literalKeys(boot, "const fxServices = {")) supplied.add(key);
	// each plugin's own default context (`const c = { … }`) fills the rest
	for (const rel of PLUGINS) {
		const src = stripComments(readFileSync(`${SRC}${rel}`, "utf8"));
		for (const key of literalKeys(src, "const c = {")) supplied.add(key);
	}

	const missing = [];
	for (const rel of PLUGINS) {
		const src = stripComments(readFileSync(`${SRC}${rel}`, "utf8"));
		const used = new Set([...src.matchAll(/\bctx\.([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));
		for (const name of used) if (!supplied.has(name)) missing.push(`${rel}: ctx.${name}`);
	}
	assert.deepEqual(missing, [], "a handler reads a seam nothing supplies");
});

test("fx_play_movie plays the effect's Resource (FXOpcodes.cpp:4985)", () => {
	// Upstream: core->PlayMovie(fx->Resource) then FX_NOT_APPLIED — an instant effect that must not
	// stick. Before r2062 `ctx.playMovie` had no supplier, so the movie never played.
	const played = [];
	const desc = buildFxOpcodes({ playMovie: (ref) => played.push(ref) }).find(
		(d) => d.name === "PlayMovie",
	);
	assert.ok(desc, "the descriptor is registered");
	assert.equal(desc.fn(null, null, { Resource: "BISLIVER" }), FX_RESULT.NOT_APPLIED);
	assert.deepEqual(played, ["BISLIVER"]);
});

test("fx_move_view scrolls the viewport with the effect's position and speed (PSTOpcodes)", () => {
	// PSTOpcodes.cpp:1108–1116 — core->timer.SetMoveViewPort(fx->Pos, fx->Parameter1, true).
	const calls = [];
	const map = {};
	const desc = buildPstOpcodes({
		getGame: () => ({ getCurrentArea: () => map }),
		setMoveViewPort: (p, speed, center) => calls.push([p, speed, center]),
	}).find((d) => d.name === "MoveView");
	assert.ok(desc, "the descriptor is registered");
	const pos = { x: 1200, y: 900 };
	desc.fn(null, null, { Pos: pos, Parameter1: 40 });
	assert.deepEqual(calls, [[pos, 40, true]]);
});
