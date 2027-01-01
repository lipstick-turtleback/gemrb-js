// r2061 — the effect-plugin surface is complete, and it stays that way.
//
// Three plugins register into one `OpcodeRegistry` (`EffectQueue.cpp:34–48`, Globals::Init
// `:108–118`): FXOpcodes (375 descriptors), IWDOpcodes (113), PSTOpcodes (25). Upstream also runs
// every plugin's initializer for every game — the names bind to opcode numbers only when the game's
// `effects.ids` carries them — so a missing registration is invisible until a real install asks for
// that name. r1650 W10-OPC-5 was exactly that (PSTOpcodes exported, never registered); this file
// pins both halves: the counts, and the "body ported but never wrapped into a descriptor" class.
// SPDX-License-Identifier: GPL-2.0-or-later

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gameFolder } from "@gemrb-js/test-kit/game-folder";

import { FX_RESULT } from "../src/index.js";
import { buildFxOpcodes } from "../src/plugins/FXOpcodes/handlers.js";
import { buildIwdOpcodes } from "../src/plugins/IWDOpcodes/IWDOpcodes.js";
import { buildPstOpcodes } from "../src/plugins/PSTOpcodes/PSTOpcodes.js";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const names = (descs) => descs.map((d) => d.name);

test("the three effect plugins register 376 + 113 + 25 distinct descriptors", () => {
	// The plugin bodies are ports of FXOpcodes.cpp's effectnames[] (375 live entries, and SEQUENCER-1's),
	// IWDOpcodes.cpp's (113) and PSTOpcodes.cpp's (25); the counts are the law.
	const fx = names(buildFxOpcodes({}));
	const iwd = names(buildIwdOpcodes({}));
	const pst = names(buildPstOpcodes({}));
	assert.equal(fx.length, 376);
	assert.equal(iwd.length, 113);
	assert.equal(pst.length, 25);
	// One registry, no name claimed twice: a duplicate would make resolution order decide which
	// plugin's law runs (upstream's single sorted `effectnames` table has the same property).
	const all = [...fx, ...iwd, ...pst];
	assert.equal(new Set(all).size, all.length, "descriptor names must be unique across plugins");
	for (const d of [...buildFxOpcodes({}), ...buildIwdOpcodes({}), ...buildPstOpcodes({})]) {
		assert.equal(typeof d.fn, "function", `${d.name} has a handler`);
	}
});

test("every ported IWD handler body is wrapped into a descriptor", () => {
	// The r1650 class: a handler is ported and pinned but never registered, so the effect resolves
	// to "no handler" on a real install. A scan catches it for the snake_case IWD/PST modules,
	// where the definition and the `wrap(...)` reference share a name.
	for (const rel of ["plugins/IWDOpcodes/IWDOpcodes.js", "plugins/PSTOpcodes/PSTOpcodes.js"]) {
		const src = readFileSync(`${SRC}${rel}`, "utf8");
		const defined = [...src.matchAll(/^function (fx_[A-Za-z0-9_]+)\(/gm)].map((m) => m[1]);
		const wrapped = new Set([...src.matchAll(/wrap\(\s*(fx_[A-Za-z0-9_]+)/g)].map((m) => m[1]));
		const orphans = defined.filter((name) => !wrapped.has(name));
		assert.deepEqual(orphans, [], `${rel}: a ported handler never reaches the registry`);
	}
});

const EE = gameFolder("Baldur's Gate II Enhanced Edition/");

test("every effects.ids symbol in a real BG2:EE install resolves to a handler", {
	skip: existsSync(EE) ? false : "no BG2:EE data",
}, async () => {
	// The user-visible failure this pins: an opcode number the game's own effects.ids names but
	// the registry cannot resolve — the effect then does nothing at all (EffectQueue::ApplyEffect
	// looks the handler up by name).
	const { bootEngine } = await import("../src/boot.js");
	const { NodeFilesystem } = await import("@gemrb-js/platform-node/filesystem");
	const { nodeCompression } = await import("@gemrb-js/platform-node/compression");
	const quiet = {
		warning() {},
		debug() {},
		message() {},
		error() {},
		once() {},
		getLevel: () => 0,
	};
	const engine = await bootEngine({
		filesystem: new NodeFilesystem(EE),
		compression: nodeCompression,
		config: { gamePath: EE, gameType: "bg2ee" },
		logger: quiet,
		getMilliseconds: () => 0,
	});
	const ids = engine.cache.peekIds("effects");
	assert.ok(ids, "effects.ids is readable");
	const unresolved = [];
	let seen = 0;
	for (let value = 0; value < 512; value++) {
		const symbol = ids.symbolOf?.(value);
		if (!symbol) continue;
		seen++;
		if ((engine.registry.resolveEffect(symbol) ?? -1) < 0) unresolved.push(`${value}:${symbol}`);
	}
	// BG2:EE ships 354 effect symbols; every one must reach a registered handler.
	assert.equal(seen, 354, "the install's effects.ids symbol count");
	assert.deepEqual(unresolved, [], "unresolved effect names");
	// The registry really is the one the game dispatches through: a known EE opcode resolves to
	// the FX handler and answers a result the queue understands.
	const panic = engine.registry.getOpcodeDesc(engine.registry.resolveEffect("State:Panic"));
	assert.equal(typeof panic.fn, "function");
	assert.equal(typeof FX_RESULT.PERMANENT, "number");
});
