// GemRB port metadata (generated)
// Upstream: core/EffectQueue.cpp core/EffectQueue.h
// Purpose: Effect opcode registration and name resolution.
// Readiness: 99% (partial)
// Priority: wave 1
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the GemRB opcode registry — the Globals singleton +
// EffectDesc + name↔opcode resolution from core/EffectQueue.cpp (round 329).
// SPDX-License-Identifier: GPL-2.0-or-later
//
// Upstream keeps a process-wide sorted `effectnames` list (bsearch by name) and
// an `Opcodes[MAX_EFFECTS]` table bound from effects.ids in Globals::Init. This
// is that machinery as an injectable instance (no global state), so an
// EffectQueue's getOpcodeDesc/resolveEffect services can point at a registry.
//
// EffectDesc: { name, fn, flags, opcode (-1 until bound), strref }.
// Resolution is case-insensitive (stricmp), matching the upstream bsearch.

import { GFFlags } from "@gemrb-js/formats/core/globals.js";
import { ieStrRef } from "@gemrb-js/formats/core/ie_types.js";
import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { error, log as Log } from "@gemrb-js/formats/core/Logging/Logging.js";
import { EFFECT_FLAGS, MAX_EFFECTS } from "./EffectQueue.js";

/** EffectDesc (EffectQueue.h:120). */
export function makeEffectDesc(name, fn, flags = 0, opcode = -1) {
	return { name, fn, flags, opcode, strref: ieStrRef.INVALID };
}

/** Globals::Init efftext row scan (EffectQueue.cpp:108–118). */
function lookupEffText(table, opcode) {
	const validName = (name) => {
		const text = String(name);
		return /^[+-]?\d+$/.test(text) && Number(text) === opcode;
	};
	if (typeof table.getRowCount === "function") {
		for (let row = table.getRowCount(); row-- > 0; ) {
			if (validName(table.getRowName(row))) return table.queryFieldAsStrRef(row, 1);
		}
		return ieStrRef.INVALID;
	}
	if (table instanceof Map) {
		if (table.has(opcode) && typeof table.get(opcode) === "number") return table.get(opcode);
		for (const [name, strref] of table) {
			if (validName(name)) return strref;
		}
		return ieStrRef.INVALID;
	}
	if (Array.isArray(table)) {
		for (const row of table) {
			if (Array.isArray(row) && validName(row[0])) return row[1] ?? ieStrRef.INVALID;
		}
		return ieStrRef.INVALID;
	}
	return table[opcode] ?? ieStrRef.INVALID;
}

/**
 * OpcodeRegistry — the Globals singleton (EffectQueue.cpp:34–160).
 * Register handler descriptors, then init() with an effects.ids map to bind
 * names to opcode numbers.
 */
export class OpcodeRegistry {
	constructor() {
		this.effectnames = []; // sorted EffectDesc[]
		this.opcodes = new Array(MAX_EFFECTS).fill(null); // bound EffectDesc per opcode
		this.pstflags = false;
		this.iwd2fx = false;
	}

	/**
	 * EffectQueue_RegisterOpcodes (EffectQueue.cpp:34–48, the Interface::RegisterOpcodes
	 * forwarder at Interface.cpp:4101–4104) — append + sort by name
	 * (case-insensitive), so findEffect can binary-search.
	 */
	registerOpcodes(descs) {
		for (const d of descs) this.effectnames.push(d);
		this._byName = null; // lookup cache is rebuilt lazily
		this.effectnames.sort((a, b) => {
			const an = String(a.name).toUpperCase();
			const bn = String(b.name).toUpperCase();
			return an < bn ? -1 : an > bn ? 1 : 0;
		});
	}

	/** FindEffect (EffectQueue.cpp:50–64) — case-insensitive lookup. */
	findEffect(name) {
		if (name === "" || name == null || this.effectnames.length === 0) return null;
		// Was a linear scan with two toUpperCase() calls per entry on every lookup (22 % of an
		// engine tick in the profile). Same answer — first entry in sorted order wins — via a map.
		if (!this._byName) {
			this._byName = new Map();
			for (const d of this.effectnames) {
				const key = String(d.name).toUpperCase();
				if (!this._byName.has(key)) this._byName.set(key, d);
			}
		}
		const desc = this._byName.get(String(name).toUpperCase()) ?? null;
		if (!desc) Log(LogLevel.WARNING, "EffectQueue", "Couldn't assign effect: {}", name);
		return desc;
	}

