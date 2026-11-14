// SPDX-License-Identifier: GPL-2.0-or-later
// GemRB port metadata (generated)
// Upstream: core/ScriptEngine.cpp core/ScriptEngine.h
// Purpose: ScriptEngine implementation for core engine behavior.
// Readiness: 100% (verified) / 50% (partial)
// Priority: wave 8
// Ledger: port-manifest.json · docs/engine/port-files.md
// End GemRB port metadata

// Faithful 1:1 port of the scripting-reference registry in GemRB
// core/ScriptEngine.h + ScriptEngine.cpp (round 422, wave 8). GUI elements
// register themselves (group + id) so the GUI script engine can find them;
// the registry is engine behavior, the Python interpreter is the host seam.
//
// Deviations: the ScriptingGroup_t is a case-insensitive FixedSizeString — the
// group map keys are lowercased. RunFunction (the Python call) is injected via
// services.runFunction. The Parameter type-erasure wrapper is host-side.

/** ScriptingRefBase (ScriptEngine.h:25–38). */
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

	/** RegisterScriptingRef (ScriptEngine.cpp:13–27). */
	static registerScriptingRef(ref) {
		if (!ref) return false;
		const group = ref.scriptingGroup().toLowerCase();
		let defs = ScriptEngine.GUIDict.get(group);
		if (defs) {
			if (defs.has(ref.Id)) return false;
		} else {
			defs = new Map();
			ScriptEngine.GUIDict.set(group, defs);
		}
		defs.set(ref.Id, ref);
		return true;
	}

	/** UnregisterScriptingRef (ScriptEngine.cpp:29–37). */
	static unregisterScriptingRef(ref) {
		if (!ref) return false;
		const defs = ScriptEngine.GUIDict.get(ref.scriptingGroup().toLowerCase());
		if (!defs) return false;
		return defs.delete(ref.Id);
	}

	/** GetScriptingGroup (ScriptEngine.h:77–80). */
	static getScriptingGroup(groupId) {
		return ScriptEngine.GUIDict.get(groupId.toLowerCase()) ?? new Map();
	}

	/** GetScriptingRef (ScriptEngine.h:82–90). */
	static getScriptingRef(group, id) {
		return ScriptEngine.GUIDict.get(group.toLowerCase())?.get(id) ?? null;
	}

	constructor(services = {}) {
		this.services = services;
	}

	/** RunFunction (ScriptEngine.cpp:39–42) — the host scripting call. */
	runFunction(moduleName, functionName, reportError = true) {
		return this.services.runFunction?.(moduleName, functionName, {}, reportError) ?? null;
	}
}
