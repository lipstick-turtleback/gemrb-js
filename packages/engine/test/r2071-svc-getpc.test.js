// r2071 pins: FA-23 slice 5 — `getPC`, the store's own shopper law, and the binding it reads.
//
// Upstream `GetPC()` exists exactly once, in GUISTORE.py:990–1008: it returns
// `GemRB.GameGetSelectedPCSingle()` and, when the shopper changes, resets the four row
// indices, closes the right-hand bag and unselects the marked rows. Everywhere else the
// GUI scripts call the binding directly (`GUIRECCommon.py:57,123`, `InventoryCommon.py:35`,
// `bg2/GUIINV.py:108`, `PaperDoll.py:331`, …). The port had flattened all 42 sites onto a
// facade-level `svc.getPC` that existed nowhere, so each one was a silent `undefined`:
// the store panes lost their shopper and the inventory/records pages their PC.
//
// The source-shape half of this pin is a text scan on purpose: the behaviour it guards is
// already exercised by `r1666`/`r1690`/`gui-inventory`/`gui-records`, but nothing there can
// see a *new* call site added later with the old spelling.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const ROOT = new URL("../src/GUIScripts/", import.meta.url);

function stripComments(source) {
	return source.replaceAll(/\/\*[\s\S]*?\*\//g, "").replaceAll(/\/\/.*$/gm, "");
}

function guiScriptSources() {
	const out = [];
	for (const dir of ["", "iwd2", "pst"]) {
		const path = new URL(dir ? `${dir}/` : "", ROOT);
		for (const file of readdirSync(path)) {
			if (!file.endsWith(".js")) continue;
			out.push([
				`${dir ? `${dir}/` : ""}${file}`,
				stripComments(readFileSync(new URL(file, path), "utf8")),
			]);
		}
	}
	return out;
}

test("GETPC-1: no GUI script reads a facade-level getPC — only the Game or the binding", () => {
	const offenders = [];
	for (const [name, source] of guiScriptSources()) {
		for (const m of source.matchAll(/(?:svc|services|svcInner|self)\.getPC\b(?!Stats)/g)) {
			const line = source.slice(0, m.index).split("\n").length;
			offenders.push(`${name}:${line}`);
		}
	}
	assert.deepEqual(offenders, []);
});

test("GETPC-2: GUISTORE's shopper law reads GemRB.GameGetSelectedPCSingle (GUISTORE.py:994)", () => {
	const source = stripComments(readFileSync(new URL("GUISTORE.js", ROOT), "utf8"));
	const body = source.slice(source.indexOf("function storePC("));
	const head = body.slice(0, body.indexOf("if (!previousPC)"));
	assert.match(head, /svc\.GameGetSelectedPCSingle\?\.\(\)/, "storePC reads the binding");
	// :996–1003 — a changed shopper resets the four indices and drops the right-hand store.
	const tail = body.slice(body.indexOf("if (previousPC === pc)"));
	assert.match(tail, /RightIndex/, "the reset covers RightIndex");
	assert.match(tail, /TopIndex/, "the reset covers TopIndex");
	assert.match(tail, /closeRighthandStore\(svc\)/, "the reset closes the right-hand bag store");
});

test("GETPC-3: a store window seeds its own shopper, so no stale PC fires a reset (r2071)", () => {
	const source = stripComments(readFileSync(new URL("GUISTORE.js", ROOT), "utf8"));
	const open = source.slice(source.indexOf("export function openStoreWindow("));
	const body = open.slice(0, open.indexOf("\n}\n"));
	assert.match(
		body,
		/resetStorePC\(\)/,
		"openStoreWindow clears PreviousPC before the first read (GUISTORE.py:993–1007)",
	);
});