	/**
	 * Globals::Init (EffectQueue.cpp:65–123) — bind opcode numbers from the
	 * effects.ids symbol table. `effectsIds` maps opcode → name (Map, object, or
	 * array of [opcode, name]). `efftext` accepts table rows [opcode-name, strref]
	 * or the host's opcode-keyed compatibility map. `hasFeature` resolves flags.
	 */
	init(effectsIds, options = {}) {
		const { efftext = null, hasFeature = () => false, clear = false } = options;
		this.pstflags = hasFeature(GFFlags.PST_STATE_FLAGS);
		this.iwd2fx = hasFeature(GFFlags.ENHANCED_EFFECTS);
		if (effectsIds == null) error("EffectQueue", "A critical scripting file is missing!");
		if (clear) this.opcodes = new Array(MAX_EFFECTS).fill(null);

		const entries =
			effectsIds instanceof Map
				? [...effectsIds.entries()]
				: Array.isArray(effectsIds)
					? effectsIds
					: Object.entries(effectsIds).map(([k, v]) => [Number(k), v]);

		for (const [opcode, rawName] of entries) {
			const i = Number(opcode);
			if (!Number.isInteger(i) || i < 0 || i >= MAX_EFFECTS) {
				Log(LogLevel.ERROR, "EffectQueue", "Invalid effect opcode '{}' for '{}'", opcode, rawName);
				continue;
			}
			const name = String(rawName ?? "");
			if (!name) continue;
			const desc = this.findEffect(name);
			if (!desc)
				error("EffectQueue", "A critical scripting file has an unregistered effect: {}", name);
			this.opcodes[i] = { ...desc };
			// reverse-link the opcode number (skip the *Crash* style '*' entries)
			if (desc.opcode !== -1 && name[0] !== "*" && !clear) {
				error("EffectQueue", "Clashing Opcodes FN: {} vs. {}, {}", i, desc.opcode, name);
			}
			desc.opcode = i;
			this.opcodes[i].opcode = i;
			// Port deviation (rule 25; DMGTWICE-1): damage has a message of its own, with the amount (Actor.cpp:4642), and
			// GemRB's tables and BG2:EE's switch this row off ("#12"). BG1:EE and IWD:EE forgot to, and every hit of a
			// spell was followed by an empty "Damage Taken".
			if (efftext && name.toUpperCase() !== "DAMAGE")
				this.opcodes[i].strref = lookupEffText(efftext, i);
		}
	}

	/** ResolveEffectRefImp (EffectQueue.cpp:125–136) — mutate ref.opcode from name. */
	resolveEffectRef(ref) {
		if (ref.opcode === -1) {
			const desc = this.findEffect(ref.name);
			if (desc && desc.opcode >= 0) {
				ref.opcode = desc.opcode;
				return;
			}
			ref.opcode = -2;
		}
	}

	/**
	 * ResolveEffect (EffectQueue.cpp:2268–2272) — resolve the reference in place and
	 * return its opcode (-1/-2 when unresolvable). The port also accepts a bare name
	 * or number so the opcode-dispatch callers can pass either.
	 */
	resolveEffect(ref) {
		if (typeof ref === "number") return ref;
		if (ref == null) return -2; // unwired EffectRef seam — unresolvable, not a crash
		const r = typeof ref.opcode === "number" ? ref : { name: ref, opcode: -1 };
		this.resolveEffectRef(r);
		return r.opcode;
	}

	/** The bound EffectDesc for an opcode, or null (the applyEffect dispatch gate). */
	getOpcodeDesc(opcode) {
		if (opcode < 0 || opcode >= MAX_EFFECTS) return null;
		return this.opcodes[opcode];
	}

	/** Opcodes[opcode].Flags (EffectQueue.cpp:1239) — 0 when unbound. */
	getOpcodeFlags(opcode) {
		const d = this.getOpcodeDesc(opcode);
		return d ? d.flags : 0;
	}
}

export { EFFECT_FLAGS };
