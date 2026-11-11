// Script (.bcs) loader seam: the ported stand-in for GemRB's
// gamedata->GetScriptScheduler / LoadScript path (Scriptable.cpp:136 →
// GameScript ctor). Area boot pre-loads every placed actor's script; the
// ChangeAIScript action (Actions.cpp:897–905) can install a script the boot
// never saw, so the scheduler-backed loader has to be a lazily-peekable,
// async-loading seam — same shape as createSpellLoader (spells.js):
// `peek(resRef)` answers synchronously (undefined = never asked) and
// `load(resRef)` starts the fetch and resolves the compiled script (null =
// silent miss, cached). One CompiledScript instance per resRef is shared by
// all scriptables (ScriptScheduler hands the same GameScript to everyone).
// SPDX-License-Identifier: GPL-2.0-or-later

import { LOG_LEVEL, parseBcs, TYPE_BY_EXT } from "@grb/core";

import { CompiledScript } from "./script-runner.js";

// ARE/CRE script slots spell "no script" three ways: empty, "0", and
// (in GemRB-authored data) "NONE".
const NO_SCRIPT = new Set(["", "0", "NONE"]);

/** @param {unknown} ref */
export function isRealResRef(ref) {
	return typeof ref === "string" && !NO_SCRIPT.has(ref.toUpperCase());
}

/**
 * @param {import("@grb/core").ResourceScheduler} scheduler
 * @param {{ emit?: (msg: string, level?: number) => void }} [opts]
 * @returns {{
 *   peek: (resRef: string) => CompiledScript | null | undefined,
 *   load: (resRef: string) => Promise<CompiledScript | null>,
 *   loadCompiled: (resRef: string) => Promise<CompiledScript | null>,
 * }}
 */
export function createScriptLoader(scheduler, { emit = () => {} } = {}) {
	/** @type {Map<string, CompiledScript | null>} */
	const cache = new Map();

	/** @returns {CompiledScript | null | undefined} undefined = never asked */
	function peek(resRef) {
		if (!isRealResRef(resRef)) return null;
		return cache.get(resRef.toUpperCase());
	}

	/**
	 * Async load with cache; a scheduler miss is silent (resolve null) —
	 * "a dangling script ref is inert (GemRB logs not found and moves on)".
	 */
	async function load(resRef) {
		if (!isRealResRef(resRef)) return null;
		const key = resRef.toUpperCase();
		if (cache.has(key)) return cache.get(key);
		let compiled = null;
		try {
			const bytes = await scheduler.getBytes(key, TYPE_BY_EXT.bcs);
			// A scheduler miss is silent and *cached* — ChangeAIScript's
			// peek/hold seam must be able to release on the next pass
			// (a dangling script ref is inert; GemRB logs and moves on).
			if (!bytes || bytes.length === 0) {
				cache.set(key, null);
				return null;
			}
			const parsed = parseBcs({ name: key, bytes });
			if (parsed.blocks.length > 0) {
				compiled = new CompiledScript(parsed);
				compiled.resRef = key;
			}
		} catch (err) {
			// a dangling script ref is inert (GemRB logs "not found" and moves on)
			emit(`script ${key} not loaded: ${err.message}`, LOG_LEVEL.WARNING);
		}
		cache.set(key, compiled);
		return compiled;
	}

	return { peek, load, loadCompiled: load };
}
