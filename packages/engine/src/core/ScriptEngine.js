// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ScriptEngine.cpp core/ScriptEngine.h
// Purpose: ScriptEngine implementation for core engine behavior.
// Readiness: 100% (verified)
// Priority: wave 8
// Ledger: docs/engine/ledger/port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the scripting-reference registry in GemRB
// core/ScriptEngine.h + ScriptEngine.cpp (round 422, wave 8). GUI elements
// register themselves (group + id) so the GUI script engine can find them;
// the registry is engine behavior, the Python interpreter is the host seam.
//
// Deviations: the ScriptingGroup_t is a case-insensitive FixedSizeString — the
// group map keys are lowercased. RunFunction (the Python call) is injected via
// services.runFunction. The Parameter type-erasure wrapper is host-side.

import { LogLevel } from "@gemrb-js/formats/core/Logging/Logger.js";
import { log } from "@gemrb-js/formats/core/Logging/Logging.js";

/** ScriptingRefBase (ScriptEngine.h:29–42). */
export class ScriptingRefBase {
	constructor(id = 0) {
		this.Id = id;
	}

	/** ScriptingGroup — subclasses override. */
	scriptingGroup() {
		return "";
	}
}

/** ScriptingRef<T> (ScriptEngine.h:40–53). */
export class ScriptingRef extends ScriptingRefBase {
	constructor(ref, id) {
		super(id);
		this.ref = ref;
	}

	getObject() {
		return this.ref;
	}
}

/** ScriptingRefCast (ScriptEngine.h:55–63). */
export function scriptingRefCast(base) {
	return base ? base.getObject() : null;
}

/** ScriptEngine (ScriptEngine.h:66–90) — the registry slice. */
export class ScriptEngine {
	// ScriptingDict: group → (id → ref). Static, shared (ScriptEngine.cpp:11).
	static GUIDict = new Map();
	// GemRB has one WindowManager per process. Keep equal GUI aliases from
	// separate JS managers isolated while preserving the unscoped lookup API.
	static #alternateRefs = new WeakMap();

	/** RegisterScriptingRef (ScriptEngine.cpp:13–27). */
	static registerScriptingRef(ref) {
		if (!ref) return false;
		const group = ref.scriptingGroup().toLowerCase();
		let defs = ScriptEngine.GUIDict.get(group);
		if (defs) {
			const first = defs.get(ref.Id);
			if (first) {
				if (!ref.scope || !first.scope || first.scope === ref.scope) return false;
				let others = ScriptEngine.#alternateRefs.get(first);
				if (!others) {
					others = new Map();
					ScriptEngine.#alternateRefs.set(first, others);
				}
				if (others.has(ref.scope)) return false;
				others.set(ref.scope, ref);
				return true;
			}
		} else {
			defs = new Map();
			ScriptEngine.GUIDict.set(group, defs);
		}
		defs.set(ref.Id, ref);
		return true;
	}

	/** UnregisterScriptingRef (ScriptEngine.cpp:26–35). */
	static unregisterScriptingRef(ref) {
		if (!ref) return false;
		const group = ref.scriptingGroup().toLowerCase();
		const defs = ScriptEngine.GUIDict.get(group);
		if (!defs) return false;
		const first = defs.get(ref.Id);
		const others = ScriptEngine.#alternateRefs.get(first);
		if (first !== ref) {
			return others?.get(ref.scope) === ref && others.delete(ref.scope);
		}
		const next = others?.values().next().value;
		if (next) {
			others.delete(next.scope);
			ScriptEngine.#alternateRefs.set(next, others);
			ScriptEngine.#alternateRefs.delete(first);
			defs.set(ref.Id, next);
		} else {
			defs.delete(ref.Id);
			if (!defs.size) ScriptEngine.GUIDict.delete(group);
		}
		return true;
	}

	/** GetScriptingGroup (ScriptEngine.h:77–80). */
	static getScriptingGroup(groupId) {
		return ScriptEngine.GUIDict.get(groupId.toLowerCase()) ?? new Map();
	}

	/** GetScriptingRef (ScriptEngine.h:82–90). */
	static getScriptingRef(group, id, scope) {
		const first = ScriptEngine.GUIDict.get(group.toLowerCase())?.get(id);
		if (!first) return null;
		if (scope === undefined || scope === first.scope) return first;
		return ScriptEngine.#alternateRefs.get(first)?.get(scope) ?? null;
	}

	constructor(services = {}) {
		this.services = services;
		// Port addition (rule 12): the four host-scripting seams each log once when the
		// host supplies no interpreter, instead of answering false/void silently.
		/** @type {Set<string>} bounded by the four seam names below */
		this.missingSeamsLogged = new Set();
	}

	/** Log the first call of a seam the host did not supply (rule 12). */
	#missing(seam, detail) {
		if (this.missingSeamsLogged.has(seam)) return;
		this.missingSeamsLogged.add(seam);
		log(
			LogLevel.WARNING,
			"ScriptEngine",
			"{}: no host scripting seam installed ({}); answering the empty result",
			seam,
			detail,
		);
	}

	/** Init (ScriptEngine.h:199–199) — host scripting engine init. */
	init() {
		if (typeof this.services.init !== "function") {
			this.#missing("Init", "engine init");
			return false;
		}
		return this.services.init() ?? false;
	}

	/** LoadScript (ScriptEngine.h:201–201) — host scripting engine. */
	loadScript(filename) {
		if (typeof this.services.loadScript !== "function") {
			this.#missing("LoadScript", filename);
			return false;
		}
		return this.services.loadScript(filename) ?? false;
	}

	/** ExecString (ScriptEngine.h:215–215) — host scripting engine. */
	execString(string, feedback = false) {
		if (typeof this.services.execString !== "function") {
			this.#missing("ExecString", String(string).slice(0, 40));
			return false;
		}
		return this.services.execString(string, feedback) ?? false;
	}

	/** RunFunction (ScriptEngine.cpp:39–42, ScriptEngine.h:198–211) — the host
	 * scripting call; params is a FunctionParameters array. */
	runFunction(moduleName, functionName, params = [], reportError = true) {
		if (typeof this.services.runFunction !== "function") {
			this.#missing("RunFunction", `${moduleName}.${functionName}`);
			return new Parameter();
		}
		return (
			this.services.runFunction(moduleName, functionName, params, reportError) ?? new Parameter()
		);
	}
}

/** Parameter (ScriptEngine.h:92–189) — the C++ type-erasure wrapper collapses
 * to a JS value holder (JS is dynamically typed). */
export class Parameter {
	constructor(value = null) {
		this._value = value ?? null;
		this._null = value === null || value === undefined;
	}

	/** IsNull (ScriptEngine.h:174–177). */
	isNull() {
		return this._null;
	}

	/** Value<T> (ScriptEngine.h:179–188) — the held value (null when empty). */
	value() {
		return this._null ? null : this._value;
	}

	/** Type (ScriptEngine.h:169–172) — the JS type name ("void" when empty). */
	type() {
		return this._null ? "void" : typeof this._value;
	}

	/** Swap (ScriptEngine.h:157–161). */
	swap(rhs) {
		const v = this._value;
		const n = this._null;
		this._value = rhs._value;
		this._null = rhs._null;
		rhs._value = v;
		rhs._null = n;
		return this;
	}

	/** copy ctor (ScriptEngine.h:147–150). */
	copy() {
		return new Parameter(this._null ? null : this._value);
	}
}
