// r1415 — ResourceManager::GetResource MESSAGE-logs "Searching for '{}'..." on
// entry when not silent (ResourceManager.cpp:189–191), plus the Found/ Couldn't-find
// pair; preferredType sorts its ResourceDesc to the front (:194–204).
// SPDX-License-Identifier: GPL-2.0-or-later
import assert from "node:assert/strict";
import test from "node:test";
import { ResourceManager } from "../src/core/ResourceManager.js";

function mkRm(lines) {
	return new ResourceManager({
		log: (level, owner, msg) => lines.push(`${level} [${owner}] ${msg}`),
	});
}

test("r1415 GetResource logs Searching/Found and prefers preferredType (ResourceManager.cpp:189–229)", () => {
	const lines = [];
	const rm = mkRm(lines);
	const calls = [];
	const mkType = (keyType, ext) => ({
		getKeyType: () => keyType,
		getExt: () => ext,
		create: (s) => ({ s, ext }),
	});
	const types = [mkType(1, "bam"), mkType(2, "itm")];
	rm.searchPath.push({
		getDescription: () => "test-src",
		getResource: (resRef, type) => {
			calls.push(type.getExt());
			return type.getExt() === "bam" ? { fake: true } : null; // only bam exists
		},
	});
	const res = rm.getResource("SWORD", types, false, 2);
	assert.equal(res.ext, "bam", "found via the bam desc");
	assert.deepEqual(calls, ["itm", "bam"], "preferredType 2 (itm) tried first, bam after the miss");
	assert.deepEqual(lines, [
		"MESSAGE [ResourceManager] Searching for 'SWORD'...",
		"MESSAGE [ResourceManager] Found 'SWORD.bam' in 'test-src'.",
	]);
	// silent mode: no logs at all
	const quiet = [];
	const rm2 = mkRm(quiet);
	rm2.searchPath.push(rm.searchPath[0]);
	rm2.getResource("SWORD", types, true, 2);
	assert.deepEqual(quiet, []);
	// miss: WARNING Couldn't find
	const miss = [];
	const rm3 = mkRm(miss);
	rm3.searchPath.push({ getDescription: () => "empty", getResource: () => null });
	assert.equal(rm3.getResource("NOPE", types, false), null);
	assert.deepEqual(miss, [
		"MESSAGE [ResourceManager] Searching for 'NOPE'...",
		"WARNING [ResourceManager] Couldn't find 'NOPE'... Tried NOPE.bam NOPE.itm",
	]);
});

test("r1415 GetResourceStream logs Found MESSAGE / Couldn't-find ERROR (ResourceManager.cpp:166–183)", () => {
	const lines = [];
	const rm = mkRm(lines);
	rm.searchPath.push({
		getDescription: () => "src",
		getResource: (resRef, type) => (resRef === "AR0100" ? { stream: true } : null),
	});
	assert.ok(rm.getResourceStream("AR0100", 5, false));
	assert.equal(rm.getResourceStream("NOPE", 5, false), null);
	assert.deepEqual(lines, [
		"MESSAGE [ResourceManager] Found 'AR0100.wfx' in 'src'.", // class ID 5 → wfx
		"ERROR [ResourceManager] Couldn't find 'NOPE.wfx'.",
	]);
});
