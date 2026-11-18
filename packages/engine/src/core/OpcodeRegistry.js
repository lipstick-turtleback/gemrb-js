// GemRB port metadata (generated)
// Upstream: core/EffectQueue.cpp
// Purpose: Effect opcode registration and name resolution.
// Readiness: 95% (partial)
// Priority: wave 1
// Ledger: port-manifest.json · docs/engine/port-files.md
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

import { EFFECT_FLAGS, MAX_EFFECTS } from "./EffectQueue.js";
import { ieStrRef } from "./ie_types.js";

/** EffectDesc (EffectQueue.h:118–142). */
export function makeEffectDesc(name, fn, flags = 0, opcode = -1) {
	return { name, fn, flags, opcode, strref: ieStrRef.INVALID };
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
	 * EffectQueue_RegisterOpcodes (EffectQueue.cpp:34–48) — append + sort by name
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
		return this._byName.get(String(name).toUpperCase()) ?? null;
	}

	/**
	 * Globals::Init (EffectQueue.cpp:65–123) — bind opcode numbers from the
	 * effects.ids symbol table. `effectsIds` maps opcode → name (Map, object, or
	 * array of [opcode, name]). `efftext` (optional) maps opcode → display strref.
	 * `hasFeature` resolves pstflags/iwd2fx.
	 */
	init(effectsIds, options = {}) {
		const { efftext = null, hasFeature = () => false, clear = false } = options;
		this.pstflags = hasFeature(0x3d /* PST_STATE_FLAGS placeholder */);
		this.iwd2fx = hasFeature(0x1000 /* ENHANCED_EFFECTS placeholder */);
		if (clear) this.opcodes = new Array(MAX_EFFECTS).fill(null);

		const entries =
			effectsIds instanceof Map
				? [...effectsIds.entries()]
				: Array.isArray(effectsIds)
					? effectsIds
					: Object.entries(effectsIds).map(([k, v]) => [Number(k), v]);

		for (const [opcode, name] of entries) {
			const i = Number(opcode);
			if (!Number.isInteger(i) || i < 0 || i >= MAX_EFFECTS) continue;
			if (name == null || name === "") continue;
			const desc = this.findEffect(name);
			if (!desc) continue; // unregistered name — skipped (upstream asserts)
			this.opcodes[i] = desc;
			// reverse-link the opcode number (skip the *Crash* style '*' entries)
			if (desc.opcode !== -1 && name[0] !== "*" && !clear) {
				// clashing opcode — upstream errors; keep the first binding
				continue;
			}
			desc.opcode = i;
			if (efftext) {
				const strref = efftext.get ? efftext.get(i) : efftext[i];
				desc.strref = strref !== undefined ? strref : ieStrRef.INVALID;
			}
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
	 * ResolveEffect — convenience: accept a name, an EffectRef, or a numeric
	 * opcode; return the bound opcode (or -1/-2 when unresolvable).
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

	/** Opcodes[opcode].Flags (EffectQueue.cpp:1235) — 0 when unbound. */
	getOpcodeFlags(opcode) {
		const d = this.getOpcodeDesc(opcode);
		return d ? d.flags : 0;
	}
}

export { EFFECT_FLAGS };
